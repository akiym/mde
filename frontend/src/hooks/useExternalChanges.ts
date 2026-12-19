import { useEffect, useRef } from 'react'

import { basename } from '../lib/path'
import { platform } from '../platform'
import { checkHasUnsavedChanges } from './useFileOperations'

/** stat が失敗した(消された・読めない)ことを表す。mtime の null(取得できない)とは別 */
const MISSING = Symbol('missing')
type Seen = number | null | typeof MISSING

export interface ExternalChangesOptions {
  filePath: string | null
  savedContent: string
  getEditorContent: () => string
  /** このウィンドウが最後に書いた内容か。自分の保存を外部の変更と取り違えないために見る */
  isOwnWrite: (content: string) => boolean
  /** ディスクの内容を本文と保存済みの内容の両方にする */
  loadFromDisk: (content: string) => void
  /** ファイルがディスクから消えているか。消えている間は未保存として扱う */
  setIsMissing: (missing: boolean) => void
  /** 閉じる確認の間は、確認を重ねない */
  isClosing: () => boolean
}

/**
 * 開いているファイルが外で書き換えられたら読み直す。未保存の編集があるときは尋ねる。
 *
 * Go 側の監視(FSEvents / inotify)からの合図は「何か起きた」だけを伝える。取りこぼしも
 * 自分の保存による空振りもあるので、変わったかどうかは mtime と内容で決める。
 */
export function useExternalChanges(options: ExternalChangesOptions) {
  const optionsRef = useRef(options)
  const seenRef = useRef<{ path: string; mtime: Seen } | null>(null)
  const queueRef = useRef<Promise<unknown>>(Promise.resolve())
  const watchQueueRef = useRef<Promise<unknown>>(Promise.resolve())
  const loadCountRef = useRef(0)

  const load = (content: string) => {
    if (content !== optionsRef.current.getEditorContent()) loadCountRef.current++
    optionsRef.current.loadFromDisk(content)
  }
  const waitingRef = useRef(0)

  useEffect(() => {
    optionsRef.current = options
  })

  /** 本文をディスクの内容に置き換えたら true */
  const check = async (): Promise<boolean> => {
    const path = optionsRef.current.filePath
    if (!path) return false

    let mtime: Seen
    try {
      mtime = (await platform.fs.stat(path)).mtime
    } catch {
      mtime = MISSING
    }
    if (optionsRef.current.filePath !== path) return false

    const seen = seenRef.current
    seenRef.current = { path, mtime }
    // 開いた直後の 1 回目は基準を取るだけ。バックアップから復元した本文はディスクと違っていて当然
    if (seen?.path !== path || seen.mtime === mtime) return false

    if (mtime === MISSING) {
      optionsRef.current.setIsMissing(true)
      return false
    }

    let disk: string
    try {
      disk = await platform.fs.readTextFile(path)
    } catch {
      seenRef.current = { path, mtime: MISSING }
      optionsRef.current.setIsMissing(true)
      return false
    }
    const current = optionsRef.current
    if (current.filePath !== path) return false

    if (disk === current.savedContent || current.isOwnWrite(disk)) {
      if (seen.mtime === MISSING) current.setIsMissing(false)
      return false
    }

    const editorContent = current.getEditorContent()
    if (disk === editorContent || !checkHasUnsavedChanges(editorContent, current.savedContent)) {
      load(disk)
      return disk !== editorContent
    }

    const shouldLoad = await platform.dialog.ask(
      `"${basename(path)}" has been changed by another application.\n\nDo you want to load the version on disk? Your unsaved changes will be lost.`,
      { title: 'File Changed', kind: 'warning' },
    )
    if (!shouldLoad || optionsRef.current.filePath !== path) return false
    load(disk)
    return true
  }

  // 確認と保存を 1 列に並べる。書き込みの途中を読んで外部の変更と取り違えないため
  const enqueue = <T>(task: () => Promise<T>): Promise<T> => {
    waitingRef.current++
    const result = queueRef.current.then(task)
    queueRef.current = result
      .catch(() => {})
      .finally(() => {
        waitingRef.current--
      })
    return result
  }

  const poll = () => {
    // 合図が続いても積み上げない。確認は書き込みが落ち着いた後に 1 回走れば足りる
    if (waitingRef.current > 1 || optionsRef.current.isClosing()) return
    void enqueue(check).catch((error) => console.error('Failed to check external changes:', error))
  }

  const pollRef = useRef(poll)
  useEffect(() => {
    pollRef.current = poll
  })

  useEffect(() => {
    const path = options.filePath
    // 監視の差し替えは Go 側で届いた順に効く。続けて開いたときに古い方が後から効かないよう並べる
    watchQueueRef.current = watchQueueRef.current
      .then(() => platform.fs.watchFile(path))
      .catch((error) => console.error('Failed to watch file:', error))
    if (!path) return

    const run = () => pollRef.current()
    // 監視が始まってから基準を取る。逆だと、その間の変更に気付けない
    void watchQueueRef.current.then(run)
    const offFileChanged = platform.fs.onFileChanged(run)
    // 合図を取りこぼしたときの保険。ウィンドウに戻ったときは必ず見る
    window.addEventListener('focus', run)
    return () => {
      offFileChanged()
      window.removeEventListener('focus', run)
    }
  }, [options.filePath])

  /** 外で書き換えられていないか確かめてから保存する。ディスクの内容を読み込んだときは保存しない */
  const saveUnlessChanged = (save: () => Promise<void>): Promise<void> => {
    const loadCount = loadCountRef.current
    return enqueue(async () => {
      // 先に並んでいた確認が本文を読み直していたら、頼まれた保存の中身はもう古い
      if (loadCountRef.current !== loadCount || (await check())) return
      await save()
    })
  }

  return { saveUnlessChanged }
}
