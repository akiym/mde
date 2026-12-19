import { createMarkdownEditor } from '@akiym/mde-editor'
import '@akiym/mde-editor/styles.css'
import { hydrateCheckboxes, preloadCodeLanguages, renderMarkdown } from '@akiym/mde-markdown'

const FONT = { fontFamily: 'Menlo, monospace', fontSize: 16, lineHeight: 1.5 }

let editor: ReturnType<typeof createMarkdownEditor> | null = null

async function render(doc: string, dark: boolean): Promise<void> {
  await preloadCodeLanguages(doc)
  const editorParent = document.getElementById('editor')!
  const staticParent = document.getElementById('static')!
  editor?.destroy()
  editorParent.replaceChildren()
  editor = createMarkdownEditor({
    parent: editorParent,
    doc,
    appearance: { font: FONT, dark },
    lineNumbers: false,
    folding: false,
  })
  const { html } = await renderMarkdown(doc, { dark })
  staticParent.innerHTML = html
  hydrateCheckboxes(staticParent)
  // 静的側は editor のテーマ拡張を通らないので、フォント指定を同じ値で手で与える
  const root = staticParent.firstElementChild as HTMLElement
  root.style.setProperty('--mde-font-family', FONT.fontFamily)
  root.style.setProperty('--mde-font-size', `${FONT.fontSize}px`)
  root.style.setProperty('--mde-line-height', String(FONT.lineHeight))
  await document.fonts.ready
  const view = editor.view
  await new Promise<void>((resolve) =>
    view.requestMeasure({ read: () => null, write: () => resolve() }),
  )
  await show('editor')
}

/**
 * 撮る側だけを表示する。両 pane は同じ位置に重なっている。static を撮るときは editor の DOM ごと外す:
 * mermaid の SVG が url(#arrowhead) で参照する marker は文書内で最初の同じ id に解決されるので、
 * 非表示でも editor 側が残っていると static 側の矢印が描かれない
 */
async function show(pane: 'editor' | 'static'): Promise<void> {
  if (pane === 'static') {
    editor?.destroy()
    editor = null
    document.getElementById('editor')!.replaceChildren()
  }
  document.getElementById('editor')!.style.display = pane === 'editor' ? '' : 'none'
  document.getElementById('static')!.style.display = pane === 'static' ? 'block' : ''
  await new Promise((resolve) => requestAnimationFrame(resolve))
}

window.mdeCompare = { render, show }
