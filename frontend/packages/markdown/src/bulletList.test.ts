import { describe, expect, it } from 'vitest'

import { bulletListSource, matchListMarker } from './bulletList.ts'
import { listItemLines } from './listLines.ts'
import { preloadCodeLanguages } from './parser.ts'
import { makeContext, type ContextOptions } from './test/context.ts'

/** 置き換えたマーカーの [行番号, widget の key] */
const markers = (source: string, options: ContextOptions = {}) => {
  const ctx = makeContext(source, options)
  return bulletListSource(ctx)
    .filter((d) => d.kind !== 'line')
    .map((d) => {
      if (d.kind !== 'replace' || !d.widget) throw new Error('replace widget を期待')
      return [ctx.doc.lineAt(d.from).number, d.widget.key]
    })
}

/** 行ごとのぶら下げインデント(折り返した行がリスト記号の内側から始まるための幅) */
const indents = (source: string, options: ContextOptions = {}) =>
  bulletListSource(makeContext(source, options))
    .filter((d) => d.kind === 'line')
    .map((d) => [d.line, d.class, d.attrs?.style])

describe('matchListMarker', () => {
  it('-・*・+を順序なしリストとして認識する', () => {
    const unordered = { indent: 0, offset: 0, contentOffset: 2, ordered: false }
    expect(matchListMarker('- a')).toEqual({ ...unordered, marker: '-' })
    expect(matchListMarker('* a')).toEqual({ ...unordered, marker: '*' })
    expect(matchListMarker('+ a')).toEqual({ ...unordered, marker: '+' })
  })

  it('数字とピリオドを順序付きリストとして認識する', () => {
    expect(matchListMarker('12. a')).toEqual({
      indent: 0,
      offset: 0,
      contentOffset: 4,
      marker: '12.',
      ordered: true,
    })
  })

  it('数字と閉じ括弧も順序付きリストとして認識する（CommonMark）', () => {
    expect(matchListMarker('3) a')).toEqual({
      indent: 0,
      offset: 0,
      contentOffset: 3,
      marker: '3)',
      ordered: true,
    })
  })

  it('インデント幅と、記号と中身の位置を返す', () => {
    expect(matchListMarker('    -   a')).toMatchObject({ indent: 4, offset: 4, contentOffset: 8 })
  })

  it('引用の中のリストは > と空白 1 つを剥がした残りで見る', () => {
    expect(matchListMarker('> - a')).toEqual({
      indent: 0,
      offset: 2,
      contentOffset: 4,
      marker: '-',
      ordered: false,
    })
    expect(matchListMarker('> >   1. a')).toMatchObject({ indent: 2, offset: 6, contentOffset: 9 })
    expect(matchListMarker('>- a')).toMatchObject({ indent: 0, offset: 1 })
    expect(matchListMarker('> - - -')).toBeNull()
  })

  it('マーカーの後に空白がない行はリストではない', () => {
    expect(matchListMarker('-a')).toBeNull()
    expect(matchListMarker('1.a')).toBeNull()
  })

  it('リストでない行はnullを返す', () => {
    expect(matchListMarker('plain text')).toBeNull()
  })
})

