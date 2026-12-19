import { Facet } from '@codemirror/state'

/**
 * エディタがホスト環境に委ねる操作。
 * ブラウザでそのまま動く既定値を持ち、デスクトップアプリなどは必要なものだけ差し替える
 */
export interface EditorHost {
  /** Cmd+クリックで URL を開く */
  openUrl(url: string): void
  /** 画像の絶対パスを `<img src>` に使える URL にする */
  imageUrl(absolutePath: string): string
  /** Mermaid の SVG に「SVG として保存」などのコンテキストメニューを付ける。戻り値で解除する */
  attachSaveSvgMenu(el: HTMLElement, getSvg: () => string): () => void
}

export const defaultEditorHost: EditorHost = {
  openUrl(url) {
    window.open(url, '_blank', 'noopener')
  },
  imageUrl(absolutePath) {
    return absolutePath
  },
  attachSaveSvgMenu() {
    return () => {}
  },
}

export const editorHost = Facet.define<Partial<EditorHost>, EditorHost>({
  // Facet の値は優先度の高い順に並ぶので、低い方から順に重ねて高い方を最後に勝たせる
  combine: (values) =>
    values.reduceRight<EditorHost>((host, value) => ({ ...host, ...value }), defaultEditorHost),
})
