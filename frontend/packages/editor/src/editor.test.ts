import { redo, undo } from '@codemirror/commands'
import { foldEffect, foldedRanges, unfoldEffect } from '@codemirror/language'
import { EditorView, runScopeHandlers } from '@codemirror/view'
import { describe, it, expect, vi, afterEach } from 'vitest'

import { createMarkdownEditor, type MarkdownEditor } from './editor.ts'
import { editorFocusField } from './editorFocus.ts'
import { calculateFoldRange } from './foldRange.ts'
import { editorHost } from './host.ts'
import { currentFilePathField, hideImagePreview } from './imagePreview.ts'

const font = { fontFamily: '"Menlo"', fontSize: 14, lineHeight: 1.3 }
const editors: MarkdownEditor[] = []

function create(options: Partial<Parameters<typeof createMarkdownEditor>[0]> = {}): MarkdownEditor {
  const parent = document.createElement('div')
  document.body.appendChild(parent)
  const editor = createMarkdownEditor({
    parent,
    appearance: { font, dark: false },
    ...options,
  })
  editors.push(editor)
  return editor
}

afterEach(() => {
  hideImagePreview()
  for (const editor of editors) {
    editor.view.dom.parentElement?.remove()
    editor.destroy()
  }
  editors.length = 0
})

