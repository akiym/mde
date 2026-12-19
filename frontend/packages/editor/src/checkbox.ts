import {
  type CheckboxMatch,
  type CheckboxState,
  collectCodeBlockLines,
  matchCheckbox,
} from '@akiym/mde-markdown'
import { syntaxTree } from '@codemirror/language'
import { type EditorState, type Line, StateField, StateEffect } from '@codemirror/state'
import { EditorView, showTooltip, type Tooltip } from '@codemirror/view'

import { bulletPrefixLength, getLineIndent, isBulletLine } from './listSyntax.ts'

const SHORTCUT_LABEL_INDEX = 4

const checkboxPickerOptions: {
  label: string
  value: string
  state: CheckboxState
  char: string
  key: string
}[] = [
  { label: '[ ] unchecked', value: '[ ]', state: 'unchecked', char: ' ', key: 'u' },
  { label: '[x] checked', value: '[x]', state: 'checked', char: 'x', key: 'c' },
  { label: '[-] skipped', value: '[-]', state: 'skipped', char: '-', key: 's' },
  { label: '[?] todo', value: '[?]', state: 'todo', char: '?', key: 't' },
  { label: '[!] warning', value: '[!]', state: 'warning', char: '!', key: 'w' },
]

// 描画と同じく、コードブロックの中のリストに見える行はチェックボックスとして扱わない
const codeBlockLines = (state: EditorState) => collectCodeBlockLines(syntaxTree(state), state.doc)

const selectedLines = (view: EditorView) => {
  const { doc, selection } = view.state
  const from = doc.lineAt(selection.main.from).number
  const to = doc.lineAt(selection.main.to).number
  const code = codeBlockLines(view.state)
  return Array.from({ length: to - from + 1 }, (_, i) => doc.line(from + i)).filter(
    (line) => !code.has(line.number),
  )
}

const toggleCheckboxPickerEffect = StateEffect.define<boolean>()

export const applyCheckboxValue = (view: EditorView, value: string) => {
  const { selection } = view.state
  const changes: { from: number; to: number; insert: string }[] = []
  for (const line of selectedLines(view)) {
    const checkbox = matchCheckbox(line.text)
    if (checkbox) {
      const from = line.from + checkbox.offset
      changes.push({ from, to: from + 3, insert: value })
      continue
    }
    const bullet = bulletPrefixLength(line.text)
    if (bullet !== null) {
      const from = line.from + bullet
      changes.push({ from, to: from, insert: value + ' ' })
    }
  }

  if (changes.length === 0) return
  const cursorHead = selection.main.head
  let newCursorPos = cursorHead
  let offset = 0
  for (const change of changes) {
    const insertLen = change.insert.length
    const deleteLen = change.to - change.from
    const delta = insertLen - deleteLen
    if (change.from <= cursorHead + offset) {
      newCursorPos += delta
    }
    offset += delta
  }
  view.dispatch({
    changes,
    selection: { anchor: newCursorPos },
    effects: toggleCheckboxPickerEffect.of(false),
  })
}

const hasListOnLines = (view: EditorView): boolean =>
  selectedLines(view).some((line) => isBulletLine(line.text))

export const checkboxPickerField = StateField.define<boolean>({
  create() {
    return false
  },
  update(value, tr) {
    for (const e of tr.effects) {
      if (e.is(toggleCheckboxPickerEffect)) return e.value
    }
    if (tr.docChanged || tr.selection) return false
    return value
  },
  provide(field) {
    return showTooltip.compute([field], (state) => {
      if (!state.field(field)) return null
      const pos = state.selection.main.head
      return {
        pos,
        above: false,
        create(view: EditorView) {
          const dom = document.createElement('div')
          dom.className = 'cm-checkbox-picker'
          let selectedIndex = 0

          const current = matchCheckbox(state.doc.lineAt(pos).text)
          if (current) {
            selectedIndex = checkboxPickerOptions.findIndex((o) => o.state === current.state)
          }

          const items: HTMLDivElement[] = []
          checkboxPickerOptions.forEach((option, i) => {
            const item = document.createElement('div')
            item.className = 'cm-checkbox-picker-item'
            if (i === selectedIndex) item.className += ' cm-checkbox-picker-item-selected'
            const underlinePositions = [1, SHORTCUT_LABEL_INDEX]
            let lastEnd = 0
            for (const pos of underlinePositions) {
              if (pos > lastEnd) item.append(option.label.slice(lastEnd, pos))
              const u = document.createElement('u')
              u.textContent = option.label[pos]
              item.appendChild(u)
              lastEnd = pos + 1
            }
            if (lastEnd < option.label.length) item.append(option.label.slice(lastEnd))
            item.addEventListener('mousedown', (e) => {
              e.preventDefault()
              applyCheckboxValue(view, option.value)
              view.focus()
            })
            dom.appendChild(item)
            items.push(item)
          })

          const updateSelection = () => {
            items.forEach((item, i) => {
              item.className =
                i === selectedIndex
                  ? 'cm-checkbox-picker-item cm-checkbox-picker-item-selected'
                  : 'cm-checkbox-picker-item'
            })
          }
          const handleKeydown = (e: KeyboardEvent) => {
            if (e.key === 'ArrowDown' || (e.key === 'n' && e.ctrlKey)) {
              e.preventDefault()
              e.stopPropagation()
              selectedIndex = (selectedIndex + 1) % checkboxPickerOptions.length
              updateSelection()
            } else if (e.key === 'ArrowUp' || (e.key === 'p' && e.ctrlKey)) {
              e.preventDefault()
              e.stopPropagation()
              selectedIndex =
                (selectedIndex - 1 + checkboxPickerOptions.length) % checkboxPickerOptions.length
              updateSelection()
            } else if (e.key === 'Enter') {
              e.preventDefault()
              e.stopPropagation()
              applyCheckboxValue(view, checkboxPickerOptions[selectedIndex].value)
              view.focus()
            } else if (e.key === 'Escape') {
              e.preventDefault()
              e.stopPropagation()
              view.dispatch({ effects: toggleCheckboxPickerEffect.of(false) })
              view.focus()
            } else {
              const matchedOption = checkboxPickerOptions.find(
                (o) => o.key === e.key || o.char === e.key,
              )
              if (matchedOption) {
                e.preventDefault()
                e.stopPropagation()
                applyCheckboxValue(view, matchedOption.value)
                view.focus()
              }
            }
          }

          view.dom.addEventListener('keydown', handleKeydown, true)

          return {
            dom,
            destroy() {
              view.dom.removeEventListener('keydown', handleKeydown, true)
            },
          }
        },
      } satisfies Tooltip
    })
  },
})

