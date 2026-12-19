const MODIFIER_CODES = new Set([
  'ShiftLeft',
  'ShiftRight',
  'ControlLeft',
  'ControlRight',
  'AltLeft',
  'AltRight',
  'MetaLeft',
  'MetaRight',
])

function keyName(code: string): string | null {
  const letter = /^Key([A-Z])$/.exec(code)
  if (letter) return letter[1]
  const digit = /^Digit([0-9])$/.exec(code)
  if (digit) return digit[1]
  if (/^F([1-9]|1[0-2])$/.test(code)) return code
  if (code === 'Space') return 'Space'
  return null
}

/**
 * keydown を Wails のアクセラレータ文字列にする。組み合わせとして使えなければ null。
 * 修飾キーの順は Ctrl, Option(Alt), Shift, Cmd。
 * 受け付ける組み合わせは Go の note.ValidateAccelerator と同じ
 */
export function acceleratorFromKeyEvent(
  e: Pick<KeyboardEvent, 'code' | 'ctrlKey' | 'altKey' | 'shiftKey' | 'metaKey' | 'isComposing'>,
  isMac: boolean,
): string | null {
  if (e.isComposing || MODIFIER_CODES.has(e.code)) return null
  const key = keyName(e.code)
  if (!key) return null

  const mods: string[] = []
  if (e.ctrlKey) mods.push('Ctrl')
  if (e.altKey) mods.push(isMac ? 'Option' : 'Alt')
  if (e.shiftKey) mods.push('Shift')
  // Mac 以外の Meta(Windows キー)は OS が横取りするので修飾として扱わない
  if (e.metaKey && isMac) mods.push('Cmd')
  // OS 全体で奪うので、どのアプリでもよく使う修飾キー 1 つや Cmd+Shift の組み合わせは避ける
  if (/^F\d/.test(key)) {
    if (mods.length === 0) return null
  } else if (mods.length < 2 || (isMac && mods.length === 2 && e.metaKey && e.shiftKey)) {
    return null
  }

  return [...mods, key].join('+')
}
