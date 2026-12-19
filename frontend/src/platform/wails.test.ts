import { Dialogs, Events, Window } from '@wailsio/runtime'
import { describe, it, expect, vi, beforeAll } from 'vitest'

vi.mock('@wailsio/runtime', () => ({
  Browser: { OpenURL: vi.fn() },
  Dialogs: { Question: vi.fn() },
  Events: { On: vi.fn(() => () => {}) },
  Window: { Name: vi.fn(), SetTitle: vi.fn(), Get: vi.fn() },
}))
vi.mock('../../bindings/github.com/akiym/mde/internal/services', () => ({
  DialogService: { OpenFile: vi.fn(), OpenDirectory: vi.fn(), SaveFile: vi.fn() },
  FileService: { WriteTextFile: vi.fn(), Stat: vi.fn(), ForgetAllowedDirectories: vi.fn() },
}))
vi.mock('../../bindings/github.com/akiym/mde/internal/windows', () => ({
  WindowService: {},
  NoteService: { GetHotkey: vi.fn(), SetHotkey: vi.fn(), Reset: vi.fn(), Hide: vi.fn() },
}))

import { DialogService, FileService } from '../../bindings/github.com/akiym/mde/internal/services'
import { NoteService } from '../../bindings/github.com/akiym/mde/internal/windows'
import { emptyToNull, fileUrl, isForThisWindow, wailsPlatform } from './wails'

/** Events.On に最後に登録された name のハンドラへ、Go 側と同じ形でイベントを届ける */
function fire(name: string, data: unknown, sender?: string) {
  const handler = vi
    .mocked(Events.On)
    .mock.calls.filter(([n]) => n === name)
    .at(-1)?.[1]
  handler!({ name, data, sender } as never)
}

describe('dialog', () => {
  it('openFileはGoのDialogServiceにフィルタをそのまま渡す', async () => {
    vi.mocked(DialogService.OpenFile).mockResolvedValue('/notes/a.md' as never)

    const got = await wailsPlatform.dialog.openFile({
      filters: [{ name: 'Markdown', extensions: ['md', 'markdown'] }],
    })

    expect(got).toBe('/notes/a.md')
    expect(DialogService.OpenFile).toHaveBeenCalledWith([
      { name: 'Markdown', extensions: ['md', 'markdown'] },
    ])
  })

  it('openFileはフィルタ未指定なら空配列を渡し、キャンセル(空文字)はnullにする', async () => {
    vi.mocked(DialogService.OpenFile).mockResolvedValue('' as never)

    expect(await wailsPlatform.dialog.openFile()).toBeNull()
    expect(DialogService.OpenFile).toHaveBeenCalledWith([])
  })

  it('openDirectoryはGoのDialogServiceを使う', async () => {
    vi.mocked(DialogService.OpenDirectory).mockResolvedValue('/notes' as never)

    expect(await wailsPlatform.dialog.openDirectory()).toBe('/notes')
  })

  it('saveFileはGoのDialogServiceにフィルタを渡す', async () => {
    vi.mocked(DialogService.SaveFile).mockResolvedValue('/notes/new.md' as never)

    const got = await wailsPlatform.dialog.saveFile({
      filters: [{ name: 'SVG', extensions: ['svg'] }],
    })

    expect(got).toBe('/notes/new.md')
    expect(DialogService.SaveFile).toHaveBeenCalledWith([{ name: 'SVG', extensions: ['svg'] }])
  })
})

