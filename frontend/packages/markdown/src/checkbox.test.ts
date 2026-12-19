import { Text } from '@codemirror/state'
import { describe, expect, it } from 'vitest'

import {
  CheckboxWidget,
  type CheckboxState,
  checkboxSource,
  countCheckboxes,
  matchCheckbox,
  nextCheckboxValue,
} from './checkbox.ts'
import { toHTML } from './h.ts'
import { parseMarkdown } from './parser.ts'
import { makeContext, type ContextOptions } from './test/context.ts'

describe('matchCheckbox', () => {
  it.each<[string, CheckboxState]>([
    [' ', 'unchecked'],
    ['x', 'checked'],
    ['X', 'checked'],
    ['-', 'skipped'],
    ['?', 'todo'],
    ['!', 'warning'],
  ])('[%s] は %s', (char, state) => {
    expect(matchCheckbox(`- [${char}] a`)).toEqual({ indent: 0, offset: 2, state })
  })

  it('インデントとマーカー後の空白を offset に含める', () => {
    expect(matchCheckbox('    *   [x] a')).toEqual({ indent: 4, offset: 8, state: 'checked' })
    expect(matchCheckbox('\t+ [ ] a')).toEqual({ indent: 1, offset: 3, state: 'unchecked' })
  })

  it('チェックボックスの後ろは空白か行末', () => {
    expect(matchCheckbox('- [ ]')?.offset).toBe(2)
    expect(matchCheckbox('- [ ]\ta')?.offset).toBe(2)
    expect(matchCheckbox('- [ ]a')).toBeNull()
    expect(matchCheckbox('- [x]]')).toBeNull()
  })

  it('引用の中では > と空白 1 つを剥がした残りで見て、offset は行頭から数える', () => {
    expect(matchCheckbox('> - [ ] a')).toEqual({ indent: 0, offset: 4, state: 'unchecked' })
    expect(matchCheckbox('> >   - [x] a')).toEqual({ indent: 2, offset: 8, state: 'checked' })
  })

  it('チェックボックスとして扱わない形', () => {
    expect(matchCheckbox('[x] a')).toBeNull()
    expect(matchCheckbox('-[x] a')).toBeNull()
    expect(matchCheckbox('- [y] a')).toBeNull()
    expect(matchCheckbox('- [] a')).toBeNull()
    expect(matchCheckbox('- a [x]')).toBeNull()
    expect(matchCheckbox('1. [x] a')).toBeNull()
  })
})

describe('nextCheckboxValue', () => {
  it('クリックでは未完了 → 完了 → スキップ → 未完了と巡る', () => {
    expect(nextCheckboxValue('unchecked')).toBe('[x]')
    expect(nextCheckboxValue('checked')).toBe('[-]')
    expect(nextCheckboxValue('skipped')).toBe('[ ]')
  })

  it('todo と warning はクリックでは変えない', () => {
    expect(nextCheckboxValue('todo')).toBeNull()
    expect(nextCheckboxValue('warning')).toBeNull()
  })
})