describe('createMarkdownEditor', () => {
  it('parent の中に CodeMirror を生成し、初期文書を持つ', () => {
    const editor = create({ doc: '# hi' })

    expect(editor.view).toBeInstanceOf(EditorView)
    expect(editor.view.dom.parentElement?.querySelector('.cm-editor')).toBe(editor.view.dom)
    expect(editor.getDoc()).toBe('# hi')
  })

  it('選択範囲は CodeMirror が描く（ネイティブ選択は使わない）', () => {
    // WKWebView ではネイティブ選択のハイライトが、解除と同時に DOM が差し替わる行で残る
    const editor = create({ doc: 'a' })

    expect(editor.view.dom.querySelector('.cm-selectionLayer')).not.toBeNull()
    expect(editor.view.dom.querySelector('.cm-cursorLayer')).not.toBeNull()
  })

  it('Escape は選択を解除するがスクロールはしない', () => {
    // 既定の simplifySelection は scrollIntoView 付きなので、全選択の解除で末尾まで飛んでいた
    const scrolled: boolean[] = []
    const editor = create({
      doc: 'a\nb\nc',
      extensions: EditorView.updateListener.of((update) => {
        for (const tr of update.transactions) scrolled.push(tr.scrollIntoView)
      }),
    })
    editor.view.dispatch({ selection: { anchor: 0, head: 5 } })

    expect(
      runScopeHandlers(editor.view, new KeyboardEvent('keydown', { key: 'Escape' }), 'editor'),
    ).toBe(true)
    expect(editor.view.state.selection.main.empty).toBe(true)
    expect(editor.view.state.selection.main.head).toBe(5)
    expect(scrolled).not.toContain(true)
  })

  it('filePath を初期状態に反映する', () => {
    const editor = create({ filePath: '/notes/a.md' })

    expect(editor.view.state.field(currentFilePathField)).toBe('/notes/a.md')
  })

  it('画像プレビューの配色は setAppearance 後のテーマに追従する', () => {
    const editor = create({ doc: '![a](img.png)\n\ntext' })
    const hover = () => {
      editor.view.dom
        .querySelector('.cm-markdown-image')
        ?.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true }))
      return document.querySelector('.cm-markdown-image-preview')
    }

    expect(hover()).not.toHaveClass('cm-dark')
    hideImagePreview()

    editor.setAppearance({ font, dark: true })

    expect(hover()).toHaveClass('cm-dark')
  })

  it('外部の画像にはローカル画像のプレビューを出さない（スキームが大文字でも）', () => {
    const editor = create({ doc: '![a](HTTPS://x.test/a.png)\n\ntext' })

    editor.view.dom
      .querySelector('.cm-markdown-image')
      ?.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true }))

    expect(document.querySelector('.cm-markdown-image-preview')).toBeNull()
  })

  it('編集すると onDocChange と onStatusChange が呼ばれる', () => {
    const onDocChange = vi.fn()
    const onStatusChange = vi.fn()
    const editor = create({ onDocChange, onStatusChange })

    editor.view.dispatch({ changes: { from: 0, insert: 'typed' } })

    expect(onDocChange).toHaveBeenCalledWith('typed')
    expect(onStatusChange).toHaveBeenCalledWith(expect.objectContaining({ totalBytes: 5 }))
  })

  it('getStatus は現在の状態を返す', () => {
    const editor = create({ doc: 'a\nb' })

    expect(editor.getStatus().totalLines).toBe(2)
  })

  it('reset なしの setDoc は Undo で戻せる', () => {
    const editor = create({ doc: 'before' })

    editor.setDoc('after')
    expect(editor.getDoc()).toBe('after')

    undo(editor.view)
    expect(editor.getDoc()).toBe('before')
  })

  it('reset ありの setDoc は履歴を捨てる', () => {
    const editor = create({ doc: 'before' })

    editor.setDoc('after', { reset: true })
    undo(editor.view)

    expect(editor.getDoc()).toBe('after')
  })

  it('reset しても filePath と外観を保つ', () => {
    const editor = create({ doc: 'x', filePath: '/a.md' })
    editor.setAppearance({ font, dark: true })

    editor.setDoc('y', { reset: true })

    expect(editor.view.state.facet(EditorView.darkTheme)).toBe(true)
    expect(editor.view.state.field(currentFilePathField)).toBe('/a.md')
  })

  it('フォーカスされていない間は editorFocusField が false になる', () => {
    const editor = create({ doc: '| a |\n|---|\n| 1 |' })

    expect(editor.view.hasFocus).toBe(false)
    expect(editor.view.state.field(editorFocusField)).toBe(false)
  })

  it('フォーカス中に reset しても editorFocusField は true のまま', () => {
    const editor = create({ doc: 'x' })
    editor.view.contentDOM.focus()
    editor.view.dispatch({})
    expect(editor.view.state.field(editorFocusField)).toBe(true)

    editor.setDoc('y', { reset: true })

    expect(editor.view.state.field(editorFocusField)).toBe(true)
  })

  it('reset ありの setDoc でも onStatusChange が呼ばれる', () => {
    const onStatusChange = vi.fn()
    const editor = create({ onStatusChange })

    editor.setDoc('one\ntwo', { reset: true })

    expect(onStatusChange).toHaveBeenLastCalledWith(expect.objectContaining({ totalLines: 2 }))
  })

  it('setAppearance でダークモードを切り替える', () => {
    const editor = create()
    expect(editor.view.state.facet(EditorView.darkTheme)).toBe(false)

    editor.setAppearance({ font, dark: true })

    expect(editor.view.state.facet(EditorView.darkTheme)).toBe(true)
  })

  it('setFilePath を反映する', () => {
    const editor = create()

    editor.setFilePath('/b.md')

    expect(editor.view.state.field(currentFilePathField)).toBe('/b.md')
  })

  it('host を facet 経由でプラグインに渡す', () => {
    const openUrl = vi.fn()
    const editor = create({ host: { openUrl } })

    editor.view.state.facet(editorHost).openUrl('https://x')

    expect(openUrl).toHaveBeenCalledWith('https://x')
  })

  it('折りたたんだリストの先頭に置いたカーソルは直前の文字側に寄せる', () => {
    const editor = create({ doc: '- a\n  - b' })
    editor.view.dispatch({ effects: foldEffect.of(calculateFoldRange(editor.view.state, 1)!) })

    editor.view.dispatch({ selection: { anchor: 3 } })

    expect(editor.view.state.selection.main.assoc).toBe(-1)
  })

  it('追加の extensions を受け付ける', () => {
    const listener = vi.fn()
    const editor = create({ extensions: EditorView.updateListener.of(listener) })

    editor.view.dispatch({ changes: { from: 0, insert: 'a' } })

    expect(listener).toHaveBeenCalled()
  })

  it('destroy すると DOM が消える', () => {
    const parent = document.createElement('div')
    document.body.appendChild(parent)
    const editor = createMarkdownEditor({ parent, appearance: { font, dark: false } })

    editor.destroy()

    expect(parent.querySelector('.cm-editor')).toBeNull()
    parent.remove()
  })

  it('destroy 後は setDoc でコールバックを呼ばない', () => {
    const onDocChange = vi.fn()
    const onStatusChange = vi.fn()
    const editor = create({ onDocChange, onStatusChange })

    editor.destroy()
    editor.setDoc('x', { reset: true })
    editor.setDoc('y')

    expect(onStatusChange).not.toHaveBeenCalled()
    expect(onDocChange).not.toHaveBeenCalled()
  })
})

