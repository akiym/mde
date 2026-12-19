import {
  closeSearchPanel,
  findNext,
  findPrevious,
  getSearchQuery,
  openSearchPanel,
  searchPanelOpen,
  replaceAll,
  replaceNext,
  search,
  SearchQuery,
  setSearchQuery,
} from '@codemirror/search'
import { type Extension, StateEffect, StateField } from '@codemirror/state'
import { type Command, EditorView, type Panel, type ViewUpdate } from '@codemirror/view'

export type SearchPanelMode = 'find' | 'replace'

export const setSearchPanelModeEffect = StateEffect.define<SearchPanelMode>()

export const searchPanelModeField = StateField.define<SearchPanelMode>({
  create() {
    return 'find'
  },
  update(value, tr) {
    for (const effect of tr.effects) {
      if (effect.is(setSearchPanelModeEffect)) {
        return effect.value
      }
    }
    return value
  },
})

interface RememberedQuery {
  search: string
  replace: string
}

// パネルを閉じるとクエリは空に戻すが、次に開いたときに前回の入力を出したい。
// モジュール変数ではなくビュー単位で持ち、同じページの別エディタと混ざらないようにする
const rememberedQueries = new WeakMap<EditorView, RememberedQuery>()

interface MatchCount {
  current: number
  total: number
}

function computeMatchCount(view: EditorView): MatchCount | null {
  const query = getSearchQuery(view.state)
  if (!query.valid || !query.search) return null

  const cursor = query.getCursor(view.state.doc)
  let total = 0
  while (!cursor.next().done) total++
  if (total === 0) return null

  const currentPos = view.state.selection.main.from
  const beforeCursor = query.getCursor(view.state.doc, 0, currentPos)
  let current = 0
  while (!beforeCursor.next().done) current++

  return { current: Math.min(current + 1, total), total }
}

function button(label: string, title: string, className: string): HTMLButtonElement {
  const el = document.createElement('button')
  el.type = 'button'
  el.textContent = label
  if (title) el.title = title
  el.className = className
  return el
}

function textInput(placeholder: string): HTMLInputElement {
  const el = document.createElement('input')
  el.type = 'text'
  el.placeholder = placeholder
  el.className = 'cm-search-panel-input'
  return el
}

class SearchPanelView {
  readonly dom: HTMLDivElement
  private readonly panel: HTMLDivElement
  private readonly findRow: HTMLDivElement
  private readonly replaceRow: HTMLDivElement
  private readonly findInput: HTMLInputElement
  private readonly replaceInput: HTMLInputElement
  private readonly caseButton: HTMLButtonElement
  private readonly wordButton: HTMLButtonElement
  private readonly regexButton: HTMLButtonElement
  private readonly countLabel: HTMLSpanElement
  private readonly replaceButton: HTMLButtonElement
  private readonly replaceAllButton: HTMLButtonElement
  private caseSensitive = false
  private wholeWord = false
  private useRegex = false
  private destroyed = false

