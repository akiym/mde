import { markdownLanguage } from '@akiym/mde-markdown'
import { codeFolding, foldEffect, foldedRanges } from '@codemirror/language'
import { EditorState } from '@codemirror/state'
import { EditorView } from '@codemirror/view'
import { describe, it, expect, afterEach } from 'vitest'

import { calculateFoldRange } from './foldRange.ts'
import {
  getListItemBlock,
  findParentListItem,
  moveListItemDown,
  moveListItemUp,
} from './listMove.ts'

function createState(doc: string): EditorState {
  return EditorState.create({ doc })
}

let currentView: EditorView | null = null

function createViewWithCursorAtLine(doc: string, lineNum: number): EditorView {
  const state = EditorState.create({
    doc,
    extensions: [codeFolding()],
  })
  const line = state.doc.line(lineNum)
  const view = new EditorView({
    state: EditorState.create({
      doc,
      extensions: [codeFolding()],
      selection: { anchor: line.from },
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

function foldLine(view: EditorView, lineNum: number): void {
  const range = calculateFoldRange(view.state, lineNum)
  if (range) {
    view.dispatch({ effects: [foldEffect.of(range)] })
  }
}

function isFolded(view: EditorView, lineNum: number): boolean {
  const line = view.state.doc.line(lineNum)
  let folded = false
  foldedRanges(view.state).between(line.from, line.to, () => {
    folded = true
  })
  return folded
}

afterEach(() => {
  if (currentView) {
    currentView.destroy()
    currentView = null
  }
})

describe('getListItemBlock', () => {
  it('子要素のない単一行ブロックを返す', () => {
    const state = createState('- a\n- b')
    const result = getListItemBlock(state, 1)
    expect(result).toEqual({ startLine: 1, endLine: 1, indent: 0 })
  })

  it('子要素を含むブロックを返す', () => {
    const state = createState('- a\n  - b\n  - c\n- d')
    const result = getListItemBlock(state, 1)
    expect(result).toEqual({ startLine: 1, endLine: 3, indent: 0 })
  })

  it('深くネストされた子要素も含む', () => {
    const state = createState('- a\n  - b\n    - c\n- d')
    const result = getListItemBlock(state, 1)
    expect(result).toEqual({ startLine: 1, endLine: 3, indent: 0 })
  })

  it('空行で区切られる', () => {
    const state = createState('- a\n  - b\n\n- c')
    const result = getListItemBlock(state, 1)
    expect(result).toEqual({ startLine: 1, endLine: 2, indent: 0 })
  })

  it('リストでない行はnullを返す', () => {
    const state = createState('normal text')
    const result = getListItemBlock(state, 1)
    expect(result).toBeNull()
  })
})

describe('findParentListItem', () => {
  it('親を見つける', () => {
    const state = createState('- a\n  - b')
    const result = findParentListItem(state, 2, 2)
    expect(result).toBe(1)
  })

  it('空行がある場合はnullを返す', () => {
    const state = createState('- a\n\n  - b')
    const result = findParentListItem(state, 3, 2)
    expect(result).toBeNull()
  })

  it('親がない場合はnullを返す', () => {
    const state = createState('- a\n- b')
    const result = findParentListItem(state, 2, 0)
    expect(result).toBeNull()
  })
})

describe('moveListItemDown', () => {
  describe('swap: 次の兄弟と入れ替え', () => {
    it('単純な2アイテムの入れ替え', () => {
      const view = createViewWithCursorAtLine('- a\n- b', 1)
      moveListItemDown(view)
      expect(getDocText(view)).toBe('- b\n- a')
    })

    it('3アイテムで先頭を下に移動', () => {
      const view = createViewWithCursorAtLine('- a\n- b\n- c', 1)
      moveListItemDown(view)
      expect(getDocText(view)).toBe('- b\n- a\n- c')
    })

    it('3アイテムで中間を下に移動', () => {
      const view = createViewWithCursorAtLine('- a\n- b\n- c', 2)
      moveListItemDown(view)
      expect(getDocText(view)).toBe('- a\n- c\n- b')
    })

    it('子要素を持つブロックごと入れ替え', () => {
      const doc = '- a\n  - a1\n- b\n  - b1'
      const view = createViewWithCursorAtLine(doc, 1)
      moveListItemDown(view)
      expect(getDocText(view)).toBe('- b\n  - b1\n- a\n  - a1')
    })

    it('子要素を持つブロックと単一アイテムの入れ替え', () => {
      const doc = '- a\n  - a1\n  - a2\n- b'
      const view = createViewWithCursorAtLine(doc, 1)
      moveListItemDown(view)
      expect(getDocText(view)).toBe('- b\n- a\n  - a1\n  - a2')
    })

    it('カーソルが移動したブロックに留まる', () => {
      const doc = '- a\n- b'
      const view = createViewWithCursorAtLine(doc, 1)
      moveListItemDown(view)
      expect(getCursorLine(view)).toBe(2)
    })

    it('ネストされた子アイテムの入れ替え', () => {
      const doc = '- parent\n  - a\n  - b'
      const view = createViewWithCursorAtLine(doc, 2)
      moveListItemDown(view)
      expect(getDocText(view)).toBe('- parent\n  - b\n  - a')
    })
  })

  describe('escape: 親の次の兄弟の子になる', () => {
    it('最後の子要素が親の次の兄弟の子になる', () => {
      const doc = '- a\n  - b\n- c'
      const view = createViewWithCursorAtLine(doc, 2)
      moveListItemDown(view)
      expect(getDocText(view)).toBe('- a\n- c\n  - b')
    })

    it('インデントが正しく調整される', () => {
      const doc = '- a\n  - b\n    - b1\n  - c'
      const view = createViewWithCursorAtLine(doc, 3)
      moveListItemDown(view)
      expect(getDocText(view)).toBe('- a\n  - b\n  - c\n    - b1')
    })

    it('子要素付きブロックのescape', () => {
      const doc = '- a\n  - b\n    - b1\n  - c\n- d'
      const view = createViewWithCursorAtLine(doc, 4)
      moveListItemDown(view)
      expect(getDocText(view)).toBe('- a\n  - b\n    - b1\n- d\n  - c')
    })
  })

  describe('no-op: 何もしないケース', () => {
    it('リスト行でない場合は何もしない', () => {
      const doc = 'normal text\n- a'
      const view = createViewWithCursorAtLine(doc, 1)
      const result = moveListItemDown(view)
      expect(result).toBe(true)
      expect(getDocText(view)).toBe(doc)
    })

    it('最後のアイテムで親がない場合は何もしない', () => {
      const doc = '- a\n- b'
      const view = createViewWithCursorAtLine(doc, 2)
      moveListItemDown(view)
      expect(getDocText(view)).toBe(doc)
    })

    it('親の次の兄弟がない場合は何もしない', () => {
      const doc = '- a\n  - b'
      const view = createViewWithCursorAtLine(doc, 2)
      moveListItemDown(view)
      expect(getDocText(view)).toBe(doc)
    })

    // 修飾キー無しの ArrowDown に割り当てている。非リスト行で false を返すと既定のカーソル移動に
    // 落ちてしまうので、何もしないときも消費する（editor.test.ts の仕様テストも参照）
    it('キーイベントは常にconsumeされる', () => {
      const doc = 'normal text'
      const view = createViewWithCursorAtLine(doc, 1)
      const result = moveListItemDown(view)
      expect(result).toBe(true)
    })
  })
})

describe('moveListItemUp', () => {
  describe('swap: 前の兄弟と入れ替え', () => {
    it('単純な2アイテムの入れ替え', () => {
      const view = createViewWithCursorAtLine('- a\n- b', 2)
      moveListItemUp(view)
      expect(getDocText(view)).toBe('- b\n- a')
    })

    it('3アイテムで末尾を上に移動', () => {
      const view = createViewWithCursorAtLine('- a\n- b\n- c', 3)
      moveListItemUp(view)
      expect(getDocText(view)).toBe('- a\n- c\n- b')
    })

    it('3アイテムで中間を上に移動', () => {
      const view = createViewWithCursorAtLine('- a\n- b\n- c', 2)
      moveListItemUp(view)
      expect(getDocText(view)).toBe('- b\n- a\n- c')
    })

    it('子要素を持つブロックごと入れ替え', () => {
      const doc = '- a\n  - a1\n- b\n  - b1'
      const view = createViewWithCursorAtLine(doc, 3)
      moveListItemUp(view)
      expect(getDocText(view)).toBe('- b\n  - b1\n- a\n  - a1')
    })

    it('単一アイテムと子要素を持つブロックの入れ替え', () => {
      const doc = '- a\n- b\n  - b1\n  - b2'
      const view = createViewWithCursorAtLine(doc, 2)
      moveListItemUp(view)
      expect(getDocText(view)).toBe('- b\n  - b1\n  - b2\n- a')
    })

    it('カーソルが移動したブロックに留まる', () => {
      const doc = '- a\n- b'
      const view = createViewWithCursorAtLine(doc, 2)
      moveListItemUp(view)
      expect(getCursorLine(view)).toBe(1)
    })

    it('ネストされた子アイテムの入れ替え', () => {
      const doc = '- parent\n  - a\n  - b'
      const view = createViewWithCursorAtLine(doc, 3)
      moveListItemUp(view)
      expect(getDocText(view)).toBe('- parent\n  - b\n  - a')
    })

    it.each<[string, string, number]>([
      ['見出し', '# Todo\n- a\n# Done\n- b', 4],
      ['遅延継続行', '- a\nlazy\n- b', 3],
      ['同じ字下げの段落', '- p\n  - a\n  para\n  - b', 4],
      ['コードフェンス', '- a\n```\nx\n```\n- b', 5],
    ])('前の兄弟との間に%sがあると入れ替えない（間の行を消さない）', (_name, doc, line) => {
      const view = createViewWithCursorAtLine(doc, line)
      expect(moveListItemUp(view)).toBe(true)
      expect(getDocText(view)).toBe(doc)
    })
  })

  describe('escape: 親の前の兄弟の子になる', () => {
    it('最初の子要素が親の前の兄弟の子になる', () => {
      const doc = '- a\n- b\n  - c'
      const view = createViewWithCursorAtLine(doc, 3)
      moveListItemUp(view)
      expect(getDocText(view)).toBe('- a\n  - c\n- b')
    })

    it('インデントが正しく調整される', () => {
      const doc = '- a\n- b\n  - c\n    - c1'
      const view = createViewWithCursorAtLine(doc, 3)
      moveListItemUp(view)
      expect(getDocText(view)).toBe('- a\n  - c\n    - c1\n- b')
    })

    it('前の兄弟の最後の子として追加される', () => {
      const doc = '- a\n  - a1\n- b\n  - c'
      const view = createViewWithCursorAtLine(doc, 4)
      moveListItemUp(view)
      expect(getDocText(view)).toBe('- a\n  - a1\n  - c\n- b')
    })
  })

  describe('no-op: 何もしないケース', () => {
    it('リスト行でない場合は何もしない', () => {
      const doc = '- a\nnormal text'
      const view = createViewWithCursorAtLine(doc, 2)
      const result = moveListItemUp(view)
      expect(result).toBe(true)
      expect(getDocText(view)).toBe(doc)
    })

    it('最初のアイテムで親がない場合は何もしない', () => {
      const doc = '- a\n- b'
      const view = createViewWithCursorAtLine(doc, 1)
      moveListItemUp(view)
      expect(getDocText(view)).toBe(doc)
    })

    it('親の前の兄弟がない場合は何もしない', () => {
      const doc = '- a\n  - b'
      const view = createViewWithCursorAtLine(doc, 2)
      moveListItemUp(view)
      expect(getDocText(view)).toBe(doc)
    })

    // ArrowUp についても同じ理由で消費する
    it('キーイベントは常にconsumeされる', () => {
      const doc = 'normal text'
      const view = createViewWithCursorAtLine(doc, 1)
      const result = moveListItemUp(view)
      expect(result).toBe(true)
    })
  })
})

describe('moveListItemDown と moveListItemUp の相互関係', () => {
  it('下移動→上移動で元に戻る (swap)', () => {
    const original = '- a\n- b\n- c'
    const view = createViewWithCursorAtLine(original, 1)
    moveListItemDown(view)
    moveListItemUp(view)
    expect(getDocText(view)).toBe(original)
  })

  it('上移動→下移動で元に戻る (swap)', () => {
    const original = '- a\n- b\n- c'
    const view = createViewWithCursorAtLine(original, 3)
    moveListItemUp(view)
    moveListItemDown(view)
    expect(getDocText(view)).toBe(original)
  })
})

describe('fold状態の保持', () => {
  it('swap時に折りたたみ状態が保持される', () => {
    const doc = '- a\n  - a1\n  - a2\n- b\n  - b1'
    const view = createViewWithCursorAtLine(doc, 1)

    foldLine(view, 1)
    expect(isFolded(view, 1)).toBe(true)

    moveListItemDown(view)
    expect(getDocText(view)).toBe('- b\n  - b1\n- a\n  - a1\n  - a2')
    expect(isFolded(view, 3)).toBe(true)
  })

  it('swap時に両方の折りたたみが保持される', () => {
    const doc = '- a\n  - a1\n- b\n  - b1'
    const view = createViewWithCursorAtLine(doc, 1)

    foldLine(view, 1)
    foldLine(view, 3)

    moveListItemDown(view)
    expect(getDocText(view)).toBe('- b\n  - b1\n- a\n  - a1')
    expect(isFolded(view, 1)).toBe(true)
    expect(isFolded(view, 3)).toBe(true)
  })

  it('escape down時に移動先の親が展開される', () => {
    const doc = '- a\n  - b\n- c\n  - c1'
    const view = createViewWithCursorAtLine(doc, 2)

    foldLine(view, 3)
    expect(isFolded(view, 3)).toBe(true)

    moveListItemDown(view)
    // bがcの子になる。cは元々折りたたまれていたが展開される
    expect(getDocText(view)).toBe('- a\n- c\n  - b\n  - c1')
    expect(isFolded(view, 2)).toBe(false)
  })

  it('escape up時に移動先の親が展開される', () => {
    const doc = '- a\n  - a1\n- b\n  - c'
    const view = createViewWithCursorAtLine(doc, 4)

    foldLine(view, 1)
    expect(isFolded(view, 1)).toBe(true)

    moveListItemUp(view)
    // cがaの子になる。aは元々折りたたまれていたが展開される
    expect(getDocText(view)).toBe('- a\n  - a1\n  - c\n- b')
    expect(isFolded(view, 1)).toBe(false)
  })
})

describe('コードブロックの中のリストに見える行', () => {
  const createMarkdownView = (doc: string, lineNum: number) => {
    const state = EditorState.create({ doc, extensions: [markdownLanguage(), codeFolding()] })
    const view = new EditorView({
      state: state.update({ selection: { anchor: state.doc.line(lineNum).from } }).state,
    })
    currentView = view
    return view
  }

  it('コードブロックの中では入れ替えない（キーは消費する）', () => {
    const doc = '```\n- a\n- b\n```'
    const down = createMarkdownView(doc, 2)
    expect(moveListItemDown(down)).toBe(true)
    expect(getDocText(down)).toBe(doc)
    down.destroy()

    const up = createMarkdownView(doc, 3)
    expect(moveListItemUp(up)).toBe(true)
    expect(getDocText(up)).toBe(doc)
  })

  it('コードブロックの中の行を兄弟として選ばない', () => {
    const doc = '```\n- x\n```\n- a'
    const view = createMarkdownView(doc, 4)
    moveListItemUp(view)
    expect(getDocText(view)).toBe(doc)
  })

  it('コードブロックを含む項目はコードブロックごと動く', () => {
    const view = createMarkdownView('- a\n  ```\n  - x\n  ```\n- b', 1)
    moveListItemDown(view)
    expect(getDocText(view)).toBe('- b\n- a\n  ```\n  - x\n  ```')
  })
})

describe('水平線はリスト項目ではない', () => {
  it('水平線の行では入れ替えない', () => {
    const view = createViewWithCursorAtLine('- - -\n- a', 1)
    moveListItemDown(view)
    expect(getDocText(view)).toBe('- - -\n- a')
  })
})
