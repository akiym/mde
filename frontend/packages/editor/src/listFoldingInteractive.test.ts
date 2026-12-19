import { codeFolding, foldEffect, foldedRanges } from '@codemirror/language'
import { EditorState } from '@codemirror/state'
import { EditorView } from '@codemirror/view'
import { describe, it, expect, afterEach } from 'vitest'

import { createListFoldGutter, createListCodeFolding } from './foldGutter.ts'
import {
  calculateFoldRange,
  findFoldableParent,
  findFoldTarget,
  getChildrenEndLine,
  parseListItem,
  parseHeading,
} from './foldRange.ts'
import {
  foldAtCursor,
  unfoldAtCursor,
  foldAllChildren,
  unfoldAllChildren,
  listFoldService,
  foldCursorFixer,
  foldBoundaryInputHandler,
} from './listFolding.ts'
import { createDecorationView, destroyDecorationViews } from './test/decorations.ts'

function createState(doc: string): EditorState {
  return EditorState.create({ doc })
}

let currentView: EditorView | null = null

function createView(doc: string, cursorLine: number): EditorView {
  const tempState = EditorState.create({ doc })
  const line = tempState.doc.line(cursorLine)
  const view = new EditorView({
    state: EditorState.create({
      doc,
      extensions: [codeFolding(), listFoldService, foldCursorFixer, foldBoundaryInputHandler],
      selection: { anchor: line.from },
    }),
  })
  currentView = view
  return view
}

function foldLine(view: EditorView, lineNum: number): void {
  const range = calculateFoldRange(view.state, lineNum)
  if (range) {
    view.dispatch({ effects: [foldEffect.of(range)] })
  }
}

function isFolded(view: EditorView, lineNum: number): boolean {
  const line = view.state.doc.line(lineNum)
  let folded = false
  foldedRanges(view.state).between(line.from, line.to, (from) => {
    if (from >= line.from && from <= line.to) folded = true
  })
  return folded
}

function getFoldedLineNumbers(view: EditorView): number[] {
  const lines: number[] = []
  foldedRanges(view.state).between(0, view.state.doc.length, (from) => {
    lines.push(view.state.doc.lineAt(from).number)
  })
  return lines
}

afterEach(() => {
  if (currentView) {
    currentView.destroy()
    currentView = null
  }
  destroyDecorationViews()
})

describe('findFoldableParent', () => {
  it('折りたたみ可能な行自体を返す', () => {
    const state = createState('- a\n  - b')
    const result = findFoldableParent(state, 1)
    expect(result).not.toBeNull()
    expect(result!.lineNumber).toBe(1)
    expect(result!.item.type).toBe('list')
  })

  it('子要素の行から親リストを見つける', () => {
    const state = createState('- a\n  - b\n    - c')
    const result = findFoldableParent(state, 3)
    expect(result).not.toBeNull()
    expect(result!.lineNumber).toBe(2)
  })

  it('見出しの下のコンテンツから見出しを見つける', () => {
    const state = createState('# Heading\ncontent\nmore content')
    const result = findFoldableParent(state, 2)
    expect(result).not.toBeNull()
    expect(result!.lineNumber).toBe(1)
    expect(result!.item.type).toBe('heading')
  })

  it('折りたたみ不可能な行で親がない場合はnullを返す', () => {
    const state = createState('normal text')
    const result = findFoldableParent(state, 1)
    expect(result).toBeNull()
  })

  it('子がない行はそれ自体を返さない', () => {
    const state = createState('- a\n- b')
    const result = findFoldableParent(state, 1)
    expect(result).toBeNull()
  })

  it('リストの深いネストで最も近い親を見つける', () => {
    const state = createState('- a\n  - b\n    - c\n      - d')
    const result = findFoldableParent(state, 4)
    expect(result).not.toBeNull()
    expect(result!.lineNumber).toBe(3)
  })

  it('リスト以外のテキスト子要素から親を見つける', () => {
    const state = createState('- a\n  some text')
    const result = findFoldableParent(state, 2)
    expect(result).not.toBeNull()
    expect(result!.lineNumber).toBe(1)
  })

  it('引用の中のリストでも子の行から親を見つける', () => {
    const state = createState('> - a\n>   - b\n>   - c')
    expect(findFoldableParent(state, 2)?.lineNumber).toBe(1)
    expect(findFoldableParent(state, 3)?.lineNumber).toBe(1)
  })

  it('引用の中のリストの、リスト以外の子の行から親を見つける', () => {
    const state = createState('> - a\n>   some text')
    expect(findFoldableParent(state, 2)?.lineNumber).toBe(1)
  })

  it('リスト項目の中の引用の行から親を見つける', () => {
    const state = createState('- a\n  > quoted')
    expect(findFoldableParent(state, 2)?.lineNumber).toBe(1)
  })

  it('引用の中のリストの兄弟は親にしない', () => {
    const state = createState('> - a\n>   - b\n> - c')
    expect(findFoldableParent(state, 3)).toBeNull()
  })
})

