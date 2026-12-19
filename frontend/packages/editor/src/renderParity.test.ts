import {
  type DecorationSource,
  defaultSources,
  h,
  highlightSource,
  markdownHighlighter,
  markdownLanguage,
  renderMarkdownSync,
  type Widget,
} from '@akiym/mde-markdown'
import { syntaxHighlighting } from '@codemirror/language'
import { EditorState } from '@codemirror/state'
import { EditorView } from '@codemirror/view'
import { afterEach, describe, expect, it } from 'vitest'

import { decorationField } from './decorationPlugin.ts'
import { editorFocusField } from './editorFocus.ts'

// 描画器の出力が、同じ装飾を載せた非フォーカスの CodeMirror と同じ DOM になることを確かめる

const views: EditorView[] = []
afterEach(() => {
  for (const view of views.splice(0)) view.destroy()
})

// 描画器は href 付きの mark を <a> にするが、editor は <span> のまま。構造の比較では href を外す
const withoutHref =
  (source: DecorationSource): DecorationSource =>
  (ctx) =>
    source(ctx).map((d) => (d.kind === 'mark' ? { ...d, href: undefined } : d))

function editorHTML(doc: string, sources: readonly DecorationSource[]): string {
  const view = new EditorView({
    state: EditorState.create({
      doc,
      extensions: [
        editorFocusField.init(() => false),
        markdownLanguage(),
        sources.map((source) =>
          source === highlightSource
            ? syntaxHighlighting(markdownHighlighter)
            : decorationField(source),
        ),
      ],
    }),
    parent: document.body.appendChild(document.createElement('div')),
  })
  views.push(view)
  return view.contentDOM.innerHTML.replace(/ contenteditable="false"/g, '')
}

function rendererHTML(doc: string, sources: readonly DecorationSource[]): string {
  const root = document.createElement('div')
  root.innerHTML = renderMarkdownSync(doc, { plugins: sources.map(withoutHref) }).html
  return root.querySelector('.cm-content')!.innerHTML
}

const expectParity = (doc: string, sources: readonly DecorationSource[]) =>
  expect(rendererHTML(doc, sources)).toBe(editorHTML(doc, sources))

const w = (key: string): Widget => ({ key, render: () => h('span', { class: key }, key) })
const src =
  (...decos: ReturnType<DecorationSource>): DecorationSource =>
  () =>
    decos

