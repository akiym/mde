import {
  cursorLines,
  toDOM,
  type Deco,
  type DecorationSource,
  type RenderContext,
  type Widget,
} from '@akiym/mde-markdown'
import { syntaxTree } from '@codemirror/language'
import { StateField, type EditorState, type Range, type Text } from '@codemirror/state'
import {
  Decoration,
  type DecorationSet,
  EditorView,
  ViewPlugin,
  type ViewUpdate,
  WidgetType,
} from '@codemirror/view'

import { editorFocusField, setEditorFocusEffect } from './editorFocus.ts'
import { editorHost } from './host.ts'
import { currentFilePathField } from './imagePreview.ts'

export type WidgetMount = (
  widget: Widget,
  dom: HTMLElement,
  view: EditorView,
) => void | (() => void)

const cleanups = new WeakMap<HTMLElement, () => void>()

class SourceWidget extends WidgetType {
  constructor(
    readonly widget: Widget,
    readonly mount: WidgetMount | undefined,
  ) {
    super()
  }

  toDOM(view: EditorView) {
    const dom = toDOM(this.widget.render())
    // 編集できない widget の中の <a> は、クリックするとブラウザがそのまま遷移する。webview では
    // アプリごと外部のページに置き換わるので常に止める(開くのは Cmd+クリックで editorHost.openUrl)
    dom.addEventListener('click', (e) => {
      if (e.target instanceof Element && e.target.closest('a')) e.preventDefault()
    })
    const cleanup = this.mount?.(this.widget, dom, view)
    if (cleanup) cleanups.set(dom, cleanup)
    return dom
  }

  eq(other: SourceWidget) {
    return other.widget.key === this.widget.key
  }

  ignoreEvent(event: Event) {
    return this.widget.ignoreEvent?.(event) ?? true
  }

  destroy(dom: HTMLElement) {
    cleanups.get(dom)?.()
    cleanups.delete(dom)
  }
}

export function stateRenderContext(state: EditorState, hasFocus: boolean): RenderContext {
  return {
    doc: state.doc,
    tree: syntaxTree(state),
    cursor: cursorLines(state, hasFocus),
    dark: state.facet(EditorView.darkTheme),
    basePath: state.field(currentFilePathField, false) ?? null,
    imageUrl: state.facet(editorHost).imageUrl,
  }
}

/**
 * 構文木・ダークテーマ・ファイルパスのどれかが変わったか。
 * 文書・選択・フォーカスは呼び出し側が見る。editorHost は作るときに決まって変わらないので比べない
 */
function renderInputsChanged(state: EditorState, startState: EditorState): boolean {
  return (
    syntaxTree(state) !== syntaxTree(startState) ||
    state.facet(EditorView.darkTheme) !== startState.facet(EditorView.darkTheme) ||
    state.field(currentFilePathField, false) !== startState.field(currentFilePathField, false)
  )
}

export function renderContext(view: EditorView): RenderContext {
  return stateRenderContext(view.state, view.hasFocus)
}

function toDecorations(decos: Deco[], doc: Text, mount?: WidgetMount): DecorationSet {
  const ranges: Range<Decoration>[] = []
  for (const d of decos) {
    switch (d.kind) {
      case 'line':
        // d.line は行番号。Decoration.line は行頭の位置を取る
        ranges.push(
          Decoration.line({ class: d.class, attributes: d.attrs }).range(doc.line(d.line).from),
        )
        break
      case 'mark':
        ranges.push(Decoration.mark({ class: d.class, attributes: d.attrs }).range(d.from, d.to))
        break
      case 'replace':
        ranges.push(
          Decoration.replace(d.widget ? { widget: new SourceWidget(d.widget, mount) } : {}).range(
            d.from,
            d.to,
          ),
        )
        break
      case 'widget':
        ranges.push(
          Decoration.widget({ widget: new SourceWidget(d.widget, mount), side: d.side }).range(
            d.pos,
          ),
        )
        break
    }
  }
  return ranges.length === 0 ? Decoration.none : Decoration.set(ranges, true)
}

export function decorationPlugin(source: DecorationSource, mount?: WidgetMount) {
  return ViewPlugin.fromClass(
    class {
      decorations: DecorationSet

      constructor(view: EditorView) {
        this.decorations = this.build(view)
      }

      update(update: ViewUpdate) {
        if (
          update.docChanged ||
          update.selectionSet ||
          update.focusChanged ||
          renderInputsChanged(update.state, update.startState)
        ) {
          this.decorations = this.build(update.view)
        }
      }

      build(view: EditorView): DecorationSet {
        return toDecorations(source(renderContext(view)), view.state.doc, mount)
      }
    },
    { decorations: (v) => v.decorations },
  )
}

/**
 * Same as `decorationPlugin`, for sources that replace line breaks: CodeMirror rejects
 * those from a ViewPlugin, so they have to come from state. State has no view.hasFocus,
 * so the focus comes from editorFocusField.
 */
export function decorationField(source: DecorationSource, mount?: WidgetMount) {
  const build = (state: EditorState) =>
    toDecorations(
      source(stateRenderContext(state, state.field(editorFocusField, false) !== false)),
      state.doc,
      mount,
    )
  return StateField.define<DecorationSet>({
    create: build,
    update(value, tr) {
      if (
        tr.docChanged ||
        tr.selection ||
        tr.effects.some((e) => e.is(setEditorFocusEffect)) ||
        renderInputsChanged(tr.state, tr.startState)
      ) {
        return build(tr.state)
      }
      return value
    },
    provide: (field) => EditorView.decorations.from(field),
  })
}