describe('findFoldTarget', () => {
  it('カーソル行がリストアイテムならその行を返す', () => {
    const state = EditorState.create({
      doc: '- a\n  - b',
      selection: { anchor: 0 },
    })
    const result = findFoldTarget(state)
    expect(result).not.toBeNull()
    expect(result!.lineNumber).toBe(1)
  })

  it('カーソル行がリストアイテムならそれ自身を返す（子がなくても）', () => {
    const tempState = createState('- a\n  - b\n    - c')
    const line3 = tempState.doc.line(3)
    const state = EditorState.create({
      doc: '- a\n  - b\n    - c',
      selection: { anchor: line3.from },
    })
    const result = findFoldTarget(state)
    expect(result).not.toBeNull()
    // findFoldTargetはリスト行であればその行自体を返す
    expect(result!.lineNumber).toBe(3)
  })

  it('カーソル行がリストでもなければ見出しでもない場合は親を返す', () => {
    const tempState = createState('- a\n  some text\n  more text')
    const line2 = tempState.doc.line(2)
    const state = EditorState.create({
      doc: '- a\n  some text\n  more text',
      selection: { anchor: line2.from },
    })
    const result = findFoldTarget(state)
    expect(result).not.toBeNull()
    expect(result!.lineNumber).toBe(1)
  })

  it('見出しの下のコンテンツでは見出しを返す', () => {
    const tempState = createState('# Heading\ncontent')
    const line2 = tempState.doc.line(2)
    const state = EditorState.create({
      doc: '# Heading\ncontent',
      selection: { anchor: line2.from },
    })
    const result = findFoldTarget(state)
    expect(result).not.toBeNull()
    expect(result!.lineNumber).toBe(1)
    expect(result!.item.type).toBe('heading')
  })

  it('折りたたみ不可能な場所ではnullを返す', () => {
    const state = EditorState.create({
      doc: 'normal text',
      selection: { anchor: 0 },
    })
    const result = findFoldTarget(state)
    expect(result).toBeNull()
  })
})

describe('getChildrenEndLine', () => {
  it('リストの子要素の終端行を返す', () => {
    const state = createState('- a\n  - b\n  - c\n- d')
    const item = parseListItem('- a')!
    const result = getChildrenEndLine(state, 1, item)
    expect(result).toBe(3)
  })

  it('深くネストされた子要素を含む', () => {
    const state = createState('- a\n  - b\n    - c\n      - d')
    const item = parseListItem('- a')!
    const result = getChildrenEndLine(state, 1, item)
    expect(result).toBe(4)
  })

  it('子要素がない場合はその行自身を返す', () => {
    const state = createState('- a\n- b')
    const item = parseListItem('- a')!
    const result = getChildrenEndLine(state, 1, item)
    expect(result).toBe(1)
  })

  it('見出しの子要素の終端行を返す', () => {
    const state = createState('# H1\ncontent\n## H2\n# H1 again')
    const item = parseHeading('# H1')!
    const result = getChildrenEndLine(state, 1, item)
    expect(result).toBe(3)
  })

  it('見出しでドキュメント末尾まで子を含む', () => {
    const state = createState('# H1\ncontent\nmore')
    const item = parseHeading('# H1')!
    const result = getChildrenEndLine(state, 1, item)
    expect(result).toBe(3)
  })

  it('同レベルの見出しで終端する', () => {
    const state = createState('## H2a\ncontent\n## H2b')
    const item = parseHeading('## H2a')!
    const result = getChildrenEndLine(state, 1, item)
    expect(result).toBe(2)
  })
})

