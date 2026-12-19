import { markdownLanguage } from '@akiym/mde-markdown'
import { markdown } from '@codemirror/lang-markdown'
import { EditorState } from '@codemirror/state'
import { EditorView } from '@codemirror/view'
import { Strikethrough } from '@lezer/markdown'
import { describe, it, expect, afterEach } from 'vitest'

import {
  handleEnterKey,
  handleTab,
  handleShiftTab,
  smartLineStart,
  smartSelectLine,
  smartBackspace,
  clearListItemBody,
  deleteListItem,
  ignoreSpaceAfterListPrefix,
  pasteIntoList,
} from './listEditing.ts'

let currentView: EditorView | null = null

function createViewWithCursor(
  doc: string,
  line: number,
  col?: number,
  extensions: any[] = [],
): EditorView {
  const state = EditorState.create({ doc, extensions })
  const l = state.doc.line(line)
  const anchor = col !== undefined ? l.from + col : l.to
  const view = new EditorView({
    state: EditorState.create({
      doc,
      extensions,
      selection: { anchor },
    }),
  })
  currentView = view
  return view
}

function getDocText(view: EditorView): string {
  return view.state.doc.toString()
}

function getCursorPos(view: EditorView): number {
  return view.state.selection.main.head
}

function getSelection(view: EditorView): { from: number; to: number } {
  const sel = view.state.selection.main
  return { from: sel.from, to: sel.to }
}

afterEach(() => {
  if (currentView) {
    currentView.destroy()
    currentView = null
  }
})

describe('handleEnterKey', () => {
  it('空のリストアイテムを削除する', () => {
    const view = createViewWithCursor('- item\n- ', 2)
    const result = handleEnterKey(view)
    expect(result).toBe(true)
    expect(getDocText(view)).toBe('- item\n')
  })

  it('空のチェックボックスアイテムを削除する', () => {
    const view = createViewWithCursor('- [ ] item\n- [ ] ', 2)
    const result = handleEnterKey(view)
    expect(result).toBe(true)
    expect(getDocText(view)).toBe('- [ ] item\n')
  })

  it('チェック済みの空アイテムも削除する', () => {
    const view = createViewWithCursor('- [x] item\n- [x] ', 2)
    const result = handleEnterKey(view)
    expect(result).toBe(true)
    expect(getDocText(view)).toBe('- [x] item\n')
  })

  it('[-] [?] [!] の空アイテムも削除する', () => {
    for (const box of ['[-]', '[?]', '[!]']) {
      const view = createViewWithCursor(`- a\n  - ${box} `, 2)
      expect(handleEnterKey(view)).toBe(true)
      expect(getDocText(view)).toBe('- a\n')
      view.destroy()
    }
  })

  it('番号付きリストの空アイテムも削除する', () => {
    const view = createViewWithCursor('1. a\n2. ', 2)
    expect(handleEnterKey(view)).toBe(true)
    expect(getDocText(view)).toBe('1. a\n')
    expect(getCursorPos(view)).toBe('1. a\n'.length)
  })

  it('インデント付き・複数桁の番号付き空アイテムも削除する', () => {
    for (const line of ['   1. ', '10. ', '2.']) {
      const view = createViewWithCursor(`1. a\n${line}`, 2)
      expect(handleEnterKey(view)).toBe(true)
      expect(getDocText(view)).toBe('1. a\n')
      view.destroy()
    }
  })

  it('内容のある番号付きリストアイテムでは何もしない', () => {
    const view = createViewWithCursor('1. a\n2. b', 2)
    expect(handleEnterKey(view)).toBe(false)
  })

  it('内容のあるリストアイテムでは何もしない', () => {
    const view = createViewWithCursor('- item', 1)
    const result = handleEnterKey(view)
    expect(result).toBe(false)
    expect(getDocText(view)).toBe('- item')
  })

  it('インデント付きの空リストアイテムを削除する', () => {
    const view = createViewWithCursor('- parent\n  - ', 2)
    const result = handleEnterKey(view)
    expect(result).toBe(true)
    expect(getDocText(view)).toBe('- parent\n')
  })

  it('カーソルが行末でない場合は何もしない', () => {
    const view = createViewWithCursor('- ', 1, 0)
    const result = handleEnterKey(view)
    expect(result).toBe(false)
  })

  it('内容の先頭で Enter すると末尾スペース付きの空アイテムを上に足す', () => {
    const view = createViewWithCursor('- a\n  - b', 2, 4)
    const result = handleEnterKey(view)
    expect(result).toBe(true)
    expect(getDocText(view)).toBe('- a\n  - \n  - b')
    expect(getCursorPos(view)).toBe('- a\n  - \n  - '.length)
  })

  it('チェックボックス内容の先頭で Enter すると空のチェックボックスを上に足す', () => {
    const view = createViewWithCursor('- [ ] b', 1, 6)
    const result = handleEnterKey(view)
    expect(result).toBe(true)
    expect(getDocText(view)).toBe('- [ ] \n- [ ] b')
    expect(getCursorPos(view)).toBe('- [ ] \n- [ ] '.length)
  })

  it('番号付きの内容の先頭で Enter すると末尾スペース付きの空アイテムを上に足し、以降を振り直す', () => {
    const view = createViewWithCursor('1. a\n2. b\n3. c', 2, 3, [markdownLanguage()])
    expect(handleEnterKey(view)).toBe(true)
    expect(getDocText(view)).toBe('1. a\n2. \n3. b\n4. c')
    expect(getCursorPos(view)).toBe('1. a\n2. \n3. '.length)
  })

  it('番号の振り直しは連番が途切れたところで止め、ネストした項目には及ばない', () => {
    const view = createViewWithCursor('1. a\n   1. x\n2. b\n4. c', 1, 3, [markdownLanguage()])
    expect(handleEnterKey(view)).toBe(true)
    expect(getDocText(view)).toBe('1. \n2. a\n   1. x\n3. b\n4. c')
  })

  it('インデント付きの番号付き項目でも分割する', () => {
    const view = createViewWithCursor('1. a\n   1. x', 2, 6, [markdownLanguage()])
    expect(handleEnterKey(view)).toBe(true)
    expect(getDocText(view)).toBe('1. a\n   1. \n   2. x')
  })

  it('内容の途中では何もしない', () => {
    const view = createViewWithCursor('- ab', 1, 3)
    expect(handleEnterKey(view)).toBe(false)
  })

  it('マーカー直後にスペースが無い行では何もしない', () => {
    const view = createViewWithCursor('-b', 1, 1)
    expect(handleEnterKey(view)).toBe(false)
  })

  describe('空の引用行', () => {
    it('リストと同じく 1 回の Enter で引用を抜ける', () => {
      const view = createViewWithCursor('> a\n> ', 2)
      expect(handleEnterKey(view)).toBe(true)
      expect(getDocText(view)).toBe('> a\n')
      expect(getCursorPos(view)).toBe('> a\n'.length)
    })

    it('スペース無しの ">" やインデント付きの "  > " も抜ける', () => {
      for (const line of ['>', '  > ']) {
        const view = createViewWithCursor(`> a\n${line}`, 2)
        expect(handleEnterKey(view)).toBe(true)
        expect(getDocText(view)).toBe('> a\n')
        view.destroy()
      }
    })

    it('リスト内の引用 "- > " では "> " だけ消してリストに戻る', () => {
      const view = createViewWithCursor('- > a\n- > ', 2)
      expect(handleEnterKey(view)).toBe(true)
      expect(getDocText(view)).toBe('- > a\n- ')
      expect(getCursorPos(view)).toBe('- > a\n- '.length)
    })

    it('入れ子の引用 "> > " では内側の "> " だけ消す', () => {
      const view = createViewWithCursor('> > a\n> > ', 2)
      expect(handleEnterKey(view)).toBe(true)
      expect(getDocText(view)).toBe('> > a\n> ')
    })

    it('内容のある引用行では何もしない', () => {
      const view = createViewWithCursor('> a', 1)
      expect(handleEnterKey(view)).toBe(false)
    })

    it('カーソルが行末でない場合は何もしない', () => {
      const view = createViewWithCursor('> ', 1, 0)
      expect(handleEnterKey(view)).toBe(false)
    })
  })
})

