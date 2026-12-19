export const NOTE_FONT_SIZE_KEY = 'mde-note-font-size'
export const DEFAULT_NOTE_FONT_SIZE = 13
export const MIN_NOTE_FONT_SIZE = 8
export const MAX_NOTE_FONT_SIZE = 48

export type NoteZoom = 'in' | 'out' | 'reset'

export function applyNoteZoom(size: number, zoom: NoteZoom): number {
  switch (zoom) {
    case 'in':
      return Math.min(size + 1, MAX_NOTE_FONT_SIZE)
    case 'out':
      return Math.max(size - 1, MIN_NOTE_FONT_SIZE)
    case 'reset':
      return DEFAULT_NOTE_FONT_SIZE
  }
}

/** 保存値が無い・壊れている・範囲外なら既定値 */
export function parseNoteFontSize(stored: string | null): number {
  const size = Number(stored)
  if (stored === null || !Number.isInteger(size)) return DEFAULT_NOTE_FONT_SIZE
  if (size < MIN_NOTE_FONT_SIZE || size > MAX_NOTE_FONT_SIZE) return DEFAULT_NOTE_FONT_SIZE
  return size
}

/** Cmd(mac 以外は Ctrl)+ = / + / - / 0。US 配列では + が Shift+= なので Shift の有無は見ない */
export function noteZoomFromKeyEvent(
  e: Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'altKey' | 'metaKey'>,
  isMac: boolean,
): NoteZoom | null {
  const mod = isMac ? e.metaKey && !e.ctrlKey : e.ctrlKey && !e.metaKey
  if (!mod || e.altKey) return null
  switch (e.key) {
    case '=':
    case '+':
      return 'in'
    case '-':
    case '_':
      return 'out'
    case '0':
      return 'reset'
    default:
      return null
  }
}
