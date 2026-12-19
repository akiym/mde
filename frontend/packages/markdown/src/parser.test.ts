import { describe, expect, it } from 'vitest'

import { parseMarkdown, preloadCodeLanguages } from './parser.ts'

/** Highlight ノードが覆う文字列 */
const highlights = (doc: string) => {
  const found: string[] = []
  parseMarkdown(doc).iterate({
    enter(n) {
      if (n.name === 'Highlight') found.push(doc.slice(n.from, n.to))
    },
  })
  return found
}

describe('Highlight', () => {
  it('==…== を Highlight にし、両端の == を HighlightMark にする', () => {
    const tree = parseMarkdown('a ==b== c')
    const node = tree.resolveInner(4, 1)
    expect([node.name, node.from, node.to]).toEqual(['Highlight', 2, 7])
    expect(node.getChildren('HighlightMark').map((m) => [m.from, m.to])).toEqual([
      [2, 4],
      [5, 7],
    ])
  })

  it('単語の途中や句読点に囲まれていても開閉できる', () => {
    expect(highlights('foo==bar==baz')).toEqual(['==bar=='])
    expect(highlights('"==a=="')).toEqual(['==a=='])
  })

  it('== の内側が空白に接していると開閉しない', () => {
    expect(highlights('== a ==')).toEqual([])
    expect(highlights('a == b == c')).toEqual([])
    expect(highlights('==a ==')).toEqual([])
  })

  it('閉じていない == や 1 つだけの = は Highlight にしない', () => {
    expect(highlights('==a')).toEqual([])
    expect(highlights('=a=')).toEqual([])
  })

  it('強調と入れ子にできる', () => {
    expect(highlights('**==a==**')).toEqual(['==a=='])
    expect(highlights('==**a**==')).toEqual(['==**a**=='])
  })

  it('インラインコードとコードフェンスの中では Highlight にしない', () => {
    expect(highlights('`==a==`')).toEqual([])
    expect(highlights('```\n==a==\n```')).toEqual([])
  })

  it('段落の中なら行をまたげる', () => {
    expect(highlights('==a\nb==')).toEqual(['==a\nb=='])
    expect(highlights('==a\n\nb==')).toEqual([])
  })
})

describe('parseMarkdown', () => {
  it('見出しと Highlight と取り消し線を含む木を返す', () => {
    const tree = parseMarkdown('# A ==b== ~~c~~')
    const names: string[] = []
    tree.iterate({ enter: (n) => void names.push(n.name) })
    expect(names).toContain('ATXHeading1')
    expect(names).toContain('Highlight')
    expect(names).toContain('Strikethrough')
  })

  it('言語を前読みするとコードフェンスの中に言語の木ができる', async () => {
    // 位置 12 は `a`(変数名)。前読み前は言語の木が無く、入れ子の位置は名前の無い空の木になる
    const doc = '```js\nconst a = 1\n```'
    const before = parseMarkdown(doc)
    expect(before.resolveInner(12, 1).name).toBe('')
    expect(before.resolve(12, 1).name).toBe('CodeText')

    await preloadCodeLanguages(doc)
    const after = parseMarkdown(doc)
    expect(after.resolveInner(12, 1).name).toBe('VariableDefinition')
  })

  it('未知の言語でも失敗しない', async () => {
    await expect(preloadCodeLanguages('```no-such-language\nx\n```')).resolves.toBe(false)
    expect(parseMarkdown('```no-such-language\nx\n```').resolveInner(20, 1).name).toBe('CodeText')
  })

  it('ロード済みの言語だけなら false を返す', async () => {
    const doc = '```js\nx\n```'
    await preloadCodeLanguages(doc)
    await expect(preloadCodeLanguages(doc)).resolves.toBe(false)
  })
})

/** Document 直下のノード名 */
const topLevel = (doc: string) => {
  const names: string[] = []
  parseMarkdown(doc)
    .topNode.cursor()
    .iterate((n) => {
      if (n.name === 'Document') return true
      names.push(n.name)
      return false
    })
  return names
}

describe('表の直後の ---', () => {
  it('表の直後の --- は setext 見出しの下線ではなく水平線にする（GFM の挙動）', () => {
    expect(topLevel('| a | b |\n|---|---|\n| c | d |\n---')).toEqual([
      'Paragraph',
      'HorizontalRule',
    ])
    expect(topLevel('| a | b |\n|:--|--:|\n----  ')).toEqual(['Paragraph', 'HorizontalRule'])
  })

  it('段落や、| で始まるだけで表でない段落の --- は setext 見出しのまま', () => {
    expect(topLevel('para\n---')).toEqual(['SetextHeading2'])
    expect(topLevel('| a | b |\n| c | d |\n---')).toEqual(['SetextHeading2'])
    // 見出し行と区切り行の列数が違えば表ではない
    expect(topLevel('| a | b |\n|---|\n---')).toEqual(['SetextHeading2'])
  })

  it('表の前に段落の行があっても、直後の --- は水平線にする', () => {
    expect(topLevel('text\n| a | b |\n|---|---|\n| c | d |\n---')).toEqual([
      'Paragraph',
      'HorizontalRule',
    ])
  })

  it('表を含む段落の -- や = や === も setext 見出しの下線にしない', () => {
    // GFM では表の後のこれらの行は表の行になり、見出しにはならない
    expect(topLevel('| a | b |\n|---|---|\n--')).toEqual(['Paragraph', 'Paragraph'])
    expect(topLevel('| a | b |\n|---|---|\n=')).toEqual(['Paragraph', 'Paragraph'])
    expect(topLevel('| a | b |\n|---|---|\n| c | d |\nnext\n===')).toEqual([
      'Paragraph',
      'Paragraph',
    ])
  })

  it('表と下線の間に | で始まらない行があっても、表を含む段落の --- は水平線にする', () => {
    expect(topLevel('| a | b |\n|---|---|\ntext\n---')).toEqual(['Paragraph', 'HorizontalRule'])
    // 4 桁以上字下げした行は段落の継続行になる
    expect(topLevel('| a |\n|---|\n    code\n---')).toEqual(['Paragraph', 'HorizontalRule'])
  })

  it('全角空白で始まる | の行は表の行にしない（tableSource と同じ判定）', () => {
    expect(topLevel('\u3000| a | b |\n|---|---|\n---')).toEqual(['SetextHeading2'])
    expect(topLevel('| a | b |\n\u3000|---|---|\n---')).toEqual(['SetextHeading2'])
  })
})