export const toggleCheckbox = (view: EditorView): boolean => {
  if (!hasListOnLines(view)) return false
  const isOpen = view.state.field(checkboxPickerField)
  view.dispatch({ effects: toggleCheckboxPickerEffect.of(!isOpen) })
  return true
}

export const toggleListAndCheckbox = (view: EditorView): boolean => {
  const lines = selectedLines(view)
  // 最初に見つかったリスト行に合わせて、選択範囲全体を付ける側か外す側に揃える
  const first = lines.find((line) => isBulletLine(line.text))
  if (!first) return false
  const addCheckbox = !matchCheckbox(first.text)

  const changes: { from: number; to: number; insert: string }[] = []
  for (const line of lines) {
    const checkbox = matchCheckbox(line.text)
    if (addCheckbox) {
      const bullet = bulletPrefixLength(line.text)
      if (bullet !== null && !checkbox) {
        const insertPos = line.from + bullet
        changes.push({ from: insertPos, to: insertPos, insert: '[ ] ' })
      }
    } else if (checkbox) {
      const start = line.from + checkbox.offset
      const end = start + 3 + (/\s/.test(line.text.charAt(checkbox.offset + 3)) ? 1 : 0)
      changes.push({ from: start, to: end, insert: '' })
    }
  }

  if (changes.length === 0) return false
  view.dispatch({ changes })
  return true
}

const toggledValue = (state: CheckboxState): string | null => {
  if (state === 'unchecked') return '[x]'
  if (state === 'checked') return '[ ]'
  return null
}

export const checkAndMoveToNextSibling = (view: EditorView): boolean => {
  const { state } = view
  const { selection } = state
  const currentLine = state.doc.lineAt(selection.main.head)
  const code = codeBlockLines(state)
  if (code.has(currentLine.number)) return false
  const current = matchCheckbox(currentLine.text)

  let target: { line: Line; checkbox: CheckboxMatch; value: string } | null = null
  const currentValue = current && toggledValue(current.state)
  if (current && currentValue) {
    target = { line: currentLine, checkbox: current, value: currentValue }
  } else {
    // [-] [?] [!] は飛ばし、それより浅いトグルできる親を探す
    let maxIndent = current ? current.indent : getLineIndent(currentLine.text)
    for (let lineNum = currentLine.number - 1; lineNum >= 1; lineNum--) {
      if (code.has(lineNum)) continue
      const line = state.doc.line(lineNum)
      const checkbox = matchCheckbox(line.text)
      if (!checkbox || checkbox.indent >= maxIndent) continue
      const value = toggledValue(checkbox.state)
      if (value) {
        target = { line, checkbox, value }
        break
      }
      maxIndent = checkbox.indent
    }
  }

  if (!target) {
    view.dispatch({
      changes: { from: selection.main.from, to: selection.main.to, insert: '\n' },
      selection: { anchor: selection.main.from + 1 },
    })
    return true
  }

  const checkboxStart = target.line.from + target.checkbox.offset
  view.dispatch({ changes: { from: checkboxStart, to: checkboxStart + 3, insert: target.value } })

  const targetLine = target.line
  const targetIndentLength = target.checkbox.indent
  let nextSiblingLine = null
  let lastChildLine = null

  for (let lineNum = targetLine.number + 1; lineNum <= state.doc.lines; lineNum++) {
    const line = state.doc.line(lineNum)
    const lineText = line.text

    if (lineText.trim() === '') break

    const indent = getLineIndent(lineText)

    if (indent > targetIndentLength) {
      if (isBulletLine(lineText)) {
        lastChildLine = line
      } else {
        break
      }
      continue
    }

    if (indent < targetIndentLength) break

    if (isBulletLine(lineText) && indent === targetIndentLength) {
      nextSiblingLine = line
      break
    }

    break
  }

  if (nextSiblingLine) {
    view.dispatch({
      selection: { anchor: nextSiblingLine.to },
    })
    return true
  }

  if (lastChildLine) {
    const nextLinePos = lastChildLine.to + 1
    if (nextLinePos <= state.doc.length) {
      view.dispatch({
        selection: { anchor: nextLinePos },
      })
    } else {
      view.dispatch({
        changes: {
          from: lastChildLine.to,
          insert: '\n',
        },
        selection: { anchor: lastChildLine.to + 1 },
      })
    }
    return true
  }

  const nextLinePos = targetLine.to + 1
  if (nextLinePos <= state.doc.length) {
    view.dispatch({
      selection: { anchor: nextLinePos },
    })
  } else {
    view.dispatch({
      changes: {
        from: targetLine.to,
        insert: '\n',
      },
      selection: { anchor: targetLine.to + 1 },
    })
  }
  return true
}