describe('checkboxSource', () => {
  const decosFor = (source: string, options: ContextOptions = {}) =>
    checkboxSource(makeContext(source, options))

  const states = (source: string, options: ContextOptions = {}) =>
    decosFor(source, options).flatMap((d) =>
      d.kind === 'replace' && d.widget instanceof CheckboxWidget
        ? [[d.from, d.widget.checkState]]
        : [],
    )

  it('`[c]` の 3 文字を widget に置き換える', () => {
    expect(decosFor('  - [x] a')).toEqual([
      { kind: 'replace', from: 4, to: 7, widget: new CheckboxWidget('checked', 4) },
    ])
  })

  it('各状態を widget に渡す', () => {
    expect(states('- [ ] a\n- [X] b\n- [-] c\n- [?] d\n- [!] e')).toEqual([
      [2, 'unchecked'],
      [10, 'checked'],
      [18, 'skipped'],
      [26, 'todo'],
      [34, 'warning'],
    ])
  })

  it('コードブロックの中は対象外', () => {
    expect(states('```\n- [ ] a\n```\n\n    - [ ] b\n\n- [ ] c')).toEqual([[32, 'unchecked']])
  })

  it('カーソル行は生のまま残す', () => {
    expect(states('- [ ] a\n- [ ] b', { cursorLine: 2 })).toEqual([[2, 'unchecked']])
  })

  it('段落の継続行のリストに見える行は対象外', () => {
    expect(decosFor('para\n    - [ ] x')).toEqual([])
    expect(countCheckboxes('para\n    - [ ] x').total).toBe(0)
    expect(states('para\n- [ ] x')).toEqual([[7, 'unchecked']])
  })

  it('引用の中のリストのチェックボックスも置き換える', () => {
    expect(states('> - [ ] a\n> - [x] b')).toEqual([
      [4, 'unchecked'],
      [14, 'checked'],
    ])
  })

  it('番号付きリストや ] の直後に空白が無い行は対象外', () => {
    expect(decosFor('1. [ ] a\n- [ ]a')).toEqual([])
  })
})

describe('CheckboxWidget', () => {
  const html = (state: CheckboxState) => toHTML(new CheckboxWidget(state, 0).render())

  it('unchecked / checked は checkbox の input', () => {
    expect(html('unchecked')).toContain('<input type="checkbox" class="cm-markdown-checkbox"')
    expect(html('unchecked')).not.toContain('checked=""')
    expect(html('checked')).toContain('checked=""')
  })

  it('skipped は indeterminate にする印を付ける', () => {
    expect(html('skipped')).toContain('class="cm-markdown-checkbox cm-markdown-checkbox-skipped"')
    expect(html('skipped')).toContain('data-indeterminate=""')
  })

  it('todo と warning は input ではなくアイコン', () => {
    for (const state of ['todo', 'warning'] as const) {
      expect(html(state)).not.toContain('<input')
      expect(html(state)).toContain(`cm-markdown-checkbox-icon cm-markdown-checkbox-${state}`)
      expect(html(state)).toContain('<svg')
    }
  })

  it('状態と位置が同じなら key も同じ', () => {
    expect(new CheckboxWidget('todo', 3).key).toBe(new CheckboxWidget('todo', 3).key)
    expect(new CheckboxWidget('todo', 3).key).not.toBe(new CheckboxWidget('warning', 3).key)
    expect(new CheckboxWidget('todo', 3).key).not.toBe(new CheckboxWidget('todo', 4).key)
  })
})

describe('countCheckboxes', () => {
  const empty = { total: 0, checked: 0, todo: 0, warning: 0 }

  it('チェックボックスが無ければすべて 0', () => {
    expect(countCheckboxes('- item\n[x] not a list\n1. [x] ordered')).toEqual(empty)
  })

  it('[x] [X] [-] は checked、[?] は todo、[!] は warning に数える', () => {
    expect(countCheckboxes('- [ ] a\n- [x] b\n- [X] c\n- [-] d\n- [?] e\n- [!] f')).toEqual({
      total: 6,
      checked: 3,
      todo: 1,
      warning: 1,
    })
  })

  it('] の直後に空白が無い行は数えない', () => {
    expect(countCheckboxes('- [x]a\n- [ ]')).toEqual({ ...empty, total: 1 })
  })

  it('マーカーの種類やインデントを問わない', () => {
    expect(countCheckboxes('* [x] a\n  + [ ] b\n    - [ ] c').total).toBe(3)
  })

  it('描画と同じくコードブロックの中は数えない', () => {
    const source = '```\n- [x] a\n```\n\n    - [ ] b\n\n- [ ] c'
    expect(countCheckboxes(source)).toEqual({ ...empty, total: 1 })
  })

  it('Text と tree を渡すとそれを使う', () => {
    const doc = Text.of(['```', '- [x] a', '```'])
    expect(countCheckboxes(doc, parseMarkdown(doc))).toEqual(empty)
  })
})
