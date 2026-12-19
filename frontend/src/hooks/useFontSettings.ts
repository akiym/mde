import type { EditorFontSettings } from '@akiym/mde-editor'

import { useStoredSettings } from './useStoredSettings'

export type FontSettings = EditorFontSettings

const DEFAULT_SETTINGS: FontSettings = {
  fontFamily: '"UDEV Gothic 35JPDOC"',
  fontSize: 18,
  lineHeight: 1.3,
}

const STORAGE_KEY = 'mde-font-settings'

export function useFontSettings() {
  return useStoredSettings(STORAGE_KEY, DEFAULT_SETTINGS)
}