describe('引用の中のリスト', () => {
  // 表示と同じく、引用の印(> と空白 1 つ)の後ろを通常のリストと同じに扱う

  describe('handleEnterKey', () => {
    it('空の項目では引用の印だけを残す', () => {
      const view = createViewWithCursor('> - ', 1)
      expect(handleEnterKey(view)).toBe(true)
      expect(getDocText(view)).toBe('> ')
      expect(getCursorPos(view)).toBe(2)
    })

    it('入れ子の空の項目でも引用の印だけを残す', () => {
      const view = createViewWithCursor('> - a\n>   - ', 2)
      expect(handleEnterKey(view)).toBe(true)
      expect(getDocText(view)).toBe('> - a\n> ')
      expect(getCursorPos(view)).toBe(8)
    })

    it('空のチェックボックスや番号付きの項目も同じ', () => {
      const view = createViewWithCursor('> > - [ ] ', 1)
      expect(handleEnterKey(view)).toBe(true)
      expect(getDocText(view)).toBe('> > ')
      const ordered = createViewWithCursor('> 1.', 1)
      expect(handleEnterKey(ordered)).toBe(true)
      expect(getDocText(ordered)).toBe('> ')
    })

    it('内容の先頭で Enter すると引用の印付きの空の項目を上に足す', () => {
      const view = createViewWithCursor('> - [ ] a', 1, 8)
      expect(handleEnterKey(view)).toBe(true)
      expect(getDocText(view)).toBe('> - [ ] \n> - [ ] a')
      expect(getCursorPos(view)).toBe(17)
    })

    it('番号付きの内容の先頭で Enter すると以降を振り直す', () => {
      const view = createViewWithCursor('> 1. a\n> 2. b', 2, 5)
      expect(handleEnterKey(view)).toBe(true)
      expect(getDocText(view)).toBe('> 1. a\n> 2. \n> 3. b')
      expect(getCursorPos(view)).toBe(18)
    })
  })

  describe('handleTab / handleShiftTab', () => {
    it('引用の印の後ろで字下げする', () => {
      const view = createViewWithCursor('> - a', 1)
      expect(handleTab(view)).toBe(true)
      expect(getDocText(view)).toBe('>   - a')
      expect(getCursorPos(view)).toBe(7)
    })

    it('入れ子の引用でも印の後ろで字下げする', () => {
      const view = createViewWithCursor('> > 1. a', 1, 4)
      expect(handleTab(view)).toBe(true)
      expect(getDocText(view)).toBe('> >   1. a')
      expect(getCursorPos(view)).toBe(6)
    })

    it('空のチェックボックス行ではチェックボックスを消して字下げする', () => {
      const view = createViewWithCursor('> - [ ] ', 1)
      expect(handleTab(view)).toBe(true)
      expect(getDocText(view)).toBe('>   - ')
      expect(getCursorPos(view)).toBe(6)
    })

    it('複数行を選択して字下げする', () => {
      const view = createViewWithCursor('> - a\n> - b', 1, 2)
      view.dispatch({ selection: { anchor: 2, head: 11 } })
      expect(handleTab(view)).toBe(true)
      expect(getDocText(view)).toBe('>   - a\n>   - b')
      expect(getSelection(view)).toEqual({ from: 4, to: 15 })
    })

    it('字下げを戻す', () => {
      const view = createViewWithCursor('>   - a', 1)
      expect(handleShiftTab(view)).toBe(true)
      expect(getDocText(view)).toBe('> - a')
      expect(getCursorPos(view)).toBe(5)
    })

    it('字下げの無い項目は戻せない', () => {
      const view = createViewWithCursor('> - a', 1)
      expect(handleShiftTab(view)).toBe(false)
      expect(getDocText(view)).toBe('> - a')
    })

    it('リストの中の引用の中のリスト(- > - a)は対象にしない', () => {
      const view = createViewWithCursor('- > - a', 1)
      expect(handleTab(view)).toBe(true)
      expect(getDocText(view)).toBe('  - > - a')
    })
  })
})