  constructor(private readonly view: EditorView) {
    const remembered = rememberedQueries.get(view) ?? { search: '', replace: '' }

    this.dom = document.createElement('div')
    this.dom.className = 'cm-custom-search-panel-container'
    this.panel = document.createElement('div')
    this.panel.className = 'cm-search-panel'
    this.panel.addEventListener('keydown', (e) => this.handlePanelKeyDown(e))
    this.dom.appendChild(this.panel)

    this.findRow = document.createElement('div')
    this.findRow.className = 'cm-search-panel-row'
    const findGroup = document.createElement('div')
    findGroup.className = 'cm-search-panel-group'
    this.findInput = textInput('Find')
    this.findInput.value = remembered.search
    this.findInput.addEventListener('input', () => {
      this.remember()
      this.applyQuery()
    })
    this.findInput.addEventListener('keydown', (e) => {
      this.handleInputKeyDown(e)
      if (e.key === 'Tab' && e.shiftKey) {
        e.preventDefault()
        this.lastElement().focus()
      }
    })
    this.caseButton = button('Aa', 'Match Case', 'cm-search-panel-button cm-search-panel-toggle')
    this.caseButton.addEventListener('click', () => {
      this.caseSensitive = !this.caseSensitive
      this.applyQuery()
    })
    this.wordButton = button(
      '|ab|',
      'Match Whole Word',
      'cm-search-panel-button cm-search-panel-toggle',
    )
    this.wordButton.addEventListener('click', () => {
      this.wholeWord = !this.wholeWord
      this.applyQuery()
    })
    this.regexButton = button(
      '.*',
      'Use Regular Expression',
      'cm-search-panel-button cm-search-panel-toggle',
    )
    this.regexButton.addEventListener('click', () => {
      this.useRegex = !this.useRegex
      this.applyQuery()
    })
    this.regexButton.addEventListener('keydown', (e) => {
      if (this.mode === 'find') this.handleLastElementTab(e)
    })
    findGroup.append(this.findInput, this.caseButton, this.wordButton, this.regexButton)

    this.countLabel = document.createElement('span')
    this.countLabel.className = 'cm-search-panel-count'
    const prevButton = button('↑', 'Previous Match (Shift+Enter)', 'cm-search-panel-button')
    prevButton.tabIndex = -1
    prevButton.addEventListener('click', () => this.findPrevious())
    const nextButton = button('↓', 'Next Match (Enter)', 'cm-search-panel-button')
    nextButton.tabIndex = -1
    nextButton.addEventListener('click', () => this.findNext())
    const closeButton = button('✕', 'Close (Escape)', 'cm-search-panel-button')
    closeButton.tabIndex = -1
    closeButton.addEventListener('click', () => this.close())
    this.findRow.append(findGroup, this.countLabel, prevButton, nextButton, closeButton)

    this.replaceRow = document.createElement('div')
    this.replaceRow.className = 'cm-search-panel-row'
    const replaceGroup = document.createElement('div')
    replaceGroup.className = 'cm-search-panel-group'
    this.replaceInput = textInput('Replace')
    this.replaceInput.value = remembered.replace
    this.replaceInput.tabIndex = 2
    this.replaceInput.setAttribute('data-replace-only', '')
    this.replaceInput.addEventListener('input', () => {
      this.remember()
      this.applyQuery()
    })
    this.replaceInput.addEventListener('keydown', (e) => this.handleInputKeyDown(e))
    replaceGroup.append(this.replaceInput)
    const replaceButtons = document.createElement('div')
    replaceButtons.className = 'cm-search-panel-group cm-search-panel-actions'
    this.replaceButton = button('Replace', '', 'cm-search-panel-button cm-search-panel-replace')
    this.replaceButton.tabIndex = 6
    this.replaceButton.setAttribute('data-replace-only', '')
    this.replaceButton.addEventListener('click', () => this.replace())
    this.replaceAllButton = button(
      'Replace All',
      '',
      'cm-search-panel-button cm-search-panel-replace',
    )
    this.replaceAllButton.tabIndex = 7
    this.replaceAllButton.setAttribute('data-replace-only', '')
    this.replaceAllButton.addEventListener('click', () => this.replaceAll())
    this.replaceAllButton.addEventListener('keydown', (e) => this.handleLastElementTab(e))
    replaceButtons.append(this.replaceButton, this.replaceAllButton)
    this.replaceRow.append(replaceGroup, replaceButtons)

    this.panel.append(this.findRow)

    this.render()

    // パネルは view の更新中に生成されるので、ここで dispatch すると
    // 「update の最中に update は呼べない」と例外になる。前回の検索語の
    // ハイライト復元は次のタスクまで遅らせる
    if (remembered.search) {
      setTimeout(() => {
        if (!this.destroyed) {
          this.applyQuery()
        }
      }, 0)
    }
  }

  destroy() {
    this.destroyed = true
  }

  private get mode(): SearchPanelMode {
    return this.view.state.field(searchPanelModeField)
  }

  private lastElement(): HTMLElement {
    return this.mode === 'find' ? this.regexButton : this.replaceAllButton
  }

  private remember() {
    rememberedQueries.set(this.view, {
      search: this.findInput.value,
      replace: this.replaceInput.value,
    })
  }

  private applyQuery() {
    const query = this.findInput.value
      ? new SearchQuery({
          search: this.findInput.value,
          replace: this.replaceInput.value,
          caseSensitive: this.caseSensitive,
          wholeWord: this.wholeWord,
          regexp: this.useRegex,
        })
      : new SearchQuery({ search: '' })
    this.view.dispatch({ effects: setSearchQuery.of(query) })
  }