describe('dialog.ask / choose', () => {
  it('askはYes/Noの2択を出しYesのときだけtrueを返す', async () => {
    vi.mocked(Dialogs.Question).mockResolvedValueOnce('Yes').mockResolvedValueOnce('No')

    expect(await wailsPlatform.dialog.ask('msg', { title: 'T', kind: 'warning' })).toBe(true)
    expect(await wailsPlatform.dialog.ask('msg', { title: 'T', kind: 'warning' })).toBe(false)
    expect(Dialogs.Question).toHaveBeenCalledWith({
      Title: 'T',
      Message: 'msg',
      Buttons: [
        { Label: 'Yes', IsDefault: true },
        { Label: 'No', IsCancel: true },
      ],
    })
  })

  it('chooseは2択+キャンセルのボタンを組み立て押されたラベルを返す', async () => {
    vi.mocked(Dialogs.Question).mockResolvedValue("Don't Save")

    const got = await wailsPlatform.dialog.choose('msg', {
      title: 'T',
      buttons: ['Save', "Don't Save"],
      cancel: 'Cancel',
    })

    expect(got).toBe("Don't Save")
    expect(Dialogs.Question).toHaveBeenCalledWith({
      Title: 'T',
      Message: 'msg',
      Buttons: [
        { Label: 'Save', IsDefault: true },
        { Label: "Don't Save" },
        { Label: 'Cancel', IsCancel: true },
      ],
    })
  })
})

describe('fs', () => {
  it('statはmtimeMsをmtimeとして返す', async () => {
    vi.mocked(FileService.Stat).mockResolvedValue({ mtimeMs: 1234 } as never)

    expect(await wailsPlatform.fs.stat('/a.md')).toEqual({ mtime: 1234 })
  })

  it('forgetAllowedDirectoriesはGoのFileServiceに委譲する', async () => {
    vi.mocked(FileService.ForgetAllowedDirectories).mockResolvedValue(undefined as never)

    await wailsPlatform.fs.forgetAllowedDirectories()

    expect(FileService.ForgetAllowedDirectories).toHaveBeenCalled()
  })
})

describe('window', () => {
  beforeAll(async () => {
    vi.mocked(Window.Name).mockResolvedValue('main')
    await wailsPlatform.init()
  })

  it('onMenuは他ウィンドウ宛てを無視し、自ウィンドウ宛てとsender無しを通す', () => {
    const handler = vi.fn()
    wailsPlatform.window.onMenu('menu-save', handler)

    fire('menu-save', null, 'other')
    expect(handler).not.toHaveBeenCalled()
    fire('menu-save', null, 'main')
    fire('menu-save', null)
    expect(handler).toHaveBeenCalledTimes(2)
  })

  it('onCloseRequestedは自ウィンドウのclose-requestedだけを通す', () => {
    const handler = vi.fn()
    wailsPlatform.window.onCloseRequested(handler)

    fire('close-requested', null, 'other')
    fire('close-requested', null, 'main')
    expect(handler).toHaveBeenCalledTimes(1)
  })

  it('onFileDropは空でないパス配列のときだけ文字列化して渡す', () => {
    const handler = vi.fn()
    wailsPlatform.window.onFileDrop(handler)

    fire('file-drop', [], 'main')
    fire('file-drop', 'not-an-array', 'main')
    expect(handler).not.toHaveBeenCalled()
    fire('file-drop', ['/a.md', 1], 'main')
    expect(handler).toHaveBeenCalledWith(['/a.md', '1'])
  })
})

describe('note', () => {
  beforeAll(async () => {
    vi.mocked(Window.Name).mockResolvedValue('main')
    await wailsPlatform.init()
  })

  it('onShownは自ウィンドウのnote-shownだけを通す', () => {
    const handler = vi.fn()
    wailsPlatform.note.onShown(handler)

    fire('note-shown', null, 'other')
    expect(handler).not.toHaveBeenCalled()
    fire('note-shown', null, 'main')
    expect(handler).toHaveBeenCalledTimes(1)
  })

  it('getHotkeyは空のerrorをnullにする', async () => {
    vi.mocked(NoteService.GetHotkey)
      .mockResolvedValueOnce({ accelerator: 'Ctrl+Shift+D', error: '' } as never)
      .mockResolvedValueOnce({ accelerator: 'Ctrl+Shift+D', error: 'taken' } as never)

    expect(await wailsPlatform.note.getHotkey()).toEqual({
      accelerator: 'Ctrl+Shift+D',
      error: null,
    })
    expect(await wailsPlatform.note.getHotkey()).toEqual({
      accelerator: 'Ctrl+Shift+D',
      error: 'taken',
    })
  })

  it('setHotkey / hide / resetはNoteServiceを呼ぶ', async () => {
    await wailsPlatform.note.setHotkey('Ctrl+Option+N')
    await wailsPlatform.note.hide()
    await wailsPlatform.note.reset()

    expect(NoteService.SetHotkey).toHaveBeenCalledWith('Ctrl+Option+N')
    expect(NoteService.Hide).toHaveBeenCalledTimes(1)
    expect(NoteService.Reset).toHaveBeenCalledTimes(1)
  })
})

