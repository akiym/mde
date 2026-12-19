import { foldEffect, unfoldEffect, foldedRanges } from '@codemirror/language'
import { EditorState, type Line } from '@codemirror/state'
import { EditorView } from '@codemirror/view'

import { isCodeBlockLine } from './codeBlock.ts'
import { calculateFoldRange, isFoldedAt } from './foldRange.ts'
import { adjustBlockIndent, getLineIndent, isBulletLine } from './listSyntax.ts'

const isListItemLine = (state: EditorState, line: Line): boolean =>
  isBulletLine(line.text) && !isCodeBlockLine(state, line)

export const getListItemBlock = (
  state: EditorState,
  lineNum: number,
): { startLine: number; endLine: number; indent: number } | null => {
  const line = state.doc.line(lineNum)
  if (!isListItemLine(state, line)) return null
  const indent = getLineIndent(line.text)
  let endLine = lineNum
  for (let i = lineNum + 1; i <= state.doc.lines; i++) {
    const next = state.doc.line(i)
    if (next.text.trim() === '') break
    if (getLineIndent(next.text) <= indent) break
    endLine = i
  }
  return { startLine: lineNum, endLine, indent }
}

export const findParentListItem = (
  state: EditorState,
  lineNum: number,
  indent: number,
): number | null => {
  for (let i = lineNum - 1; i >= 1; i--) {
    const line = state.doc.line(i)
    if (line.text.trim() === '') return null
    const lineIndent = getLineIndent(line.text)
    if (lineIndent < indent && isListItemLine(state, line)) return i
  }
  return null
}

const resolveFoldedLine = (state: EditorState, head: number) => {
  let line = state.doc.lineAt(head)
  foldedRanges(state).between(0, state.doc.length, (from, to) => {
    if (head >= from && head <= to) {
      const foldParent = state.doc.lineAt(from)
      if (foldParent.number < line.number) {
        line = foldParent
      }
    }
  })
  return line
}

type ChangeSpec =
  | { from: number; to: number; insert: string }
  | { from: number; to: number; insert: string }[]

const collectFoldedLines = (state: EditorState): number[] => {
  const lines: number[] = []
  foldedRanges(state).between(0, state.doc.length, (from) => {
    lines.push(state.doc.lineAt(from).number)
  })
  return lines
}

const computeFoldEffects = (
  oldState: EditorState,
  changes: ChangeSpec,
  foldedOldLines: number[],
  mapOldToNew: (oldLine: number) => number,
  unfoldNewLine?: number,
) => {
  if (foldedOldLines.length === 0 && unfoldNewLine === undefined) return []

  const tempState = oldState.update({ changes }).state
  const tempFolded = foldedRanges(tempState)
  type FoldStateEffect = ReturnType<typeof foldEffect.of>
  const effects: FoldStateEffect[] = []

  if (unfoldNewLine !== undefined && unfoldNewLine >= 1 && unfoldNewLine <= tempState.doc.lines) {
    const destLine = tempState.doc.line(unfoldNewLine)
    tempFolded.between(destLine.from, destLine.to, (from, to) => {
      effects.push(unfoldEffect.of({ from, to }))
    })
  }

  // foldState adds all fold effects of a transaction in one RangeSet update,
  // which throws unless they are sorted; a swap reverses the folded lines.
  const newLines = foldedOldLines.map(mapOldToNew).sort((a, b) => a - b)
  for (const newLine of newLines) {
    if (newLine === unfoldNewLine) continue
    if (newLine < 1 || newLine > tempState.doc.lines) continue

    const range = calculateFoldRange(tempState, newLine)
    if (!range) continue

    if (!isFoldedAt(tempState, range.from)) effects.push(foldEffect.of(range))
  }

  return effects
}

interface BlockSpan {
  startLine: number
  endLine: number
  indent: number
  from: number
  to: number
  text: string
  size: number
}