  render() {
    const replaceMode = this.mode === 'replace'
    // 隠すだけでなく DOM から外し、find モードでは置換欄がフォーカス移動や要素検索の対象にならないようにする。
    // コンストラクタ内ではパネルがまだ document に無いので isConnected ではなく親で判定する
    const attached = this.replaceRow.parentNode === this.panel
    if (replaceMode && !attached) {
      this.panel.append(this.replaceRow)
    } else if (!replaceMode && attached) {
      this.replaceRow.remove()
    }
    this.findInput.tabIndex = 1
    this.caseButton.tabIndex = replaceMode ? 3 : 2
    this.wordButton.tabIndex = replaceMode ? 4 : 3
    this.regexButton.tabIndex = replaceMode ? 5 : 4
    this.caseButton.classList.toggle('cm-search-panel-button-active', this.caseSensitive)
    this.wordButton.classList.toggle('cm-search-panel-button-active', this.wholeWord)
    this.regexButton.classList.toggle('cm-search-panel-button-active', this.useRegex)

    const count = this.findInput.value ? computeMatchCount(this.view) : null
    this.countLabel.textContent = count ? `${count.current}/${count.total}` : ''
    const noMatch = !count || count.total === 0
    this.replaceButton.disabled = noMatch
    this.replaceAllButton.disabled = noMatch
  }

  update(update: ViewUpdate) {
    const modeChanged = update.transactions.some((tr) =>
      tr.effects.some((e) => e.is(setSearchPanelModeEffect)),
    )
    const queryChanged = getSearchQuery(update.state) !== getSearchQuery(update.startState)
    if (modeChanged || queryChanged || update.docChanged || update.selectionSet) {
      this.render()
    }
  }

  focusSearchInput() {
    this.findInput.focus()
    this.findInput.select()
  }

  private findNext() {
    if (this.findInput.value) findNext(this.view)
  }

  private findPrevious() {
    if (this.findInput.value) findPrevious(this.view)
  }

  private replace() {
    if (this.findInput.value && this.mode === 'replace') replaceNext(this.view)
  }

  private replaceAll() {
    if (this.findInput.value && this.mode === 'replace') replaceAll(this.view)
  }

  private close() {
    this.view.dispatch({ effects: setSearchQuery.of(new SearchQuery({ search: '' })) })
    closeSearchPanel(this.view)
    this.view.focus()
  }

  private handleInputKeyDown(e: KeyboardEvent) {
    if (e.key === 'Escape') {
      e.preventDefault()
      this.close()
    } else if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      this.findNext()
    } else if (e.key === 'Enter' && e.shiftKey) {
      e.preventDefault()
      this.findPrevious()
    }
  }

  private handleLastElementTab(e: KeyboardEvent) {
    if (e.key === 'Tab' && !e.shiftKey) {
      e.preventDefault()
      this.findInput.focus()
    }
  }

  private handlePanelKeyDown(e: KeyboardEvent) {
    if (!(e.metaKey || e.ctrlKey)) return
    if (e.key === 'f') {
      e.preventDefault()
      if (this.mode === 'find') return
      const active = document.activeElement
      const focusSearch =
        active === this.replaceInput ||
        (active instanceof HTMLElement && active.hasAttribute('data-replace-only'))
      this.view.dispatch({ effects: setSearchPanelModeEffect.of('find') })
      if (focusSearch) this.findInput.focus()
    } else if (e.key === 'r') {
      e.preventDefault()
      if (this.mode !== 'replace') {
        this.view.dispatch({ effects: setSearchPanelModeEffect.of('replace') })
      }
    }
  }
}

export function createSearchPanel(view: EditorView): Panel {
  const panel = new SearchPanelView(view)
  return {
    dom: panel.dom,
    top: true,
    mount() {
      panel.focusSearchInput()
    },
    update(update) {
      panel.update(update)
    },
    destroy() {
      panel.destroy()
    },
  }
}

/** モード切り替え付きの検索。`search()` の代わりにこれを入れる */
export const markdownSearch: Extension = [
  searchPanelModeField,
  search({ createPanel: createSearchPanel }),
]

export function showSearchPanel(mode: SearchPanelMode): Command {
  return (view) => {
    const alreadyOpen = searchPanelOpen(view.state)
    view.dispatch({ effects: setSearchPanelModeEffect.of(mode) })
    if (!alreadyOpen) {
      openSearchPanel(view)
    }
    // 開いたばかりでも開いていた場合でも、入力欄に戻って全選択する
    setTimeout(() => {
      const input = view.dom.querySelector<HTMLInputElement>(
        '.cm-custom-search-panel-container input[type="text"]',
      )
      input?.focus()
      input?.select()
    }, 0)
    return true
  }
}