describe('合成の規則が CodeMirror と同じ DOM になる', () => {
  const cases: [string, string, DecorationSource[]][] = [
    ['テキストだけ', '<b>\n\n&', []],
    ['line', 'a', [src({ kind: 'line', line: 1, class: 'x', attrs: { id: 'h1' } })]],
    ['mark', 'abc', [src({ kind: 'mark', from: 1, to: 2, class: 'm' })]],
    [
      '入れ子の mark',
      'abc',
      [
        src({ kind: 'mark', from: 0, to: 3, class: 'o' }),
        src({ kind: 'mark', from: 1, to: 2, class: 'i' }),
      ],
    ],
    [
      '部分的に重なる mark',
      'xyz',
      [
        src({ kind: 'mark', from: 0, to: 2, class: 'a' }),
        src({ kind: 'mark', from: 1, to: 3, class: 'b' }),
      ],
    ],
    [
      '同じ source の mark',
      'xyz',
      [
        src(
          { kind: 'mark', from: 1, to: 3, class: 'late' },
          { kind: 'mark', from: 0, to: 3, class: 'early' },
        ),
      ],
    ],
    [
      '同じ source の終わりの違う mark',
      'xyz',
      [
        src(
          { kind: 'mark', from: 0, to: 2, class: 'early' },
          { kind: 'mark', from: 1, to: 3, class: 'late' },
        ),
      ],
    ],
    ['widget 無しの replace', '# a', [src({ kind: 'replace', from: 0, to: 2 })]],
    ['widget 無しの replace だけの行', '# ', [src({ kind: 'replace', from: 0, to: 2 })]],
    ['replace widget', 'a*b*c', [src({ kind: 'replace', from: 1, to: 4, widget: w('W') })]],
    [
      '同じ範囲の replace',
      'a',
      [
        src({ kind: 'replace', from: 0, to: 1, widget: w('F') }),
        src({ kind: 'replace', from: 0, to: 1, widget: w('S') }),
      ],
    ],
    [
      'replace の中に始まる装飾',
      'abc',
      [
        src({ kind: 'replace', from: 0, to: 3, widget: w('O') }),
        src(
          { kind: 'replace', from: 1, to: 2, widget: w('I') },
          { kind: 'mark', from: 1, to: 2, class: 'm' },
          { kind: 'widget', pos: 2, side: 1, widget: w('P') },
        ),
      ],
    ],
    [
      'replace の中に始まる mark',
      '# T',
      [src({ kind: 'replace', from: 0, to: 2 }, { kind: 'mark', from: 1, to: 3, class: 'm' })],
    ],
    [
      '行をまたぐ replace',
      'a\n|x|\n|-|\nb',
      [src({ kind: 'replace', from: 2, to: 9, widget: w('T') })],
    ],
    [
      '行の途中からまたぐ replace',
      'a |x|\n|-| b',
      [src({ kind: 'replace', from: 2, to: 9, widget: w('T') })],
    ],
    ['side 1 の point', 'ab', [src({ kind: 'widget', pos: 1, side: 1, widget: w('P') })]],
    ['side 0 の point', 'ab', [src({ kind: 'widget', pos: 1, side: 0, widget: w('P') })]],
    ['side -1 の point だけ', '', [src({ kind: 'widget', pos: 0, side: -1, widget: w('P') })]],
    [
      '隣り合う side 1 の point',
      'a',
      [
        src(
          { kind: 'widget', pos: 0, side: 1, widget: w('P') },
          { kind: 'widget', pos: 0, side: 1, widget: w('Q') },
        ),
      ],
    ],
    [
      'mark の中の replace',
      'abc',
      [
        src(
          { kind: 'mark', from: 0, to: 3, class: 'm' },
          { kind: 'replace', from: 1, to: 2, widget: w('W') },
        ),
      ],
    ],
    [
      'replace と同じ位置に始まる mark',
      'abc',
      [
        src(
          { kind: 'mark', from: 1, to: 3, class: 'm' },
          { kind: 'replace', from: 1, to: 2, widget: w('W') },
        ),
      ],
    ],
    [
      'replace と同じ位置に終わる mark',
      'abc',
      [
        src(
          { kind: 'mark', from: 0, to: 2, class: 'm' },
          { kind: 'replace', from: 1, to: 2, widget: w('W') },
        ),
      ],
    ],
    [
      '先の source の mark と後の source の point',
      'abc',
      [
        src({ kind: 'mark', from: 0, to: 3, class: 'm' }),
        src({ kind: 'widget', pos: 1, side: 1, widget: w('P') }),
      ],
    ],
    [
      '後の source の mark と先の source の point',
      'abc',
      [
        src({ kind: 'widget', pos: 1, side: 1, widget: w('P') }),
        src({ kind: 'mark', from: 0, to: 3, class: 'm' }),
      ],
    ],
    ['行末の side 1 の point', 'a', [src({ kind: 'widget', pos: 1, side: 1, widget: w('P') })]],
    ['行全体の replace', 'a', [src({ kind: 'replace', from: 0, to: 1, widget: w('R') })]],
    ['空行の side 1 の point', '', [src({ kind: 'widget', pos: 0, side: 1, widget: w('P') })]],
    [
      '行をまたぐ mark の中の行末の point',
      'ab\ncd',
      [
        src(
          { kind: 'mark', from: 0, to: 5, class: 'm' },
          { kind: 'widget', pos: 2, side: 1, widget: w('P') },
        ),
      ],
    ],
  ]
  it.each(cases)('%s', (_name, doc, sources) => {
    expectParity(doc, sources)
  })
})

describe('既定の plugin が CodeMirror と同じ DOM になる', () => {
  const docs = [
    '# T\n- [ ] a',
    '# A\ntext\n## B c',
    '**a** *b* `c` ~~d~~ ==e==',
    '- a\n  - b\n1. x',
    '> q\n>\n> r',
    '---',
    '[t](https://x.test/) https://y.test/. ![i](https://z.test/a.png)',
    'a |x|y|\n|-|-|\n|1|2| b',
    '$a$ $$\nb\n$$',
    'tab\there  \n',
    'a\n',
    '- [x] done\n- [-] skip\n- [?] todo',
    'a\r\nb',
    // パーサと装飾の修正で形が変わったもの
    '> a\n>\n> ---\n> b',
    '- > a\n  > ***\n  > b',
    '> a\n> ---\n> b',
    '[**b** `c` ==d==](https://x.test/)',
    '| # | - |\n|---|---|\n| 1. | > q |',
    '| a |\n|---|\n```\nx\n```',
    '> $$\n> x\n> $$',
    '```\nunclosed\nlast',
    '1. a\nlazy\n2. b\n  1. c',
    '==a **b** `c`==',
    '- item\n  | a | b |\n  |---|---|\n- | c |\n  |---|',
    '1) a\n2) b',
    '---\ntitle: x\ntags: [a, b]\n---\n# H',
  ]
  it.each(docs)('%j', (doc) => {
    expectParity(doc, defaultSources)
  })
})
