import { type Range, RangeSet, RangeValue, type Text } from '@codemirror/state'

import type { Deco, Widget } from './model.ts'

import { h, type Attrs, type VChild, type VNode } from './h.ts'

// CodeMirror の描画(RangeSet.spans と @codemirror/view の TileBuilder)を、DOM ではなく VNode を
// 組み立てるように写したもの。mark の入れ子、widget を包む mark、widgetBuffer、<br> の出方を
// editor と一致させるため、規則を言い換えずに同じ手順を踏む。side の値は @codemirror/view の
// Decoration と同じ(変えると並び順が editor とずれる)

function sameAttrs(a: Record<string, string> | undefined, b: Record<string, string> | undefined) {
  const ka = Object.keys(a ?? {})
  const kb = Object.keys(b ?? {})
  return ka.length === kb.length && ka.every((k) => a![k] === b?.[k])
}

class MarkValue extends RangeValue {
  override startSide = 5e8
  override endSide = -6e8
  constructor(
    readonly cls: string,
    readonly href: string | undefined,
    readonly attrs: Record<string, string> | undefined,
  ) {
    super()
  }
  override eq(other: RangeValue): boolean {
    return (
      other instanceof MarkValue &&
      other.cls === this.cls &&
      other.href === this.href &&
      sameAttrs(other.attrs, this.attrs)
    )
  }
}

class PointValue extends RangeValue {
  override point = true
  constructor(
    readonly widget: Widget | null,
    readonly isReplace: boolean,
    override startSide: number,
    override endSide: number,
  ) {
    super()
  }
}

class LineValue extends RangeValue {
  override point = true
  override startSide = -2e8
  override endSide = -2e8
  constructor(
    readonly cls: string,
    readonly attrs: Record<string, string> | undefined,
  ) {
    super()
  }
}

type Value = MarkValue | PointValue | LineValue

function toRangeSet(decos: Deco[], doc: Text): RangeSet<Value> {
  const ranges: Range<Value>[] = []
  for (const d of decos) {
    switch (d.kind) {
      case 'line':
        ranges.push(new LineValue(d.class, d.attrs).range(doc.line(d.line).from))
        break
      // 空の mark と空の replace は CodeMirror が例外にする。描画器では黙って捨てる
      case 'mark':
        if (d.from < d.to) ranges.push(new MarkValue(d.class, d.href, d.attrs).range(d.from, d.to))
        break
      case 'replace':
        if (d.from < d.to) {
          ranges.push(new PointValue(d.widget ?? null, true, 5e8 - 1, -6e8 + 1).range(d.from, d.to))
        }
        break
      case 'widget': {
        const side = d.side > 0 ? d.side + 1e8 : d.side - 1e8
        ranges.push(new PointValue(d.widget, false, side, side).range(d.pos))
        break
      }
    }
  }
  return RangeSet.of(ranges, true)
}

interface LineTile {
  kind: 'line'
  attrs: Record<string, string>
  children: Tile[]
  breakAfter: boolean
}
interface MarkTile {
  kind: 'mark'
  mark: MarkValue
  children: Tile[]
}
interface WidgetTile {
  kind: 'widget'
  node: VNode
  length: number
  /** side > 0 の point widget(CodeMirror の TileFlag.After) */
  after: boolean
  isPoint: boolean
  parent: LineTile | MarkTile
}
type Tile =
  | MarkTile
  | WidgetTile
  | { kind: 'text'; text: string }
  | { kind: 'buffer' }
  | { kind: 'br' }

const hasContent = (parent: LineTile | MarkTile): boolean =>
  parent.children.some(
    (child) =>
      (child.kind === 'text' && child.text.length > 0) ||
      (child.kind === 'widget' && child.length > 0) ||
      (child.kind === 'mark' && hasContent(child)),
  )

class Builder {
  readonly lines: LineTile[] = []
  private curLine: LineTile | null = null
  private afterWidget: WidgetTile | null = null

  addText(text: string, marks: readonly MarkValue[], openStart: number) {
    this.flushBuffer()
    const parent = this.ensureMarks(marks, openStart)
    const prev = parent.children.at(-1)
    if (prev?.kind === 'text') prev.text += text
    else parent.children.push({ kind: 'text', text })
    this.afterWidget = null
  }

  addInlineWidget(
    widget: Omit<WidgetTile, 'parent'>,
    marks: readonly MarkValue[],
    openStart: number,
  ) {
    // 同じ側を向いた point widget が隣り合うときは間に buffer を置かない
    const noSpace =
      widget.isPoint &&
      this.afterWidget !== null &&
      this.afterWidget.isPoint &&
      this.afterWidget.after === widget.after
    if (!noSpace) this.flushBuffer()
    const parent = this.ensureMarks(marks, openStart)
    if (!noSpace && !(widget.isPoint && !widget.after)) parent.children.push({ kind: 'buffer' })
    const tile: WidgetTile = { ...widget, parent }
    parent.children.push(tile)
    this.afterWidget = tile
  }

  addBreak() {
    this.lines.at(-1)!.breakAfter = true
    this.endLine()
  }

  addLineStartIfNotCovered(attrs: Record<string, string> | null) {
    const last = this.lines.at(-1)
    if (!last || last.breakAfter) this.addLineStart(attrs)
  }