describe('ignoreSpaceAfterListPrefix', () => {
  // jsdom では contentDOM の変更を CodeMirror に読ませられないので、facet のハンドラを直接呼ぶ
  function input(view: EditorView, text: string, from?: number, to?: number): boolean {
    const sel = view.state.selection.main
    const f = from ?? sel.from
    const t = to ?? sel.to
    const insert = () => view.state.update({ changes: { from: f, to: t, insert: text } })
    return view.state.facet(EditorView.inputHandler).some((h) => h(view, f, t, text, insert))
  }

  it('リストプレフィックス直後のスペース入力を無視する', () => {
    const view = createViewWithCursor('- item', 1, 2, [ignoreSpaceAfterListPrefix])
    expect(input(view, ' ')).toBe(true)
    expect(getDocText(view)).toBe('- item')
  })

  it('インデント付きリストでも無視する', () => {
    const view = createViewWithCursor('  - item', 1, 4, [ignoreSpaceAfterListPrefix])
    expect(input(view, ' ')).toBe(true)
  })

  it('番号付きリストでも無視する', () => {
    const view = createViewWithCursor('1. item', 1, 3, [ignoreSpaceAfterListPrefix])
    expect(input(view, ' ')).toBe(true)
  })

  it('チェックボックス直後のスペース入力を無視する', () => {
    const view = createViewWithCursor('- [ ] item', 1, 6, [ignoreSpaceAfterListPrefix])
    expect(input(view, ' ')).toBe(true)
    expect(getDocText(view)).toBe('- [ ] item')
  })

  it('[?] [!] のチェックボックス直後のスペース入力も無視する', () => {
    for (const box of ['[?]', '[!]']) {
      const view = createViewWithCursor(`- ${box} item`, 1, 6, [ignoreSpaceAfterListPrefix])
      expect(input(view, ' ')).toBe(true)
      view.destroy()
    }
  })

  it('内容の途中のスペースは通す', () => {
    const view = createViewWithCursor('- item', 1, 4, [ignoreSpaceAfterListPrefix])
    expect(input(view, ' ')).toBe(false)
  })

  it('マーカー直後にまだスペースが無いときは通す', () => {
    const view = createViewWithCursor('-', 1, 1, [ignoreSpaceAfterListPrefix])
    expect(input(view, ' ')).toBe(false)
  })

  it('スペース以外の入力は通す', () => {
    const view = createViewWithCursor('- item', 1, 2, [ignoreSpaceAfterListPrefix])
    expect(input(view, 'x')).toBe(false)
  })

  it('選択範囲があるときは通す', () => {
    const view = createViewWithCursor('- item', 1, 2, [ignoreSpaceAfterListPrefix])
    expect(input(view, ' ', 2, 4)).toBe(false)
  })
})

describe('handleTab (indent)', () => {
  it('リストアイテムをインデントする', () => {
    const view = createViewWithCursor('- a\n- b', 2)
    const result = handleTab(view)
    expect(result).toBe(true)
    expect(getDocText(view)).toBe('- a\n  - b')
  })

  it('リストでない行ではfalseを返す', () => {
    const view = createViewWithCursor('normal text', 1)
    const result = handleTab(view)
    expect(result).toBe(false)
  })

  it('区切りが ) の番号付きリストも、表示と同じくリストとしてインデントする', () => {
    const view = createViewWithCursor('1) a\n2) b', 2)
    expect(handleTab(view)).toBe(true)
    expect(getDocText(view)).toBe('1) a\n  2) b')
  })

  it('水平線(- - -)はリストとして扱わない', () => {
    const view = createViewWithCursor('- - -', 1)
    expect(handleTab(view)).toBe(false)
  })

  it('空のチェックボックス行ではチェックボックスを削除してインデントする', () => {
    const view = createViewWithCursor('- [ ] ', 1)
    const result = handleTab(view)
    expect(result).toBe(true)
    expect(getDocText(view)).toBe('  - ')
  })

  it('2段階インデントする', () => {
    const view = createViewWithCursor('- a\n  - b', 2)
    handleTab(view)
    expect(getDocText(view)).toBe('- a\n    - b')
  })

  it('複数行を選択してインデントする', () => {
    const state = EditorState.create({ doc: '- a\n- b\n- c' })
    const from = state.doc.line(1).from
    const to = state.doc.line(3).to
    const view = new EditorView({
      state: EditorState.create({
        doc: '- a\n- b\n- c',
        selection: { anchor: from, head: to },
      }),
    })
    currentView = view
    handleTab(view)
    expect(getDocText(view)).toBe('  - a\n  - b\n  - c')
  })
})

