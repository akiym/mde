import {
  blockquoteSource,
  bulletListSource,
  CheckboxWidget,
  checkboxSource,
  codeFenceBackgroundSource,
  findUrls,
  headingSource,
  horizontalRuleSource,
  hydrateCheckboxes,
  ImageWidget,
  imageSource,
  indentSource,
  inlineMarkSource,
  isExternalUrl,
  LinkWidget,
  linkSource,
  MermaidWidget,
  mermaidSource,
  mathBlockSource,
  mathInlineSource,
  nextCheckboxValue,
  TableWidget,
  tableSource,
  urlSource,
  whitespaceSource,
} from '@akiym/mde-markdown'
import { EditorView, ViewPlugin } from '@codemirror/view'

import {
  decorationField,
  decorationPlugin,
  renderContext,
  type WidgetMount,
} from './decorationPlugin.ts'
import { editorHost } from './host.ts'
import { hideImagePreview, showImageOverlay, showImagePreview } from './imagePreview.ts'

export const headingPlugin = decorationPlugin(headingSource)
export const horizontalRulePlugin = decorationPlugin(horizontalRuleSource)
export const blockquotePlugin = decorationPlugin(blockquoteSource)
export const codeFenceBackgroundPlugin = decorationPlugin(codeFenceBackgroundSource)
export const whitespacePlugin = decorationPlugin(whitespaceSource)
export const indentPlugin = decorationPlugin(indentSource)
export const inlineMarkPlugin = decorationPlugin(inlineMarkSource)
export const bulletListPlugin = decorationPlugin(bulletListSource)

export const urlDecorationPlugin = decorationPlugin(urlSource)
const urlEventsPlugin = ViewPlugin.fromClass(class {}, {
  eventHandlers: {
    mousedown(e: MouseEvent, view: EditorView) {
      if (!e.metaKey) return false
      const pos = view.posAtCoords({ x: e.clientX, y: e.clientY })
      if (pos === null) return false
      const hit = findUrls(renderContext(view)).find((r) => pos >= r.from && pos <= r.to)
      if (!hit) return false
      e.preventDefault()
      view.state.facet(editorHost).openUrl(hit.url)
      return true
    },
    keydown(e: KeyboardEvent, view: EditorView) {
      if (e.key === 'Meta') view.dom.classList.add('cm-meta-held')
    },
    keyup(e: KeyboardEvent, view: EditorView) {
      if (e.key === 'Meta') view.dom.classList.remove('cm-meta-held')
    },
    blur(_e: FocusEvent, view: EditorView) {
      view.dom.classList.remove('cm-meta-held')
    },
  },
})
export const urlPlugin = [urlDecorationPlugin, urlEventsPlugin]

const mountLink: WidgetMount = (widget, dom, view) => {
  if (!(widget instanceof LinkWidget)) return
  dom.addEventListener('mousedown', (e) => {
    if (!e.metaKey) return
    e.preventDefault()
    e.stopPropagation()
    view.state.facet(editorHost).openUrl(widget.url)
  })
}
export const linkPlugin = decorationPlugin(linkSource(), mountLink)

const mountImage: WidgetMount = (widget, dom, view) => {
  if (!(widget instanceof ImageWidget)) return
  if (isExternalUrl(widget.url)) return
  // Widget DOM is reused across theme switches, so the theme must be read when the event fires.
  const dark = () => view.state.facet(EditorView.darkTheme)
  dom.addEventListener('mouseenter', () =>
    showImagePreview(widget.resolvedUrl, widget.alt, dom, dark()),
  )
  dom.addEventListener('mouseleave', () => hideImagePreview())
  dom.addEventListener('mousedown', (e) => {
    if (!e.metaKey) return
    e.preventDefault()
    e.stopPropagation()
    showImageOverlay(widget.resolvedUrl, dark())
  })
  return () => hideImagePreview()
}
export const imagePlugin = decorationPlugin(imageSource, mountImage)

const mountCheckbox: WidgetMount = (widget, dom, view) => {
  if (!(widget instanceof CheckboxWidget)) return
  hydrateCheckboxes(dom)
  const input = dom.querySelector('input')
  if (!input) return
  input.addEventListener('mousedown', (e) => {
    e.preventDefault()
    e.stopPropagation()
    const next = nextCheckboxValue(widget.checkState)
    if (!next) return
    view.dispatch({ changes: { from: widget.pos, to: widget.pos + 3, insert: next } })
  })
}
export const checkboxPlugin = decorationPlugin(checkboxSource, mountCheckbox)

export const mathBlockField = decorationField(mathBlockSource)
export const mathInlinePlugin = decorationPlugin(mathInlineSource)
export const mathPlugin = [mathBlockField, mathInlinePlugin]
// 表のセルは widget の中の静的な DOM なので、リンクや URL に本文側の mount やイベントは届かない
const mountTable: WidgetMount = (widget, dom, view) => {
  if (!(widget instanceof TableWidget)) return
  dom.addEventListener('mousedown', (e) => {
    if (!e.metaKey || !(e.target instanceof Element)) return
    const href = e.target.closest('a')?.getAttribute('href')
    if (!href || !isExternalUrl(href)) return
    e.preventDefault()
    e.stopPropagation()
    view.state.facet(editorHost).openUrl(href)
  })
}
export const tableField = decorationField(tableSource, mountTable)
export const tablePlugin = [tableField]

const mountMermaid: WidgetMount = (widget, dom, view) => {
  if (!(widget instanceof MermaidWidget) || widget.svg === null) return
  const svg = widget.svg
  return view.state.facet(editorHost).attachSaveSvgMenu(dom, () => svg)
}
export const mermaidPlugin = decorationField(mermaidSource, mountMermaid)