  ensureLine(attrs: Record<string, string> | null) {
    if (!this.curLine) this.addLineStart(attrs)
  }

  endLine() {
    const line = this.curLine
    if (!line) return
    this.flushBuffer()
    const last = line.children.at(-1)
    if (!last || !hasContent(line) || last.kind === 'widget') line.children.push({ kind: 'br' })
    this.curLine = this.afterWidget = null
  }

  private addLineStart(attrs: Record<string, string> | null) {
    this.curLine = {
      kind: 'line',
      attrs: attrs ?? { class: 'cm-line' },
      children: [],
      breakAfter: false,
    }
    this.lines.push(this.curLine)
  }

  // marks は内側から外側の順。openStart は外側から数えて、前の項目から開いたままの mark の数
  private ensureMarks(marks: readonly MarkValue[], openStart: number): LineTile | MarkTile {
    let parent: LineTile | MarkTile = this.curLine!
    for (let i = marks.length - 1; i >= 0; i--) {
      const mark = marks[i]
      const last: Tile | undefined = parent.children.at(-1)
      if (openStart > 0 && last?.kind === 'mark' && last.mark.eq(mark)) {
        parent = last
        openStart--
      } else {
        const tile: MarkTile = { kind: 'mark', mark, children: [] }
        parent.children.push(tile)
        parent = tile
        openStart = 0
      }
    }
    return parent
  }

  private flushBuffer() {
    if (this.afterWidget && !this.afterWidget.after) {
      this.afterWidget.parent.children.push({ kind: 'buffer' })
      this.afterWidget = null
    }
  }
}

function addLineDeco(value: Record<string, string> | null, deco: LineValue) {
  if (!deco.attrs && !deco.cls) return value
  const attrs = value ?? { class: 'cm-line' }
  for (const [name, v] of Object.entries(deco.attrs ?? {})) {
    if (name === 'class' && attrs.class) attrs.class += ` ${v}`
    else if (name === 'style' && attrs.style) attrs.style += `;${v}`
    else attrs[name] = v
  }
  if (deco.cls) attrs.class += ` ${deco.cls}`
  return attrs
}

const BUFFER: VNode = h('img', { class: 'cm-widgetBuffer', 'aria-hidden': 'true' })

function toVNode(tile: Tile): VChild {
  switch (tile.kind) {
    case 'text':
      return tile.text
    case 'mark': {
      const { cls, href, attrs } = tile.mark
      const merged: Attrs = { class: cls }
      if (href !== undefined) merged.href = href
      for (const [name, value] of Object.entries(attrs ?? {})) {
        if (name !== 'class' && name !== 'href') merged[name] = value
      }
      return h(href === undefined ? 'span' : 'a', merged, ...tile.children.map(toVNode))
    }
    case 'widget':
      return tile.node
    case 'buffer':
      return BUFFER
    case 'br':
      return h('br')
  }
}

/** decos は source ごとの装飾。前の source ほど優先順位が高い */
export function composeLines(doc: Text, decos: readonly Deco[][]): VNode[] {
  const sets = decos.map((d) => toRangeSet(d, doc))
  const b = new Builder()
  let pendingLineAttrs: Record<string, string> | null = null
  RangeSet.spans(sets, 0, doc.length, {
    point(from, to, value, active, openStart) {
      if (value instanceof PointValue) {
        b.ensureLine(pendingLineAttrs)
        b.addInlineWidget(
          {
            kind: 'widget',
            node: value.widget?.render() ?? h('span'),
            length: to - from,
            after: !value.isReplace && value.startSide > 0,
            isPoint: !value.isReplace,
          },
          active as MarkValue[],
          openStart,
        )
        pendingLineAttrs = null
      } else if (value instanceof LineValue) {
        pendingLineAttrs = addLineDeco(pendingLineAttrs, value)
      }
    },
    span(from, to, active, openStart) {
      for (let pos = from; pos < to;) {
        const line = doc.lineAt(pos)
        if (pos === line.to) {
          b.addLineStartIfNotCovered(pendingLineAttrs)
          b.addBreak()
          pos++
        } else {
          const end = Math.min(to, line.to)
          b.ensureLine(pendingLineAttrs)
          b.addText(
            doc.sliceString(pos, end),
            active as MarkValue[],
            pos === from ? openStart : active.length,
          )
          pos = end
        }
        pendingLineAttrs = null
      }
    },
  })
  b.addLineStartIfNotCovered(pendingLineAttrs)
  b.endLine()
  return b.lines.map((line) => h('div', withCssText(line.attrs), ...line.children.map(toVNode)))
}

/**
 * CodeMirror は行の style を cssText に入れるので、その直列化(宣言を「; 」でつなぎ末尾に「;」)に合わせる。
 * 複数の行装飾の style は「;」でつないであるので、空の宣言はここで落ちる
 */
function withCssText(attrs: Record<string, string>): Record<string, string> {
  if (!attrs.style) return attrs
  const declarations = attrs.style
    .split(';')
    .map((d) => d.trim())
    .filter(Boolean)
    .map((d) => d.replace(/\s*:\s*/, ': '))
  return { ...attrs, style: declarations.map((d) => `${d};`).join(' ') }
}
