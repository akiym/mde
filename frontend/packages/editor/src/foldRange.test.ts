import { markdownLanguage } from '@akiym/mde-markdown'
import { EditorState } from '@codemirror/state'
import { describe, it, expect } from 'vitest'

import {
  parseListItem,
  parseHeading,
  calculateFoldRangeForList,
  calculateFoldRangeForHeading,
  calculateFoldRange,
} from './foldRange.ts'

function createEditorState(doc: string): EditorState {
  return EditorState.create({ doc })
}

describe('parseListItem', () => {
  it('ハイフンリストをパースできる', () => {
    expect(parseListItem('- item')).toEqual({ type: 'list', indent: 0 })
  })

  it('アスタリスクリストをパースできる', () => {
    expect(parseListItem('* item')).toEqual({ type: 'list', indent: 0 })
  })

  it('プラスリストをパースできる', () => {
    expect(parseListItem('+ item')).toEqual({ type: 'list', indent: 0 })
  })

  it('インデントされたリストをパースできる', () => {
    expect(parseListItem('  - nested item')).toEqual({ type: 'list', indent: 2 })
  })

  it('リストでない行はnullを返す', () => {
    expect(parseListItem('normal text')).toBeNull()
    expect(parseListItem('# heading')).toBeNull()
    expect(parseListItem('')).toBeNull()
  })

  it('マーカー後にスペースがない場合はnullを返す', () => {
    expect(parseListItem('-item')).toBeNull()
    expect(parseListItem('-')).toBeNull()
  })

  it('順序付きリストをパースできる', () => {
    expect(parseListItem('1. item')).toEqual({ type: 'list', indent: 0 })
  })

  it('複数桁の順序付きリストをパースできる', () => {
    expect(parseListItem('10. item')).toEqual({ type: 'list', indent: 0 })
  })

  it('インデントされた順序付きリストをパースできる', () => {
    expect(parseListItem('  1. nested item')).toEqual({ type: 'list', indent: 2 })
  })
})

describe('parseHeading', () => {
  it('h1をパースできる', () => {
    expect(parseHeading('# Heading')).toEqual({ type: 'heading', level: 1 })
  })

  it('h2をパースできる', () => {
    expect(parseHeading('## Heading')?.level).toBe(2)
  })

  it('h3をパースできる', () => {
    expect(parseHeading('### Heading')?.level).toBe(3)
  })

  it('h6をパースできる', () => {
    expect(parseHeading('###### Heading')?.level).toBe(6)
  })

  it('7つ以上の#はパースしない', () => {
    expect(parseHeading('####### Heading')).toBeNull()
  })

  it('#の後にスペースがない場合はnullを返す', () => {
    expect(parseHeading('#Heading')).toBeNull()
    expect(parseHeading('##Heading')).toBeNull()
  })

  it('見出しでない行はnullを返す', () => {
    expect(parseHeading('normal text')).toBeNull()
    expect(parseHeading('- list item')).toBeNull()
    expect(parseHeading('')).toBeNull()
  })
})

