import { describe, it, expect } from 'vitest'

import { formatBytes } from './StatusBar'

describe('formatBytes', () => {
  it('1024未満はバイトで表示する', () => {
    expect(formatBytes(0)).toBe('0 B')
    expect(formatBytes(1023)).toBe('1023 B')
  })

  it('1024以上1MB未満はKBで小数第1位まで表示する', () => {
    expect(formatBytes(1024)).toBe('1.0 KB')
    expect(formatBytes(1536)).toBe('1.5 KB')
    expect(formatBytes(1024 * 1024 - 1)).toBe('1024.0 KB')
  })

  it('1MB以上はMBで小数第1位まで表示する', () => {
    expect(formatBytes(1024 * 1024)).toBe('1.0 MB')
    expect(formatBytes(1024 * 1024 * 3.5)).toBe('3.5 MB')
  })
})