describe('handleShiftTab (outdent)', () => {
  it('インデントされたリストアイテムをアウトデントする', () => {
    const view = createViewWithCursor('- a\n  - b', 2)
    const result = handleShiftTab(view)
    expect(result).toBe(true)
    expect(getDocText(view)).toBe('- a\n- b')
  })

  it('インデントのないリストではfalseを返す', () => {
    const view = createViewWithCursor('- a', 1)
    const result = handleShiftTab(view)
    expect(result).toBe(false)
  })

  it('4スペースから2スペースにアウトデントする', () => {
    const view = createViewWithCursor('- a\n    - b', 2)
    handleShiftTab(view)
    expect(getDocText(view)).toBe('- a\n  - b')
  })

  it('複数行を選択してアウトデントする', () => {
    const state = EditorState.create({ doc: '  - a\n  - b\n  - c' })
    const from = state.doc.line(1).from
    const to = state.doc.line(3).to
    const view = new EditorView({
      state: EditorState.create({
        doc: '  - a\n  - b\n  - c',
        selection: { anchor: from, head: to },
      }),
    })
    currentView = view
    handleShiftTab(view)
    expect(getDocText(view)).toBe('- a\n- b\n- c')
  })
})

describe('smartLineStart', () => {
  it('行頭からリスト内容の先頭に移動する', () => {
    const view = createViewWithCursor('- item', 1, 0)
    const result = smartLineStart(view)
    expect(result).toBe(true)
    expect(getCursorPos(view)).toBe(2) // "- " の後
  })

  it('リスト内容の先頭から行頭に移動する', () => {
    const view = createViewWithCursor('- item', 1, 2)
    smartLineStart(view)
    expect(getCursorPos(view)).toBe(0)
  })

  it('チェックボックス付きリストの内容先頭に移動する', () => {
    const view = createViewWithCursor('- [ ] item', 1, 0)
    smartLineStart(view)
    expect(getCursorPos(view)).toBe(6) // "- [ ] " の後
  })

  it('[?] [!] のチェックボックスも飛ばして内容先頭に移動する', () => {
    const view = createViewWithCursor('- [!] task', 1, 0)
    smartLineStart(view)
    expect(getCursorPos(view)).toBe(6)
  })

  it('インデント付きリストの内容先頭に移動する', () => {
    const view = createViewWithCursor('  - item', 1, 0)
    smartLineStart(view)
    expect(getCursorPos(view)).toBe(4) // "  - " の後
  })

  it('リストでない行ではfalseを返す', () => {
    const view = createViewWithCursor('normal text', 1, 0)
    const result = smartLineStart(view)
    expect(result).toBe(false)
  })
})

describe('smartSelectLine', () => {
  it('リストのコンテンツ部分を選択する', () => {
    const view = createViewWithCursor('- item', 1, 3)
    smartSelectLine(view)
    const sel = getSelection(view)
    expect(view.state.doc.sliceString(sel.from, sel.to)).toBe('item')
  })

  it('コンテンツ選択済みの場合は行全体を選択する', () => {
    const view = new EditorView({
      state: EditorState.create({
        doc: '- item',
        selection: { anchor: 2, head: 6 },
      }),
    })
    currentView = view
    smartSelectLine(view)
    const sel = getSelection(view)
    expect(sel.from).toBe(0)
    expect(sel.to).toBe(6)
  })

  it('チェックボックス付きリストのコンテンツを選択する', () => {
    const view = createViewWithCursor('- [ ] task', 1, 7)
    smartSelectLine(view)
    const sel = getSelection(view)
    expect(view.state.doc.sliceString(sel.from, sel.to)).toBe('task')
  })

  it('リストでない行は行全体を選択する', () => {
    const view = createViewWithCursor('normal text', 1, 3)
    smartSelectLine(view)
    const sel = getSelection(view)
    expect(view.state.doc.sliceString(sel.from, sel.to)).toBe('normal text')
  })

  it('インラインコードの内容を選択する', () => {
    const view = createViewWithCursor('text `code` more', 1, 7, [markdown()])
    smartSelectLine(view)
    const sel = getSelection(view)
    expect(view.state.doc.sliceString(sel.from, sel.to)).toBe('code')
  })

  it('コードブロックの内容を選択する', () => {
    const doc = '```\ncode line 1\ncode line 2\n```'
    const view = createViewWithCursor(doc, 2, 0, [markdown()])
    smartSelectLine(view)
    const sel = getSelection(view)
    const selectedText = view.state.doc.sliceString(sel.from, sel.to)
    expect(selectedText).toBe('code line 1\ncode line 2')
  })

  it('閉じていないコードブロックは最後の行まで内容として選択する', () => {
    // 入力中のフェンスはまだ閉じていない。最後の行は閉じのフェンスではない
    const unclosed = createViewWithCursor('```\ncode line 1\ncode line 2', 2, 0, [markdown()])
    smartSelectLine(unclosed)
    let sel = getSelection(unclosed)
    expect(unclosed.state.doc.sliceString(sel.from, sel.to)).toBe('code line 1\ncode line 2')
    unclosed.destroy()

    // リスト項目が先に終わって閉じないまま終わるフェンス
    const inList = createViewWithCursor('- a\n  ```\n  x\n  y\nb', 3, 2, [markdown()])
    smartSelectLine(inList)
    sel = getSelection(inList)
    expect(inList.state.doc.sliceString(sel.from, sel.to)).toBe('  x\n  y')
  })
})

