import { markdownHighlighter, markdownLanguage } from '@akiym/mde-markdown'
import {
  defaultKeymap,
  history,
  historyKeymap,
  indentLess,
  indentMore,
  indentWithTab,
} from '@codemirror/commands'
import {
  ensureSyntaxTree,
  foldedRanges,
  indentUnit,
  syntaxHighlighting,
  syntaxTree,
  unfoldEffect,
} from '@codemirror/language'
import { Compartment, EditorSelection, EditorState, type Extension, Prec } from '@codemirror/state'
import { type Command, drawSelection, EditorView, keymap, lineNumbers } from '@codemirror/view'

import {
  checkAndMoveToNextSibling,
  checkboxPickerField,
  toggleCheckbox,
  toggleListAndCheckbox,
} from './checkbox.ts'
import { cursorHistoryField, navigateBack, navigateForward } from './cursorHistory.ts'
import { editorFocusField, editorFocusTracker, setEditorFocusEffect } from './editorFocus.ts'
import { createListCodeFolding, createListFoldGutter } from './foldGutter.ts'
import { foldStateEffects, getFoldState, type FoldState } from './foldState.ts'
import { type EditorHost, editorHost } from './host.ts'
import {
  currentFilePathField,
  hideImageOverlay,
  hideImagePreview,
  setCurrentFilePathEffect,
} from './imagePreview.ts'
import {
  clearListItemBody,
  deleteListItem,
  handleEnterKey,
  handleShiftTab,
  handleTab,
  ignoreSpaceAfterListPrefix,
  listPasteHandler,
  smartBackspace,
  smartLineStart,
  smartSelectLine,
} from './listEditing.ts'
import { foldedListItemKeymap, listFoldHandles } from './listFoldHandles.ts'
import {
  atomicFoldRanges,
  foldBoundaryInputHandler,
  foldCursorFixer,
  listFoldService,
  listFoldingKeymap,
} from './listFolding.ts'
import { moveListItemDown, moveListItemUp } from './listMove.ts'
import {
  blockquotePlugin,
  bulletListPlugin,
  checkboxPlugin,
  codeFenceBackgroundPlugin,
  headingPlugin,
  horizontalRulePlugin,
  inlineMarkPlugin,
  imagePlugin,
  linkPlugin,
  mermaidPlugin,
  mathPlugin,
  tablePlugin,
  urlPlugin,
  whitespacePlugin,
  indentPlugin,
} from './plugins.ts'
import { replacedRanges } from './replacedRange.ts'
import { markdownSearch, showSearchPanel } from './searchPanel.ts'
import { computeEditorStatus, type EditorStatus } from './status.ts'
import { createEditorTheme, type EditorFontSettings } from './theme.ts'

export interface EditorAppearance {
  font: EditorFontSettings
  dark: boolean
}

export interface MarkdownEditorOptions {
  parent: HTMLElement
  doc?: string
  appearance: EditorAppearance
  /** 未指定の項目は既定値（ブラウザでそのまま動く実装）になる */
  host?: Partial<EditorHost>
  /** 相対パスの画像を解決する基準になるファイル。null なら解決しない */
  filePath?: string | null
  onDocChange?: (doc: string) => void
  /** 構築時には呼ばれない。初期値はホストが getStatus() で読む */
  onStatusChange?: (status: EditorStatus) => void
  /** 行番号のガター。既定は true */
  lineNumbers?: boolean
  /** 見出しとリストの折りたたみ(ガター、キーバインド、折りたたみ中のカーソル補正)。既定は true */
  folding?: boolean
  /** 最初の文書に当てる開閉状態 */
  folds?: FoldState
  /** 構築時の folds、setDoc の folds、setFolds による復元では呼ばれない。reset 無しの setDoc は、畳みの状態(行番号など)が変わったときだけ 1 回呼ぶ */
  onFoldChange?: (folds: FoldState) => void
  /** ホスト固有の拡張。組み込みの拡張より後ろに置かれる */
  extensions?: Extension
}

export interface MarkdownEditor {
  readonly view: EditorView
  getDoc(): string
  /**
   * 内容を差し替える。`reset: true` なら履歴や折りたたみも作り直す（別のファイルを開いたとき）。
   * それ以外は 1 つの変更として差し替えるので Undo できる。
   * `folds` は `reset` のときだけ使う。`reset` 無しでは今の畳みを(行番号と文字列で)当て直して保つ
   */
  setDoc(doc: string, options?: { reset?: boolean; folds?: FoldState }): void
  getFolds(): FoldState
  /** 今の畳みをすべて開いてから当て直す */
  setFolds(folds: FoldState): void
  setAppearance(appearance: EditorAppearance): void
  setFilePath(path: string | null): void
  getStatus(): EditorStatus
  focus(): void
  destroy(): void
}