// 修飾キー無しの矢印キーはカーソル移動ではなくリスト操作に充てている（2026-02-11 の意図的な変更）。
// 非リスト行で何も起きないのもその一部で、バグではない。設定パネルのヘルプもこの前提で書かれている
describe('修飾キー無しの矢印キーはリスト操作（仕様）', () => {
  const press = (editor: MarkdownEditor, key: string) =>
    runScopeHandlers(editor.view, new KeyboardEvent('keydown', { key }), 'editor')
  const doc = (editor: MarkdownEditor) => editor.view.state.doc.toString()
  const head = (editor: MarkdownEditor) => editor.view.state.selection.main.head
  const createAt = (text: string, pos: number) => {
    const editor = create({ doc: text })
    editor.view.dispatch({ selection: { anchor: pos } })
    return editor
  }

  it('ArrowUp / ArrowDown はリスト項目を入れ替える', () => {
    const editor = createAt('- a\n- b', 4)
    expect(press(editor, 'ArrowUp')).toBe(true)
    expect(doc(editor)).toBe('- b\n- a')
    expect(press(editor, 'ArrowDown')).toBe(true)
    expect(doc(editor)).toBe('- a\n- b')
  })

  it('ArrowRight / ArrowLeft はリスト項目をインデント / アウトデントする', () => {
    const editor = createAt('- a\n- b', 4)
    expect(press(editor, 'ArrowRight')).toBe(true)
    expect(doc(editor)).toBe('- a\n  - b')
    expect(press(editor, 'ArrowLeft')).toBe(true)
    expect(doc(editor)).toBe('- a\n- b')
  })

  it('通常の行では ArrowUp / ArrowDown を消費し、カーソルは動かない', () => {
    const editor = createAt('first\nsecond', 8)
    expect(press(editor, 'ArrowUp')).toBe(true)
    expect(head(editor)).toBe(8)
    expect(press(editor, 'ArrowDown')).toBe(true)
    expect(head(editor)).toBe(8)
    expect(doc(editor)).toBe('first\nsecond')
  })

  it('通常の行でも ArrowRight / ArrowLeft は行をインデント / アウトデントする', () => {
    const editor = createAt('abc', 3)
    expect(press(editor, 'ArrowRight')).toBe(true)
    expect(doc(editor)).toBe('  abc')
    expect(press(editor, 'ArrowLeft')).toBe(true)
    expect(doc(editor)).toBe('abc')
  })
})

describe('折りたたんだ行の表示', () => {
  const foldFirstLine = (doc: string) => {
    // カーソルが行にあると記号を隠す装飾が外れるので、折りたたむ行の外に置く
    const editor = create({ doc })
    editor.view.dispatch({
      selection: { anchor: doc.length },
      effects: foldEffect.of(calculateFoldRange(editor.view.state, 1)!),
    })
    return editor.view.contentDOM.querySelector('.cm-line')!
  }

  // 記号を隠す装飾も行頭から始まる replace なので、そちらが先に並ぶとプレースホルダが描かれない
  it('見出しを折りたたむとプレースホルダが出る', () => {
    const line = foldFirstLine('# 見出し\n\n本文\n\n# 次\n')
    expect(line.querySelector('.cm-fold-placeholder')).not.toBeNull()
  })

  it.each([
    ['リスト', '- 親\n  - 子\n\n後ろ\n'],
    ['チェックボックス', '- [ ] 親\n  - [ ] 子\n\n後ろ\n'],
    ['引用の中のリスト', '> - 親\n>   - 子\n\n後ろ\n'],
  ])('%s を折りたたむと親の行は残り、記号に畳んだ印が付く', (_name, doc) => {
    const line = foldFirstLine(doc)
    expect(line.querySelector('.cm-fold-placeholder')).toBeNull()
    expect(line.textContent).toContain('親')
    expect(line.classList.contains('cm-list-folded')).toBe(true)
    expect(line.querySelector('.cm-bullet-marker')).not.toBeNull()
    expect(editors[0].view.contentDOM.textContent).not.toContain('子')
  })
})

