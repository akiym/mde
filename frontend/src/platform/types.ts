export const MENU_EVENTS = [
  'menu-new-window',
  'menu-new-file',
  'menu-open',
  'menu-open-folder',
  'menu-close-window',
  'menu-save',
  'menu-save-as',
  'menu-settings',
  'menu-toggle-sidebar',
  'menu-reload',
  'menu-presentation',
  'menu-clear-app-data',
] as const

export const NOTE_WINDOW_NAME = 'note'
export const DEFAULT_NOTE_HOTKEY = 'Ctrl+Shift+D'

export type MenuEvent = (typeof MENU_EVENTS)[number]

export interface DirEntry {
  name: string
  isDirectory: boolean
}

export interface FileFilter {
  name: string
  extensions: string[]
}

export interface PlatformFs {
  readTextFile(path: string): Promise<string>
  writeTextFile(path: string, content: string): Promise<void>
  readDir(path: string): Promise<DirEntry[]>
  /** mtime はエポックミリ秒。取得できなければ null */
  stat(path: string): Promise<{ mtime: number | null }>
  /** このウィンドウが変更の合図を受け取るファイルを差し替える。ウィンドウごとに 1 つで、null でやめる */
  watchFile(path: string | null): Promise<void>
  /**
   * watchFile で指したファイルに何か起きた合図。取りこぼしも空振りもあり得るので、
   * 本当に変わったかは受け取った側が確かめる
   */
  onFileChanged(handler: () => void): () => void
  /**
   * Go 側が覚えている許可ディレクトリをすべて忘れる（Clear App Data 用）。
   * 許可を広げる操作はフロントエンドに無い: ダイアログ（Go が選ばれたパスを許可する）
   * とファイルドロップ（Go が OS から受け取ったパスを許可する）だけが広げる
   */
  forgetAllowedDirectories(): Promise<void>
}

export interface PlatformDialog {
  /** キャンセル時は null。選ばれたパス（ファイルなら親ディレクトリ）は Go 側で許可済みになる */
  openFile(opts?: { filters?: FileFilter[] }): Promise<string | null>
  openDirectory(): Promise<string | null>
  saveFile(opts?: { filters?: FileFilter[] }): Promise<string | null>
  /** Yes / No の 2 択 */
  ask(message: string, opts: { title: string; kind: 'info' | 'warning' }): Promise<boolean>
  /** 2 つの選択肢 + キャンセル。押されたボタンのラベルを返す */
  choose(
    message: string,
    opts: { title: string; buttons: [string, string]; cancel: string },
  ): Promise<string>
}

export interface PlatformWindow {
  /** 現在のウィンドウ名（旧 label）。init() 後に確定する */
  readonly name: string
  setTitle(title: string): Promise<void>
  /** 確認済みのクローズ。呼び出し後ウィンドウは閉じる */
  close(): Promise<void>
  /** 既存ウィンドウにフォーカス。存在しなければ false */
  focus(name: string): Promise<boolean>
  /** その名前のウィンドウが今開いているか */
  exists(name: string): Promise<boolean>
  /** 新規ウィンドウを開く（URL '/'、800x600） */
  open(name: string): Promise<void>
  onMenu(event: MenuEvent, handler: () => void): () => void
  onCloseRequested(handler: () => void): () => void
  onFileDrop(handler: (paths: string[]) => void): () => void
  /** OS から開くよう頼まれたファイルやディレクトリ(open -a など)が届いた合図。パスは takeOpenedFiles / takeOpenedDirectories で受け取る */
  onOpenFiles(handler: () => void): () => void
  /** OS から開くよう頼まれ、まだどのウィンドウも受け取っていないファイル。受け取った分は次から返らない */
  takeOpenedFiles(): Promise<string[]>
  /** takeOpenedFiles のディレクトリ版 */
  takeOpenedDirectories(): Promise<string[]>
}

export interface PlatformShell {
  openUrl(url: string): Promise<void>
}

export interface PlatformAssets {
  /** 絶対パスを <img src> に使える URL にする */
  fileUrl(absolutePath: string): string
}

export interface PlatformContextMenu {
  /** 要素に「Save as SVG...」のネイティブ右クリックメニューを付ける。戻り値で解除 */
  attachSaveSvgMenu(el: HTMLElement, getSvg: () => string): () => void
}

export interface NoteHotkey {
  /** 設定値。'' は無効 */
  accelerator: string
  /** 設定値を OS に登録できていないときの理由 */
  error: string | null
}

export interface PlatformNote {
  /** ノートを隠す */
  hide(): Promise<void>
  /** ノートがトグルで表示されたとき（ノートのウィンドウでだけ届く） */
  onShown(handler: () => void): () => void
  getHotkey(): Promise<NoteHotkey>
  /** 登録できなければ reject する。'' は無効化 */
  setHotkey(accelerator: string): Promise<void>
  /** ホットキーと枠を既定に戻す */
  reset(): Promise<void>
}

export interface Platform {
  /** ウィンドウ名など非同期に決まる情報を解決する。render 前に 1 回 await する */
  init(): Promise<void>
  fs: PlatformFs
  dialog: PlatformDialog
  window: PlatformWindow
  shell: PlatformShell
  assets: PlatformAssets
  contextMenu: PlatformContextMenu
  note: PlatformNote
}
