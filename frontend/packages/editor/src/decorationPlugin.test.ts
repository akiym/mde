import { h, type DecorationSource, type Widget } from '@akiym/mde-markdown'
import { markdown } from '@codemirror/lang-markdown'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { decorationPlugin } from './decorationPlugin.ts'
import {
  createDecorationView,
  destroyDecorationViews,
  pluginDecorations,
} from './test/decorations.ts'

afterEach(() => destroyDecorationViews())

const widget: Widget = { key: 'w', render: () => h('span', { class: 'w' }, 'W') }

describe('decorationPlugin', () => {
  it('line / mark / replace / widget を Decoration にする', () => {
    const source: DecorationSource = () => [
      { kind: 'line', line: 1, class: 'l' },
      { kind: 'mark', from: 0, to: 1, class: 'm', href: 'https://x' },
      { kind: 'mark', from: 1, to: 2, class: 'n', attrs: { 'data-x': '1' } },
      { kind: 'replace', from: 1, to: 2 },
      { kind: 'replace', from: 2, to: 3, widget },
      { kind: 'widget', pos: 3, side: 1, widget },
    ]
    const plugin = decorationPlugin(source)
    const view = createDecorationView('abc', [markdown(), plugin])
    const infos = pluginDecorations(view, plugin)
    expect(infos.map((i) => [i.from, i.to])).toEqual([
      [0, 0],
      [0, 1],
      [1, 2],
      [1, 2],
      [2, 3],
      [3, 3],
    ])
    expect(infos.find((i) => i.spec.class === 'l')).toBeDefined()
    expect(infos.find((i) => i.spec.class === 'm')).toBeDefined()
    expect(infos.find((i) => i.spec.widget)).toBeDefined()
    expect(view.contentDOM.querySelectorAll('span.w')).toHaveLength(2)
    const marked = infos.find((i) => i.spec.class === 'n')!
    expect(marked.spec.attributes).toEqual({ 'data-x': '1' })
  })

  it('mark の attrs を DOM の属性にする', () => {
    const plugin = decorationPlugin(() => [
      { kind: 'mark', from: 1, to: 2, class: 'n', attrs: { 'data-x': '1' } },
    ])
    const view = createDecorationView('abc', [markdown(), plugin])
    expect(view.contentDOM.querySelector('span[data-x="1"]')?.textContent).toBe('b')
  })

  it('カーソル行とフォーカスを RenderContext に渡す', () => {
    const seen: { from: number; to: number }[] = []
    const plugin = decorationPlugin((ctx) => {
      seen.push({ ...ctx.cursor })
      return []
    })
    createDecorationView('a\nb', [markdown(), plugin], { cursorLine: 2, focus: true })
    expect(seen.at(-1)).toEqual({ from: 2, to: 2 })
  })

  it('同じ key の widget は DOM を作り直さない', () => {
    const render = vi.fn(() => h('span', { class: 'w' }))
    const plugin = decorationPlugin(() => [
      { kind: 'replace', from: 0, to: 1, widget: { key: 'k', render } },
    ])
    const view = createDecorationView('ab', [markdown(), plugin])
    view.dispatch({ changes: { from: 1, to: 2, insert: 'c' } })
    expect(render).toHaveBeenCalledTimes(1)
  })

  it('mount を呼び、widget が消えるときに戻り値で片付ける', () => {
    const cleanup = vi.fn()
    const mount = vi.fn(() => cleanup)
    const plugin = decorationPlugin(
      (ctx) => (ctx.doc.length > 1 ? [{ kind: 'replace', from: 0, to: 1, widget }] : []),
      mount,
    )
    const view = createDecorationView('ab', [markdown(), plugin])
    expect(mount).toHaveBeenCalledWith(widget, expect.any(HTMLElement), view)
    view.dispatch({ changes: { from: 1, to: 2 } })
    expect(cleanup).toHaveBeenCalledTimes(1)
  })

  it('構文木が進んだら作り直す', () => {
    const calls: number[] = []
    const plugin = decorationPlugin((ctx) => {
      calls.push(ctx.tree.length)
      return []
    })
    const view = createDecorationView('# a', [markdown(), plugin])
    view.dispatch({ changes: { from: 3, insert: '\n\n# b' } })
    expect(calls.at(-1)).toBe(view.state.doc.length)
  })
})