describe('表を含む段落の下線（引用の中）', () => {
  it('引用の中でも、表を含む段落を見出しにしない', () => {
    const names: string[] = []
    parseMarkdown('> | a |\n> |---|\n> next\n> ===').iterate({
      enter: (n) => void names.push(n.name),
    })
    expect(names.filter((n) => n === 'Paragraph' || n.startsWith('Setext'))).toEqual([
      'Paragraph',
      'Paragraph',
    ])
  })
})

/** QuoteMark の [from, to] */
const quoteMarks = (doc: string) => {
  const marks: [number, number][] = []
  parseMarkdown(doc).iterate({
    enter(n) {
      if (n.name === 'QuoteMark') marks.push([n.from, n.to])
    },
  })
  return marks
}

describe('引用の中の setext 見出し', () => {
  it('下線の行の > も QuoteMark にする', () => {
    // @lezer/markdown の SetextHeading は下線の行の引用記号を木に入れない
    expect(quoteMarks('> a\n> ---\n> b')).toEqual([
      [0, 1],
      [4, 5],
      [10, 11],
    ])
    expect(quoteMarks('> a\n> b\n> ===')).toEqual([
      [0, 1],
      [4, 5],
      [8, 9],
    ])
    expect(quoteMarks('> > a\n> > ===')).toEqual([
      [0, 1],
      [2, 3],
      [6, 7],
      [8, 9],
    ])
  })

  it('見出しの範囲と下線の HeaderMark は変えない', () => {
    const heading = parseMarkdown('> a\n> ---').resolveInner(2, 1)
    expect([heading.name, heading.from, heading.to]).toEqual(['SetextHeading2', 2, 9])
    expect(heading.getChildren('HeaderMark').map((m) => [m.from, m.to])).toEqual([[6, 9]])
  })

  it('遅延継続行の === は見出しの下線にしない', () => {
    const names: string[] = []
    parseMarkdown('> > a\n> ===').iterate({ enter: (n) => void names.push(n.name) })
    expect(names.some((n) => n.startsWith('Setext'))).toBe(false)
    expect(quoteMarks('> > a\n> ===')).toEqual([
      [0, 1],
      [2, 3],
      [6, 7],
    ])
  })
})

describe('フロントマター', () => {
  /** 子の [名前, from, to] */
  const children = (doc: string, name: string) => {
    let found: [string, number, number][] | null = null
    parseMarkdown(doc).iterate({
      enter(n) {
        if (n.name !== name || found) return
        found = []
        for (let c = n.node.firstChild; c; c = c.nextSibling) found.push([c.name, c.from, c.to])
      },
    })
    return found
  }

  it('文書の先頭の --- で囲んだ YAML をフロントマターにする', () => {
    const doc = '---\ntitle: x\ntags: [a, b]\n---\n# 見出し'
    expect(topLevel(doc)).toEqual(['FrontMatter', 'ATXHeading1'])
    expect(children(doc, 'FrontMatter')).toEqual([
      ['FrontMatterMark', 0, 3],
      ['FrontMatterContent', 4, 25],
      ['FrontMatterMark', 26, 29],
    ])
    // YAML の文書の終わり(...)でも閉じる
    expect(topLevel('---\ntitle: x\n...\nbody')).toEqual(['FrontMatter', 'Paragraph'])
    // キーだけの行(値が次の行の配列)
    expect(topLevel('---\ntags:\n  - a\n---')).toEqual(['FrontMatter'])
  })

  it('閉じていないフロントマターは文末まで(入力中のコードフェンスと同じ)', () => {
    expect(topLevel('---\ntitle: x\nbody')).toEqual(['FrontMatter'])
  })

  it('2 行目が YAML のキーでなければフロントマターにしない（先頭の水平線やスライドの区切り）', () => {
    expect(topLevel('---\n# スライド\n---\n# 次')).toEqual([
      'HorizontalRule',
      'ATXHeading1',
      'HorizontalRule',
      'ATXHeading1',
    ])
    expect(topLevel('---\n\ntitle: x\n---')).toEqual(['HorizontalRule', 'SetextHeading2'])
    expect(topLevel('---\nhttps://example.com\n---')).toEqual(['HorizontalRule', 'SetextHeading2'])
  })

  it('文書の先頭でなければフロントマターにしない', () => {
    expect(topLevel('a\n\n---\ntitle: x\n---')).toEqual([
      'Paragraph',
      'HorizontalRule',
      'SetextHeading2',
    ])
    expect(topLevel('> ---\n> title: x\n> ---')).toEqual(['Blockquote'])
  })
})
