import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { createDebouncedWriter } from './debouncedWriter'

describe('createDebouncedWriter', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('最後の schedule から delay 後に、最後の値だけを書く', () => {
    const write = vi.fn()
    const writer = createDebouncedWriter<string>(500, write)

    writer.schedule('a')
    vi.advanceTimersByTime(300)
    writer.schedule('b')
    vi.advanceTimersByTime(499)
    expect(write).not.toHaveBeenCalled()

    vi.advanceTimersByTime(1)
    expect(write).toHaveBeenCalledExactlyOnceWith('b')
  })

  it('flush は待っている値を今すぐ書き、タイマーでは重ねて書かない', () => {
    const write = vi.fn()
    const writer = createDebouncedWriter<string>(500, write)

    writer.schedule('a')
    writer.flush()
    expect(write).toHaveBeenCalledExactlyOnceWith('a')

    vi.advanceTimersByTime(500)
    writer.flush()
    expect(write).toHaveBeenCalledTimes(1)
  })

  it('cancel は待っている値を書かずに捨てる', () => {
    const write = vi.fn()
    const writer = createDebouncedWriter<string>(500, write)

    writer.schedule('a')
    writer.cancel()
    vi.advanceTimersByTime(500)
    writer.flush()
    expect(write).not.toHaveBeenCalled()
  })

  it('null や空文字も値として書く', () => {
    const write = vi.fn()
    const writer = createDebouncedWriter<string | null>(500, write)

    writer.schedule('')
    writer.flush()
    writer.schedule(null)
    writer.flush()
    expect(write.mock.calls).toEqual([[''], [null]])
  })
})