const readBlock = (
  state: EditorState,
  block: { startLine: number; endLine: number; indent: number },
): BlockSpan => {
  const from = state.doc.line(block.startLine).from
  const to = state.doc.line(block.endLine).to
  return {
    ...block,
    from,
    to,
    text: state.doc.sliceString(from, to),
    size: block.endLine - block.startLine + 1,
  }
}

const findPrevSibling = (state: EditorState, lineNum: number, indent: number): number | null => {
  for (let i = lineNum - 1; i >= 1; i--) {
    const line = state.doc.line(i)
    if (line.text.trim() === '') return null
    const lineIndent = getLineIndent(line.text)
    if (lineIndent < indent) return null
    if (lineIndent === indent && isListItemLine(state, line)) return i
  }
  return null
}

const cursorPosAfterReindent = (
  newBlockStart: number,
  adjustedBlockText: string,
  cursorLineInBlock: number,
  cursorCol: number,
  indentDelta: number,
): number => {
  const adjustedLines = adjustedBlockText.split('\n')
  let pos = newBlockStart
  for (let i = 0; i < cursorLineInBlock; i++) {
    pos += adjustedLines[i].length + 1
  }
  return pos + Math.max(0, cursorCol + indentDelta)
}

export const moveListItemDown = (view: EditorView): boolean => {
  const { state } = view
  const { selection } = state
  const cursorLine = resolveFoldedLine(state, selection.main.head)
  if (!isListItemLine(state, cursorLine)) return true

  const block = getListItemBlock(state, cursorLine.number)
  if (!block) return true

  const {
    startLine,
    endLine,
    indent,
    from: blockFrom,
    to: blockTo,
    text: blockText,
    size: blockSize,
  } = readBlock(state, block)
  const cursorOffset = selection.main.head - blockFrom
  const foldedOldLines = collectFoldedLines(state)

  // Case 1: swap with next sibling
  if (endLine < state.doc.lines) {
    const nextLineNum = endLine + 1
    const nextLine = state.doc.line(nextLineNum)
    if (isListItemLine(state, nextLine) && getLineIndent(nextLine.text) === indent) {
      const nextBlock = readBlock(state, getListItemBlock(state, nextLineNum)!)

      const changes = {
        from: blockFrom,
        to: nextBlock.to,
        insert: nextBlock.text + '\n' + blockText,
      }
      const effects = computeFoldEffects(state, changes, foldedOldLines, (oldLine) => {
        if (oldLine >= startLine && oldLine <= endLine) return oldLine + nextBlock.size
        if (oldLine >= nextBlock.startLine && oldLine <= nextBlock.endLine)
          return oldLine - blockSize
        return oldLine
      })

      view.dispatch({
        changes,
        effects,
        selection: { anchor: blockFrom + nextBlock.text.length + 1 + cursorOffset },
      })
      return true
    }
  }

  // Case 2: escape to parent's next sibling
  const parentLineNum = findParentListItem(state, startLine, indent)
  if (parentLineNum === null) return true

  const parentBlock = getListItemBlock(state, parentLineNum)!
  if (parentBlock.endLine >= state.doc.lines) return true

  const pNextLineNum = parentBlock.endLine + 1
  const pNextLine = state.doc.line(pNextLineNum)
  if (!isListItemLine(state, pNextLine) || getLineIndent(pNextLine.text) !== parentBlock.indent)
    return true

  const newIndent = parentBlock.indent + 2
  const indentDelta = newIndent - indent
  const adjustedBlockText = adjustBlockIndent(blockText, indentDelta)

  const removeFrom = blockFrom - 1
  const insertPos = pNextLine.to
  const newBlockStart = blockFrom + insertPos - blockTo

  const newCursorPos = cursorPosAfterReindent(
    newBlockStart,
    adjustedBlockText,
    cursorLine.number - startLine,
    selection.main.head - cursorLine.from,
    indentDelta,
  )

  const changes: ChangeSpec = [
    { from: removeFrom, to: blockTo, insert: '' },
    { from: insertPos, to: insertPos, insert: '\n' + adjustedBlockText },
  ]
  const destNewLine = pNextLineNum - blockSize
  const effects = computeFoldEffects(
    state,
    changes,
    foldedOldLines,
    (oldLine) => {
      if (oldLine >= startLine && oldLine <= endLine) return oldLine + pNextLineNum - endLine
      if (oldLine > endLine && oldLine <= pNextLineNum) return oldLine - blockSize
      return oldLine
    },
    destNewLine,
  )

  view.dispatch({ changes, effects, selection: { anchor: newCursorPos } })
  return true
}

