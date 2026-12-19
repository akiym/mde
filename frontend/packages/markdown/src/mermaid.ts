import { renderMermaidSVG } from 'beautiful-mermaid'

import type { Deco, DecorationSource, RenderContext, Widget } from './model.ts'

import { h, raw } from './h.ts'
import { cursorOverlaps } from './model.ts'
import { sanitizeSvgString } from './svgSanitize.ts'

const SVG_CACHE_LIMIT = 32
// mermaidSource は選択やフォーカスが変わるたびに widget を作り直すので、描いた結果を key で使い回す
const svgCache = new Map<string, string | null>()

function renderSvg(code: string, dark: boolean): string | null {
  try {
    return sanitizeSvgString(
      renderMermaidSVG(code, {
        bg: dark ? '#1e1e1e' : '#ffffff',
        fg: dark ? '#d4d4d4' : '#1e1e1e',
        transparent: true,
        padding: 10,
      }),
    )
  } catch {
    return null
  }
}

export class MermaidWidget implements Widget {
  readonly key: string
  #svg: string | null | undefined

  constructor(
    readonly code: string,
    readonly dark: boolean,
  ) {
    this.key = `mermaid:${dark ? 'dark' : 'light'}:${code}`
  }

  /** sanitize 済みの SVG。描けなければ null */
  get svg(): string | null {
    if (this.#svg !== undefined) return this.#svg
    let svg = svgCache.get(this.key)
    if (svg === undefined) {
      svg = renderSvg(this.code, this.dark)
      if (svgCache.size >= SVG_CACHE_LIMIT) svgCache.delete(svgCache.keys().next().value!)
    } else {
      svgCache.delete(this.key)
    }
    svgCache.set(this.key, svg)
    this.#svg = svg
    return svg
  }

  render() {
    const svg = this.svg
    return svg === null
      ? h('div', { class: 'cm-mermaid-block cm-mermaid-error' }, this.code)
      : h('div', { class: 'cm-mermaid-block' }, raw(svg))
  }
}

interface MermaidBlock {
  from: number
  to: number
  code: string
}

function findMermaidBlocks({ doc, tree }: RenderContext): MermaidBlock[] {
  const blocks: MermaidBlock[] = []
  tree.iterate({
    enter(node) {
      if (node.name !== 'FencedCode') return
      let isMermaid = false
      let code = ''
      const cursor = node.node.cursor()
      if (cursor.firstChild()) {
        do {
          if (cursor.name === 'CodeInfo') {
            isMermaid = doc.sliceString(cursor.from, cursor.to).trim().toLowerCase() === 'mermaid'
          } else if (cursor.name === 'CodeText') {
            // リスト項目や引用の中では、行頭のインデントや > を避けて CodeText が行ごとに分かれる
            code += doc.sliceString(cursor.from, cursor.to)
          }
        } while (cursor.nextSibling())
      }
      code = code.trim()
      if (isMermaid && code.length > 0) blocks.push({ from: node.from, to: node.to, code })
    },
  })
  return blocks
}

export const mermaidSource: DecorationSource = (ctx) => {
  const decos: Deco[] = []
  for (const block of findMermaidBlocks(ctx)) {
    const startLine = ctx.doc.lineAt(block.from).number
    const endLine = ctx.doc.lineAt(block.to).number
    if (cursorOverlaps(ctx.cursor, startLine, endLine)) continue
    decos.push({
      kind: 'replace',
      from: block.from,
      to: block.to,
      widget: new MermaidWidget(block.code, ctx.dark),
    })
  }
  return decos
}
