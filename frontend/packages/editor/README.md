# @akiym/mde-editor

CodeMirror 6 ベースの Markdown エディタ。React やデスクトップフレームワークに依存せず、`<div>` を渡すだけで動く。

## 使い方

```ts
import { createMarkdownEditor } from '@akiym/mde-editor'
import '@akiym/mde-editor/styles.css'

const editor = createMarkdownEditor({
  parent: document.getElementById('editor')!,
  doc: '# Hello',
  appearance: {
    font: { fontFamily: 'Menlo', fontSize: 16, lineHeight: 1.4 },
    dark: window.matchMedia('(prefers-color-scheme: dark)').matches,
  },
  onDocChange: (doc) => console.log(doc.length),
  onStatusChange: (status) => console.log(`${status.line}:${status.column}`),
})

editor.setDoc('# Other file', { reset: true }) // 履歴ごと作り直す
editor.setAppearance({ font: { fontFamily: 'Menlo', fontSize: 18, lineHeight: 1.4 }, dark: true })
editor.destroy()
```

## ホスト環境への委譲（`EditorHost`）

ブラウザだけでは決められない操作は `host` で差し替える。省略した項目は既定値で動く。

| メソッド | 用途 | 既定値 |
|---|---|---|
| `openUrl(url)` | Cmd+クリックで URL を開く | `window.open(url, '_blank', 'noopener')` |
| `imageUrl(absolutePath)` | ローカル画像の絶対パスを `<img src>` 用 URL にする | そのまま返す |
| `attachSaveSvgMenu(el, getSvg)` | Mermaid 図に保存メニューを付ける。戻り値で解除 | 何もしない |

```ts
createMarkdownEditor({
  parent,
  appearance,
  host: { openUrl: (url) => myApp.openExternal(url) },
})
```

## 自分で `EditorState` を組む場合

各プラグイン・コマンド・テーマ（`createEditorTheme`、`markdownHighlighter`、`markdownLanguage`、`markdownSearch` など）も個別に export している。`markdownHighlighter` は `@akiym/mde-markdown` のものを再 export している。`editorHost.of({...})` を拡張として入れればホストの差し替えも同じように効く。

`mermaidPlugin` と `createListFoldGutter()` の色は `--mde-*` の CSS 変数と `EditorView.darkTheme` から決まる。

装飾は `@akiym/mde-markdown` の `DecorationSource`(`(ctx) => Deco[]` の純粋関数)で書き、`@akiym/mde-editor` の `decorationPlugin(source, mount?)` で CodeMirror の拡張にする。複数行にまたがる replace を返す source は `decorationField(source, mount?)` を使う(ViewPlugin は行をまたぐ replace を出せないため)。

`createEditorTheme` は editor のルートに `.mde-markdown`(暗色なら `.mde-dark` も)クラスと `--mde-font-family` / `--mde-font-size` / `--mde-line-height` を付ける。色やフォントは `--mde-*` の CSS 変数で決まり、定義は `@akiym/mde-markdown/styles.css` にある。`@akiym/mde-editor/styles.css` はそれを import しているので、別に読み込む必要は無い。同じ CSS が `renderMarkdown` の出力にも当たる。

## 制約

- `react` / `react-dom` / Wails ランタイムを import しない（lint と `tsc` の `rootDir` で禁止している）
- publish される tarball は `dist/`（ESM の JS と型定義）。CSS は `styles.css` を別に読み込むので、バンドラ（Vite など）経由で使うこと
