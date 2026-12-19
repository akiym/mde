import { markdownLanguage } from '@akiym/mde-markdown'
import { EditorState } from '@codemirror/state'
import { EditorView } from '@codemirror/view'
import { describe, it, expect, afterEach } from 'vitest'

import {
  toggleCheckbox,
  applyCheckboxValue,
  toggleListAndCheckbox,
  checkAndMoveToNextSibling,
  checkboxPickerField,
} from './checkbox.ts'
import { checkboxPlugin } from './plugins.ts'
import {
  createDecorationView,
  destroyDecorationViews,
  pluginDecorations,
  widgetRanges,
} from './test/decorations.ts'

let currentView: EditorView | null = null

function createViewWithCursor(doc: string, line: number, col?: number): EditorView {
  const state = EditorState.create({ doc, extensions: [checkboxPickerField] })
  const l = state.doc.line(line)
  const anchor = col !== undefined ? l.from + col : l.to
  const view = new EditorView({
    state: EditorState.create({
      doc,
      selection: { anchor },
      extensions: [checkboxPickerField],
    }),
  })
  currentView = view
  return view
}

function createViewWithSelection(doc: string, fromLine: number, toLine: number): EditorView {
  const state = EditorState.create({ doc, extensions: [checkboxPickerField] })
  const from = state.doc.line(fromLine).from
  const to = state.doc.line(toLine).to
  const view = new EditorView({
    state: EditorState.create({
      doc,
      selection: { anchor: from, head: to },
      extensions: [checkboxPickerField],
    }),
  })
  currentView = view
  return view
}

function getDocText(view: EditorView): string {
  return view.state.doc.toString()
}

function getCursorLine(view: EditorView): number {
  return view.state.doc.lineAt(view.state.selection.main.head).number
}

afterEach(() => {
  if (currentView) {
    currentView.destroy()
    currentView = null
  }
})

describe('toggleCheckbox', () => {
  it('チェックボックスがある行でピッカーを開く', () => {
    const view = createViewWithCursor('- [ ] task', 1)
    expect(toggleCheckbox(view)).toBe(true)
    expect(view.state.field(checkboxPickerField)).toBe(true)
  })

  it('箇条書き行でもピッカーを開く', () => {
    const view = createViewWithCursor('- item', 1)
    expect(toggleCheckbox(view)).toBe(true)
    expect(view.state.field(checkboxPickerField)).toBe(true)
  })

  it('箇条書きでない行ではfalseを返す', () => {
    const view = createViewWithCursor('plain text', 1)
    expect(toggleCheckbox(view)).toBe(false)
  })
})

describe('applyCheckboxValue', () => {
  it('[ ]を[x]に変更する', () => {
    const view = createViewWithCursor('- [ ] task', 1)
    applyCheckboxValue(view, '[x]')
    expect(getDocText(view)).toBe('- [x] task')
  })

  it('[x]を[-]に変更する', () => {
    const view = createViewWithCursor('- [x] task', 1)
    applyCheckboxValue(view, '[-]')
    expect(getDocText(view)).toBe('- [-] task')
  })

  it('[?]に変更する', () => {
    const view = createViewWithCursor('- [ ] task', 1)
    applyCheckboxValue(view, '[?]')
    expect(getDocText(view)).toBe('- [?] task')
  })

  it('[!]に変更する', () => {
    const view = createViewWithCursor('- [ ] task', 1)
    applyCheckboxValue(view, '[!]')
    expect(getDocText(view)).toBe('- [!] task')
  })

  it('複数行を一括変更する', () => {
    const view = createViewWithSelection('- [ ] a\n- [ ] b\n- [ ] c', 1, 3)
    applyCheckboxValue(view, '[x]')
    expect(getDocText(view)).toBe('- [x] a\n- [x] b\n- [x] c')
  })

  it('インデント付きチェックボックスを変更する', () => {
    const view = createViewWithCursor('  - [ ] nested', 1)
    applyCheckboxValue(view, '[x]')
    expect(getDocText(view)).toBe('  - [x] nested')
  })

  it('箇条書きにチェックボックスを追加する', () => {
    const view = createViewWithCursor('- item', 1)
    applyCheckboxValue(view, '[ ]')
    expect(getDocText(view)).toBe('- [ ] item')
  })

  it('箇条書きに直接[x]を追加する', () => {
    const view = createViewWithCursor('- item', 1)
    applyCheckboxValue(view, '[x]')
    expect(getDocText(view)).toBe('- [x] item')
  })

  it('[X] や [?] [!] も置き換える', () => {
    const view = createViewWithSelection('- [X] a\n- [?] b\n- [!] c', 1, 3)
    applyCheckboxValue(view, '[-]')
    expect(getDocText(view)).toBe('- [-] a\n- [-] b\n- [-] c')
  })

  it('リストでない行と番号付きリストの行は変えない', () => {
    const view = createViewWithSelection('- a\ntext\n1. b', 1, 3)
    applyCheckboxValue(view, '[ ]')
    expect(getDocText(view)).toBe('- [ ] a\ntext\n1. b')
  })

  it('チェックボックスを足すとカーソルを内容と一緒に後ろへずらす', () => {
    const view = createViewWithCursor('- a\n- b', 2)
    applyCheckboxValue(view, '[x]')
    expect(getDocText(view)).toBe('- a\n- [x] b')
    expect(view.state.selection.main.head).toBe(view.state.doc.length)
  })

  it('置き換えだけならカーソルは動かない', () => {
    const view = createViewWithCursor('- [ ] task', 1, 8)
    applyCheckboxValue(view, '[?]')
    expect(view.state.selection.main.head).toBe(8)
  })

  it('ピッカーを閉じる', () => {
    const view = createViewWithCursor('- [ ] task', 1)
    toggleCheckbox(view)
    applyCheckboxValue(view, '[x]')
    expect(view.state.field(checkboxPickerField)).toBe(false)
  })
})

