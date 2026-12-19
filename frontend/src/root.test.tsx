import { describe, it, expect, vi } from 'vitest'

import App from './App'
import { NoteApp } from './NoteApp'
import { rootFor } from './root'

vi.mock('./platform', async () => {
  const { createFakePlatform } = await import('./platform/fake')
  const { NOTE_WINDOW_NAME, DEFAULT_NOTE_HOTKEY, MENU_EVENTS } = await import('./platform/types')
  return {
    platform: createFakePlatform(),
    NOTE_WINDOW_NAME,
    DEFAULT_NOTE_HOTKEY,
    MENU_EVENTS,
  }
})

describe('rootFor', () => {
  it('note ウィンドウでは NoteApp を返す', () => {
    expect(rootFor('note')).toBe(NoteApp)
  })

  it('main と追加のエディタウィンドウでは App を返す', () => {
    expect(rootFor('main')).toBe(App)
    expect(rootFor('window-1')).toBe(App)
  })
})