describe('calculateFoldRangeForList', () => {
  it('子要素がある場合は折りたたみ範囲を返す', () => {
    const doc = `- parent
  - child1
  - child2`
    const state = createEditorState(doc)
    const item = parseListItem('- parent')!

    const result = calculateFoldRangeForList(state, 1, item)

    expect(result).not.toBeNull()
    // 親の行は残し、行末から子の終わりまでを隠す
    expect(result?.from).toBe('- parent'.length)
    expect(result?.to).toBe(doc.length)
  })

  it('子要素がない場合はnullを返す', () => {
    const doc = `- item1
- item2`
    const state = createEditorState(doc)
    const item = parseListItem('- item1')!

    const result = calculateFoldRangeForList(state, 1, item)

    expect(result).toBeNull()
  })

  it('空行で折りたたみが終了する', () => {
    const doc = `- parent
  - child

- next`
    const state = createEditorState(doc)
    const item = parseListItem('- parent')!

    const result = calculateFoldRangeForList(state, 1, item)

    expect(result).not.toBeNull()
    const line2 = state.doc.line(2)
    expect(result?.to).toBe(line2.to)
  })

  it('同じインデントのリストで折りたたみが終了する', () => {
    const doc = `- parent
  - child
- sibling`
    const state = createEditorState(doc)
    const item = parseListItem('- parent')!

    const result = calculateFoldRangeForList(state, 1, item)

    expect(result).not.toBeNull()
    const line2 = state.doc.line(2)
    expect(result?.to).toBe(line2.to)
  })

  it('深くネストされたリストを折りたためる', () => {
    const doc = `- level1
  - level2
    - level3
      - level4`
    const state = createEditorState(doc)
    const item = parseListItem('- level1')!

    const result = calculateFoldRangeForList(state, 1, item)

    expect(result).not.toBeNull()
    expect(result?.to).toBe(doc.length)
  })

  it('リスト以外のコンテンツも子として含む', () => {
    const doc = `- parent
  some text
  more text`
    const state = createEditorState(doc)
    const item = parseListItem('- parent')!

    const result = calculateFoldRangeForList(state, 1, item)

    expect(result).not.toBeNull()
    expect(result?.to).toBe(doc.length)
  })

  it('順序付きリストを折りたためる', () => {
    const doc = `1. a
2. b
  1. c`
    const state = createEditorState(doc)
    const line2 = state.doc.line(2)
    const item = parseListItem(line2.text)!

    const result = calculateFoldRangeForList(state, 2, item)

    expect(result).not.toBeNull()
    expect(result?.from).toBe(line2.to)
    expect(result?.to).toBe(doc.length)
  })

  it('順序付きリストの親子関係を正しく認識する', () => {
    const doc = `1. parent
  1. child1
  2. child2
2. sibling`
    const state = createEditorState(doc)
    const item = parseListItem('1. parent')!

    const result = calculateFoldRangeForList(state, 1, item)

    expect(result).not.toBeNull()
    const line3 = state.doc.line(3)
    expect(result?.to).toBe(line3.to)
  })
})

describe('calculateFoldRangeForHeading', () => {
  it('同じレベルの見出しまで折りたためる', () => {
    const doc = `# Heading 1
content
## Heading 2
# Heading 1 again`
    const state = createEditorState(doc)
    const item = parseHeading('# Heading 1')!

    const result = calculateFoldRangeForHeading(state, 1, item)

    expect(result).not.toBeNull()
    const line3 = state.doc.line(3)
    expect(result?.to).toBe(line3.to)
  })

  it('下位レベルの見出しは含む', () => {
    const doc = `# Heading 1
## Heading 2
### Heading 3`
    const state = createEditorState(doc)
    const item = parseHeading('# Heading 1')!

    const result = calculateFoldRangeForHeading(state, 1, item)

    expect(result).not.toBeNull()
    expect(result?.to).toBe(doc.length)
  })

  it('ドキュメント末尾まで折りたためる', () => {
    const doc = `# Heading
content
more content`
    const state = createEditorState(doc)
    const item = parseHeading('# Heading')!

    const result = calculateFoldRangeForHeading(state, 1, item)

    expect(result).not.toBeNull()
    expect(result?.to).toBe(doc.length)
  })

  it('子要素がない場合はnullを返す', () => {
    const doc = `# Heading`
    const state = createEditorState(doc)
    const item = parseHeading('# Heading')!

    const result = calculateFoldRangeForHeading(state, 1, item)

    expect(result).toBeNull()
  })

  it('h2の後にh1が来ると折りたたみが終了する', () => {
    const doc = `## Sub heading
content
# Main heading`
    const state = createEditorState(doc)
    const item = parseHeading('## Sub heading')!

    const result = calculateFoldRangeForHeading(state, 1, item)

    expect(result).not.toBeNull()
    const line2 = state.doc.line(2)
    expect(result?.to).toBe(line2.to)
  })
})

