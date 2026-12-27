import type { DirEntry, MenuEvent, Platform } from './types'

import { DEFAULT_NOTE_HOTKEY } from './types'

export interface FakePlatformConfig {
  /** readTextFile が返す内容。パスがキー */
  files?: Record<string, string>
  /** readDir が返すエントリ。パスがキー。未指定のディレクトリは [] */
  dirs?: Record<string, DirEntry[]>
  /** stat が返す mtime（ミリ秒）。パスがキー */
  mtimes?: Record<string, number>
  /** openFile / openDirectory の戻り値。null はキャンセル */
  openPath?: string | null
  /** saveFile の戻り値。null はキャンセル */
  savePath?: string | null
  /** ask の戻り値 */
  askAnswer?: boolean
  /** choose の戻り値。未指定なら cancel ラベル */
  chooseAnswer?: string
  /** focus(name) / exists(name) が true を返すウィンドウ名 */
  existingWindows?: string[]
  windowName?: string
  /** getHotkey が返す設定値。'' は無効。既定は DEFAULT_NOTE_HOTKEY */
  noteHotkey?: string
  /** getHotkey が返す登録失敗の理由 */
  noteHotkeyError?: string
  /** あれば setHotkey がこの文言の Error で reject する */
  setNoteHotkeyError?: string
}

export interface FakePlatform extends Platform {
  config: FakePlatformConfig
  writtenFiles: { path: string; contents: string }[]
  titles: string[]
  openedWindows: string[]
  focusedWindows: string[]
  openedUrls: string[]
  /** takeOpenedFiles が返す、まだ受け取られていないファイル */
  openedFilesQueue: string[]
  /** takeOpenedDirectories が返す、まだ受け取られていないディレクトリ */
  openedDirectoriesQueue: string[]
  closeCalls: number
  forgetAllowedCalls: number
  noteHideCalls: number
  noteHotkeySets: string[]
  noteResetCalls: number
  /** watchFile で今指されているファイル */
  watchedFile: string | null
  /** 他のアプリがファイルを書き換えたときと同じく、内容と mtime を変え、監視中なら合図を送る */
  changeFileExternally(path: string, content: string): void
  /** 他のアプリがファイルを消したときと同じく、以後の stat と readTextFile を失敗させ、監視中なら合図を送る */
  removeFileExternally(path: string): void
  emitMenu(event: MenuEvent): void
  emitCloseRequested(): void
  emitFileDrop(paths: string[]): void
  /** OS からファイルを開くよう頼まれたときと同じく、キューに積んでから合図を送る */
  emitOpenFiles(paths: string[]): void
  emitOpenDirectories(paths: string[]): void
  emitNoteShown(): void
  /** setHotkey / reset で上書きされた値を捨て、config の値に戻す */
  clearNoteHotkeyOverride(): void
}

type Handler<T> = (payload: T) => void

function listenerSet<T>() {
  const handlers = new Set<Handler<T>>()
  return {
    add(h: Handler<T>) {
      handlers.add(h)
      return () => {
        handlers.delete(h)
      }
    },
    emit(payload: T) {
      // Wails のランタイムと同じく、配信中にハンドラが増減してもその回の配信先は変えない
      for (const handler of Array.from(handlers)) handler(payload)
    },
  }
}