describe('リストの記号で開閉する', () => {
  const DOC = '- a\n  - b\n    - c\n- d'
  const HANDLE = '.cm-list-handle, .cm-list-parent .cm-bullet-marker'
  const lineOf = (editor: MarkdownEditor, n: number) =>
    editor.view.contentDOM.querySelectorAll<HTMLElement>('.cm-line')[n - 1]
  const mousedown = (target: Element, init: MouseEventInit = {}) => {
    const event = new MouseEvent('mousedown', { bubbles: true, cancelable: true, ...init })
    target.dispatchEvent(event)
    return event
  }
  const foldedLines = (editor: MarkdownEditor) => editor.getFolds().map((f) => f.line)
  const press = (editor: MarkdownEditor, key: string, init: KeyboardEventInit = {}) =>
    runScopeHandlers(editor.view, new KeyboardEvent('keydown', { key, ...init }), 'editor')
  const foldAt = (text: string, line: number) => {
    const editor = create({ doc: text })
    const range = calculateFoldRange(editor.view.state, line)!
    editor.view.dispatch({ effects: foldEffect.of(range), selection: { anchor: range.from } })
    return editor
  }

  it('子を持つ項目の記号だけが取っ手になる', () => {
    const editor = create({ doc: DOC })

    expect(editor.view.contentDOM.querySelectorAll(HANDLE)).toHaveLength(2)
    expect(lineOf(editor, 3).querySelector(HANDLE)).toBeNull()
    expect(lineOf(editor, 4).querySelector(HANDLE)).toBeNull()
  })

  it('記号を押すと畳み、もう一度押すと開く', () => {
    const editor = create({ doc: DOC })

    const event = mousedown(lineOf(editor, 1).querySelector('.cm-bullet-marker')!)
    expect(event.defaultPrevented).toBe(true)
    expect(foldedLines(editor)).toEqual([1])
    expect(editor.getDoc()).toBe(DOC)

    mousedown(lineOf(editor, 1).querySelector('.cm-bullet-marker')!)
    expect(foldedLines(editor)).toEqual([])
  })

  it('カーソルのある行の生の記号でも開閉できる', () => {
    const editor = create({ doc: DOC })
    editor.view.contentDOM.focus()
    editor.view.dispatch({ selection: { anchor: 3 } })

    const handle = lineOf(editor, 1).querySelector('.cm-list-handle')!
    expect(handle.querySelector('.cm-bullet-marker')).toBeNull()
    expect(handle.textContent).toBe('-')

    mousedown(handle)
    expect(foldedLines(editor)).toEqual([1])
    expect(editor.view.state.selection.main.head).toBe(3)
  })

  it('子の無い項目の記号を押しても何も起きない', () => {
    const editor = create({ doc: DOC })

    const event = mousedown(lineOf(editor, 4).querySelector('.cm-bullet-marker')!)

    expect(event.defaultPrevented).toBe(false)
    expect(foldedLines(editor)).toEqual([])
  })

  it('番号付きリストの番号でも開閉できる', () => {
    const editor = create({ doc: '1. a\n   - b\n2. c' })

    mousedown(lineOf(editor, 1).querySelector('.cm-bullet-ordered')!)

    expect(foldedLines(editor)).toEqual([1])
  })

  it('Option を押しながら押すと子孫ごと畳み、もう一度で子孫ごと開く', () => {
    const editor = create({ doc: DOC })

    mousedown(lineOf(editor, 1).querySelector('.cm-bullet-marker')!, { altKey: true })
    expect(foldedLines(editor)).toEqual([1, 2])

    mousedown(lineOf(editor, 1).querySelector('.cm-bullet-marker')!, { altKey: true })
    expect(foldedLines(editor)).toEqual([])
  })

  it('隠れる子の中にあったカーソルは親の行末へ移す', () => {
    const editor = create({ doc: DOC })
    editor.view.dispatch({ selection: { anchor: 8 } })

    mousedown(lineOf(editor, 1).querySelector(HANDLE)!)

    expect(editor.view.state.selection.main.head).toBe(3)
  })

  it('folding: false では取っ手にならない', () => {
    const editor = create({ doc: DOC, folding: false })

    expect(editor.view.contentDOM.querySelector(HANDLE)).toBeNull()
    mousedown(lineOf(editor, 1).querySelector('.cm-bullet-marker')!)
    expect(foldedLines(editor)).toEqual([])
  })

  it('畳んだ親の行を書き換えても畳んだまま', () => {
    const editor = foldAt(DOC, 1)

    editor.view.dispatch({ changes: { from: 3, insert: 'x' } })

    expect(editor.getFolds()).toEqual([{ line: 1, text: '- ax' }])
    expect(editor.view.contentDOM.querySelectorAll('.cm-line')).toHaveLength(2)
  })

  it('畳んだ項目の行末で Enter すると、隠れた子の後ろに次の項目を作る', () => {
    const editor = foldAt(DOC, 1)

    expect(press(editor, 'Enter')).toBe(true)

    expect(editor.getDoc()).toBe('- a\n  - b\n    - c\n- \n- d')
    expect(editor.view.state.selection.main.head).toBe('- a\n  - b\n    - c\n- '.length)
    expect(foldedLines(editor)).toEqual([1])
  })

  it('入れ子・チェックボックス・番号付きでも同じ形の項目を作る', () => {
    const nested = foldAt('- a\n  - [x] b\n    - c\n  - d', 2)
    press(nested, 'Enter')
    expect(nested.getDoc()).toBe('- a\n  - [x] b\n    - c\n  - [ ] \n  - d')

    const ordered = foldAt('1. a\n   - b\n2. c', 1)
    press(ordered, 'Enter')
    expect(ordered.getDoc()).toBe('1. a\n   - b\n2. \n2. c')
  })

  it.each([
    ['Delete', {}],
    ['d', { ctrlKey: true }],
    ['k', { ctrlKey: true }],
  ])('畳んだ項目の行末で %s は子を消さずに開く', (key, init) => {
    const editor = foldAt(DOC, 1)

    expect(press(editor, key, init)).toBe(true)

    expect(editor.getDoc()).toBe(DOC)
    expect(foldedLines(editor)).toEqual([])
  })

  it('畳んだ項目の次の行頭で Backspace は行をつなげずに開く', () => {
    const editor = foldAt(DOC, 1)
    editor.view.dispatch({ selection: { anchor: DOC.length - 3 } })

    expect(press(editor, 'Backspace')).toBe(true)

    expect(editor.getDoc()).toBe(DOC)
    expect(foldedLines(editor)).toEqual([])
  })
})