// 既定の simplifySelection は scrollIntoView を伴うので、全選択を Escape で解除すると末尾まで飛ぶ
const simplifySelectionInPlace: Command = ({ state, dispatch }) => {
  const { selection } = state
  if (selection.ranges.length === 1 && selection.main.empty) return false
  const main =
    selection.ranges.length > 1 ? selection.main : EditorSelection.cursor(selection.main.head)
  dispatch(state.update({ selection: EditorSelection.create([main]), userEvent: 'select' }))
  return true
}

const appearanceExtensions = ({ font, dark }: EditorAppearance, folding: boolean): Extension => [
  createEditorTheme(font, dark),
  syntaxHighlighting(markdownHighlighter),
  folding ? [createListFoldGutter(), createListCodeFolding(dark)] : [],
]

function sameFolds(a: FoldState, b: FoldState): boolean {
  return a.length === b.length && a.every((f, i) => f.line === b[i].line && f.text === b[i].text)
}

export function createMarkdownEditor(options: MarkdownEditorOptions): MarkdownEditor {
  const showLineNumbers = options.lineNumbers ?? true
  const folding = options.folding ?? true
  const appearanceCompartment = new Compartment()
  let appearance = options.appearance
  let filePath = options.filePath ?? null
  let destroyed = false
  // 復元の dispatch で onFoldChange を呼ばないための印
  let restoring = false
  let lastFolds: FoldState = []

  const buildExtensions = (): Extension => [
    editorHost.of(options.host ?? {}),
    editorFocusField,
    editorFocusTracker,
    cursorHistoryField,
    showLineNumbers ? lineNumbers() : [],
    markdownLanguage(),
    history(),
    indentUnit.of('  '),
    EditorView.lineWrapping,
    // ネイティブ選択のまま選択を解除すると、同時に装飾へ描き直される行（リンク・インラインコード・
    // 水平線など、選択中は生の Markdown を見せている行）に WKWebView が古いハイライトを残す
    drawSelection(),
    folding
      ? [
          listFoldService,
          atomicFoldRanges,
          foldCursorFixer,
          foldBoundaryInputHandler,
          listFoldHandles,
        ]
      : [],
    listPasteHandler,
    ignoreSpaceAfterListPrefix,
    EditorView.domEventHandlers({
      scroll() {
        hideImagePreview()
      },
    }),
    currentFilePathField,
    urlPlugin,
    checkboxPlugin,
    checkboxPickerField,
    linkPlugin,
    horizontalRulePlugin,
    headingPlugin,
    blockquotePlugin,
    bulletListPlugin,
    inlineMarkPlugin,
    imagePlugin,
    mathPlugin,
    tablePlugin,
    codeFenceBackgroundPlugin,
    whitespacePlugin,
    indentPlugin,
    markdownSearch,
    Prec.highest(
      keymap.of([
        ...(folding ? foldedListItemKeymap : []),
        { key: 'Ctrl-a', run: smartLineStart },
        { key: 'Enter', run: handleEnterKey },
        { key: 'Backspace', run: smartBackspace },
        { key: 'Ctrl-h', run: smartBackspace },
        { key: 'Tab', run: handleTab },
        { key: 'Shift-Tab', run: handleShiftTab },
        { key: 'Mod-f', run: showSearchPanel('find') },
        { key: 'Mod-r', run: showSearchPanel('replace') },
        { key: 'Mod-[', run: navigateBack },
        { key: 'Mod-]', run: navigateForward },
        ...(folding ? listFoldingKeymap : []),
      ]),
    ),
    keymap.of([
      { key: 'Mod-Backspace', run: clearListItemBody },
      { key: 'Mod-Shift-Backspace', run: deleteListItem },
      { key: 'Mod-Shift-a', run: smartSelectLine },
      { key: 'Mod-Shift-u', run: toggleCheckbox },
      { key: 'Mod-Shift-l', run: toggleListAndCheckbox },
      // 修飾キー無しの矢印キーはカーソル移動ではなくリスト操作（アウトライナーとしての仕様）。
      // 非リスト行では上下は何もせず消費し、左右は行をインデントする。editor.test.ts で固定している
      { key: 'ArrowDown', run: moveListItemDown },
      { key: 'ArrowUp', run: moveListItemUp },
      { key: 'ArrowRight', run: indentMore },
      { key: 'ArrowLeft', run: indentLess },
      { key: 'Mod-Enter', run: checkAndMoveToNextSibling },
      { key: 'Escape', run: simplifySelectionInPlace },
      indentWithTab,
      ...defaultKeymap,
      ...historyKeymap,
    ]),
    appearanceCompartment.of(appearanceExtensions(appearance, folding)),
    mermaidPlugin,
    EditorView.updateListener.of((update) => {
      if (destroyed) return
      if (update.docChanged) {
        options.onDocChange?.(update.state.doc.toString())
      }
      // チェックボックスの集計はコードブロックを除くので、パースが進んだときも数え直す
      if (
        update.docChanged ||
        update.selectionSet ||
        syntaxTree(update.state) !== syntaxTree(update.startState)
      ) {
        options.onStatusChange?.(computeEditorStatus(update.state))
      }
      if (
        folding &&
        options.onFoldChange &&
        !restoring &&
        (foldedRanges(update.startState).size > 0 || foldedRanges(update.state).size > 0) &&
        (update.docChanged || foldedRanges(update.startState) !== foldedRanges(update.state))
      ) {
        const next = getFoldState(update.state)
        if (!sameFolds(next, lastFolds)) {
          lastFolds = next
          options.onFoldChange(next)
        }
      }
    }),
    options.extensions ?? [],
  ]

  const createState = (doc: string) => EditorState.create({ doc, extensions: buildExtensions() })

  const view = new EditorView({ state: createState(options.doc ?? ''), parent: options.parent })

  // setState で作り直した状態にも、ホストから渡されたファイルパスを持ち越す。
  // フォーカスの field は true で始まり focusChanged まで直らないので、実際の値に合わせる
  const applyContext = () => {
    view.dispatch({
      effects: [setCurrentFilePathEffect.of(filePath), setEditorFocusEffect.of(view.hasFocus)],
    })
  }
  applyContext()

  // 構文木が育つ前だと foldService が範囲を返せず、畳みを当て直せない
  const applyFolds = (folds: FoldState) => {
    if (!folding || folds.length === 0) return
    ensureSyntaxTree(view.state, view.state.doc.length, 100)
    const effects = foldStateEffects(view.state, folds)
    if (effects.length > 0) view.dispatch({ effects })
  }

  const whileRestoring = (fn: () => void) => {
    restoring = true
    try {
      fn()
    } finally {
      restoring = false
      lastFolds = folding ? getFoldState(view.state) : []
    }
  }

  whileRestoring(() => applyFolds(options.folds ?? []))

  return {
    view,
    getDoc: () => view.state.doc.toString(),
    setDoc(doc, { reset = false, folds } = {}) {
      if (destroyed) return
      if (reset) {
        view.setState(createState(doc))
        applyContext()
        whileRestoring(() => applyFolds(folds ?? []))
        options.onStatusChange?.(computeEditorStatus(view.state))
        return
      }
      if (doc === view.state.doc.toString()) return
      const before = folding ? getFoldState(view.state) : []
      // 全文を差し替えると履歴に畳みが残らず、Undo で畳みが全部消える。差分だけ置き換えれば
      // 範囲外の畳みは通常の位置の写像で変更にも Undo にも耐える
      const changes = replacedRanges(view.state.doc.toString(), doc)
      whileRestoring(() => {
        if (before.length === 0) {
          view.dispatch({ changes })
          return
        }
        // 変更範囲に掛かる畳みは消えるので、同じ transaction で当て直す。位置は変更後の文書のもの
        const next = view.state.update({ changes }).state
        ensureSyntaxTree(next, next.doc.length, 100)
        view.dispatch({ changes, effects: foldStateEffects(next, before) })
      })
      if (folding && !sameFolds(before, lastFolds)) options.onFoldChange?.(lastFolds)
    },
    getFolds: () => (folding ? getFoldState(view.state) : []),
    setFolds(folds) {
      if (destroyed || !folding) return
      whileRestoring(() => {
        const ranges: { from: number; to: number }[] = []
        foldedRanges(view.state).between(0, view.state.doc.length, (from, to) => {
          ranges.push({ from, to })
        })
        if (ranges.length > 0) {
          view.dispatch({ effects: ranges.map((r) => unfoldEffect.of(r)) })
        }
        applyFolds(folds)
      })
    },
    setAppearance(next) {
      if (destroyed) return
      appearance = next
      view.dispatch({
        effects: appearanceCompartment.reconfigure(appearanceExtensions(next, folding)),
      })
    },
    setFilePath(path) {
      if (destroyed) return
      filePath = path
      view.dispatch({ effects: setCurrentFilePathEffect.of(path) })
    },
    getStatus: () => computeEditorStatus(view.state),
    focus: () => view.focus(),
    destroy() {
      destroyed = true
      hideImagePreview()
      hideImageOverlay()
      view.destroy()
    },
  }
}