describe('emptyToNull', () => {
  it('空文字はキャンセルとしてnullにする', () => {
    expect(emptyToNull('')).toBeNull()
    expect(emptyToNull('/a.md')).toBe('/a.md')
  })
})

describe('fileUrl', () => {
  it('/local-file にパスをエンコードして渡す', () => {
    expect(fileUrl('/Users/me/img a.png')).toBe('/local-file?path=%2FUsers%2Fme%2Fimg%20a.png')
  })
})

describe('isForThisWindow', () => {
  it('senderが自分のウィンドウ名なら受け取る', () => {
    expect(isForThisWindow('main', 'main')).toBe(true)
  })

  it('senderが他のウィンドウなら無視する', () => {
    expect(isForThisWindow('other', 'main')).toBe(false)
  })

  it('senderが無い(アプリイベント)なら受け取る', () => {
    expect(isForThisWindow(undefined, 'main')).toBe(true)
  })
})

describe('contextMenu.attachSaveSvgMenu', () => {
  // The mermaid-save-svg listener is installed once per module and vitest
  // clears mock calls between tests, so capture its handler at install time.
  let onSaveSvg: (event: never) => void
  beforeAll(() => {
    wailsPlatform.contextMenu.attachSaveSvgMenu(document.createElement('div'), () => '')()
    onSaveSvg = vi.mocked(Events.On).mock.calls.at(-1)![1]
  })
  const fireSaveSvg = (el: HTMLElement) =>
    onSaveSvg({
      name: 'mermaid-save-svg',
      data: el.style.getPropertyValue('--custom-contextmenu-data'),
      sender: 'main',
    } as never)

  it('要素にネイティブメニュー用のCSS変数を付け、解除で外す', () => {
    const el = document.createElement('div')

    const detach = wailsPlatform.contextMenu.attachSaveSvgMenu(el, () => '<svg/>')

    expect(el.style.getPropertyValue('--custom-contextmenu')).toBe('mermaid')
    expect(el.style.getPropertyValue('--custom-contextmenu-data')).toMatch(/^mermaid-\d+$/)
    detach()
    expect(el.style.getPropertyValue('--custom-contextmenu')).toBe('')
    expect(el.style.getPropertyValue('--custom-contextmenu-data')).toBe('')
  })

  it('mermaid-save-svgを受けたら保存先を聞いてSVGを書き出す', async () => {
    vi.mocked(DialogService.SaveFile).mockResolvedValue('/out/diagram.svg' as never)
    const el = document.createElement('div')
    wailsPlatform.contextMenu.attachSaveSvgMenu(el, () => '<svg/>')

    fireSaveSvg(el)

    await vi.waitFor(() =>
      expect(FileService.WriteTextFile).toHaveBeenCalledWith('/out/diagram.svg', '<svg/>'),
    )
    expect(DialogService.SaveFile).toHaveBeenCalledWith([{ name: 'SVG', extensions: ['svg'] }])
  })

  it('保存ダイアログをキャンセルしたら書き出さない', async () => {
    vi.mocked(DialogService.SaveFile).mockResolvedValue('' as never)
    const el = document.createElement('div')
    wailsPlatform.contextMenu.attachSaveSvgMenu(el, () => '<svg/>')

    fireSaveSvg(el)

    await vi.waitFor(() => expect(DialogService.SaveFile).toHaveBeenCalled())
    expect(FileService.WriteTextFile).not.toHaveBeenCalled()
  })
})
