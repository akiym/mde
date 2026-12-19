import { codeFolding, foldEffect, unfoldEffect } from '@codemirror/language'
import { Prec, RangeSet, type Range } from '@codemirror/state'
import { EditorView, ViewPlugin, type ViewUpdate, gutter, GutterMarker } from '@codemirror/view'

import { calculateFoldRange, isFoldedAt, isListFold } from './foldRange.ts'

function createFoldMarkerElement(open: boolean): HTMLElement {
  const marker = document.createElement('div')
  marker.style.cssText = `cursor: pointer; user-select: none;`

  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  svg.setAttribute('viewBox', '0 0 16 16')
  svg.setAttribute('width', '22')
  svg.setAttribute('height', '22')
  svg.setAttribute('fill', 'none')
  svg.setAttribute('stroke', 'var(--mde-muted)')
  svg.setAttribute('stroke-width', '2')
  svg.style.display = 'block'

  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path')
  path.setAttribute('d', open ? 'M4 6l4 4 4-4' : 'M6 4l4 4-4 4')
  path.setAttribute('stroke-linecap', 'round')
  path.setAttribute('stroke-linejoin', 'round')

  svg.appendChild(path)
  marker.appendChild(svg)
  return marker
}

class ListFoldMarker extends GutterMarker {
  constructor(readonly open: boolean) {
    super()
  }

  eq(other: ListFoldMarker) {
    return this.open === other.open
  }

  toDOM() {
    return createFoldMarkerElement(this.open)
  }
}

export function createListFoldGutter() {
  return gutter({
    class: 'cm-foldGutter',
    markers: (view) => {
      const builder: Range<GutterMarker>[] = []
      const state = view.state
      for (let i = 1; i <= state.doc.lines; i++) {
        const foldRange = calculateFoldRange(state, i)
        if (foldRange) {
          builder.push(
            new ListFoldMarker(!isFoldedAt(state, foldRange.from)).range(state.doc.line(i).from),
          )
        }
      }

      return RangeSet.of(builder)
    },
    domEventHandlers: {
      click: (view, line) => {
        const lineObj = view.state.doc.lineAt(line.from)
        const foldRange = calculateFoldRange(view.state, lineObj.number)
        if (!foldRange) return false

        if (isFoldedAt(view.state, foldRange.from)) {
          view.dispatch({ effects: unfoldEffect.of(foldRange) })
        } else {
          view.dispatch({ effects: foldEffect.of(foldRange) })
        }

        return true
      },
    },
  })
}

const PLACEHOLDER_MAX_CHARS = 60

function foldPlaceholderText(lineText: string): string {
  const content = lineText.replace(/^\s+/, '')
  return content.length > PLACEHOLDER_MAX_CHARS
    ? content.slice(0, PLACEHOLDER_MAX_CHARS) + '...'
    : content
}

function syncPlaceholderText(view: EditorView, widget: Element): void {
  const pos = view.posAtDOM(widget)
  if (pos < 0) return
  const text = foldPlaceholderText(view.state.doc.lineAt(pos).text)
  if (widget.textContent !== text) widget.textContent = text
}

// 折りたたんだまま親行を書き換えたときも、プレースホルダの文字列を追従させる
const placeholderTextPlugin = ViewPlugin.fromClass(
  class {
    update(update: ViewUpdate) {
      if (
        update.docChanged ||
        update.viewportChanged ||
        update.transactions.some((tr) => tr.effects.length > 0)
      ) {
        const { view } = update
        requestAnimationFrame(() => {
          view.dom
            .querySelectorAll('.cm-fold-placeholder')
            .forEach((widget) => syncPlaceholderText(view, widget))
        })
      }
    }
  },
)

export function createListCodeFolding(isDark: boolean) {
  return [
    placeholderTextPlugin,
    // 見出し記号やリスト記号を隠す装飾も折りたたみと同じ位置から始まる replace で、先に並んだ方の
    // ウィジェットしか描かれない。折りたたみを先にしないとプレースホルダが出ず、行が空になる
    Prec.highest(
      codeFolding({
        preparePlaceholder: (state, range) => isListFold(state, range.from),
        placeholderDOM: (view, onclick, listFold) => {
          // 畳んだリストは記号の印で示すので、行末には何も出さない
          if (listFold) {
            const empty = document.createElement('span')
            empty.className = 'cm-fold-placeholder-list'
            return empty
          }
          const widget = document.createElement('span')
          widget.className = 'cm-fold-placeholder'
          widget.textContent = '...'
          widget.onclick = onclick

          widget.style.cssText = `
            background-color: ${isDark ? '#3a3a3a' : '#f8f8f8'};
            color: var(--mde-muted);
            text-decoration: underline;
            text-decoration-style: dashed;
            text-decoration-color: var(--mde-muted);
            text-decoration-thickness: 2px;
            text-underline-offset: 2px;
            cursor: pointer;
            display: inline-block;
          `

          requestAnimationFrame(() => {
            if (document.contains(widget)) syncPlaceholderText(view, widget)
          })

          return widget
        },
      }),
    ),
  ]
}
