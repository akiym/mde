import { getAlignments, isSeparatorLine, parseTableCells } from '@akiym/mde-markdown'
import { markdown } from '@codemirror/lang-markdown'
import { describe, it, expect, afterEach } from 'vitest'

import { editorFocusField } from './editorFocus.ts'
import { tablePlugin } from './plugins.ts'
import { createDecorationView, destroyDecorationViews } from './test/decorations.ts'

describe('parseTableCells', () => {
  it('前後のパイプを取り除いてセルに分割する', () => {
    expect(parseTableCells('| a | b |')).toEqual(['a', 'b'])
  })

  it('末尾のパイプを省略しても同じ結果になる', () => {
    expect(parseTableCells('| a | b')).toEqual(['a', 'b'])
  })

  it('行頭の空白を無視する', () => {
    expect(parseTableCells('   | a | b |')).toEqual(['a', 'b'])
  })

  it('パイプで始まらない行は空配列を返す', () => {
    expect(parseTableCells('a | b')).toEqual([])
  })

  it('空セルを保持する', () => {
    expect(parseTableCells('| a |  | c |')).toEqual(['a', '', 'c'])
  })
})

describe('isSeparatorLine', () => {
  it('ハイフンだけのセルからなる行を区切り行と判定する', () => {
    expect(isSeparatorLine('|---|---|')).toBe(true)
    expect(isSeparatorLine('| --- | --- |')).toBe(true)
  })

  it('コロン付きの区切り行も判定する', () => {
    expect(isSeparatorLine('|:---|:---:|---:|')).toBe(true)
  })

  it('通常の行は区切り行ではない', () => {
    expect(isSeparatorLine('| a | b |')).toBe(false)
  })

  it('パイプで始まらない行は区切り行ではない', () => {
    expect(isSeparatorLine('---')).toBe(false)
  })

  it('一部のセルだけが区切りの行は区切り行ではない', () => {
    expect(isSeparatorLine('| --- | a |')).toBe(false)
  })
})

describe('getAlignments', () => {
  it('コロンの位置から寄せを決める', () => {
    expect(getAlignments('|:---|:---:|---:|---|')).toEqual(['left', 'center', 'right', 'left'])
  })

  it('パイプで始まらない行は空配列を返す', () => {
    expect(getAlignments('---')).toEqual([])
  })
})

describe('TableWidget', () => {
  function renderTable(doc: string): HTMLTableElement {
    const view = createDecorationView(`text\n\n${doc}`, [markdown(), editorFocusField, tablePlugin])
    return view.contentDOM.querySelector('.cm-table-block table')!
  }

  afterEach(() => {
    destroyDecorationViews()
  })

  it('ヘッダ行を th、データ行を td で 1 つの tbody に描画する', () => {
    const table = renderTable('| a | b |\n|---|---|\n| 1 | 2 |')

    expect(table.querySelectorAll('tbody').length).toBe(1)
    expect([...table.querySelectorAll('tr:first-child th')].map((th) => th.textContent)).toEqual([
      'a',
      'b',
    ])
    expect([...table.querySelectorAll('td')].map((td) => td.textContent)).toEqual(['1', '2'])
  })

  it('元の行数を --mde-table-lines として widget に付ける（CSS が表の高さをこれに合わせる）', () => {
    const block = renderTable('| a | b |\n|---|---|\n| 1 | 2 |\n| 3 | 4 |').parentElement!

    expect(block.getAttribute('style')).toBe('--mde-table-lines: 4;')
  })

  it('区切り行の寄せを th と td の text-align に反映する', () => {
    const table = renderTable('| a | b | c |\n|:---|:---:|---:|\n| 1 | 2 | 3 |')

    const aligns = (selector: string) =>
      [...table.querySelectorAll<HTMLElement>(selector)].map((cell) => cell.style.textAlign)
    expect(aligns('th')).toEqual(['left', 'center', 'right'])
    expect(aligns('td')).toEqual(['left', 'center', 'right'])
  })

  it('列数が足りない行は空セルで埋める', () => {
    const table = renderTable('| a | b |\n|---|---|\n| 1 |')

    expect([...table.querySelectorAll('tbody td')].map((td) => td.textContent)).toEqual(['1', ''])
  })

  it('行がない表はヘッダ行だけになる', () => {
    expect(renderTable('| a | b |\n|---|---|').querySelectorAll('tr').length).toBe(1)
  })
})
