import { getSearchQuery } from '@codemirror/search'
import { EditorState } from '@codemirror/state'
import { EditorView } from '@codemirror/view'
import {
  fireEvent,
  getByPlaceholderText,
  getByText,
  getByTitle,
  queryByPlaceholderText,
} from '@testing-library/dom'
import { describe, it, expect, afterEach } from 'vitest'

import {
  markdownSearch,
  searchPanelModeField,
  setSearchPanelModeEffect,
  showSearchPanel,
} from './searchPanel.ts'

const views: EditorView[] = []

function createView(doc = 'Hello World Hello'): EditorView {
  const parent = document.createElement('div')
  document.body.appendChild(parent)
  const view = new EditorView({
    state: EditorState.create({ doc, extensions: [markdownSearch] }),
    parent,
  })
  views.push(view)
  return view
}

function openPanel(view: EditorView, mode: 'find' | 'replace' = 'find'): HTMLElement {
  showSearchPanel(mode)(view)
  return view.dom.querySelector('.cm-custom-search-panel-container') as HTMLElement
}

function typeInto(input: HTMLElement, value: string) {
  fireEvent.input(input, { target: { value } })
}

afterEach(() => {
  for (const view of views) {
    view.dom.parentElement?.remove()
    view.destroy()
  }
  views.length = 0
})

describe('searchPanelModeField', () => {
  it('初期モードはfind', () => {
    const state = EditorState.create({ extensions: [searchPanelModeField] })

    expect(state.field(searchPanelModeField)).toBe('find')
  })

  it('effectでモードを切り替える', () => {
    const state = EditorState.create({ extensions: [searchPanelModeField] })

    const replace = state.update({ effects: setSearchPanelModeEffect.of('replace') }).state
    expect(replace.field(searchPanelModeField)).toBe('replace')

    const find = replace.update({ effects: setSearchPanelModeEffect.of('find') }).state
    expect(find.field(searchPanelModeField)).toBe('find')
  })

  it('effectのない変更ではモードを保持する', () => {
    const state = EditorState.create({ doc: 'a', extensions: [searchPanelModeField] }).update({
      effects: setSearchPanelModeEffect.of('replace'),
    }).state

    const next = state.update({ changes: { from: 0, insert: 'b' } }).state

    expect(next.field(searchPanelModeField)).toBe('replace')
  })
})

describe('showSearchPanel', () => {
  it('指定したモードをフィールドに反映する', () => {
    const view = createView()

    showSearchPanel('replace')(view)

    expect(view.state.field(searchPanelModeField)).toBe('replace')
  })

  it('trueを返してキーマップのコマンドとして成立する', () => {
    expect(showSearchPanel('find')(createView())).toBe(true)
  })

  it('パネルが閉じている場合は開く', () => {
    const view = createView()
    expect(view.dom.querySelector('.cm-panels-top')).toBeNull()

    showSearchPanel('find')(view)

    expect(view.dom.querySelector('.cm-panels-top')).not.toBeNull()
  })

  it('すでに開いている場合もモードだけ切り替えて開いたままにする', () => {
    const view = createView()
    openPanel(view, 'find')

    showSearchPanel('replace')(view)

    expect(view.state.field(searchPanelModeField)).toBe('replace')
    expect(view.dom.querySelector('.cm-panels-top')).not.toBeNull()
  })
})

