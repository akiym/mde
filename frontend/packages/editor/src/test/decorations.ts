import { EditorState, type Extension } from '@codemirror/state'
import { EditorView, type DecorationSet, type ViewPlugin } from '@codemirror/view'

export interface DecorationInfo {
  from: number
  to: number
  spec: Record<string, unknown>
}

type DecoratedPlugin = ViewPlugin<{ decorations: DecorationSet }>

interface ViewOptions {
  /** 1-based line the cursor sits on. Omit to leave the cursor at the start. */
  cursorLine?: number
  /** 0-based column within `cursorLine`. Defaults to the start of the line. */
  cursorCol?: number
  /** Focus the editor, so plugins that only decorate unfocused lines respond. */
  focus?: boolean
}

const openViews = new Set<EditorView>()

/**
 * Build a view that is attached to the document, so `view.hasFocus` and the
 * viewport behave like they do in the app.
 */
export function createDecorationView(
  doc: string,
  extensions: Extension[],
  options: ViewOptions = {},
): EditorView {
  const parent = document.createElement('div')
  document.body.appendChild(parent)

  const view = new EditorView({ state: EditorState.create({ doc, extensions }), parent })

  if (options.focus) {
    view.contentDOM.focus()
  }

  // Plugins build their decorations in the constructor, when the view is not
  // focused yet. Dispatch the selection afterwards so they rebuild with the
  // focus state and cursor position the test asked for.
  const anchor =
    options.cursorLine === undefined
      ? 0
      : view.state.doc.line(options.cursorLine).from + (options.cursorCol ?? 0)
  view.dispatch({ selection: { anchor } })

  openViews.add(view)
  return view
}

export function destroyDecorationViews(): void {
  for (const view of openViews) {
    view.dom.parentElement?.remove()
    view.destroy()
  }
  openViews.clear()
}

export function decorationInfos(set: DecorationSet): DecorationInfo[] {
  const infos: DecorationInfo[] = []
  const iter = set.iter()
  while (iter.value) {
    infos.push({ from: iter.from, to: iter.to, spec: iter.value.spec as Record<string, unknown> })
    iter.next()
  }
  return infos
}

/** Decorations a ViewPlugin currently exposes. */
export function pluginDecorations(view: EditorView, plugin: DecoratedPlugin): DecorationInfo[] {
  const value = view.plugin(plugin)
  if (!value) {
    throw new Error('the plugin is not part of this view')
  }
  return decorationInfos(value.decorations)
}

/** Ranges of replace decorations that render a widget, in document order. */
export function widgetRanges(infos: DecorationInfo[]): [number, number][] {
  return infos
    .filter((info) => info.spec.widget != null)
    .map((info) => [info.from, info.to] as [number, number])
}

/** Ranges of replace decorations that simply hide text, in document order. */
export function hiddenRanges(infos: DecorationInfo[]): [number, number][] {
  return infos
    .filter((info) => info.spec.widget == null && info.spec.class == null)
    .map((info) => [info.from, info.to] as [number, number])
}

/** Ranges carrying the given mark class, in document order. */
export function rangesWithClass(infos: DecorationInfo[], className: string): [number, number][] {
  return infos
    .filter((info) => info.spec.class === className)
    .map((info) => [info.from, info.to] as [number, number])
}