describe('lineNumbers / folding オプション', () => {
  const foldedCount = (editor: MarkdownEditor) => {
    let n = 0
    foldedRanges(editor.view.state).between(0, editor.view.state.doc.length, () => {
      n++
    })
    return n
  }
  // jsdom は Mac ではないので Mod は Ctrl
  const pressFold = (editor: MarkdownEditor) =>
    runScopeHandlers(
      editor.view,
      new KeyboardEvent('keydown', { key: '-', ctrlKey: true }),
      'editor',
    )

  it('既定では行番号と折りたたみのガターが出て、Mod-- で折りたためる', () => {
    const editor = create({ doc: '- a\n  - b' })

    expect(editor.view.dom.querySelector('.cm-lineNumbers')).not.toBeNull()
    expect(editor.view.dom.querySelector('.cm-foldGutter')).not.toBeNull()
    expect(pressFold(editor)).toBe(true)
    expect(foldedCount(editor)).toBe(1)
  })

  it('lineNumbers: false なら行番号のガターだけ無い', () => {
    const editor = create({ doc: '- a\n  - b', lineNumbers: false })

    expect(editor.view.dom.querySelector('.cm-lineNumbers')).toBeNull()
    expect(editor.view.dom.querySelector('.cm-foldGutter')).not.toBeNull()
  })

  it('folding: false なら折りたたみのガターもキーバインドも無い', () => {
    const editor = create({ doc: '- a\n  - b', folding: false })

    expect(editor.view.dom.querySelector('.cm-foldGutter')).toBeNull()
    expect(pressFold(editor)).toBe(false)
    expect(foldedCount(editor)).toBe(0)
  })

  it('両方 false ならガター自体が無く、setAppearance 後も無いまま', () => {
    const editor = create({ doc: '- a\n  - b', lineNumbers: false, folding: false })

    expect(editor.view.dom.querySelector('.cm-gutters')).toBeNull()
    editor.setAppearance({ font, dark: true })
    expect(editor.view.dom.querySelector('.cm-gutters')).toBeNull()
  })
})