describe('検索パネル', () => {
  it('findモードで検索入力欄だけが表示される', () => {
    const panel = openPanel(createView(), 'find')

    expect(getByPlaceholderText(panel, 'Find')).toBeInTheDocument()
    expect(queryByPlaceholderText(panel, 'Replace')).not.toBeInTheDocument()
  })

  it('replaceモードで置換入力欄とReplace/Replace Allボタンが表示される', () => {
    const panel = openPanel(createView(), 'replace')

    expect(getByPlaceholderText(panel, 'Replace')).toBeInTheDocument()
    expect(getByText(panel, 'Replace')).toBeInTheDocument()
    expect(getByText(panel, 'Replace All')).toBeInTheDocument()
  })

  it('開いた後にモードを切り替えると表示が追従する', () => {
    const view = createView()
    const panel = openPanel(view, 'find')

    showSearchPanel('replace')(view)

    expect(getByPlaceholderText(panel, 'Replace')).toBeInTheDocument()
  })

  it('検索テキストを入力すると検索クエリに反映される', () => {
    const view = createView()
    const panel = openPanel(view)

    typeInto(getByPlaceholderText(panel, 'Find'), 'Hello')

    expect(getSearchQuery(view.state).search).toBe('Hello')
    expect(getByText(panel, /\/2$/)).toBeInTheDocument()
  })

  it('一致がなければマッチ数を表示しない', () => {
    const view = createView()
    const panel = openPanel(view)

    typeInto(getByPlaceholderText(panel, 'Find'), 'zzz')

    expect(panel.querySelector('.cm-search-panel-count')?.textContent).toBe('')
  })

  it('Match Case / Whole Word / Regex のボタンはクリックでトグルし検索クエリに反映される', () => {
    const view = createView()
    const panel = openPanel(view)
    typeInto(getByPlaceholderText(panel, 'Find'), 'hello')

    fireEvent.click(getByTitle(panel, 'Match Case'))
    fireEvent.click(getByTitle(panel, 'Match Whole Word'))
    fireEvent.click(getByTitle(panel, 'Use Regular Expression'))

    expect(getByTitle(panel, 'Match Case')).toHaveClass('cm-search-panel-button-active')
    expect(getByTitle(panel, 'Match Whole Word')).toHaveClass('cm-search-panel-button-active')
    expect(getByTitle(panel, 'Use Regular Expression')).toHaveClass('cm-search-panel-button-active')
    const query = getSearchQuery(view.state)
    expect(query.caseSensitive).toBe(true)
    expect(query.wholeWord).toBe(true)
    expect(query.regexp).toBe(true)
  })

  it('閉じるボタンでパネルが閉じ、検索クエリが空になる', () => {
    const view = createView()
    const panel = openPanel(view)
    typeInto(getByPlaceholderText(panel, 'Find'), 'Hello')

    fireEvent.click(getByTitle(panel, 'Close (Escape)'))

    expect(view.dom.querySelector('.cm-panels-top')).toBeNull()
    expect(getSearchQuery(view.state).search).toBe('')
  })

  it('Escapeキーでパネルが閉じる', () => {
    const view = createView()
    const panel = openPanel(view)

    fireEvent.keyDown(getByPlaceholderText(panel, 'Find'), { key: 'Escape' })

    expect(view.dom.querySelector('.cm-panels-top')).toBeNull()
  })

  it('Enterで次の一致を選択する', () => {
    const view = createView('foo bar foo')
    const panel = openPanel(view)
    typeInto(getByPlaceholderText(panel, 'Find'), 'foo')

    fireEvent.keyDown(getByPlaceholderText(panel, 'Find'), { key: 'Enter' })

    expect(view.state.selection.main.from).toBe(0)
    expect(view.state.selection.main.to).toBe(3)
  })

  it('replaceモードで一致がなければReplace/Replace Allが無効になる', () => {
    const panel = openPanel(createView(), 'replace')

    expect(getByText(panel, 'Replace')).toBeDisabled()
    expect(getByText(panel, 'Replace All')).toBeDisabled()
  })

  it('Replace Allですべての一致を置き換える', () => {
    const view = createView('foo bar foo')
    const panel = openPanel(view, 'replace')
    typeInto(getByPlaceholderText(panel, 'Find'), 'foo')
    typeInto(getByPlaceholderText(panel, 'Replace'), 'baz')

    fireEvent.click(getByText(panel, 'Replace All'))

    expect(view.state.doc.toString()).toBe('baz bar baz')
  })

  it('閉じて開き直しても検索語と置換語を覚えている', () => {
    const view = createView()
    const panel = openPanel(view, 'replace')
    typeInto(getByPlaceholderText(panel, 'Find'), 'Hello')
    typeInto(getByPlaceholderText(panel, 'Replace'), 'Bye')
    fireEvent.click(getByTitle(panel, 'Close (Escape)'))

    const reopened = openPanel(view, 'replace')

    expect(getByPlaceholderText(reopened, 'Find')).toHaveValue('Hello')
    expect(getByPlaceholderText(reopened, 'Replace')).toHaveValue('Bye')
  })

  it('ビューごとに検索語を記憶する', () => {
    const a = createView()
    const b = createView()
    typeInto(getByPlaceholderText(openPanel(a), 'Find'), 'from-a')

    const panelB = openPanel(b)

    expect(getByPlaceholderText(panelB, 'Find')).toHaveValue('')
  })

  it('findモードでは.*ボタンからのTabで検索入力欄に戻る', () => {
    const panel = openPanel(createView(), 'find')

    const notPrevented = fireEvent.keyDown(getByTitle(panel, 'Use Regular Expression'), {
      key: 'Tab',
    })

    expect(notPrevented).toBe(false)
    expect(document.activeElement).toBe(getByPlaceholderText(panel, 'Find'))
  })

  it('replaceモードでは.*ボタンからのTabを奪わずReplaceボタンへ進ませる', () => {
    const panel = openPanel(createView(), 'replace')
    const regexButton = getByTitle(panel, 'Use Regular Expression')
    regexButton.focus()

    const notPrevented = fireEvent.keyDown(regexButton, { key: 'Tab' })

    expect(notPrevented).toBe(true)
    expect(document.activeElement).not.toBe(getByPlaceholderText(panel, 'Find'))
  })

  it('パネル内のCmd+Rでreplaceモードに切り替わる', () => {
    const view = createView()
    const panel = openPanel(view, 'find')

    fireEvent.keyDown(getByPlaceholderText(panel, 'Find'), { key: 'r', metaKey: true })

    expect(view.state.field(searchPanelModeField)).toBe('replace')
  })
})
