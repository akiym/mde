import { EditorState } from '@codemirror/state'
import { EditorView } from '@codemirror/view'
import { describe, it, expect, afterEach } from 'vitest'

import { cursorHistoryField, navigateBack, navigateForward } from './cursorHistory.ts'

const DOC = Array.from({ length: 30 }, (_, i) => `line ${i + 1} text`).join('\n')

let currentView: EditorView | null = null

afterEach(() => {
  currentView?.destroy()
  currentView = null
})

function createView(doc: string = DOC): EditorView {
  currentView = new EditorView({
    state: EditorState.create({ doc, extensions: [cursorHistoryField] }),
  })
  return currentView
}

function pos(view: EditorView, line: number, col = 0): number {
  return view.state.doc.line(line).from + col
}

/** ポインタ操作によるカーソル移動を再現する */
function click(view: EditorView, line: number, col = 0): void {
  view.dispatch({
    selection: { anchor: pos(view, line, col) },
    userEvent: 'select.pointer',
  })
}

function stacks(view: EditorView) {
  return view.state.field(cursorHistoryField)
}

function headLine(view: EditorView): number {
  return view.state.doc.lineAt(view.state.selection.main.head).number
}

describe('cursorHistoryField の記録', () => {
  it('別の行へのクリックで移動元の位置を記録する', () => {
    const view = createView()
    view.dispatch({ selection: { anchor: pos(view, 3, 2) } })
    click(view, 20)

    expect(stacks(view).backStack).toEqual([pos(view, 3, 2)])
  })

  it('同じ行内のクリックでは記録しない', () => {
    const view = createView()
    view.dispatch({ selection: { anchor: pos(view, 3, 2) } })
    click(view, 3, 8)

    expect(stacks(view).backStack).toEqual([])
  })

  it('ドラッグ中はジェスチャ開始時の1件だけを記録する', () => {
    const view = createView()
    view.dispatch({ selection: { anchor: pos(view, 2) } })

    // mousedown: アンカーとヘッドが両方移動する
    click(view, 10)
    // mousemove: アンカーは固定でヘッドだけ動く
    for (const line of [12, 15, 18, 22]) {
      view.dispatch({
        selection: { anchor: pos(view, 10), head: pos(view, line) },
        userEvent: 'select.pointer',
      })
    }

    expect(stacks(view).backStack).toEqual([pos(view, 2)])
  })

  it('新しいクリックで forwardStack を破棄する', () => {
    const view = createView()
    view.dispatch({ selection: { anchor: pos(view, 2) } })
    click(view, 10)
    navigateBack(view)
    expect(stacks(view).forwardStack.length).toBe(1)

    click(view, 25)
    expect(stacks(view).forwardStack).toEqual([])
  })

  it('MAX_HISTORY を超えて溜め込まない', () => {
    const view = createView(Array.from({ length: 200 }, (_, i) => `line ${i + 1}`).join('\n'))
    for (let line = 1; line <= 120; line++) {
      click(view, line)
    }

    expect(stacks(view).backStack.length).toBe(50)
  })
})

describe('navigateBack / navigateForward', () => {
  it('列位置を含めて元の位置に戻り、前後に往復できる', () => {
    const view = createView()
    view.dispatch({ selection: { anchor: pos(view, 4, 5) } })
    click(view, 20)

    expect(navigateBack(view)).toBe(true)
    expect(view.state.selection.main.head).toBe(pos(view, 4, 5))

    expect(navigateForward(view)).toBe(true)
    expect(headLine(view)).toBe(20)
  })

  it('履歴が空なら false を返して下位のキーバインドに委ねる', () => {
    const view = createView()

    expect(navigateBack(view)).toBe(false)
    expect(navigateForward(view)).toBe(false)
  })

  it('現在位置と同じエントリは消費せず読み飛ばす', () => {
    const view = createView()
    view.dispatch({ selection: { anchor: pos(view, 2) } })
    click(view, 7)
    view.dispatch({ selection: { anchor: pos(view, 15) } })
    click(view, 25)
    // backStack: [line2, line15]
    expect(stacks(view).backStack).toEqual([pos(view, 2), pos(view, 15)])

    // キーボード操作などで既に line15 にいる状態
    view.dispatch({ selection: { anchor: pos(view, 15) } })
    expect(navigateBack(view)).toBe(true)
    expect(headLine(view)).toBe(2)
    expect(stacks(view).backStack).toEqual([])
  })

  it('戻る先が現在位置しかない場合は何もしない', () => {
    const view = createView()
    view.dispatch({ selection: { anchor: pos(view, 2) } })
    click(view, 7)
    view.dispatch({ selection: { anchor: pos(view, 2) } })

    expect(navigateBack(view)).toBe(false)
    expect(headLine(view)).toBe(2)
  })
})

describe('ドキュメント変更への追従', () => {
  it('上部への挿入後も同じテキスト位置を指す', () => {
    const view = createView()
    view.dispatch({ selection: { anchor: pos(view, 5, 3) } })
    click(view, 20)

    view.dispatch({ changes: { from: 0, insert: 'new\nlines\n' } })
    navigateBack(view)

    expect(view.state.doc.lineAt(view.state.selection.main.head).text).toBe('line 5 text')
  })

  it('記録した箇所が削除されたらエントリを捨てる', () => {
    const view = createView()
    view.dispatch({ selection: { anchor: pos(view, 5, 3) } })
    click(view, 20)

    view.dispatch({
      changes: { from: pos(view, 4), to: pos(view, 8), insert: '' },
    })

    expect(stacks(view).backStack).toEqual([])
    expect(navigateBack(view)).toBe(false)
  })

  it('ドキュメント全体の置換で履歴が最終行を指したままにならない', () => {
    const view = createView()
    view.dispatch({ selection: { anchor: pos(view, 5) } })
    click(view, 20)
    view.dispatch({ selection: { anchor: pos(view, 12) } })
    click(view, 28)

    view.dispatch({
      changes: { from: 0, to: view.state.doc.length, insert: 'replaced\ncontent\nhere' },
    })

    expect(stacks(view).backStack).toEqual([])
    expect(navigateBack(view)).toBe(false)
  })

  it('編集を挟んでも forwardStack が追従する', () => {
    const view = createView()
    view.dispatch({ selection: { anchor: pos(view, 6) } })
    click(view, 22)
    navigateBack(view)

    // ナビゲーション直後の編集でも位置がずれない
    view.dispatch({ changes: { from: 0, insert: 'a\nb\nc\n' } })
    navigateForward(view)

    expect(view.state.doc.lineAt(view.state.selection.main.head).text).toBe('line 22 text')
  })
})
