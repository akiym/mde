import { describe, expect, it } from 'vitest'

import { basename } from './path'

describe('basename', () => {
  it('POSIX パスの末尾要素を返す', () => {
    expect(basename('/Users/me/notes/todo.md')).toBe('todo.md')
  })

  it('Windows パスの区切りも扱う', () => {
    expect(basename('C:\\notes\\todo.md')).toBe('todo.md')
  })

  it('null や空文字列では fallback を返す', () => {
    expect(basename(null)).toBe('Untitled')
    expect(basename('')).toBe('Untitled')
    expect(basename('', 'root')).toBe('root')
  })

  it('末尾が区切りのときも fallback を返す', () => {
    expect(basename('/notes/')).toBe('Untitled')
  })
})