describe('calculateFoldRange', () => {
  it('リストアイテムの折りたたみ範囲を計算できる', () => {
    const doc = `- parent
  - child`
    const state = createEditorState(doc)

    const result = calculateFoldRange(state, 1)

    expect(result).not.toBeNull()
    expect(result?.to).toBe(doc.length)
  })

  it('見出しの折りたたみ範囲を計算できる', () => {
    const doc = `# Heading
content`
    const state = createEditorState(doc)

    const result = calculateFoldRange(state, 1)

    expect(result).not.toBeNull()
    expect(result?.to).toBe(doc.length)
  })

  it('折りたたみ可能でない行はnullを返す', () => {
    const doc = `normal text
more text`
    const state = createEditorState(doc)

    const result = calculateFoldRange(state, 1)

    expect(result).toBeNull()
  })

  it('子要素がないリストはnullを返す', () => {
    const doc = `- item1
- item2`
    const state = createEditorState(doc)

    const result = calculateFoldRange(state, 1)

    expect(result).toBeNull()
  })
})

describe('コードブロックの中の見出しやリストに見える行', () => {
  const rangeLines = (doc: string, lineNumber: number) => {
    const state = EditorState.create({ doc, extensions: [markdownLanguage()] })
    const range = calculateFoldRange(state, lineNumber)
    return range && [state.doc.lineAt(range.from).number, state.doc.lineAt(range.to).number]
  }

  it('見出しの折りたたみはコードブロックの中の # で終わらない', () => {
    expect(rangeLines('# A\n```sh\n# comment\n```\ntext\n# B', 1)).toEqual([1, 5])
  })

  it('インデントのコードブロックの行は折りたためない', () => {
    expect(rangeLines('text\n\n    - a\n      b', 3)).toBeNull()
    expect(rangeLines('text\n\n    # a\n    b', 3)).toBeNull()
  })

  it('リストの折りたたみはコードブロックを途中で切らない', () => {
    expect(rangeLines('- a\n  - b\n  ```\n  - x\n  ```', 2)).toBeNull()
    expect(rangeLines('- a\n  b\n```\n- x\n```', 1)).toEqual([1, 2])
    expect(rangeLines('- a\n  - b\n    ```\n    - x\n    ```\n  - c', 2)).toEqual([2, 5])
  })
})

describe('setext 見出し（=== / ---）の折りたたみ', () => {
  const rangeLines = (doc: string, lineNumber: number) => {
    const state = EditorState.create({ doc, extensions: [markdownLanguage()] })
    const range = calculateFoldRange(state, lineNumber)
    return range && [state.doc.lineAt(range.from).number, state.doc.lineAt(range.to).number]
  }
  // 段落の直後の行は段落に続くので、見出しの前には空行が要る（body\nSub\n--- は 2 行の見出し）
  const doc = 'Title\n=====\nbody\n\nSub\n---\nbody2\n# Next\nx'

  it('本文の先頭行から、同じレベル以下の次の見出しの手前まで折りたためる', () => {
    expect(rangeLines(doc, 1)).toEqual([1, 7])
    expect(rangeLines(doc, 5)).toEqual([5, 7])
  })

  it('下線の行や本文の続きの行は折りたたみの起点にしない', () => {
    expect(rangeLines(doc, 2)).toBeNull()
    expect(rangeLines(doc, 6)).toBeNull()
    expect(rangeLines('A\nB\n---\nbody', 2)).toBeNull()
    expect(rangeLines('A\nB\n---\nbody', 1)).toEqual([1, 4])
  })

  it('ATX 見出しの折りたたみは setext 見出しで終わる', () => {
    expect(rangeLines('# A\nbody\n\nB\n===\nmore', 1)).toEqual([1, 3])
    expect(rangeLines('## A\nbody\n\nB\n---\nmore', 1)).toEqual([1, 3])
  })
})

describe('水平線はリスト項目として折りたたまない', () => {
  it('parseListItem は水平線を除く', () => {
    expect(parseListItem('* * *')).toBeNull()
    expect(parseListItem('- - -')).toBeNull()
  })
})
