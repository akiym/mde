export type Attrs = Record<string, string | number | boolean | undefined>
export type VChild = VNode | string
export type VNode = { tag: string; attrs: Attrs; children: VChild[] } | { raw: string }

const VOID_TAGS = new Set(['br', 'hr', 'img', 'input'])

export function h(tag: string, attrs: Attrs = {}, ...children: VChild[]): VNode {
  return { tag, attrs, children }
}

export function raw(html: string): VNode {
  return { raw: html }
}

const escapeText = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const escapeAttr = (s: string) => escapeText(s).replace(/"/g, '&quot;')

function attrEntries(attrs: Attrs): [string, string][] {
  const out: [string, string][] = []
  for (const [name, value] of Object.entries(attrs)) {
    if (value === undefined || value === false) continue
    out.push([name, value === true ? '' : String(value)])
  }
  return out
}

export function toHTML(node: VChild): string {
  if (typeof node === 'string') return escapeText(node)
  if ('raw' in node) return node.raw
  const attrs = attrEntries(node.attrs)
    .map(([name, value]) => ` ${name}="${escapeAttr(value)}"`)
    .join('')
  const open = `<${node.tag}${attrs}>`
  if (VOID_TAGS.has(node.tag)) return open
  return `${open}${node.children.map(toHTML).join('')}</${node.tag}>`
}

export function toDOM(node: VNode): HTMLElement {
  if ('raw' in node) throw new Error('raw は要素の子としてだけ使える')
  const el = document.createElement(node.tag)
  for (const [name, value] of attrEntries(node.attrs)) el.setAttribute(name, value)
  for (const child of node.children) {
    if (typeof child === 'string') {
      el.append(child)
    } else if ('raw' in child) {
      // SVG を含む断片を HTML として読む。<template> なら script は実行されない
      const template = document.createElement('template')
      template.innerHTML = child.raw
      el.append(template.content)
    } else {
      el.append(toDOM(child))
    }
  }
  return el
}