describe('toggleListAndCheckbox', () => {
  it('リストアイテムにチェックボックスを追加する', () => {
    const view = createViewWithCursor('- item', 1)
    toggleListAndCheckbox(view)
    expect(getDocText(view)).toBe('- [ ] item')
  })

  it('チェックボックスを削除する', () => {
    const view = createViewWithCursor('- [ ] item', 1)
    toggleListAndCheckbox(view)
    expect(getDocText(view)).toBe('- item')
  })

  it('チェック済みチェックボックスを削除する', () => {
    const view = createViewWithCursor('- [x] item', 1)
    toggleListAndCheckbox(view)
    expect(getDocText(view)).toBe('- item')
  })

  it('スキップ状態のチェックボックスを削除する', () => {
    const view = createViewWithCursor('- [-] item', 1)
    toggleListAndCheckbox(view)
    expect(getDocText(view)).toBe('- item')
  })

  it('[?] [!] [X] のチェックボックスも削除する', () => {
    const view = createViewWithSelection('- [?] a\n- [!] b\n- [X] c', 1, 3)
    toggleListAndCheckbox(view)
    expect(getDocText(view)).toBe('- a\n- b\n- c')
  })

  it('内容の無いチェックボックスは記法だけ消す', () => {
    const view = createViewWithCursor('- [ ]', 1)
    toggleListAndCheckbox(view)
    expect(getDocText(view)).toBe('- ')
  })

  it('混在した選択は最初のリスト行に合わせて揃える', () => {
    const add = createViewWithSelection('text\n- a\n- [x] b', 1, 3)
    toggleListAndCheckbox(add)
    expect(getDocText(add)).toBe('text\n- [ ] a\n- [x] b')
    add.destroy()

    const remove = createViewWithSelection('- [x] a\n- b', 1, 2)
    toggleListAndCheckbox(remove)
    expect(getDocText(remove)).toBe('- a\n- b')
  })

  it('複数行に一括でチェックボックスを追加する', () => {
    const view = createViewWithSelection('- a\n- b\n- c', 1, 3)
    toggleListAndCheckbox(view)
    expect(getDocText(view)).toBe('- [ ] a\n- [ ] b\n- [ ] c')
  })

  it('複数行から一括でチェックボックスを削除する', () => {
    const view = createViewWithSelection('- [x] a\n- [ ] b', 1, 2)
    toggleListAndCheckbox(view)
    expect(getDocText(view)).toBe('- a\n- b')
  })

  it('リストでない行ではfalseを返す', () => {
    const view = createViewWithCursor('normal text', 1)
    expect(toggleListAndCheckbox(view)).toBe(false)
  })
})