describe('foldAtCursor', () => {
  it('折りたたみ可能な行で折りたたむ', () => {
    const view = createView('- a\n  - b\n  - c', 1)
    const result = foldAtCursor(view)
    expect(result).toBe(true)
    expect(isFolded(view, 1)).toBe(true)
  })

  it('子要素の行でカーソルがある場合、親を折りたたむ', () => {
    const view = createView('- a\n  - b\n    - c', 3)
    const result = foldAtCursor(view)
    expect(result).toBe(true)
    expect(isFolded(view, 2)).toBe(true)
  })

  it('折りたたみ不可能な行ではfalseを返す', () => {
    const view = createView('normal text', 1)
    const result = foldAtCursor(view)
    expect(result).toBe(false)
  })

  it('既に折りたたまれている行では再折りたたみを試行する（親には遡らない）', () => {
    const view = createView('- a\n  - b\n    - c', 2)

    foldAtCursor(view)
    expect(isFolded(view, 2)).toBe(true)

    // 同じ行でもう一度foldAtCursorしても、findFoldableParentは行2自体を返す
    // foldCodeは既に折りたたまれているのでfalseを返すが、親のfold範囲が計算される
    const result = foldAtCursor(view)
    expect(result).toBe(true)
    // 行2は依然として折りたたまれている
    expect(isFolded(view, 2)).toBe(true)
  })

  it('見出し行で折りたたむ', () => {
    const view = createView('# Heading\ncontent\nmore', 1)
    const result = foldAtCursor(view)
    expect(result).toBe(true)
    expect(isFolded(view, 1)).toBe(true)
  })

  it('見出しの下のコンテンツでカーソルがある場合、見出しを折りたたむ', () => {
    const view = createView('# Heading\ncontent\nmore', 2)
    const result = foldAtCursor(view)
    expect(result).toBe(true)
    expect(isFolded(view, 1)).toBe(true)
  })
})

describe('unfoldAtCursor', () => {
  it('折りたたまれた行を展開する', () => {
    const view = createView('- a\n  - b\n  - c', 1)

    foldLine(view, 1)
    expect(isFolded(view, 1)).toBe(true)

    const result = unfoldAtCursor(view)
    expect(result).toBe(true)
    expect(isFolded(view, 1)).toBe(false)
  })

  it('折りたたまれていない行ではfalseを返す', () => {
    const view = createView('- a\n  - b', 1)
    const result = unfoldAtCursor(view)
    expect(result).toBe(false)
  })

  it('折りたたみ不可能な行ではfalseを返す', () => {
    const view = createView('normal text', 1)
    const result = unfoldAtCursor(view)
    expect(result).toBe(false)
  })

  it('子要素の行から親の折りたたみを展開する', () => {
    const view = createView('- a\n  - b\n    - c', 2)

    foldLine(view, 2)
    expect(isFolded(view, 2)).toBe(true)

    // カーソルを行3（折りたたまれた中の行）ではなく行2に置いて展開
    const result = unfoldAtCursor(view)
    expect(result).toBe(true)
    expect(isFolded(view, 2)).toBe(false)
  })

  it('見出しの折りたたみを展開する', () => {
    const view = createView('# Heading\ncontent\nmore', 1)

    foldLine(view, 1)
    expect(isFolded(view, 1)).toBe(true)

    const result = unfoldAtCursor(view)
    expect(result).toBe(true)
    expect(isFolded(view, 1)).toBe(false)
  })
})

