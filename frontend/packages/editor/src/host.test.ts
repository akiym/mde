import { EditorState, Prec } from '@codemirror/state'
import { describe, it, expect, vi, afterEach } from 'vitest'

import { defaultEditorHost, editorHost } from './host.ts'

afterEach(() => {
  vi.restoreAllMocks()
})

describe('editorHost', () => {
  it('何も渡さなければ既定値になる', () => {
    const state = EditorState.create({})

    const host = state.facet(editorHost)

    expect(host.imageUrl('/a/b.png')).toBe('/a/b.png')
    expect(typeof host.openUrl).toBe('function')
    expect(typeof host.attachSaveSvgMenu).toBe('function')
  })

  it('一部だけ渡すと残りは既定値のまま', () => {
    const openUrl = vi.fn()
    const state = EditorState.create({ extensions: [editorHost.of({ openUrl })] })

    const host = state.facet(editorHost)
    host.openUrl('https://example.com')

    expect(openUrl).toHaveBeenCalledWith('https://example.com')
    expect(host.imageUrl('/x.png')).toBe('/x.png')
  })

  it('複数あるときは優先度の高い方が勝つ', () => {
    const low = vi.fn()
    const high = vi.fn()
    const state = EditorState.create({
      extensions: [
        Prec.low(editorHost.of({ openUrl: low })),
        Prec.high(editorHost.of({ openUrl: high })),
      ],
    })

    state.facet(editorHost).openUrl('u')

    expect(high).toHaveBeenCalledWith('u')
    expect(low).not.toHaveBeenCalled()
  })

  it('既定の openUrl は noopener 付きで window.open を呼ぶ', () => {
    const open = vi.spyOn(window, 'open').mockReturnValue(null)

    defaultEditorHost.openUrl('https://example.com')

    expect(open).toHaveBeenCalledWith('https://example.com', '_blank', 'noopener')
  })

  it('既定の attachSaveSvgMenu は解除関数を返す', () => {
    const detach = defaultEditorHost.attachSaveSvgMenu(document.createElement('div'), () => '')

    expect(() => detach()).not.toThrow()
  })
})