describe('checkAndMoveToNextSibling', () => {
  it('チェックボックスをトグルして次の兄弟に移動する', () => {
    const view = createViewWithCursor('- [ ] a\n- [ ] b', 1)
    checkAndMoveToNextSibling(view)
    expect(getDocText(view)).toBe('- [x] a\n- [ ] b')
    expect(getCursorLine(view)).toBe(2)
  })

  it('チェック済みを未チェックにトグルする', () => {
    const view = createViewWithCursor('- [x] a\n- [ ] b', 1)
    checkAndMoveToNextSibling(view)
    expect(getDocText(view)).toBe('- [ ] a\n- [ ] b')
  })

  it('大文字の[X]も未チェックにトグルする', () => {
    const view = createViewWithCursor('- [X] a\n- [ ] b', 1)
    checkAndMoveToNextSibling(view)
    expect(getDocText(view)).toBe('- [ ] a\n- [ ] b')
    expect(getCursorLine(view)).toBe(2)
  })

  it('チェックボックスの無いリスト行で親も無ければ改行する', () => {
    const view = createViewWithCursor('- a', 1)
    checkAndMoveToNextSibling(view)
    expect(getDocText(view)).toBe('- a\n')
  })

  it('次の兄弟がない場合は次の行に移動する', () => {
    const view = createViewWithCursor('- [ ] a', 1)
    checkAndMoveToNextSibling(view)
    expect(getDocText(view)).toBe('- [x] a\n')
  })

  it('子要素をスキップして次の兄弟に移動する', () => {
    const view = createViewWithCursor('- [ ] a\n  - child\n- [ ] b', 1)
    checkAndMoveToNextSibling(view)
    expect(getDocText(view)).toBe('- [x] a\n  - child\n- [ ] b')
    expect(getCursorLine(view)).toBe(3)
  })

  it('子要素の行からは親のチェックボックスをトグルして次の位置に移動する', () => {
    const view = createViewWithCursor('- [ ] parent\n  - child', 2)
    checkAndMoveToNextSibling(view)
    expect(getDocText(view)).toBe('- [x] parent\n  - child\n')
    expect(getCursorLine(view)).toBe(3)
  })

  it('[-]のチェックボックスはトグルせず改行する', () => {
    const view = createViewWithCursor('- [-] skipped\n- [ ] b', 1)
    checkAndMoveToNextSibling(view)
    expect(getDocText(view)).toBe('- [-] skipped\n\n- [ ] b')
  })

  it('[?]のチェックボックスはトグルせず改行する', () => {
    const view = createViewWithCursor('- [?] todo\n- [ ] b', 1)
    checkAndMoveToNextSibling(view)
    expect(getDocText(view)).toBe('- [?] todo\n\n- [ ] b')
  })

  it('[!]のチェックボックスはトグルせず改行する', () => {
    const view = createViewWithCursor('- [!] warning\n- [ ] b', 1)
    checkAndMoveToNextSibling(view)
    expect(getDocText(view)).toBe('- [!] warning\n\n- [ ] b')
  })

  it('子要素の行から親が[-]の場合は上位の親を探す（見つからなければ改行）', () => {
    const view = createViewWithCursor('- [-] parent\n  - child', 2)
    checkAndMoveToNextSibling(view)
    expect(getDocText(view)).toBe('- [-] parent\n  - child\n')
  })

  it('子要素の行から親が[?]の場合は上位のトグル可能な親をトグルする', () => {
    const view = createViewWithCursor('- [ ] grandparent\n  - [?] parent\n    - child', 3)
    checkAndMoveToNextSibling(view)
    expect(getDocText(view)).toBe('- [x] grandparent\n  - [?] parent\n    - child\n')
    expect(getCursorLine(view)).toBe(4)
  })

  it('子要素の行から親が[!]の場合は上位のトグル可能な親をトグルする', () => {
    const view = createViewWithCursor('- [ ] grandparent\n  - [!] parent\n    - child', 3)
    checkAndMoveToNextSibling(view)
    expect(getDocText(view)).toBe('- [x] grandparent\n  - [!] parent\n    - child\n')
    expect(getCursorLine(view)).toBe(4)
  })

  it('[?]のチェックボックス行から上位の親をトグルする', () => {
    const view = createViewWithCursor('- [ ] parent\n  - [?] todo', 2)
    checkAndMoveToNextSibling(view)
    expect(getDocText(view)).toBe('- [x] parent\n  - [?] todo\n')
    expect(getCursorLine(view)).toBe(3)
  })

  it('複数の非トグル可能な親をスキップしてトグル可能な親を見つける', () => {
    const view = createViewWithCursor('- [ ] root\n  - [?] mid\n    - [!] inner\n      - child', 4)
    checkAndMoveToNextSibling(view)
    expect(getDocText(view)).toBe('- [x] root\n  - [?] mid\n    - [!] inner\n      - child\n')
    expect(getCursorLine(view)).toBe(5)
  })
})