describe('開閉状態の出し入れ', () => {
  const DOC = ['# A', '- a1', '  - a2', '    - a3', '# B', '- b1', '  - b2'].join('\n')
  const A1 = [{ line: 2, text: '- a1' }]
  const B = [{ line: 5, text: '# B' }]

  it('folds で最初から畳まれている', () => {
    const onFoldChange = vi.fn()
    const editor = create({ doc: DOC, folds: A1, onFoldChange })

    expect(editor.getFolds()).toEqual(A1)
    expect(onFoldChange).not.toHaveBeenCalled()
  })

  it('setDoc(reset, folds) で畳んだ状態で開く', () => {
    const onFoldChange = vi.fn()
    const editor = create({ doc: 'x', onFoldChange })

    editor.setDoc(DOC, { reset: true, folds: B })

    expect(editor.getFolds()).toEqual(B)
    expect(onFoldChange).not.toHaveBeenCalled()
  })

  it('reset 無しでは folds を無視する', () => {
    const editor = create({ doc: DOC })

    editor.setDoc(DOC + '\n', { folds: B })

    expect(editor.getFolds()).toEqual([])
  })

  it('setFolds が既存の畳みを置き換える', () => {
    const onFoldChange = vi.fn()
    const editor = create({ doc: DOC, folds: A1, onFoldChange })

    editor.setFolds(B)

    expect(editor.getFolds()).toEqual(B)
    expect(onFoldChange).not.toHaveBeenCalled()
  })

  it('setFolds([]) ですべて開く', () => {
    const editor = create({ doc: DOC, folds: A1 })

    editor.setFolds([])

    expect(editor.getFolds()).toEqual([])
  })

  it('reset 無しの setDoc の後に Undo / Redo しても畳みが残る', () => {
    const onFoldChange = vi.fn()
    const editor = create({ doc: DOC, folds: A1, onFoldChange })

    editor.setDoc(DOC.replace('b2', 'b9'))
    expect(editor.getFolds()).toEqual(A1)

    undo(editor.view)
    expect(editor.getDoc()).toBe(DOC)
    expect(editor.getFolds()).toEqual(A1)

    redo(editor.view)
    expect(editor.getDoc()).toBe(DOC.replace('b2', 'b9'))
    expect(editor.getFolds()).toEqual(A1)
    expect(onFoldChange).not.toHaveBeenCalledWith([])
  })

  it.each([
    ['先頭の変更', 'abc\ndef', 'xbc\ndef'],
    ['末尾の変更', 'abc\ndef', 'abc\ndex'],
    ['挿入だけ', 'abc', 'abXc'],
    ['削除だけ', 'abXc', 'abc'],
    ['接頭辞と接尾辞が重なる (縮む)', 'aa', 'a'],
    ['接頭辞と接尾辞が重なる (伸びる)', 'a', 'aa'],
    ['繰り返しの縮小', 'abab', 'ab'],
    ['全面の差し替え', 'abc', 'xyz'],
    ['空から', '', 'abc'],
    ['空へ', 'abc', ''],
  ])('reset 無しの setDoc で文書がそのまま置き換わる: %s', (_name, from, to) => {
    const editor = create({ doc: from })

    editor.setDoc(to)

    expect(editor.getDoc()).toBe(to)
  })

  it('reset をまたいでも lastFolds が正しく、同じ畳みでまた通知される', () => {
    const onFoldChange = vi.fn()
    const editor = create({ doc: DOC, onFoldChange })
    const fold2 = () =>
      editor.view.dispatch({ effects: foldEffect.of(calculateFoldRange(editor.view.state, 2)!) })

    fold2()
    expect(onFoldChange).toHaveBeenLastCalledWith(A1)
    editor.setDoc('other', { reset: true })
    editor.setDoc(DOC, { reset: true })
    onFoldChange.mockClear()

    fold2()

    expect(onFoldChange).toHaveBeenCalledTimes(1)
    expect(onFoldChange).toHaveBeenLastCalledWith(A1)
  })

  it('開閉で onFoldChange が呼ばれる', () => {
    const onFoldChange = vi.fn()
    const editor = create({ doc: DOC, onFoldChange })

    editor.view.dispatch({ effects: foldEffect.of(calculateFoldRange(editor.view.state, 2)!) })
    expect(onFoldChange).toHaveBeenCalledTimes(1)
    expect(onFoldChange).toHaveBeenLastCalledWith(A1)

    const range = calculateFoldRange(editor.view.state, 2)!
    editor.view.dispatch({ effects: unfoldEffect.of(range) })
    expect(onFoldChange).toHaveBeenCalledTimes(2)
    expect(onFoldChange).toHaveBeenLastCalledWith([])
  })

  it('畳みより上に行を足すと行番号がずれて呼ばれる', () => {
    const onFoldChange = vi.fn()
    const editor = create({ doc: DOC, folds: A1, onFoldChange })

    editor.view.dispatch({ changes: { from: 0, insert: 'x\n' } })

    expect(onFoldChange).toHaveBeenCalledTimes(1)
    expect(onFoldChange).toHaveBeenCalledWith([{ line: 3, text: '- a1' }])
  })

  it('畳んだ行の文字列を書き換えると呼ばれる', () => {
    const onFoldChange = vi.fn()
    const editor = create({ doc: DOC, folds: A1, onFoldChange })
    const at = editor.view.state.doc.line(2).from + 3

    editor.view.dispatch({ changes: { from: at, to: at + 1, insert: '9' } })

    expect(onFoldChange).toHaveBeenCalledTimes(1)
    expect(onFoldChange).toHaveBeenCalledWith([{ line: 2, text: '- a9' }])
  })

  it('畳みが無い間の編集では呼ばれない', () => {
    const onFoldChange = vi.fn()
    const editor = create({ doc: DOC, onFoldChange })

    editor.view.dispatch({ changes: { from: 0, insert: 'x' } })

    expect(onFoldChange).not.toHaveBeenCalled()
  })

  it('開閉状態が変わらない編集では呼ばれない', () => {
    const onFoldChange = vi.fn()
    const editor = create({ doc: DOC, folds: A1, onFoldChange })

    editor.view.dispatch({ changes: { from: editor.view.state.doc.length, insert: 'x' } })

    expect(onFoldChange).not.toHaveBeenCalled()
  })

  it('reset 無しの setDoc で畳みが残る', () => {
    const onFoldChange = vi.fn()
    const editor = create({ doc: DOC, folds: A1, onFoldChange })

    editor.setDoc(DOC.replace('b2', 'b9'))

    expect(editor.getFolds()).toEqual(A1)
    expect(onFoldChange).not.toHaveBeenCalled()
  })

  it('reset 無しの setDoc で畳みが変わったら 1 回だけ呼ばれる', () => {
    const onFoldChange = vi.fn()
    const editor = create({ doc: DOC, folds: A1, onFoldChange })

    editor.setDoc('intro\n\n' + DOC)

    expect(onFoldChange).toHaveBeenCalledTimes(1)
    expect(onFoldChange).toHaveBeenCalledWith([{ line: 4, text: '- a1' }])
  })

  it('folding: false では何もしない', () => {
    const editor = create({ doc: DOC, folding: false, folds: A1 })

    expect(editor.getFolds()).toEqual([])
    expect(() => editor.setFolds(A1)).not.toThrow()
    expect(editor.getFolds()).toEqual([])
  })

  it('破棄した後は何もしない', () => {
    const editor = create({ doc: DOC })
    editor.destroy()

    expect(() => editor.setFolds(A1)).not.toThrow()
  })
})
