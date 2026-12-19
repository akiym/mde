import { undo } from '@codemirror/commands'
import { EditorView } from '@codemirror/view'
import { render, screen, fireEvent, act } from '@testing-library/react'
import { Activity } from 'react'
import { describe, it, expect, vi } from 'vitest'

import { PresentationMode } from './PresentationMode'

const THREE_PAGES = '# A\n\n---\n\n# B\n\n---\n\n# C'

const defaultProps = {
  content: THREE_PAGES,
  isDark: false,
  fontSettings: { fontFamily: '"Menlo"', fontSize: 14, lineHeight: 1.3 },
  currentFilePath: null,
  setContent: vi.fn(),
}

const pressArrow = (key: 'ArrowRight' | 'ArrowLeft') => {
  act(() => {
    fireEvent.keyDown(document, { key })
  })
}

describe('PresentationMode', () => {
  it('ページ番号と総ページ数を表示する', () => {
    render(<PresentationMode {...defaultProps} />)

    expect(screen.getByText('1 / 3')).toBeInTheDocument()
  })

  it('区切りのない文書は1ページとして扱う', () => {
    render(<PresentationMode {...defaultProps} content="# only" />)

    expect(screen.getByText('1 / 1')).toBeInTheDocument()
  })

  it('右矢印で次のページに進む', () => {
    render(<PresentationMode {...defaultProps} />)

    pressArrow('ArrowRight')

    expect(screen.getByText('2 / 3')).toBeInTheDocument()
  })

  it('左矢印で前のページに戻る', () => {
    render(<PresentationMode {...defaultProps} />)
    pressArrow('ArrowRight')

    pressArrow('ArrowLeft')

    expect(screen.getByText('1 / 3')).toBeInTheDocument()
  })

  it('最終ページより先には進まない', () => {
    render(<PresentationMode {...defaultProps} />)

    pressArrow('ArrowRight')
    pressArrow('ArrowRight')
    pressArrow('ArrowRight')

    expect(screen.getByText('3 / 3')).toBeInTheDocument()
  })

  it('先頭ページより前には戻らない', () => {
    render(<PresentationMode {...defaultProps} />)

    pressArrow('ArrowLeft')

    expect(screen.getByText('1 / 3')).toBeInTheDocument()
  })

  it('修飾キーを伴う矢印ではページを移動しない', () => {
    render(<PresentationMode {...defaultProps} />)

    act(() => {
      fireEvent.keyDown(document, { key: 'ArrowRight', shiftKey: true })
    })

    expect(screen.getByText('1 / 3')).toBeInTheDocument()
  })

  it('ページを移動するとそのページの内容を表示する', () => {
    const { container } = render(<PresentationMode {...defaultProps} />)
    const view = EditorView.findFromDOM(container.querySelector('.cm-editor') as HTMLElement)!
    expect(view.state.doc.toString()).toContain('# A')

    pressArrow('ArrowRight')

    expect(view.state.doc.toString()).toContain('# B')
    expect(view.state.doc.toString()).not.toContain('# A')
  })

  it('ページを編集すると区切りを保ったまま全体を書き戻す', () => {
    const setContent = vi.fn()
    const { container } = render(<PresentationMode {...defaultProps} setContent={setContent} />)
    pressArrow('ArrowRight')

    const view = EditorView.findFromDOM(container.querySelector('.cm-editor') as HTMLElement)!
    act(() => {
      view.dispatch({ changes: { from: view.state.doc.line(1).to, insert: '!' } })
    })

    expect(setContent).toHaveBeenCalledWith('# A\n\n---\n\n# B!\n\n---\n\n# C')
  })

  it('ページを送った後に Undo しても、表示中のページを前のページの内容にしない', () => {
    const setContent = vi.fn()
    const { container } = render(<PresentationMode {...defaultProps} setContent={setContent} />)
    const view = EditorView.findFromDOM(container.querySelector('.cm-editor') as HTMLElement)!
    act(() => {
      view.dispatch({ changes: { from: view.state.doc.line(1).to, insert: '!' } })
    })
    pressArrow('ArrowRight')
    setContent.mockClear()

    act(() => {
      undo(view)
    })

    expect(view.state.doc.toString()).toBe('# B\n')
    expect(setContent).not.toHaveBeenCalled()
  })

  it('ページの中の編集は Undo で戻せる', () => {
    const setContent = vi.fn()
    const { container } = render(<PresentationMode {...defaultProps} setContent={setContent} />)
    pressArrow('ArrowRight')
    const view = EditorView.findFromDOM(container.querySelector('.cm-editor') as HTMLElement)!
    act(() => {
      view.dispatch({ changes: { from: view.state.doc.line(1).to, insert: '!' } })
    })

    act(() => {
      undo(view)
    })

    expect(view.state.doc.toString()).toBe('# B\n')
    expect(setContent).toHaveBeenLastCalledWith(THREE_PAGES)
  })

  it('エディタを作り直しても(開発時の Fast Refresh など)表示中のページを出す', () => {
    const tree = (mode: 'visible' | 'hidden') => (
      <Activity mode={mode}>
        <PresentationMode {...defaultProps} />
      </Activity>
    )
    const { container, rerender } = render(tree('visible'))
    pressArrow('ArrowRight')

    rerender(tree('hidden'))
    rerender(tree('visible'))

    const view = EditorView.findFromDOM(container.querySelector('.cm-editor') as HTMLElement)!
    expect(screen.getByText('2 / 3')).toBeInTheDocument()
    expect(view.state.doc.toString()).toBe('# B\n')
  })
})