export function createFakePlatform(config: FakePlatformConfig = {}): FakePlatform {
  const files = new Map(Object.entries(config.files ?? {}))
  // 書き込みのたびに進める。config.mtimes より優先する
  const mtimes = new Map<string, number>()
  let clock = 0
  const fileChanged = listenerSet<void>()
  // 実際の監視と同じく、自分の書き込みでも合図を送る
  const touch = (path: string) => {
    mtimes.set(path, ++clock)
    if (path === fake.watchedFile) fileChanged.emit()
  }
  const menu = new Map<MenuEvent, ReturnType<typeof listenerSet<void>>>()
  const closeRequested = listenerSet<void>()
  const fileDrop = listenerSet<string[]>()
  const openFiles = listenerSet<void>()
  const noteShown = listenerSet<void>()
  // 成功した setHotkey / reset までは fake.config を読み続け、テストが開始値を後から差し替えられるようにする
  let noteHotkeyOverride: string | undefined
  let noteHotkeyErrorOverride: string | null | undefined

  const menuSet = (event: MenuEvent) => {
    let set = menu.get(event)
    if (!set) {
      set = listenerSet<void>()
      menu.set(event, set)
    }
    return set
  }

  const fake: FakePlatform = {
    config,
    watchedFile: null,
    writtenFiles: [],
    titles: [],
    openedWindows: [],
    focusedWindows: [],
    openedUrls: [],
    openedFilesQueue: [],
    openedDirectoriesQueue: [],
    closeCalls: 0,
    forgetAllowedCalls: 0,
    noteHideCalls: 0,
    noteHotkeySets: [],
    noteResetCalls: 0,

    async init() {},

    fs: {
      async readTextFile(path) {
        const content = files.get(path)
        if (content === undefined) throw new Error(`no such file: ${path}`)
        return content
      },
      async writeTextFile(path, content) {
        files.set(path, content)
        touch(path)
        fake.writtenFiles.push({ path, contents: content })
      },
      async readDir(path) {
        const dirs = fake.config.dirs
        if (dirs && !(path in dirs)) throw new Error(`no such directory: ${path}`)
        return dirs?.[path] ?? []
      },
      async stat(path) {
        if (mtimes.has(path) && !files.has(path)) throw new Error(`no such file: ${path}`)
        return { mtime: mtimes.get(path) ?? fake.config.mtimes?.[path] ?? 0 }
      },
      async watchFile(path) {
        fake.watchedFile = path
      },
      onFileChanged(handler) {
        return fileChanged.add(handler)
      },
      async forgetAllowedDirectories() {
        fake.forgetAllowedCalls++
      },
    },

    dialog: {
      async openFile() {
        return fake.config.openPath ?? null
      },
      async openDirectory() {
        return fake.config.openPath ?? null
      },
      async saveFile() {
        return fake.config.savePath ?? null
      },
      async ask() {
        return fake.config.askAnswer ?? false
      },
      async choose(_message, opts) {
        return fake.config.chooseAnswer ?? opts.cancel
      },
    },

    window: {
      get name() {
        return fake.config.windowName ?? 'main'
      },
      async setTitle(title) {
        fake.titles.push(title)
      },
      async close() {
        fake.closeCalls++
      },
      async focus(name) {
        if (!fake.config.existingWindows?.includes(name)) return false
        fake.focusedWindows.push(name)
        return true
      },
      async exists(name) {
        return fake.config.existingWindows?.includes(name) ?? false
      },
      async open(name) {
        fake.openedWindows.push(name)
      },
      onMenu(event, handler) {
        return menuSet(event).add(handler)
      },
      onCloseRequested(handler) {
        return closeRequested.add(handler)
      },
      onFileDrop(handler) {
        return fileDrop.add(handler)
      },
      onOpenFiles(handler) {
        return openFiles.add(handler)
      },
      async takeOpenedFiles() {
        return fake.openedFilesQueue.splice(0)
      },
      async takeOpenedDirectories() {
        return fake.openedDirectoriesQueue.splice(0)
      },
    },

    shell: {
      async openUrl(url) {
        fake.openedUrls.push(url)
      },
    },

    assets: {
      fileUrl(absolutePath) {
        return `fake-file://${absolutePath}`
      },
    },

    contextMenu: {
      attachSaveSvgMenu() {
        return () => {}
      },
    },

    note: {
      async hide() {
        fake.noteHideCalls++
      },
      onShown(handler) {
        return noteShown.add(handler)
      },
      async getHotkey() {
        return {
          accelerator: noteHotkeyOverride ?? fake.config.noteHotkey ?? DEFAULT_NOTE_HOTKEY,
          error:
            noteHotkeyErrorOverride !== undefined
              ? noteHotkeyErrorOverride
              : (fake.config.noteHotkeyError ?? null),
        }
      },
      async setHotkey(accelerator) {
        if (fake.config.setNoteHotkeyError) throw new Error(fake.config.setNoteHotkeyError)
        fake.noteHotkeySets.push(accelerator)
        noteHotkeyOverride = accelerator
        noteHotkeyErrorOverride = null
      },
      async reset() {
        fake.noteResetCalls++
        noteHotkeyOverride = DEFAULT_NOTE_HOTKEY
        noteHotkeyErrorOverride = null
      },
    },

    changeFileExternally(path, content) {
      files.set(path, content)
      touch(path)
    },
    removeFileExternally(path) {
      files.delete(path)
      touch(path)
    },
    emitMenu(event) {
      menuSet(event).emit()
    },
    emitCloseRequested() {
      closeRequested.emit()
    },
    emitFileDrop(paths) {
      fileDrop.emit(paths)
    },
    emitOpenFiles(paths) {
      fake.openedFilesQueue.push(...paths)
      openFiles.emit()
    },
    emitOpenDirectories(paths) {
      fake.openedDirectoriesQueue.push(...paths)
      openFiles.emit()
    },
    clearNoteHotkeyOverride() {
      noteHotkeyOverride = undefined
      noteHotkeyErrorOverride = undefined
    },
    emitNoteShown() {
      noteShown.emit()
    },
  }

  return fake
}