describe('smartBackspace', () => {
  it('リストプレフィックス "- " を削除する', () => {
    const view = createViewWithCursor('- ', 1)
    const result = smartBackspace(view)
    expect(result).toBe(true)
    expect(getDocText(view)).toBe('')
    expect(getCursorPos(view)).toBe(0)
  })

  it('インデント付きリストプレフィックス "  - " を削除する', () => {
    const view = createViewWithCursor('  - ', 1)
    const result = smartBackspace(view)
    expect(result).toBe(true)
    expect(getDocText(view)).toBe('')
    expect(getCursorPos(view)).toBe(0)
  })

  it('チェックボックス付きリストプレフィックス "- [ ] " はチェックボックスのみ削除する', () => {
    const view = createViewWithCursor('- [ ] ', 1)
    const result = smartBackspace(view)
    expect(result).toBe(true)
    expect(getDocText(view)).toBe('- ')
    expect(getCursorPos(view)).toBe(2)
  })

  it('チェック済みチェックボックス "- [x] " はチェックボックスのみ削除する', () => {
    const view = createViewWithCursor('- [x] ', 1)
    const result = smartBackspace(view)
    expect(result).toBe(true)
    expect(getDocText(view)).toBe('- ')
    expect(getCursorPos(view)).toBe(2)
  })

  it('インデント付きチェックボックス "  - [ ] " はチェックボックスのみ削除する', () => {
    const view = createViewWithCursor('  - [ ] ', 1)
    const result = smartBackspace(view)
    expect(result).toBe(true)
    expect(getDocText(view)).toBe('  - ')
    expect(getCursorPos(view)).toBe(4)
  })

  it('リスト+引用 "- > " では "> " のみ削除して "- " を残す', () => {
    const view = createViewWithCursor('- > ', 1)
    const result = smartBackspace(view)
    expect(result).toBe(true)
    expect(getDocText(view)).toBe('- ')
    expect(getCursorPos(view)).toBe(2)
  })

  it('"- > " から2回backspaceで全削除する', () => {
    const view = createViewWithCursor('- > ', 1)
    smartBackspace(view)
    expect(getDocText(view)).toBe('- ')
    smartBackspace(view)
    expect(getDocText(view)).toBe('')
    expect(getCursorPos(view)).toBe(0)
  })

  it('インデント付きリスト+引用 "  - > " では "> " のみ削除する', () => {
    const view = createViewWithCursor('  - > ', 1)
    const result = smartBackspace(view)
    expect(result).toBe(true)
    expect(getDocText(view)).toBe('  - ')
    expect(getCursorPos(view)).toBe(4)
  })

  it('2行目の "- > " から2回backspaceで行ごと消える', () => {
    const view = createViewWithCursor('- first\n- > ', 2)
    smartBackspace(view)
    expect(getDocText(view)).toBe('- first\n- ')
    smartBackspace(view)
    expect(getDocText(view)).toBe('- first')
    expect(getCursorPos(view)).toBe(7)
  })

  it('引用継続行 "  > " を削除して前の行末に移動する', () => {
    const view = createViewWithCursor('- > aaa\n  > ', 2)
    const result = smartBackspace(view)
    expect(result).toBe(true)
    expect(getDocText(view)).toBe('- > aaa')
    expect(getCursorPos(view)).toBe(7)
  })

  it('引用プレフィックス "> " を削除する', () => {
    const view = createViewWithCursor('> ', 1)
    const result = smartBackspace(view)
    expect(result).toBe(true)
    expect(getDocText(view)).toBe('')
    expect(getCursorPos(view)).toBe(0)
  })

  it('1行目で内容がある行でもプレフィックス直後なら削除する', () => {
    const view = createViewWithCursor('- hello', 1, 2)
    const result = smartBackspace(view)
    expect(result).toBe(true)
    expect(getDocText(view)).toBe('hello')
    expect(getCursorPos(view)).toBe(0)
  })

  it('2行目で内容がある行ではプレフィックスを消して前の行末に結合する', () => {
    const view = createViewWithCursor('- first\n- hello', 2, 2)
    const result = smartBackspace(view)
    expect(result).toBe(true)
    expect(getDocText(view)).toBe('- firsthello')
    expect(getCursorPos(view)).toBe(7)
  })

  it('カーソルがプレフィックス直後でない場合はfalseを返す', () => {
    const view = createViewWithCursor('- hello', 1, 4)
    const result = smartBackspace(view)
    expect(result).toBe(false)
    expect(getDocText(view)).toBe('- hello')
  })

  it('リストでない行ではfalseを返す', () => {
    const view = createViewWithCursor('normal text', 1, 3)
    const result = smartBackspace(view)
    expect(result).toBe(false)
    expect(getDocText(view)).toBe('normal text')
  })

  it('選択範囲がある場合はfalseを返す', () => {
    const view = new EditorView({
      state: EditorState.create({
        doc: '- item',
        selection: { anchor: 0, head: 2 },
      }),
    })
    currentView = view
    const result = smartBackspace(view)
    expect(result).toBe(false)
  })

  it('2行目のリストプレフィックスを削除して前の行末に移動する', () => {
    const view = createViewWithCursor('- first\n- ', 2)
    const result = smartBackspace(view)
    expect(result).toBe(true)
    expect(getDocText(view)).toBe('- first')
    expect(getCursorPos(view)).toBe(7)
  })

  it('スキップ状態のチェックボックス "- [-] " はチェックボックスのみ削除する', () => {
    const view = createViewWithCursor('- [-] ', 1)
    const result = smartBackspace(view)
    expect(result).toBe(true)
    expect(getDocText(view)).toBe('- ')
    expect(getCursorPos(view)).toBe(2)
  })

  it('[?] [!] [X] のチェックボックスもチェックボックスのみ削除する', () => {
    for (const box of ['[?]', '[!]', '[X]']) {
      const view = createViewWithCursor(`- ${box} `, 1)
      expect(smartBackspace(view)).toBe(true)
      expect(getDocText(view)).toBe('- ')
      view.destroy()
    }
  })

  it('引用マーカーの後にスペースなし "> " ではなく ">" でも削除する', () => {
    const view = createViewWithCursor('>', 1)
    const result = smartBackspace(view)
    expect(result).toBe(true)
    expect(getDocText(view)).toBe('')
  })

  it('番号付きリスト "1. " を削除する', () => {
    const view = createViewWithCursor('1. ', 1)
    const result = smartBackspace(view)
    expect(result).toBe(true)
    expect(getDocText(view)).toBe('')
    expect(getCursorPos(view)).toBe(0)
  })

  it('番号付きリスト "10. " を2行目で削除して前の行末に移動する', () => {
    const view = createViewWithCursor('1. first\n10. ', 2)
    const result = smartBackspace(view)
    expect(result).toBe(true)
    expect(getDocText(view)).toBe('1. first')
    expect(getCursorPos(view)).toBe(8)
  })

  it('"* " マーカーを削除する', () => {
    const view = createViewWithCursor('* ', 1)
    const result = smartBackspace(view)
    expect(result).toBe(true)
    expect(getDocText(view)).toBe('')
  })

  it('"+ " マーカーを削除する', () => {
    const view = createViewWithCursor('+ ', 1)
    const result = smartBackspace(view)
    expect(result).toBe(true)
    expect(getDocText(view)).toBe('')
  })
})

