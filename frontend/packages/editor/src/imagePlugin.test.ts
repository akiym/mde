import { resolveImagePath } from '@akiym/mde-markdown'
import { describe, it, expect } from 'vitest'

const fakeFileUrl = (absolutePath: string) => `fake-file://${absolutePath}`

describe('resolveImagePath', () => {
  it('http/httpsのURLはそのまま返す', () => {
    expect(resolveImagePath('https://example.com/a.png', '/base/note.md', fakeFileUrl)).toBe(
      'https://example.com/a.png',
    )
    expect(resolveImagePath('http://example.com/a.png', '/base/note.md', fakeFileUrl)).toBe(
      'http://example.com/a.png',
    )
  })

  it('相対パスをbasePathのディレクトリ基準で解決する', () => {
    expect(resolveImagePath('img/a.png', '/base/note.md', fakeFileUrl)).toBe(
      'fake-file:///base/img/a.png',
    )
  })

  it('..を親ディレクトリに解決する', () => {
    expect(resolveImagePath('../img/a.png', '/base/sub/note.md', fakeFileUrl)).toBe(
      'fake-file:///base/img/a.png',
    )
  })

  it('./と余分な区切りを取り除く', () => {
    expect(resolveImagePath('./img//a.png', '/base/note.md', fakeFileUrl)).toBe(
      'fake-file:///base/img/a.png',
    )
  })

  it('絶対パスはbasePathを無視する', () => {
    expect(resolveImagePath('/abs/a.png', '/base/note.md', fakeFileUrl)).toBe(
      'fake-file:///abs/a.png',
    )
  })

  it('basePathがnullの場合は相対パスをそのまま変換する', () => {
    expect(resolveImagePath('img/a.png', null, fakeFileUrl)).toBe('fake-file://img/a.png')
  })

  it('Windowsの区切り文字を含むbasePathを扱える', () => {
    expect(resolveImagePath('img\\a.png', 'C:\\base\\note.md', fakeFileUrl)).toBe(
      'fake-file:///C:/base/img/a.png',
    )
  })

  it('ドライブレターから始まるパスを絶対パスとして扱う', () => {
    expect(resolveImagePath('C:/img/a.png', '/base/note.md', fakeFileUrl)).toBe(
      'fake-file://C:/img/a.png',
    )
    expect(resolveImagePath('C:\\img\\a.png', '/base/note.md', fakeFileUrl)).toBe(
      'fake-file://C:\\img\\a.png',
    )
  })

  it('basePathにディレクトリが含まれない場合はルート基準で解決する', () => {
    expect(resolveImagePath('a.png', 'note.md', fakeFileUrl)).toBe('fake-file:///a.png')
  })
})