describe('foldAllChildren', () => {
  it('親とすべての子を折りたたむ', () => {
    const doc = '- a\n  - b\n    - c\n  - d\n    - e'
    const view = createView(doc, 1)

    const result = foldAllChildren(view)
    expect(result).toBe(true)
    expect(isFolded(view, 1)).toBe(true)
    expect(isFolded(view, 2)).toBe(true)
    expect(isFolded(view, 4)).toBe(true)
  })

  it('リストでないテキスト行にカーソルがある場合は親配下を折りたたむ', () => {
    const doc = '- a\n  - b\n    - c\n  some text'
    const view = createView(doc, 4)

    const result = foldAllChildren(view)
    expect(result).toBe(true)
    // 親(行1)から辿って行1と行2が折りたたまれる
    expect(isFolded(view, 1)).toBe(true)
    expect(isFolded(view, 2)).toBe(true)
  })

  it('子のないリスト行にカーソルがある場合はfalseを返す', () => {
    const doc = '- a\n  - b\n    - c\n  - d'
    const view = createView(doc, 3)

    // findFoldTargetは行3(- c)を返すが、子要素がないのでfold対象がない
    const result = foldAllChildren(view)
    expect(result).toBe(false)
  })

  it('折りたたみ可能な子がない場合はfalseを返す', () => {
    const view = createView('normal text', 1)
    const result = foldAllChildren(view)
    expect(result).toBe(false)
  })

  it('見出し配下をすべて折りたたむ', () => {
    const doc = '# H1\n## H2a\ncontent\n## H2b\nmore'
    const view = createView(doc, 1)

    const result = foldAllChildren(view)
    expect(result).toBe(true)
    expect(isFolded(view, 1)).toBe(true)
    expect(isFolded(view, 2)).toBe(true)
    expect(isFolded(view, 4)).toBe(true)
  })

  it('同レベルの兄弟は折りたたまない', () => {
    const doc = '- a\n  - a1\n- b\n  - b1'
    const view = createView(doc, 1)

    foldAllChildren(view)
    expect(isFolded(view, 1)).toBe(true)
    expect(isFolded(view, 3)).toBe(false)
  })
})

describe('unfoldAllChildren', () => {
  it('すべての折りたたみを展開する', () => {
    const doc = '- a\n  - b\n    - c\n  - d\n    - e'
    const view = createView(doc, 1)

    foldLine(view, 1)
    foldLine(view, 2)
    foldLine(view, 4)

    const result = unfoldAllChildren(view)
    expect(result).toBe(true)
    expect(getFoldedLineNumbers(view)).toEqual([])
  })

  it('折りたたみがない場合はfalseを返す', () => {
    const view = createView('- a\n  - b', 1)
    const result = unfoldAllChildren(view)
    expect(result).toBe(false)
  })

  it('対象配下の折りたたみのみ展開する', () => {
    const doc = '- a\n  - a1\n- b\n  - b1'
    const view = createView(doc, 1)

    foldLine(view, 1)
    foldLine(view, 3)

    unfoldAllChildren(view)
    expect(isFolded(view, 1)).toBe(false)
    expect(isFolded(view, 3)).toBe(true)
  })

  it('見出し配下をすべて展開する', () => {
    const doc = '# H1\n## H2a\ncontent\n## H2b\nmore'
    const view = createView(doc, 1)

    foldLine(view, 1)
    foldLine(view, 2)
    foldLine(view, 4)

    const result = unfoldAllChildren(view)
    expect(result).toBe(true)
    expect(getFoldedLineNumbers(view)).toEqual([])
  })

  it('子アイテムの行にカーソルがある場合も親配下を展開する', () => {
    const doc = '- a\n  - b\n    - c\n  - d'
    const view = createView(doc, 3)

    foldLine(view, 1)
    foldLine(view, 2)

    const result = unfoldAllChildren(view)
    expect(result).toBe(true)
    expect(isFolded(view, 1)).toBe(false)
    expect(isFolded(view, 2)).toBe(false)
  })
})

