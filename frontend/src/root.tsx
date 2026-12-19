import type { ComponentType } from 'react'

import App from './App'
import { NoteApp } from './NoteApp'
import { NOTE_WINDOW_NAME } from './platform'

/** ウィンドウ名に応じたルートコンポーネント */
export function rootFor(windowName: string): ComponentType {
  return windowName === NOTE_WINDOW_NAME ? NoteApp : App
}