describe('bulletListSource', () => {
  describe('引用の中のリスト', () => {
    it('> の後ろのリスト記号も置き換え、深さは引用の中身の字下げで決める', () => {
      expect(markers('> - a\n>   - b\n> > 1. c')).toEqual([
        [1, 'bullet:0'],
        [2, 'bullet:1'],
        [3, 'ordered:1'],
      ])
    })

    it('リストの中の引用の中のリスト(- > - a)は対象にしない', () => {
      expect(markers('- > - a')).toEqual([[1, 'bullet:0']])
    })

    it('番号は引用の中でも同じリストで続く', () => {
      expect(markers('> 1. a\n> 1. b')).toEqual([
        [1, 'ordered:1'],
        [2, 'ordered:2'],
      ])
    })
  })

  describe('折り返した行が記号の内側から始まるように、中身の始まる桁まで行をぶら下げインデントにする', () => {
    it('記号と後ろの空白の幅', () => {
      expect(indents('- a\n  1. b')).toEqual([
        [1, 'cm-list-line', '--mde-list-indent: 2ch'],
        [2, 'cm-list-line', '--mde-list-indent: 5ch'],
      ])
    })

    it('引用の罫線(2ch)とタブ(tab-size 4)の幅を足す', () => {
      expect(indents('>- a\n-\t1 b')).toEqual([
        [1, 'cm-list-line', '--mde-list-indent: 4ch'],
        [2, 'cm-list-line', '--mde-list-indent: 4ch'],
      ])
    })

    it('カーソルのある行は記号を生のまま見せるが、折り返しの位置が動かないようにインデントは付ける', () => {
      expect(indents('- a', { cursorLine: 1 })).toEqual([
        [1, 'cm-list-line', '--mde-list-indent: 2ch'],
      ])
      // 生のまま見せる引用の > は文字のままの幅
      expect(indents('>- a', { cursorLine: 1 })).toEqual([
        [1, 'cm-list-line', '--mde-list-indent: 3ch'],
      ])
    })

    it('チェックボックスの行はチェックボックス(元の [ ] と同じ 3ch)の後ろまで', () => {
      expect(indents('- [ ] a\n  - [x]  b')).toEqual([
        [1, 'cm-list-line', '--mde-list-indent: 6ch'],
        [2, 'cm-list-line', '--mde-list-indent: 9ch'],
      ])
    })
  })

  it('順序なしリストのマーカーを深さごとの記号にし、マーカーだけを置き換える', () => {
    const ctx = makeContext('- a\n  * b\n    + c\n      - d')
    const decos = bulletListSource(ctx).filter((d) => d.kind !== 'line')
    expect(decos.map((d) => (d.kind === 'replace' ? [d.from, d.to] : null))).toEqual([
      [0, 1],
      [6, 7],
      [14, 15],
      [24, 25],
    ])
    expect(decos.map((d) => (d.kind === 'replace' ? d.widget?.render() : null))).toEqual(
      ['•', '◦', '▪', '•'].map((c) => ({
        tag: 'span',
        attrs: { class: 'cm-bullet-marker' },
        children: [c],
      })),
    )
  })

  it('番号付きリストは書かれた数字ではなく、リストの中で何番目かを出す', () => {
    expect(markers('3. a\n3. b')).toEqual([
      [1, 'ordered:1'],
      [2, 'ordered:2'],
    ])
  })

  it('インデントせずに続けた行(遅延継続行)を挟んでも、同じリストとして番号を続ける', () => {
    expect(markers('1. 長い説明を\n途中で改行した\n2. 次の項目')).toEqual([
      [1, 'ordered:1'],
      [3, 'ordered:2'],
    ])
    // 空行の後の段落でリストが終われば、次のリストは 1 から
    expect(markers('1. a\n\npara\n\n1. b')).toEqual([
      [1, 'ordered:1'],
      [5, 'ordered:1'],
    ])
  })

  it('2 スペースで字下げした番号付きの項目は、同じリストの中でも入れ子として数える', () => {
    // CommonMark では「1. 」の中身の桁(3)より浅いので兄弟の項目になるが、この editor の Tab の字下げは 2 スペース
    expect(markers('1. a\n  2. b\n3. c')).toEqual([
      [1, 'ordered:1'],
      [2, 'ordered:1'],
      [3, 'ordered:2'],
    ])
    expect(markers('1. a\n  1. x\n  2. y\n2. b')).toEqual([
      [1, 'ordered:1'],
      [2, 'ordered:1'],
      [3, 'ordered:2'],
      [4, 'ordered:2'],
    ])
  })

  it('閉じ括弧の番号付きリストも番号を出し、区切りは書いたとおりにする', () => {
    expect(markers('1) a\n5) b')).toEqual([
      [1, 'ordered:1)'],
      [2, 'ordered:2)'],
    ])
    // 区切りが変わると別のリストになる(CommonMark)
    expect(markers('1. a\n1) b')).toEqual([
      [1, 'ordered:1'],
      [2, 'ordered:1)'],
    ])
    const d = bulletListSource(makeContext('1) a'))[0]!
    if (d.kind !== 'replace' || !d.widget) throw new Error('replace widget を期待')
    expect(d.widget.render()).toEqual({
      tag: 'span',
      attrs: { class: 'cm-bullet-marker cm-bullet-ordered', style: 'width: 2ch' },
      children: ['1)'],
    })
  })

  it('コードブロックの中のリストに見える行は番号を進めない', () => {
    expect(markers('1. a\n   ```\n   1. x\n   ```\n   1. y')).toEqual([
      [1, 'ordered:1'],
      [5, 'ordered:1'],
    ])
  })

  it('コードブロックの中のリストに見える行は置き換えない', () => {
    expect(markers('```\n- a\n```\n- b')).toEqual([[4, 'bullet:0']])
  })

  it('カーソル行のマーカーは生のまま残す', () => {
    expect(markers('- a\n- b', { cursorLine: 1 })).toEqual([[2, 'bullet:0']])
  })

  it('ネストした項目にカーソルがあると、祖先の項目のマーカーも生のまま残す', () => {
    const source = '- a\n  - b\n- c\n  - d\n    - e'
    expect(markers(source, { cursorLine: 5 })).toEqual([
      [1, 'bullet:0'],
      [2, 'bullet:1'],
    ])
  })

  it('祖先を探すとき、項目より深い段落は飛ばし、浅い段落で打ち切る', () => {
    expect(markers('- a\n    para\n  - b', { cursorLine: 3 })).toEqual([])
    expect(markers('- a\ntext\n  - b', { cursorLine: 3 })).toEqual([[1, 'bullet:0']])
  })
})

describe('リスト項目かどうかはパーサで決める', () => {
  it('水平線には記号を出さない', () => {
    expect(markers('* * *\n\n- - -\n\n- ---')).toEqual([])
  })

  it('段落を割り込めない番号付きの行（1 以外で始まる）は番号を出さない', () => {
    expect(markers('foo\n2. bar\n3. baz')).toEqual([])
    expect(markers('foo\n1. bar\n2. baz')).toEqual([
      [2, 'ordered:1'],
      [3, 'ordered:2'],
    ])
  })

  it('段落の継続行のリストに見える行は記号を出さない', () => {
    expect(markers('para\n    - x')).toEqual([])
  })

  it('言語を読み込んだコードフェンスの中の Markdown のリストは含めない', async () => {
    const source = '```markdown\n- a\n```\n- b'
    await preloadCodeLanguages(source)
    const ctx = makeContext(source)
    expect([...listItemLines(ctx.tree, ctx.doc)]).toEqual([4])
  })
})