export const moveListItemUp = (view: EditorView): boolean => {
  const { state } = view
  const { selection } = state
  const cursorLine = resolveFoldedLine(state, selection.main.head)
  if (!isListItemLine(state, cursorLine)) return true

  const block = getListItemBlock(state, cursorLine.number)
  if (!block) return true

  const {
    startLine,
    endLine,
    indent,
    from: blockFrom,
    to: blockTo,
    text: blockText,
    size: blockSize,
  } = readBlock(state, block)
  const cursorOffset = selection.main.head - blockFrom
  const foldedOldLines = collectFoldedLines(state)

  const prevSibLineNum = findPrevSibling(state, startLine, indent)

  // Case 1: swap with previous sibling
  if (prevSibLineNum !== null) {
    const prevBlock = readBlock(state, getListItemBlock(state, prevSibLineNum)!)
    // 間にリスト項目でない行(見出しや遅延継続行など)があると、入れ替えの置換でその行が消える
    if (prevBlock.endLine + 1 !== startLine) return true

    const changes = {
      from: prevBlock.from,
      to: blockTo,
      insert: blockText + '\n' + prevBlock.text,
    }
    const effects = computeFoldEffects(state, changes, foldedOldLines, (oldLine) => {
      if (oldLine >= prevBlock.startLine && oldLine <= prevBlock.endLine) return oldLine + blockSize
      if (oldLine >= startLine && oldLine <= endLine) return oldLine - prevBlock.size
      return oldLine
    })

    view.dispatch({
      changes,
      effects,
      selection: { anchor: prevBlock.from + cursorOffset },
    })
    return true
  }

  // Case 2: escape to parent's previous sibling
  const parentLineNum = findParentListItem(state, startLine, indent)
  if (parentLineNum === null) return true

  const parentIndent = getLineIndent(state.doc.line(parentLineNum).text)

  const parentPrevSibLineNum = findPrevSibling(state, parentLineNum, parentIndent)
  if (parentPrevSibLineNum === null) return true

  const parentPrevSibBlock = getListItemBlock(state, parentPrevSibLineNum)!
  const prevSibBlockTo = state.doc.line(parentPrevSibBlock.endLine).to

  const newIndent = parentPrevSibBlock.indent + 2
  const indentDelta = newIndent - indent
  const adjustedBlockText = adjustBlockIndent(blockText, indentDelta)

  const insertPos = prevSibBlockTo
  const removeFrom = blockFrom - 1
  const newBlockStart = insertPos + 1

  const newCursorPos = cursorPosAfterReindent(
    newBlockStart,
    adjustedBlockText,
    cursorLine.number - startLine,
    selection.main.head - cursorLine.from,
    indentDelta,
  )

  const changes: ChangeSpec = [
    { from: insertPos, to: insertPos, insert: '\n' + adjustedBlockText },
    { from: removeFrom, to: blockTo, insert: '' },
  ]
  const effects = computeFoldEffects(
    state,
    changes,
    foldedOldLines,
    (oldLine) => {
      if (oldLine >= startLine && oldLine <= endLine)
        return parentPrevSibBlock.endLine + 1 + (oldLine - startLine)
      if (oldLine > parentPrevSibBlock.endLine && oldLine < startLine) return oldLine + blockSize
      return oldLine
    },
    parentPrevSibLineNum,
  )

  view.dispatch({ changes, effects, selection: { anchor: newCursorPos } })
  return true
}
