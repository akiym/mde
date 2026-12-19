import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { createFakePlatform, type FakePlatform } from '../platform/fake'
import { useExternalChanges } from './useExternalChanges'
import { useFileOperations } from './useFileOperations'

const holder = vi.hoisted(() => ({ platform: null as unknown }))

vi.mock('../platform', () => ({
  get platform() {
    return holder.platform
  },
}))

const PATH = '/notes/a.md'

let fake: FakePlatform
let isClosing = false

function setup() {
  return renderHook(() => {
    const file = useFileOperations(() => {})
    const external = useExternalChanges({
      filePath: file.currentFilePath,
      savedContent: file.savedContent,
      getEditorContent: () => file.content,
      isOwnWrite: file.isOwnWrite,
      loadFromDisk: file.loadFromDisk,
      setIsMissing: file.setIsMissing,
      isClosing: () => isClosing,
    })
    return { file, external }
  })
}

/** 合図を受けて走り出した確認を終わらせる */
const tick = () => act(() => vi.advanceTimersByTimeAsync(0))

const returnToWindow = async () => {
  window.dispatchEvent(new Event('focus'))
  await tick()
}

async function openFile(hook: ReturnType<typeof setup>) {
  await act(() => hook.result.current.file.openFileFromPath(PATH))
  // 開いた直後の基準を取る確認を終わらせる
  await act(() => vi.advanceTimersByTimeAsync(0))
}

