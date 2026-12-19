import { useEffect, useState } from 'react'

import { acceleratorFromKeyEvent } from '../lib/accelerator'
import { isMac } from '../lib/isMac'
import { DEFAULT_NOTE_HOTKEY, type NoteHotkey, platform } from '../platform'

const buttonClass =
  'px-3 py-1.5 border border-neutral-300 dark:border-neutral-600 rounded text-sm bg-white dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100 cursor-pointer hover:bg-neutral-100 dark:hover:bg-neutral-700'

export function NoteHotkeySetting() {
  const [accelerator, setAccelerator] = useState('')
  const [error, setError] = useState<string | null>(null)

  const show = (status: NoteHotkey) => {
    setAccelerator(status.accelerator)
    setError(status.error)
  }
  const fail = (e: unknown) => setError(e instanceof Error ? e.message : String(e))

  useEffect(() => {
    let cancelled = false
    platform.note
      .getHotkey()
      .then((status) => {
        if (!cancelled) show(status)
      })
      .catch((e: unknown) => {
        if (!cancelled) fail(e)
      })
    return () => {
      cancelled = true
    }
  }, [])

  const apply = async (next: string) => {
    try {
      await platform.note.setHotkey(next)
      // 登録できたかは設定の結果ではなく状態に出る
      show(await platform.note.getHotkey())
    } catch (e) {
      fail(e)
    }
  }

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    const next = acceleratorFromKeyEvent(e.nativeEvent, isMac)
    if (next === null) return
    // 設定パネルの Escape 閉じなど、外のキー処理に渡さない
    e.preventDefault()
    e.stopPropagation()
    void apply(next)
  }

  return (
    <div className="mb-6">
      <label
        htmlFor="note-hotkey"
        className="block mb-2 font-medium text-sm text-neutral-700 dark:text-neutral-300"
      >
        Floating Note Hotkey
      </label>
      <input
        id="note-hotkey"
        type="text"
        readOnly
        value={accelerator}
        placeholder="Disabled"
        onKeyDown={onKeyDown}
        className="w-full px-3 py-2 border border-neutral-300 dark:border-neutral-600 rounded text-sm bg-white dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100 focus:outline-none focus:border-blue-600 dark:focus:border-blue-400"
      />
      <p className="mt-1.5 mb-2 text-xs text-neutral-600 dark:text-neutral-400">
        Press a key combination. Works while mde is running, even in other apps. Use at least two
        modifier keys (F1–F12 need one).
      </p>
      <div className="flex gap-2">
        <button
          type="button"
          className={buttonClass}
          onClick={() => void apply(DEFAULT_NOTE_HOTKEY)}
        >
          Reset
        </button>
        <button type="button" className={buttonClass} onClick={() => void apply('')}>
          Disable
        </button>
      </div>
      {error && (
        <p role="alert" className="mt-2 text-xs text-red-600 dark:text-red-400">
          {error}
        </p>
      )}
    </div>
  )
}