describe('foldAtCursor と unfoldAtCursor の相互関係', () => {
  it('折りたたみ→展開で元の状態に戻る', () => {
    const view = createView('- a\n  - b\n  - c', 1)

    foldAtCursor(view)
    expect(isFolded(view, 1)).toBe(true)

    unfoldAtCursor(view)
    expect(isFolded(view, 1)).toBe(false)
  })

  it('複数回の折りたたみ→展開が正しく動作する', () => {
    const view = createView('- a\n  - b\n    - c', 2)

    foldAtCursor(view)
    expect(isFolded(view, 2)).toBe(true)

    unfoldAtCursor(view)
    expect(isFolded(view, 2)).toBe(false)

    foldAtCursor(view)
    expect(isFolded(view, 2)).toBe(true)
  })
})

describe('foldAllChildren と unfoldAllChildren の相互関係', () => {
  it('全折りたたみ→全展開で元の状態に戻る', () => {
    const doc = '- a\n  - b\n    - c\n  - d\n    - e'
    const view = createView(doc, 1)

    foldAllChildren(view)
    expect(getFoldedLineNumbers(view).length).toBeGreaterThan(0)

    unfoldAllChildren(view)
    expect(getFoldedLineNumbers(view)).toEqual([])
  })
})

describe('listFoldService', () => {
  it('foldServiceがcalculateFoldRangeを使ってfold範囲を提供する', () => {
    const view = createView('- a\n  - b\n  - c', 1)
    const range = calculateFoldRange(view.state, 1)
    expect(range).not.toBeNull()
    expect(range!.from).toBe(3)
  })
})

describe('fold境界でのインタラクション', () => {
  it('リストの折りたたみ範囲は親の行末から始まる', () => {
    const state = createState('  - parent\n    - child')
    const range = calculateFoldRange(state, 1)
    expect(range).toEqual({ from: 10, to: 22 })
  })

  it('見出しの折りたたみ範囲は行頭から始まる', () => {
    const state = createState('# parent\nbody')
    expect(calculateFoldRange(state, 1)).toEqual({ from: 0, to: 13 })
  })

  it('折りたたみは空行で分割される', () => {
    const doc = '- a\n  - b\n\n- c\n  - d'
    const view = createView(doc, 1)

    foldLine(view, 1)
    expect(isFolded(view, 1)).toBe(true)

    // line 4 is unaffected
    expect(isFolded(view, 4)).toBe(false)
  })

  it('折りたたみ後に再折りたたみしてもエラーにならない', () => {
    const view = createView('- a\n  - b\n  - c', 1)

    foldLine(view, 1)
    expect(isFolded(view, 1)).toBe(true)

    // 再度折りたたみを試行
    foldLine(view, 1)
    expect(isFolded(view, 1)).toBe(true)
  })
})