describe('clearListItemBody', () => {
  it('プレーンテキストはプレフィックスまで削除する', () => {
    const view = createViewWithCursor('- aaa', 1, undefined, [markdown()])
    const result = clearListItemBody(view)
    expect(result).toBe(true)
    expect(getDocText(view)).toBe('- ')
  })

  it('インラインコードがカーソル直前にあればコード記法のみ削除する', () => {
    const view = createViewWithCursor('- aaa `b`', 1, undefined, [markdown()])
    const result = clearListItemBody(view)
    expect(result).toBe(true)
    expect(getDocText(view)).toBe('- aaa ')
  })

  it('インラインコードの後にテキストがあればテキスト部分のみ削除する', () => {
    const view = createViewWithCursor('- `b` ccc', 1, undefined, [markdown()])
    const result = clearListItemBody(view)
    expect(result).toBe(true)
    expect(getDocText(view)).toBe('- `b`')
  })

  it('リンク記法がカーソル直前にあればリンクのみ削除する', () => {
    const view = createViewWithCursor('- aaa [link](url)', 1, undefined, [markdown()])
    const result = clearListItemBody(view)
    expect(result).toBe(true)
    expect(getDocText(view)).toBe('- aaa ')
  })

  it('強調がカーソル直前にあれば強調のみ削除する', () => {
    const view = createViewWithCursor('- aaa **bold**', 1, undefined, [markdown()])
    const result = clearListItemBody(view)
    expect(result).toBe(true)
    expect(getDocText(view)).toBe('- aaa ')
  })

  it('斜体がカーソル直前にあれば斜体のみ削除する', () => {
    const view = createViewWithCursor('- aaa *emph*', 1, undefined, [markdown()])
    const result = clearListItemBody(view)
    expect(result).toBe(true)
    expect(getDocText(view)).toBe('- aaa ')
  })

  it('連続削除でチャンクごとに消える', () => {
    const view = createViewWithCursor('- aaa `b`', 1, undefined, [markdown()])
    clearListItemBody(view)
    expect(getDocText(view)).toBe('- aaa ')
    clearListItemBody(view)
    expect(getDocText(view)).toBe('- ')
  })

  it('カーソルがプレフィックス位置以前ならfalseを返す', () => {
    const view = createViewWithCursor('- aaa', 1, 1, [markdown()])
    const result = clearListItemBody(view)
    expect(result).toBe(false)
  })

  it('リストでない行ではfalseを返す', () => {
    const view = createViewWithCursor('normal text', 1, undefined, [markdown()])
    const result = clearListItemBody(view)
    expect(result).toBe(false)
  })

  it('画像記法がカーソル直前にあれば画像のみ削除する', () => {
    const view = createViewWithCursor('- aaa ![alt](img.png)', 1, undefined, [markdown()])
    const result = clearListItemBody(view)
    expect(result).toBe(true)
    expect(getDocText(view)).toBe('- aaa ')
  })

  it('複数の記法がある場合は最後のもののみ削除する', () => {
    const view = createViewWithCursor('- **bold** `code`', 1, undefined, [markdown()])
    const result = clearListItemBody(view)
    expect(result).toBe(true)
    expect(getDocText(view)).toBe('- **bold** ')
  })

  it('取り消し線がカーソル直前にあれば取り消し線のみ削除する', () => {
    const view = createViewWithCursor('- aaa ~~del~~', 1, undefined, [
      markdown({ extensions: [Strikethrough] }),
    ])
    const result = clearListItemBody(view)
    expect(result).toBe(true)
    expect(getDocText(view)).toBe('- aaa ')
  })

  it('ハイライトがカーソル直前にあればハイライトのみ削除する', () => {
    const view = createViewWithCursor('- aaa ==mark==', 1, undefined, [markdownLanguage()])
    expect(clearListItemBody(view)).toBe(true)
    expect(getDocText(view)).toBe('- aaa ')
  })

  it('ハイライトの中の強調にカーソルが接していれば内側の強調だけ削除する', () => {
    const view = createViewWithCursor('- ==a **b**==', 1, 11, [markdownLanguage()])
    expect(clearListItemBody(view)).toBe(true)
    expect(getDocText(view)).toBe('- ==a ==')
  })

  it('[?] [!] のチェックボックスもプレフィックスとして残す', () => {
    const view = createViewWithCursor('- [?] aaa\n- [!] bbb', 2, undefined, [markdown()])
    expect(clearListItemBody(view)).toBe(true)
    expect(getDocText(view)).toBe('- [?] aaa\n- [!] ')
  })
})

