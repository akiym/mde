# @akiym/mde-markdown

mde の Markdown 装飾(見出し、リスト、チェックボックス、リンク、数式、表、Mermaid など)の計算部と、
CodeMirror を立てずに editor と同じ見た目の HTML を出す描画器。`@codemirror/view` に依存しない。

`@akiym/mde-editor` はこのパッケージの `DecorationSource` を CodeMirror の Decoration に変換して使う。

## 制約

- `@codemirror/view` / `react` / `react-dom` / `@wailsio/*` を import しない(lint と `tsc` の `rootDir` で禁止)
- publish される tarball は `dist/`(ESM の JS と型定義)。CSS は `styles.css` を別に読み込むので、バンドラ経由で使うこと

## 描画器

```ts
import { hydrateCheckboxes, renderMarkdown } from '@akiym/mde-markdown'
import '@akiym/mde-markdown/styles.css'

const { html, headings } = await renderMarkdown(doc, {
  dark: false,
  headingIds: (i) => `h-${i}`,         // 目次用。省略すると id を付けない
  // plugins: [...defaultSources, mySource],  // 既定は editor と同じ装飾。順序が優先順位
})
container.innerHTML = html
hydrateCheckboxes(container)            // [-] のチェックボックスを indeterminate にする
```

合成(mark の入れ子、widget を包む mark、`cm-widgetBuffer`、`<br>`)は CodeMirror の `RangeSet.spans` と描画の手順をそのまま写している。`plugins` は前ほど優先順位が高く、重なる mark では内側になり、同じ位置の replace では勝つ。editor の `syntaxHighlighting` は `Prec.high` なので、`defaultSources` では `highlightSource` が先頭にある。editor との一致は `@akiym/mde-editor` の `renderParity.test.ts` が jsdom 上の実 `EditorView` と比べて確かめている。

出力は非フォーカスの `@akiym/mde-editor` と同じ構造(`.cm-editor > .cm-scroller > .cm-content > .cm-line`)とクラス名で、同じ CSS が当たる。ルートに `.mde-markdown.mde-static` が付く。色とフォントは `--mde-*` の CSS 変数で上書きできる。

`renderMarkdown` はコードフェンスの言語を先に読み込むので非同期。読み込み済みなら `renderMarkdownSync` でよい。editor でも `preloadCodeLanguages(doc)` を `setDoc` の前に挟めば、言語の遅延ロードによる描き直しが無くなる。

## 独自の装飾(`DecorationSource`)

`(ctx: RenderContext) => Deco[]` の純粋関数。`Deco` は `line`(行クラス)/ `mark`(範囲のクラス。`href` を付けると描画器では `<a>`)/ `replace`(範囲を widget に置き換え。widget 無しなら消す)/ `widget`(位置に widget を差す)。widget は `{ key, render(): VNode }` で、`render` は `h()` で書く。editor では `@akiym/mde-editor` の `decorationPlugin(source, mount?)` で CodeMirror の拡張にする。

## 画素比較

`frontend/e2e/compare.spec.ts` が非フォーカスの editor と `renderMarkdown` の出力を同じページに並べ、スクリーンショットがバイト単位で一致するか確かめる(`cd frontend && pnpm test:e2e -- compare.spec.ts`、macOS のみ)。差が出たら editor の DOM を正として描画器か `styles.css` を直す。