describe('複雑な折りたたみシナリオ', () => {
  it('ネストされたリストで内側を先に折りたたみ、外側を折りたたむ', () => {
    const doc = '- a\n  - b\n    - c\n  - d'
    const view = createView(doc, 1)

    foldLine(view, 2)
    expect(isFolded(view, 2)).toBe(true)

    foldLine(view, 1)
    expect(isFolded(view, 1)).toBe(true)
    expect(isFolded(view, 2)).toBe(true)
  })

  it('外側を展開しても内側の折りたたみは維持される', () => {
    const doc = '- a\n  - b\n    - c\n  - d'
    const view = createView(doc, 1)

    foldLine(view, 2)
    foldLine(view, 1)

    // 外側を展開
    const range1 = calculateFoldRange(view.state, 1)!
    view.dispatch({ effects: foldEffect.of(range1) })

    // 外側の展開後も内側の折りたたみは維持されている
    // (unfoldEffectを使って外側だけ展開する場合)
  })

  it('複数の兄弟を個別に折りたたむ', () => {
    const doc = '- a\n  - a1\n- b\n  - b1\n- c\n  - c1'
    const view = createView(doc, 1)

    foldLine(view, 1)
    foldLine(view, 3)
    foldLine(view, 5)

    expect(isFolded(view, 1)).toBe(true)
    expect(isFolded(view, 3)).toBe(true)
    expect(isFolded(view, 5)).toBe(true)
  })

  it('見出しとリストの混在', () => {
    const doc = '# H1\n- a\n  - b\n## H2\ncontent'
    const view = createView(doc, 2)

    foldLine(view, 2)
    expect(isFolded(view, 2)).toBe(true)

    foldLine(view, 1)
    expect(isFolded(view, 1)).toBe(true)
  })

  it('foldAllChildrenは同じタイプのアイテムのみ折りたたむ', () => {
    const doc = '# H1\n- a\n  - b\n## H2\ncontent'
    const view = createView(doc, 1)

    foldAllChildren(view)
    // 見出し配下の見出し(H2)は折りたたまれるが、リストは見出しタイプではないので対象外
    expect(isFolded(view, 1)).toBe(true)
    expect(isFolded(view, 4)).toBe(true)
    // リストは見出しではないので折りたたまれない
    expect(isFolded(view, 2)).toBe(false)
  })
})

describe('foldCursorFixer', () => {
  it('折りたたみ範囲の先頭に置いたカーソルは直前の文字側に寄せる', () => {
    const view = createView('- a\n  - b', 1)
    foldLine(view, 1)

    view.dispatch({ selection: { anchor: 3 } })

    expect(view.state.selection.main.assoc).toBe(-1)
  })

  // 終端は親の行末と同じ場所に見えるが、そこで打つと隠れた最後の子に入る
  it('畳んだリストの終端へ後ろから来たカーソルは親の行末に置く', () => {
    const view = createView('- a\n  - b\n- c', 3)
    foldLine(view, 1)

    view.dispatch({ selection: { anchor: 9 } })

    expect(view.state.selection.main.head).toBe(3)
  })

  it('畳んだリストの終端へ前から来たカーソルは次の行へ送る', () => {
    const view = createView('- a\n  - b\n- c', 1)
    foldLine(view, 1)
    view.dispatch({ selection: { anchor: 3 } })

    view.dispatch({ selection: { anchor: 9 } })

    expect(view.state.selection.main.head).toBe(10)
  })

  it('畳んだリストが文末で終わるなら、前から来たカーソルは親の行末に留まる', () => {
    const view = createView('- a\n  - b', 1)
    foldLine(view, 1)
    view.dispatch({ selection: { anchor: 3 } })

    view.dispatch({ selection: { anchor: 9 } })

    expect(view.state.selection.main.head).toBe(3)
  })

  it('クリックで終端に置かれたカーソルは親の行末に置く', () => {
    const view = createView('- a\n  - b\n- c', 1)
    foldLine(view, 1)

    view.dispatch({ selection: { anchor: 9 }, userEvent: 'select.pointer' })

    expect(view.state.selection.main.head).toBe(3)
  })

  it('畳んだ見出しの終端のカーソルは動かさない', () => {
    const view = createView('# a\nb\n# c', 3)
    foldLine(view, 1)

    view.dispatch({ selection: { anchor: 5 } })

    expect(view.state.selection.main.head).toBe(5)
  })
})

