import { Browser, Dialogs, Events, Window } from '@wailsio/runtime'

import type { Platform } from './types'

import { DialogService, FileService } from '../../bindings/github.com/akiym/mde/internal/services'
import { NoteService, WindowService } from '../../bindings/github.com/akiym/mde/internal/windows'

/** ファイルダイアログはキャンセル時に空文字を返す */
export const emptyToNull = (s: string): string | null => (s === '' ? null : s)

export const fileUrl = (absolutePath: string) =>
  `/local-file?path=${encodeURIComponent(absolutePath)}`

let windowName = ''

export const isForThisWindow = (sender: string | undefined, me: string) =>
  sender === undefined || sender === me

/** Wails delivers window-emitted events to every window; keep only ours. */
function onThisWindow<T>(name: string, handler: (data: T) => void): () => void {
  return Events.On(name, (event) => {
    if (!isForThisWindow(event.sender, windowName)) return
    handler(event.data as T)
  })
}

const svgGetters = new Map<string, () => string>()
let svgCounter = 0
let svgListenerInstalled = false

function installSvgListener() {
  if (svgListenerInstalled) return
  svgListenerInstalled = true
  onThisWindow<unknown>('mermaid-save-svg', async (data) => {
    const getSvg = svgGetters.get(String(data))
    if (!getSvg) return
    try {
      const path = emptyToNull(await DialogService.SaveFile([{ name: 'SVG', extensions: ['svg'] }]))
      if (path) {
        await FileService.WriteTextFile(path, getSvg())
      }
    } catch (error) {
      console.error('Failed to save SVG:', error)
    }
  })
}

export const wailsPlatform: Platform = {
  async init() {
    windowName = await Window.Name()
  },

  fs: {
    readTextFile: (path) => FileService.ReadTextFile(path),
    writeTextFile: (path, content) => FileService.WriteTextFile(path, content),
    readDir: (path) => FileService.ReadDir(path),
    async stat(path) {
      const info = await FileService.Stat(path)
      return { mtime: info.mtimeMs }
    },
    watchFile: (path) => WindowService.WatchCurrentFile(path ?? ''),
    onFileChanged: (handler) => onThisWindow('file-changed', () => handler()),
    forgetAllowedDirectories: () => FileService.ForgetAllowedDirectories(),
  },

  // File dialogs run in Go (DialogService) so that the scope is widened only
  // to the path the user actually picked; the webview cannot name a directory
  // itself. Go shows them as detached panels, not window sheets: a sheet is
  // still closing when its result arrives, and AppKit then re-keys the parent
  // window, which undid the Focus() we call when the picked file is already
  // open in another window.
  dialog: {
    async openFile(opts) {
      return emptyToNull(await DialogService.OpenFile(opts?.filters ?? []))
    },
    async openDirectory() {
      return emptyToNull(await DialogService.OpenDirectory())
    },
    async saveFile(opts) {
      return emptyToNull(await DialogService.SaveFile(opts?.filters ?? []))
    },
    async ask(message, opts) {
      const answer = await Dialogs.Question({
        Title: opts.title,
        Message: message,
        Buttons: [
          { Label: 'Yes', IsDefault: true },
          { Label: 'No', IsCancel: true },
        ],
      })
      return answer === 'Yes'
    },
    choose: (message, opts) =>
      Dialogs.Question({
        Title: opts.title,
        Message: message,
        Buttons: [
          { Label: opts.buttons[0], IsDefault: true },
          { Label: opts.buttons[1] },
          { Label: opts.cancel, IsCancel: true },
        ],
      }),
  },

  window: {
    get name() {
      return windowName
    },
    setTitle: (title) => Window.SetTitle(title),
    close: () => WindowService.CloseCurrent(),
    // Focus runs in Go: the Wails runtime rewrites x-wails-window-name to the
    // calling window, so Window.Get(name).Focus() from here would focus ourselves.
    focus: (name) => WindowService.Focus(name),
    exists: (name) => WindowService.Exists(name),
    open: (name) => WindowService.Open(name),
    onMenu: (event, handler) => onThisWindow(event, () => handler()),
    onCloseRequested: (handler) => onThisWindow('close-requested', () => handler()),
    onFileDrop: (handler) =>
      onThisWindow<unknown>('file-drop', (paths) => {
        if (Array.isArray(paths) && paths.length > 0) handler(paths.map(String))
      }),
    onOpenFiles: (handler) => onThisWindow('open-files', () => handler()),
    takeOpenedFiles: async () => (await WindowService.TakeOpenedFiles()).map(String),
    takeOpenedDirectories: async () => (await WindowService.TakeOpenedDirectories()).map(String),
  },

  shell: { openUrl: (url) => Browser.OpenURL(url) },

  assets: { fileUrl },

  note: {
    hide: () => NoteService.Hide(),
    onShown: (handler) => onThisWindow('note-shown', () => handler()),
    async getHotkey() {
      const status = await NoteService.GetHotkey()
      return { accelerator: status.accelerator, error: emptyToNull(status.error) }
    },
    setHotkey: (accelerator) => NoteService.SetHotkey(accelerator),
    reset: () => NoteService.Reset(),
  },

  contextMenu: {
    attachSaveSvgMenu(el, getSvg) {
      installSvgListener()
      const id = `mermaid-${++svgCounter}`
      svgGetters.set(id, getSvg)
      el.style.setProperty('--custom-contextmenu', 'mermaid')
      el.style.setProperty('--custom-contextmenu-data', id)
      return () => {
        svgGetters.delete(id)
        el.style.removeProperty('--custom-contextmenu')
        el.style.removeProperty('--custom-contextmenu-data')
      }
    },
  },
}