describe('pasteIntoList', () => {
  describe('クリップボードがリストブロックのとき', () => {
    it('空の項目行に貼ると、その行をブロックで置き換える', () => {
      const view = createViewWithCursor('- a\n  - ', 2, undefined, [markdown()])
      expect(pasteIntoList(view, '- b')).toBe(true)
      expect(getDocText(view)).toBe('- a\n  - b')
      expect(getCursorPos(view)).toBe(getDocText(view).length)
    })

    it('ブロック全体を貼り先のインデントに合わせて平行移動する', () => {
      const view = createViewWithCursor('- a\n  - \n- c', 2, undefined, [markdown()])
      expect(pasteIntoList(view, '- b\n  - b1\n    continued\n- b2')).toBe(true)
      expect(getDocText(view)).toBe('- a\n  - b\n    - b1\n      continued\n  - b2\n- c')
      const lastLine = view.state.doc.line(5)
      expect(getCursorPos(view)).toBe(lastLine.to)
    })

    it('貼り先より深いインデントのブロックは左へ寄せる', () => {
      const view = createViewWithCursor('- ', 1, undefined, [markdown()])
      expect(pasteIntoList(view, '    - b\n      - b1')).toBe(true)
      expect(getDocText(view)).toBe('- b\n  - b1')
    })

    it('行単位 cut の末尾改行と CRLF を取り除く', () => {
      const view = createViewWithCursor('- a\n  - ', 2, undefined, [markdown()])
      expect(pasteIntoList(view, '- b\r\n  - b1\r\n')).toBe(true)
      expect(getDocText(view)).toBe('- a\n  - b\n    - b1')
    })

    it('空のチェックボックス項目行も置き換える（チェックボックスは残らない）', () => {
      const view = createViewWithCursor('- [ ] ', 1, undefined, [markdown()])
      expect(pasteIntoList(view, '* b')).toBe(true)
      expect(getDocText(view)).toBe('* b')
    })

    it('カーソルが行頭にあっても空の項目行なら置き換える', () => {
      const view = createViewWithCursor('- a\n  - ', 2, 0, [markdown()])
      expect(pasteIntoList(view, '- b')).toBe(true)
      expect(getDocText(view)).toBe('- a\n  - b')
    })

    it('順序付きリストのブロックもマーカーを変えずに貼る', () => {
      const view = createViewWithCursor('- a\n  - ', 2, undefined, [markdown()])
      expect(pasteIntoList(view, '1. b\n2. c')).toBe(true)
      expect(getDocText(view)).toBe('- a\n  1. b\n  2. c')
    })

    it('中身のある項目行では何もしない（既定の貼り付けに任せる）', () => {
      const view = createViewWithCursor('- a', 1, undefined, [markdown()])
      expect(pasteIntoList(view, '- b')).toBe(false)
      expect(getDocText(view)).toBe('- a')
    })

    it('範囲選択中は何もしない', () => {
      const view = createViewWithCursor('- ', 1, undefined, [markdown()])
      view.dispatch({ selection: { anchor: 0, head: 2 } })
      expect(pasteIntoList(view, '- b')).toBe(false)
      expect(getDocText(view)).toBe('- ')
    })

    it('非リスト行では何もしない', () => {
      const view = createViewWithCursor('hello', 1, undefined, [markdown()])
      expect(pasteIntoList(view, '- b')).toBe(false)
      expect(getDocText(view)).toBe('hello')
    })

    it('コードフェンス内のリストに見える行では何もしない', () => {
      const view = createViewWithCursor('```\n- \n```', 2, undefined, [markdown()])
      expect(pasteIntoList(view, '- b')).toBe(false)
      expect(getDocText(view)).toBe('```\n- \n```')
    })

    it('リスト項目の後に裸の段落が続くブロックは、二重マーカーを避けて何もしない', () => {
      const view = createViewWithCursor('- ', 1, undefined, [markdown()])
      expect(pasteIntoList(view, '- b\nplain')).toBe(false)
      expect(getDocText(view)).toBe('- ')
    })

    it('1 行目より浅い項目を含むブロックでは何もしない', () => {
      const view = createViewWithCursor('- ', 1, undefined, [markdown()])
      expect(pasteIntoList(view, '  - b\n- c')).toBe(false)
      expect(getDocText(view)).toBe('- ')
    })
  })

  describe('クリップボードがプレーンテキストのとき（従来の動作）', () => {
    it('複数行なら 2 行目以降に現在行のプレフィックスを付ける', () => {
      const view = createViewWithCursor('- a\n  - ', 2, undefined, [markdown()])
      expect(pasteIntoList(view, 'x\ny\n\nz')).toBe(true)
      expect(getDocText(view)).toBe('- a\n  - x\n  - y\n\n  - z')
    })

    it('1 行だけなら何もしない', () => {
      const view = createViewWithCursor('- ', 1, undefined, [markdown()])
      expect(pasteIntoList(view, 'x')).toBe(false)
    })

    it('空文字なら何もしない', () => {
      const view = createViewWithCursor('- ', 1, undefined, [markdown()])
      expect(pasteIntoList(view, '')).toBe(false)
    })
  })
})