beforeEach(() => {
  vi.useFakeTimers()
  isClosing = false
  fake = createFakePlatform({ files: { [PATH]: 'one' } })
  holder.platform = fake
})

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('useExternalChanges', () => {
  it('未編集なら、外で書き換えられた内容を尋ねずに読み込む', async () => {
    const ask = vi.spyOn(fake.dialog, 'ask')
    const hook = setup()
    await openFile(hook)

    fake.changeFileExternally(PATH, 'two')
    await tick()

    expect(hook.result.current.file.content).toBe('two')
    expect(hook.result.current.file.isEdited).toBe(false)
    expect(ask).not.toHaveBeenCalled()
  })

  it('変更が無い間はファイルを読み直さない', async () => {
    const hook = setup()
    await openFile(hook)
    const read = vi.spyOn(fake.fs, 'readTextFile')

    await returnToWindow()
    await returnToWindow()

    expect(read).not.toHaveBeenCalled()
  })

  it('ファイルを開くと監視を始め、別のファイルにすると差し替える', async () => {
    const hook = setup()
    expect(fake.watchedFile).toBeNull()

    await openFile(hook)
    expect(fake.watchedFile).toBe(PATH)

    await fake.fs.writeTextFile('/notes/b.md', 'other')
    await act(() => hook.result.current.file.openFileFromPath('/notes/b.md'))
    await tick()
    expect(fake.watchedFile).toBe('/notes/b.md')
  })

  it('合図を取りこぼしても、ウィンドウにフォーカスが戻ったら読み込む', async () => {
    const hook = setup()
    await openFile(hook)

    fake.watchedFile = null
    fake.changeFileExternally(PATH, 'two')
    await tick()
    expect(hook.result.current.file.content).toBe('one')

    await returnToWindow()

    expect(hook.result.current.file.content).toBe('two')
  })

  it('未保存の編集があるときは尋ね、読み込むと答えたらディスクの内容にする', async () => {
    fake.config.askAnswer = true
    const ask = vi.spyOn(fake.dialog, 'ask')
    const hook = setup()
    await openFile(hook)
    act(() => hook.result.current.file.setContent('mine'))

    fake.changeFileExternally(PATH, 'two')
    await tick()

    expect(ask).toHaveBeenCalledTimes(1)
    expect(hook.result.current.file.content).toBe('two')
    expect(hook.result.current.file.isEdited).toBe(false)
  })

  it('自分の編集を残すと答えたら本文を変えず、同じ変更では尋ね直さない', async () => {
    fake.config.askAnswer = false
    const ask = vi.spyOn(fake.dialog, 'ask')
    const hook = setup()
    await openFile(hook)
    act(() => hook.result.current.file.setContent('mine'))

    fake.changeFileExternally(PATH, 'two')
    await tick()
    await returnToWindow()

    expect(ask).toHaveBeenCalledTimes(1)
    expect(hook.result.current.file.content).toBe('mine')
    expect(hook.result.current.file.isEdited).toBe(true)
  })

  it('確認ダイアログを出している間は、確認を重ねない', async () => {
    let answer: (value: boolean) => void = () => {}
    const ask = vi.spyOn(fake.dialog, 'ask').mockImplementation(
      () =>
        new Promise<boolean>((resolve) => {
          answer = resolve
        }),
    )
    const hook = setup()
    await openFile(hook)
    act(() => hook.result.current.file.setContent('mine'))

    fake.changeFileExternally(PATH, 'two')
    await tick()
    fake.changeFileExternally(PATH, 'three')
    await tick()
    await returnToWindow()
    expect(ask).toHaveBeenCalledTimes(1)

    await act(async () => {
      answer(false)
      await vi.advanceTimersByTimeAsync(0)
    })
    await tick()
    expect(ask).toHaveBeenCalledTimes(2)
  })

  it('自分の保存は外部の変更として扱わない', async () => {
    const ask = vi.spyOn(fake.dialog, 'ask')
    const hook = setup()
    await openFile(hook)
    act(() => hook.result.current.file.setContent('mine'))
    await act(() =>
      hook.result.current.external.saveUnlessChanged(() =>
        hook.result.current.file.saveFile('mine'),
      ),
    )
    // 保存の後も編集を続けていて、本文がディスクより先へ進んでいる
    act(() => hook.result.current.file.setContent('mine and more'))

    await tick()

    expect(ask).not.toHaveBeenCalled()
    expect(hook.result.current.file.content).toBe('mine and more')
  })

  it('保存の直前に外で書き換えられていたら、尋ねてから保存する', async () => {
    fake.config.askAnswer = false
    const ask = vi.spyOn(fake.dialog, 'ask')
    const hook = setup()
    await openFile(hook)
    act(() => hook.result.current.file.setContent('mine'))

    fake.changeFileExternally(PATH, 'two')
    await act(() =>
      hook.result.current.external.saveUnlessChanged(() =>
        hook.result.current.file.saveFile('mine'),
      ),
    )

    expect(ask).toHaveBeenCalledTimes(1)
    expect(fake.writtenFiles).toEqual([{ path: PATH, contents: 'mine' }])
    expect(hook.result.current.file.isEdited).toBe(false)
  })

  it('保存の直前の確認でディスクの内容を読み込んだら、保存しない', async () => {
    fake.config.askAnswer = true
    const hook = setup()
    await openFile(hook)
    act(() => hook.result.current.file.setContent('mine'))

    fake.changeFileExternally(PATH, 'two')
    await act(() =>
      hook.result.current.external.saveUnlessChanged(() =>
        hook.result.current.file.saveFile('mine'),
      ),
    )

    expect(fake.writtenFiles).toEqual([])
    expect(hook.result.current.file.content).toBe('two')
  })

  it('ファイルが消されたら本文を残して未保存にし、保存すると作り直す', async () => {
    const hook = setup()
    await openFile(hook)

    fake.removeFileExternally(PATH)
    await tick()

    expect(hook.result.current.file.content).toBe('one')
    expect(hook.result.current.file.isEdited).toBe(true)

    await act(() =>
      hook.result.current.external.saveUnlessChanged(() =>
        hook.result.current.file.saveFile('one'),
      ),
    )
    await tick()

    expect(fake.writtenFiles).toEqual([{ path: PATH, contents: 'one' }])
    expect(hook.result.current.file.isEdited).toBe(false)
  })

  it('消されたファイルが同じ内容で戻ったら、未保存の扱いをやめる', async () => {
    const hook = setup()
    await openFile(hook)
    fake.removeFileExternally(PATH)
    await tick()

    fake.changeFileExternally(PATH, 'one')
    await tick()

    expect(hook.result.current.file.isEdited).toBe(false)
  })

  it('開いた直後に本文がディスクと違っていても尋ねない(バックアップから復元した本文)', async () => {
    const ask = vi.spyOn(fake.dialog, 'ask')
    const hook = setup()
    act(() => {
      hook.result.current.file.setContent('restored')
      hook.result.current.file.setCurrentFilePath(PATH)
    })

    await tick()
    await returnToWindow()

    expect(ask).not.toHaveBeenCalled()
    expect(hook.result.current.file.content).toBe('restored')
  })

  it('閉じる確認の間は確認しない', async () => {
    const hook = setup()
    await openFile(hook)
    isClosing = true

    fake.changeFileExternally(PATH, 'two')
    await tick()

    expect(hook.result.current.file.content).toBe('one')
  })
})