describe('checkboxPlugin', () => {
  const widgetsFor = (doc: string, options: Parameters<typeof createDecorationView>[2] = {}) => {
    const view = createDecorationView(doc, [markdownLanguage(), checkboxPlugin], options)
    return widgetRanges(pluginDecorations(view, checkboxPlugin)).map(([from]) => from)
  }

  afterEach(() => {
    destroyDecorationViews()
  })

  it('フォーカスがある場合はカーソル行のチェックボックスを描画しない', () => {
    expect(widgetsFor('- [ ] a\n- [ ] b', { cursorLine: 1, focus: true })).toEqual([10])
  })

  it('フォーカスがない場合はカーソル行でも描画する', () => {
    expect(widgetsFor('- [ ] a\n- [ ] b', { cursorLine: 1 })).toEqual([2, 10])
  })

  it('フォーカスを失ったらカーソル行も描画し直す', () => {
    const view = createDecorationView('- [ ] a\n- [ ] b', [markdownLanguage(), checkboxPlugin], {
      cursorLine: 1,
      focus: true,
    })
    expect(widgetRanges(pluginDecorations(view, checkboxPlugin))).toHaveLength(1)

    view.contentDOM.blur()
    view.dispatch({})

    expect(widgetRanges(pluginDecorations(view, checkboxPlugin))).toHaveLength(2)
  })

  it('クリックで未完了 → 完了 → スキップ → 未完了と巡る', () => {
    const view = createDecorationView('- [ ] a', [markdownLanguage(), checkboxPlugin])
    const click = () =>
      view.dom
        .querySelector('input.cm-markdown-checkbox')!
        .dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }))

    click()
    expect(getDocText(view)).toBe('- [x] a')
    click()
    expect(getDocText(view)).toBe('- [-] a')
    expect(
      view.dom.querySelector<HTMLInputElement>('input.cm-markdown-checkbox')!.indeterminate,
    ).toBe(true)
    click()
    expect(getDocText(view)).toBe('- [ ] a')
  })

  it('todo と warning はアイコンで、クリックしても変わらない', () => {
    const view = createDecorationView('- [?] a\n- [!] b', [markdownLanguage(), checkboxPlugin])
    expect(view.dom.querySelector('input')).toBeNull()
    for (const icon of view.dom.querySelectorAll('.cm-markdown-checkbox-icon')) {
      icon.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }))
    }
    expect(getDocText(view)).toBe('- [?] a\n- [!] b')
  })
})

describe('checkboxPickerField', () => {
  const openPicker = (doc: string, line = 1) => {
    const view = createDecorationView(doc, [checkboxPickerField], {
      cursorLine: line,
      cursorCol: doc.split('\n')[line - 1]!.length,
      focus: true,
    })
    toggleCheckbox(view)
    return view
  }
  const items = (view: EditorView) =>
    [...view.dom.querySelectorAll('.cm-checkbox-picker-item')].map((el) => el.textContent)
  const selected = (view: EditorView) =>
    view.dom.querySelector('.cm-checkbox-picker-item-selected')?.textContent
  const press = (view: EditorView, key: string, init: KeyboardEventInit = {}) =>
    view.contentDOM.dispatchEvent(
      new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init }),
    )

  afterEach(() => {
    destroyDecorationViews()
  })

  it('5 つの状態を並べ、今の状態を選んだ状態で開く', () => {
    const view = openPicker('- [!] a')
    expect(items(view)).toEqual([
      '[ ] unchecked',
      '[x] checked',
      '[-] skipped',
      '[?] todo',
      '[!] warning',
    ])
    expect(selected(view)).toBe('[!] warning')
  })

  it('大文字の [X] は checked を選ぶ。チェックボックスの無い行は先頭を選ぶ', () => {
    expect(selected(openPicker('- [X] a'))).toBe('[x] checked')
    expect(selected(openPicker('- a'))).toBe('[ ] unchecked')
  })

  it('ショートカットのキーか状態の文字で決める', () => {
    const view = openPicker('- [ ] a')
    press(view, 't')
    expect(getDocText(view)).toBe('- [?] a')
    expect(view.state.field(checkboxPickerField)).toBe(false)

    toggleCheckbox(view)
    press(view, '!')
    expect(getDocText(view)).toBe('- [!] a')
  })

  it('↓ / Ctrl+N と ↑ / Ctrl+P で選び、Enter で決める。端では反対側へ回る', () => {
    const view = openPicker('- [ ] a')
    press(view, 'ArrowUp')
    expect(selected(view)).toBe('[!] warning')
    press(view, 'n', { ctrlKey: true })
    press(view, 'ArrowDown')
    expect(selected(view)).toBe('[x] checked')
    press(view, 'p', { ctrlKey: true })
    press(view, 'ArrowDown')
    press(view, 'Enter')
    expect(getDocText(view)).toBe('- [x] a')
  })

  it('Escape では文書を変えずに閉じる', () => {
    const view = openPicker('- [ ] a')
    press(view, 'Escape')
    expect(getDocText(view)).toBe('- [ ] a')
    expect(view.state.field(checkboxPickerField)).toBe(false)
    expect(view.dom.querySelector('.cm-checkbox-picker')).toBeNull()
  })

  it('もう一度 toggleCheckbox を呼ぶか、カーソルが動くと閉じる', () => {
    const view = openPicker('- [ ] a\n- [ ] b')
    toggleCheckbox(view)
    expect(view.state.field(checkboxPickerField)).toBe(false)

    toggleCheckbox(view)
    view.dispatch({ selection: { anchor: view.state.doc.length } })
    expect(view.state.field(checkboxPickerField)).toBe(false)
  })
})