describe('番号付きリストの [ ] はチェックボックスとして扱わない', () => {
  it('Enter で空アイテムとして消さない', () => {
    const view = createViewWithCursor('1. a\n2. [ ] ', 2)
    expect(handleEnterKey(view)).toBe(false)
    expect(getDocText(view)).toBe('1. a\n2. [ ] ')
  })

  it('[ ] の直後のスペース入力を無視しない', () => {
    const view = createViewWithCursor('1. [ ] item', 1, 7, [ignoreSpaceAfterListPrefix])
    const handlers = view.state.facet(EditorView.inputHandler)
    const insert = () => view.state.update({ changes: { from: 7, insert: ' ' } })
    expect(handlers.some((h) => h(view, 7, 7, ' ', insert))).toBe(false)
  })

  it('行頭移動と内容選択は [ ] を内容に含める', () => {
    const start = createViewWithCursor('1. [ ] task', 1, 0)
    smartLineStart(start)
    expect(getCursorPos(start)).toBe(3)
    start.destroy()

    const select = createViewWithCursor('1. [ ] task', 1, 0)
    smartSelectLine(select)
    expect(getSelection(select)).toEqual({ from: 3, to: 11 })
  })

  it('Backspace で [ ] だけを消す特別扱いをしない', () => {
    const view = createViewWithCursor('1. [ ] ', 1)
    expect(smartBackspace(view)).toBe(false)
  })

  it('本文の削除では [ ] も本文として消す', () => {
    const view = createViewWithCursor('1. [ ] aaa', 1, undefined, [markdown()])
    expect(clearListItemBody(view)).toBe(true)
    expect(getDocText(view)).toBe('1. ')
  })

  it('[ ] だけの項目行は空の項目行として貼り付けで置き換えない', () => {
    const view = createViewWithCursor('1. [ ] ', 1, undefined, [markdown()])
    expect(pasteIntoList(view, '1. b')).toBe(false)
  })
})

describe('] の直後に空白が無ければチェックボックスとして扱わない', () => {
  it('Backspace で [ ] だけを消す特別扱いをしない', () => {
    const view = createViewWithCursor('- [ ]a', 1, 5)
    expect(smartBackspace(view)).toBe(false)
  })

  it('行頭移動は [ ] を内容に含める', () => {
    const view = createViewWithCursor('- [ ]a', 1, 0)
    smartLineStart(view)
    expect(getCursorPos(view)).toBe(2)
  })
})

describe('コードブロックの中ではリスト操作をしない', () => {
  const fenced = (body: string) => `\`\`\`\n${body}\n\`\`\``
  const md = [markdownLanguage()]

  it('Enter は既定の改行に任せる（フェンス・リスト内のフェンス・インデントのコードブロック）', () => {
    for (const [doc, line, col] of [
      [fenced('- '), 2, undefined],
      [fenced('- [ ] '), 2, undefined],
      [fenced('- b'), 2, 2],
      [fenced('1. b'), 2, 3],
      ['- a\n  ```\n  - \n  ```', 3, undefined],
      ['text\n\n    - ', 3, undefined],
    ] as const) {
      const view = createViewWithCursor(doc, line, col, md)
      expect(handleEnterKey(view), doc).toBe(false)
      view.destroy()
    }
  })

  it('プレフィックス直後のスペース入力を無視しない', () => {
    const view = createViewWithCursor(fenced('- item'), 2, 2, [...md, ignoreSpaceAfterListPrefix])
    const handlers = view.state.facet(EditorView.inputHandler)
    const insert = () => view.state.update({ changes: { from: 6, insert: ' ' } })
    expect(handlers.some((h) => h(view, 6, 6, ' ', insert))).toBe(false)
  })

  it('Tab / Shift-Tab は既定の動作に任せ、複数行ではコードブロックの行を変えない', () => {
    const tab = createViewWithCursor(fenced('- a'), 2, undefined, md)
    expect(handleTab(tab)).toBe(false)
    tab.destroy()

    const shiftTab = createViewWithCursor(fenced('  - a'), 2, undefined, md)
    expect(handleShiftTab(shiftTab)).toBe(false)
    shiftTab.destroy()

    const doc = `- a\n${fenced('- b')}`
    const multi = createViewWithCursor(doc, 1, 0, md)
    multi.dispatch({ selection: { anchor: 0, head: doc.length } })
    expect(handleTab(multi)).toBe(true)
    expect(getDocText(multi)).toBe(`  - a\n${fenced('- b')}`)
  })

  it('Ctrl-a・本文の削除・項目の削除・Backspace は何もしない', () => {
    for (const [command, body] of [
      [smartLineStart, '- a'],
      [clearListItemBody, '- aaa'],
      [deleteListItem, '- a'],
      [smartBackspace, '- '],
      [smartBackspace, '- [ ] '],
      [smartBackspace, '> '],
    ] as const) {
      const view = createViewWithCursor(fenced(body), 2, undefined, md)
      expect(command(view), body).toBe(false)
      expect(getDocText(view)).toBe(fenced(body))
      view.destroy()
    }
  })

  it('インデントのコードブロックでは行選択がリストの内容だけを選ばない', () => {
    const view = createViewWithCursor('text\n\n    - a', 3, 0, md)
    smartSelectLine(view)
    expect(getSelection(view)).toEqual({ from: 6, to: 13 })
  })

  it('インデントのコードブロックの中の空の項目行にも貼り付けない', () => {
    const view = createViewWithCursor('text\n\n    - ', 3, undefined, md)
    expect(pasteIntoList(view, '- b')).toBe(false)
  })
})

describe('パーサと同じ規則で判定する', () => {
  it('行選択はバッククォートの数が合うところまでをインラインコードとする', () => {
    const view = createViewWithCursor('x `a``b` y', 1, 3, [markdown()])
    smartSelectLine(view)
    const sel = getSelection(view)
    expect(view.state.doc.sliceString(sel.from, sel.to)).toBe('a``b')
  })

  it('水平線の行は Tab でリストとしてインデントしない', () => {
    const view = createViewWithCursor('- - -', 1)
    expect(handleTab(view)).toBe(false)
  })
})
