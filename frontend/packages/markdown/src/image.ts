import type { DecorationSource, Deco, Widget } from './model.ts'

import { h, raw } from './h.ts'
import { findInlineLinks } from './link.ts'
import { cursorOnLine } from './model.ts'

/** http(s) の画像か。ファイルのパスとして解決せず URL のまま使う */
export const isExternalUrl = (url: string): boolean => /^https?:\/\//i.test(url)

const normalizePath = (path: string): string => {
  const parts = path.split(/[\\/]/)
  const result: string[] = []

  for (const part of parts) {
    if (part === '..') {
      result.pop()
    } else if (part !== '.' && part !== '') {
      result.push(part)
    }
  }

  return '/' + result.join('/')
}

const isAbsolutePath = (path: string): boolean =>
  path.startsWith('/') || path.startsWith('\\') || /^[a-zA-Z]:[\\/]/.test(path)

/**
 * 本文に書かれた URL が http(s) 以外のスキームを持つか。javascript: などを href に通さないため。
 * ホストの imageUrl が付けるスキーム(local-file など)は信頼するので、解決前の URL で判定する
 */
const hasForeignScheme = (url: string): boolean => {
  // URL パーサは制御文字と空白を読み飛ばすので、印字できる ASCII 以外を除いてから判定する
  const cleaned = url.replace(/[^!-~]/g, '')
  if (/^[a-zA-Z]:[\\/]/.test(cleaned)) return false
  const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(cleaned)?.[1]?.toLowerCase()
  return scheme !== undefined && scheme !== 'http' && scheme !== 'https'
}

// 本文の画像のパスは URL なので、%20 などはファイル名の文字に戻す。デコードできない % はそのまま
const decodePath = (path: string): string => {
  try {
    return decodeURIComponent(path)
  } catch {
    return path
  }
}

export function resolveImagePath(
  url: string,
  basePath: string | null,
  imageUrl: (absolutePath: string) => string,
): string {
  if (isExternalUrl(url)) {
    return url
  }

  const path = decodePath(url)
  let absolutePath = path

  if (!isAbsolutePath(path) && basePath) {
    // Paths come from the OS file dialog, so they use `\` on Windows.
    const lastSep = Math.max(basePath.lastIndexOf('/'), basePath.lastIndexOf('\\'))
    const baseDir = lastSep >= 0 ? basePath.substring(0, lastSep) : ''
    absolutePath = normalizePath(`${baseDir}/${path}`)
  }

  return imageUrl(absolutePath)
}

const imageIconSvg = `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" width="0.8em" height="0.8em" style="vertical-align: -0.125em;">
  <rect x="1.5" y="2.5" width="13" height="11" rx="1.5" />
  <circle cx="5" cy="6" r="1.5" />
  <path d="M1.5 11l3.5-3.5 2.5 2.5 3-3 4 4" stroke-linecap="round" stroke-linejoin="round" />
</svg>`

export class ImageWidget implements Widget {
  readonly key: string
  constructor(
    readonly alt: string,
    readonly url: string,
    readonly resolvedUrl: string,
  ) {
    this.key = `image:${url}:${alt}:${resolvedUrl}`
  }
  render() {
    return h(
      'a',
      {
        class: 'cm-markdown-image',
        // パスに解決するときに %エンコードをデコードするので、%3A のようにエンコードしたスキームも弾く
        href:
          hasForeignScheme(this.url) || hasForeignScheme(decodePath(this.url))
            ? undefined
            : this.resolvedUrl,
        title: this.url,
      },
      h('span', { class: 'cm-markdown-image-icon' }, raw(imageIconSvg)),
      h('span', { class: 'cm-markdown-image-text' }, this.alt || 'image'),
    )
  }
  ignoreEvent(e: Event) {
    return e instanceof MouseEvent && e.metaKey
  }
}

export const imageSource: DecorationSource = ({ doc, tree, cursor, basePath, imageUrl }) => {
  const decos: Deco[] = []
  for (const image of findInlineLinks(tree, doc, 'Image')) {
    if (cursorOnLine(cursor, doc.lineAt(image.from).number)) continue
    decos.push({
      kind: 'replace',
      from: image.from,
      to: image.to,
      widget: new ImageWidget(
        image.text,
        image.url,
        resolveImagePath(image.url, basePath, imageUrl),
      ),
    })
  }

  return decos
}
