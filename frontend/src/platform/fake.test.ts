import { describe, it, expect } from 'vitest'

import { createFakePlatform } from './fake'

describe('createFakePlatform', () => {
  it('config.filesの内容をreadTextFileで返す', async () => {
    const fake = createFakePlatform({ files: { '/a.md': '# A' } })
    await expect(fake.fs.readTextFile('/a.md')).resolves.toBe('# A')
  })

  it('存在しないファイルはrejectする', async () => {
    const fake = createFakePlatform()
    await expect(fake.fs.readTextFile('/missing.md')).rejects.toThrow('no such file')
  })

  it('writeTextFileを記録し、以後readTextFileで読める', async () => {
    const fake = createFakePlatform()
    await fake.fs.writeTextFile('/b.md', 'body')
    expect(fake.writtenFiles).toEqual([{ path: '/b.md', contents: 'body' }])
    await expect(fake.fs.readTextFile('/b.md')).resolves.toBe('body')
  })

  it('setTitleを記録する', async () => {
    const fake = createFakePlatform()
    await fake.window.setTitle('Untitled')
    expect(fake.titles).toEqual(['Untitled'])
  })

  it('onMenuで登録したハンドラをemitMenuで呼ぶ', () => {
    const fake = createFakePlatform()
    let calls = 0
    const off = fake.window.onMenu('menu-open', () => calls++)
    fake.emitMenu('menu-open')
    off()
    fake.emitMenu('menu-open')
    expect(calls).toBe(1)
  })

  it('ダイアログはconfigの値を返す', async () => {
    const fake = createFakePlatform({ openPath: '/p.md', savePath: null, askAnswer: true })
    await expect(fake.dialog.openFile()).resolves.toBe('/p.md')
    await expect(fake.dialog.saveFile()).resolves.toBeNull()
    await expect(fake.dialog.ask('q', { title: 't', kind: 'info' })).resolves.toBe(true)
  })

  it('focusは存在するウィンドウだけtrueを返す', async () => {
    const fake = createFakePlatform({ existingWindows: ['window-1'] })
    await expect(fake.window.focus('window-1')).resolves.toBe(true)
    await expect(fake.window.focus('window-2')).resolves.toBe(false)
    expect(fake.focusedWindows).toEqual(['window-1'])
  })

  it('fileUrlはfake-file://で始まる', () => {
    const fake = createFakePlatform()
    expect(fake.assets.fileUrl('/img/a.png')).toBe('fake-file:///img/a.png')
  })

  it('イベントを登録したすべてのハンドラに配る（Wails と同じ）', () => {
    const fake = createFakePlatform()
    const calls: string[] = []
    fake.window.onMenu('menu-save', () => calls.push('a'))
    const off = fake.window.onMenu('menu-save', () => calls.push('b'))

    fake.emitMenu('menu-save')
    off()
    fake.emitMenu('menu-save')

    expect(calls).toEqual(['a', 'b', 'a'])
  })

  it('ノートのホットキーは既定値を返し、setHotkeyで変わり、resetで戻る', async () => {
    const fake = createFakePlatform()
    await expect(fake.note.getHotkey()).resolves.toEqual({
      accelerator: 'Ctrl+Shift+D',
      error: null,
    })

    await fake.note.setHotkey('Ctrl+Option+N')
    expect(fake.noteHotkeySets).toEqual(['Ctrl+Option+N'])
    await expect(fake.note.getHotkey()).resolves.toEqual({
      accelerator: 'Ctrl+Option+N',
      error: null,
    })

    await fake.note.reset()
    expect(fake.noteResetCalls).toBe(1)
    await expect(fake.note.getHotkey()).resolves.toMatchObject({ accelerator: 'Ctrl+Shift+D' })
  })

  it('setNoteHotkeyErrorがあるとsetHotkeyはrejectし、値は変わらない', async () => {
    const fake = createFakePlatform({ setNoteHotkeyError: 'boom' })
    await expect(fake.note.setHotkey('Ctrl+Option+N')).rejects.toThrow('boom')
    await expect(fake.note.getHotkey()).resolves.toMatchObject({ accelerator: 'Ctrl+Shift+D' })
  })

  it('作成後にconfigを書き換えても、setHotkeyするまではgetHotkeyに反映する', async () => {
    const fake = createFakePlatform()
    fake.config.noteHotkey = 'Ctrl+Alt+K'
    fake.config.noteHotkeyError = 'late'
    await expect(fake.note.getHotkey()).resolves.toEqual({
      accelerator: 'Ctrl+Alt+K',
      error: 'late',
    })
    await fake.note.setHotkey('Ctrl+Alt+J')
    fake.config.noteHotkey = 'Ctrl+Alt+K'
    await expect(fake.note.getHotkey()).resolves.toEqual({ accelerator: 'Ctrl+Alt+J', error: null })
  })

  it('noteHotkeyとnoteHotkeyErrorをgetHotkeyに反映する', async () => {
    const fake = createFakePlatform({ noteHotkey: '', noteHotkeyError: 'taken' })
    await expect(fake.note.getHotkey()).resolves.toEqual({ accelerator: '', error: 'taken' })
  })

  it('emitNoteShownでonShownのハンドラを呼び、解除後は呼ばない', () => {
    const fake = createFakePlatform()
    let calls = 0
    const off = fake.note.onShown(() => calls++)
    fake.emitNoteShown()
    off()
    fake.emitNoteShown()
    expect(calls).toBe(1)
  })

  it('hideの回数を記録する', async () => {
    const fake = createFakePlatform()
    await fake.note.hide()
    await fake.note.hide()
    expect(fake.noteHideCalls).toBe(2)
  })
})
