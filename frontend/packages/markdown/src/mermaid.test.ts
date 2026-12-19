import { renderMermaidSVG } from 'beautiful-mermaid'
import { describe, expect, it, vi } from 'vitest'

import { toHTML } from './h.ts'
import { MermaidWidget, mermaidSource } from './mermaid.ts'
import { makeContext } from './test/context.ts'

vi.mock('beautiful-mermaid', async (importOriginal) => {
  const original = await importOriginal<typeof import('beautiful-mermaid')>()
  return { ...original, renderMermaidSVG: vi.fn(original.renderMermaidSVG) }
})

function widgetHTML(doc: string) {
  const d = mermaidSource(makeContext(doc))[0]!
  if (d.kind !== 'replace' || !d.widget) throw new Error('replace widget を期待')
  return toHTML(d.widget.render())
}

describe('mermaidSource', () => {
  it('```mermaid を SVG の widget にする', () => {
    expect(
      widgetHTML('```mermaid\ngraph TD\nA-->B\n```').startsWith(
        '<div class="cm-mermaid-block"><svg',
      ),
    ).toBe(true)
  })

  it('style 文の url() は図に残さない(表示しただけで外へ取りに行かせない)', () => {
    const html = widgetHTML(
      '```mermaid\ngraph TD\n  A[x] --> B[y]\n  style A fill:url(/wails/runtime?object=0)\n```',
    )
    expect(html.startsWith('<div class="cm-mermaid-block"><svg')).toBe(true)
    expect(html).not.toContain('/wails/runtime')
  })

  it('描けない図は cm-mermaid-error で本文を出す', () => {
    expect(widgetHTML('```mermaid\nnot a diagram\n```')).toBe(
      '<div class="cm-mermaid-block cm-mermaid-error">not a diagram</div>',
    )
  })

  it('カーソルがブロックの中にあれば置き換えない', () => {
    expect(
      mermaidSource(makeContext('```mermaid\ngraph TD\nA-->B\n```', { cursorLine: 2 })),
    ).toEqual([])
  })

  it('リスト項目や引用の中のフェンスでも、すべての行を図のコードにする', () => {
    // 行頭のインデントや > でコードの断片(CodeText)が行ごとに分かれる
    const codes = (doc: string) =>
      mermaidSource(makeContext(doc)).map((d) =>
        d.kind === 'replace' && d.widget instanceof MermaidWidget ? d.widget.code : d,
      )
    expect(codes('- a\n  ```mermaid\n  graph TD\n  A-->B\n  ```')).toEqual(['graph TD\nA-->B'])
    expect(codes('> ```mermaid\n> graph TD\n> A-->B\n> ```')).toEqual(['graph TD\nA-->B'])
    expect(codes('```mermaid\ngraph TD\n  A-->B\n```')).toEqual(['graph TD\n  A-->B'])
  })

  it('本文が空なら置き換えない', () => {
    expect(mermaidSource(makeContext('```mermaid\n```'))).toEqual([])
  })

  it('dark は key と色に反映する', () => {
    const d = mermaidSource(makeContext('```mermaid\ngraph TD\nA-->B\n```', { dark: true }))[0]!
    if (d.kind !== 'replace' || !d.widget) throw new Error('replace widget を期待')
    expect(d.widget.key.startsWith('mermaid:dark:')).toBe(true)
  })

  describe('描画の遅延とキャッシュ', () => {
    it('作っただけでは描かない', () => {
      vi.mocked(renderMermaidSVG).mockClear()
      new MermaidWidget('graph TD\nLazy1-->Lazy2', false)
      expect(renderMermaidSVG).not.toHaveBeenCalled()
    })

    it('同じ key の widget は作り直しても一度しか描かない', () => {
      vi.mocked(renderMermaidSVG).mockClear()
      const code = 'graph TD\nCache1-->Cache2'
      const first = toHTML(new MermaidWidget(code, false).render())
      const second = toHTML(new MermaidWidget(code, false).render())
      expect(renderMermaidSVG).toHaveBeenCalledTimes(1)
      expect(second).toBe(first)
      expect(first.startsWith('<div class="cm-mermaid-block"><svg')).toBe(true)
    })

    it('render した後も svg を読める', () => {
      const widget = new MermaidWidget('graph TD\nSvg1-->Svg2', false)
      widget.render()
      expect(widget.svg?.startsWith('<svg')).toBe(true)
    })
  })
})
