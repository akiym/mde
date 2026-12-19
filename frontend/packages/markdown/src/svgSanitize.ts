/**
 * The diagram source comes from whatever markdown file the user opened, and the
 * renderer's SVG output is inserted into the live document. Reduce it to the
 * elements and attributes a static diagram needs before importing it, so a
 * hostile document cannot rely on the CSP alone to stay contained.
 *
 * Allowlist, not denylist: anything the renderer (beautiful-mermaid) does not
 * emit today is either dropped with its subtree (things that can run or
 * rewrite attributes) or unwrapped so only its text survives.
 */
const ALLOWED_SVG_TAGS = new Set([
  'svg',
  'g',
  'defs',
  'symbol',
  'use',
  'title',
  'desc',
  'style',
  'rect',
  'circle',
  'ellipse',
  'line',
  'polyline',
  'polygon',
  'path',
  'text',
  'tspan',
  'marker',
  'clippath',
  'mask',
  'pattern',
  'lineargradient',
  'radialgradient',
  'stop',
  'image',
])

/** Removed together with their subtree. */
const DROPPED_SVG_TAGS = new Set([
  'script',
  'foreignobject',
  'iframe',
  'embed',
  'object',
  'animate',
  'animatemotion',
  'animatetransform',
  'set',
])

const URL_ATTRIBUTES = new Set(['href', 'xlink:href', 'src'])
const DANGEROUS_URL_RE = /^(?:javascript:|vbscript:|data:text)/i

// 空白を除いて小文字にした値に当てる
const CSS_FETCH_RE = /url\((?!['"]?#)|image-set\(|image\(|src\(/

/**
 * fill や stroke、style は CSS の値として読まれ、url() は図を表示しただけで取りに行かれる。
 * 行き先が同一オリジンなら CSP も通るので、文書内参照(url(#grad))以外は属性ごと落とす。
 * バックスラッシュは u\72l( のように関数名を綴れるので、含むだけで落とす
 */
const fetchesAsCss = (value: string): boolean => value.includes('\\') || CSS_FETCH_RE.test(value)

function sanitizeAttributes(node: Element): void {
  // `attributes` is live, so record the offenders and remove them after.
  const stripped: string[] = []
  for (const attr of node.attributes) {
    const name = attr.name.toLowerCase()
    // Match against a copy stripped of everything outside printable ASCII,
    // so `java\nscript:` style obfuscation cannot slip past the check.
    const value = attr.value.replace(/[^!-~]/g, '').toLowerCase()
    // srcset は HTML の img として読み直されたときに外部を取りに行く。SVG では使わない
    if (name.startsWith('on') || name === 'srcset' || DANGEROUS_URL_RE.test(value)) {
      stripped.push(attr.name)
    } else if (!name.startsWith('data-') && fetchesAsCss(value)) {
      stripped.push(attr.name)
    } else if (URL_ATTRIBUTES.has(name) && !value.startsWith('#')) {
      // Only in-document references (markers, gradients) are needed.
      stripped.push(attr.name)
    }
  }
  for (const name of stripped) node.removeAttribute(name)
}

const CSS_IMPORT_RE = /@import\b[^;]*;?/gi
const CSS_URL_RE = /url\(\s*(['"]?)([^'")]*)\1\s*\)/gi

/**
 * beautiful-mermaid の <style> は Google Fonts を @import する。描画のたびに外へ取りに行く上、
 * フォントが届いた瞬間に図の文字が置き換わるので、同じ SVG でも時刻によって見た目が変わる。
 * 文書内参照(url(#grad))以外の url() も、外部へ出る経路になるので一緒に塞ぐ
 */
function sanitizeStyleText(css: string): string {
  return css
    .replace(CSS_IMPORT_RE, '')
    .replace(CSS_URL_RE, (match, _quote, target: string) =>
      target.trim().startsWith('#') ? match : 'none',
    )
}

export function sanitizeSvg(root: Element): void {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT)
  const doomed: Element[] = []
  const unwrapped: Element[] = []
  const textOnly: Element[] = []

  let node: Element | null = root
  while (node) {
    const tag = node.localName.toLowerCase()
    if (DROPPED_SVG_TAGS.has(tag)) {
      doomed.push(node)
    } else if (!ALLOWED_SVG_TAGS.has(tag) && node !== root) {
      unwrapped.push(node)
    } else {
      sanitizeAttributes(node)
      if (tag === 'title' || tag === 'desc') textOnly.push(node)
      else if (tag === 'style') node.textContent = sanitizeStyleText(node.textContent ?? '')
    }
    node = walker.nextNode() as Element | null
  }

  for (const el of doomed) el.remove()
  for (const el of unwrapped) el.replaceWith(...el.childNodes)
  // 描画結果は HTML として読み直される。title / desc は HTML の統合点なので、
  // 中に要素を残すと SVG ではなく HTML の要素(img など)として生き返る
  for (const el of textOnly) {
    const text = el.textContent
    el.textContent = text
  }
}

export function sanitizeSvgString(svg: string): string | null {
  const parsed = new DOMParser().parseFromString(svg, 'image/svg+xml').documentElement
  if (parsed.localName !== 'svg') return null
  sanitizeSvg(parsed)
  return new XMLSerializer().serializeToString(parsed)
}
