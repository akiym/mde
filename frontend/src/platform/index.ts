import type { Platform } from './types'

import { createFakePlatform } from './fake'
import { wailsPlatform } from './wails'

export type * from './types'
export { DEFAULT_NOTE_HOTKEY, MENU_EVENTS, NOTE_WINDOW_NAME } from './types'

function select(): Platform {
  if (import.meta.env.VITE_PLATFORM === 'fake') {
    const fake = createFakePlatform(window.__MDE_FAKE_CONFIG__)
    window.__mde = fake
    return fake
  }
  return wailsPlatform
}

export const platform: Platform = select()

export const initPlatform = (): Promise<void> => platform.init()