describe('コードブロックの中ではチェックボックスを操作しない', () => {
  const fenced = (lines: string) => `\`\`\`\n${lines}\n\`\`\``

  function createMarkdownView(doc: string, anchor: number, head = anchor): EditorView {
    const view = new EditorView({
      state: EditorState.create({
        doc,
        selection: { anchor, head },
        extensions: [markdownLanguage(), checkboxPickerField],
      }),
    })
    currentView = view
    return view
  }

  it('toggleCheckbox はピッカーを開かない', () => {
    const view = createMarkdownView(fenced('- [ ] a'), 6)
    expect(toggleCheckbox(view)).toBe(false)
    expect(view.state.field(checkboxPickerField)).toBe(false)
  })

  it('applyCheckboxValue は選択範囲のうちコードブロックの外の行だけを変える', () => {
    const doc = `- [ ] out\n${fenced('- [ ] in\n- item')}`
    const view = createMarkdownView(doc, 0, doc.length)
    applyCheckboxValue(view, '[x]')
    expect(getDocText(view)).toBe(`- [x] out\n${fenced('- [ ] in\n- item')}`)
  })

  it('toggleListAndCheckbox はコードブロックの中の行を変えない', () => {
    const inside = createMarkdownView(fenced('- a'), 5)
    expect(toggleListAndCheckbox(inside)).toBe(false)
    expect(getDocText(inside)).toBe(fenced('- a'))
    inside.destroy()

    const doc = `${fenced('- [x] in')}\n- out`
    const mixed = createMarkdownView(doc, 0, doc.length)
    expect(toggleListAndCheckbox(mixed)).toBe(true)
    expect(getDocText(mixed)).toBe(`${fenced('- [x] in')}\n- [ ] out`)
  })

  it('checkAndMoveToNextSibling はコードブロックの中では何もしない', () => {
    const view = createMarkdownView(fenced('- [ ] a\n- [ ] b'), 6)
    expect(checkAndMoveToNextSibling(view)).toBe(false)
    expect(getDocText(view)).toBe(fenced('- [ ] a\n- [ ] b'))
  })

  it('checkAndMoveToNextSibling はコードブロックの中のチェックボックスを親として選ばない', () => {
    const doc = `${fenced('- [ ] in')}\n  - child`
    const view = createMarkdownView(doc, doc.length)
    checkAndMoveToNextSibling(view)
    expect(getDocText(view)).toBe(`${doc}\n`)
  })
})

describe('] の直後に空白が無ければチェックボックスとして扱わない', () => {
  it('checkAndMoveToNextSibling はトグルしない', () => {
    const view = createViewWithCursor('- [ ]a', 1)
    checkAndMoveToNextSibling(view)
    expect(getDocText(view)).toBe('- [ ]a\n')
  })

  it('toggleListAndCheckbox はチェックボックスを外さずに付ける', () => {
    const view = createViewWithCursor('- [ ]a', 1)
    toggleListAndCheckbox(view)
    expect(getDocText(view)).toBe('- [ ] [ ]a')
  })
})
