import { EditorState } from '@codemirror/state'
import { EditorView } from '@codemirror/view'
import { describe, expect, it } from 'vitest'

import { createEditorTheme } from './theme.ts'

const font = { fontFamily: '"Menlo"', fontSize: 14, lineHeight: 1.3 }

function viewWith(dark: boolean, fontFamily = font.fontFamily) {
  return new EditorView({
    state: EditorState.create({ extensions: [createEditorTheme({ ...font, fontFamily }, dark)] }),
  })
}

describe('createEditorTheme', () => {
  it('dark を渡すと EditorView.darkTheme が真になり、mde-dark クラスが付く', () => {
    const view = viewWith(true)
    expect(view.state.facet(EditorView.darkTheme)).toBe(true)
    expect(view.dom.classList.contains('mde-markdown')).toBe(true)
    expect(view.dom.classList.contains('mde-dark')).toBe(true)
  })

  it('light では mde-dark が付かない', () => {
    expect(viewWith(false).dom.classList.contains('mde-dark')).toBe(false)
  })

  it('フォントの設定を CSS 変数で渡す', () => {
    const style = viewWith(false).dom.getAttribute('style') ?? ''
    expect(style).toContain('--mde-font-family: "Menlo"')
    expect(style).toContain('--mde-font-size: 14px')
    expect(style).toContain('--mde-line-height: 1.3')
  })

  it('fontFamily が inherit なら変数を出さず、ページの書体を継承する', () => {
    expect(viewWith(false, 'inherit').dom.getAttribute('style') ?? '').not.toContain(
      '--mde-font-family',
    )
  })
})