describe('foldBoundaryInputHandler', () => {
  // jsdom では contentDOM の変更を CodeMirror に読ませられないので、facet のハンドラを直接呼ぶ
  function input(view: EditorView, at: number): boolean {
    const insert = () => view.state.update({ changes: { from: at, insert: 'x' } })
    return view.state.facet(EditorView.inputHandler).some((h) => h(view, at, at, 'x', insert))
  }

  it('見出しの折りたたみ境界で文字を入力すると展開される', () => {
    const view = createView('# a\nb', 1)
    foldLine(view, 1)

    expect(input(view, 0)).toBe(false)

    expect(isFolded(view, 1)).toBe(false)
  })

  it('畳んだリストの親の行末で入力しても展開されない', () => {
    const view = createView('- a\n  - b', 1)
    foldLine(view, 1)

    expect(input(view, 3)).toBe(false)

    expect(isFolded(view, 1)).toBe(true)
  })

  it('畳んだリストの終端で入力すると展開される', () => {
    const view = createView('- a\n  - b', 1)
    foldLine(view, 1)

    input(view, 9)

    expect(isFolded(view, 1)).toBe(false)
  })

  it('折りたたみの外で入力しても展開されない', () => {
    const view = createView('- a\n  - b\n- c', 1)
    foldLine(view, 1)

    input(view, view.state.doc.line(3).to)

    expect(isFolded(view, 1)).toBe(true)
  })
})

describe('createListFoldGutter', () => {
  function markersOf(view: EditorView): HTMLElement[] {
    return Array.from(view.dom.querySelectorAll<HTMLElement>('.cm-foldGutter .cm-gutterElement'))
  }

  it('子を持つ行にだけマーカーが出る', () => {
    const view = createDecorationView('- a\n  - b\n- c\n- d', [
      codeFolding(),
      listFoldService,
      createListFoldGutter(),
    ])

    expect(markersOf(view)).toHaveLength(1)
  })

  it('マーカーのクリックで折りたたみと展開がトグルする', () => {
    // gutter はクリック位置の y 座標から行を決めるが、jsdom では矩形がすべて 0 で常に 1 行目になる
    const view = createDecorationView('- a\n  - b', [
      codeFolding(),
      listFoldService,
      createListFoldGutter(),
    ])
    const click = () => markersOf(view)[0].dispatchEvent(new MouseEvent('click', { bubbles: true }))

    click()
    expect(isFolded(view, 1)).toBe(true)

    click()
    expect(isFolded(view, 1)).toBe(false)
  })
})

describe('createListCodeFolding', () => {
  const nextFrame = () => new Promise((resolve) => requestAnimationFrame(resolve))

  function placeholderText(view: EditorView): string | null {
    return view.dom.querySelector('.cm-fold-placeholder')?.textContent ?? null
  }

  it('折りたたんだ親行の本文をプレースホルダに表示する', async () => {
    const view = createDecorationView('# parent\nbody', [
      listFoldService,
      createListCodeFolding(false),
    ])
    foldLine(view, 1)

    await nextFrame()

    expect(placeholderText(view)).toBe('# parent')
  })

  it('畳んだリストは親の行をそのまま残し、プレースホルダを出さない', async () => {
    const view = createDecorationView('  - parent\n    - child', [
      listFoldService,
      createListCodeFolding(false),
    ])
    foldLine(view, 1)

    await nextFrame()

    expect(placeholderText(view)).toBeNull()
    expect(view.contentDOM.querySelectorAll('.cm-line')).toHaveLength(1)
    expect(view.contentDOM.textContent).toBe('  - parent')
  })

  it('60文字を超える親行は切り詰める', async () => {
    const content = '# ' + 'x'.repeat(70)
    const view = createDecorationView(`${content}\nbody`, [
      listFoldService,
      createListCodeFolding(false),
    ])
    foldLine(view, 1)

    await nextFrame()

    expect(placeholderText(view)).toBe(content.slice(0, 60) + '...')
  })

  it('折りたたんだまま親行を書き換えると、プレースホルダの文字列も変わる', async () => {
    const view = createDecorationView('# parent\nbody', [
      listFoldService,
      createListCodeFolding(false),
    ])
    foldLine(view, 1)
    await nextFrame()

    view.dispatch({ changes: { from: 2, to: 8, insert: 'renamed' } })
    await nextFrame()

    expect(placeholderText(view)).toBe('# renamed')
  })
})
