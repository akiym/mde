import { describe, it, expect, vi, afterEach } from 'vitest'

afterEach(() => {
  vi.unstubAllEnvs()
  vi.resetModules()
  vi.doUnmock('./wails')
  delete window.__mde
  delete window.__MDE_FAKE_CONFIG__
})

describe('platform/index', () => {
  it('VITE_PLATFORM=fake のとき fake を選び window.__mde に公開する', async () => {
    vi.stubEnv('VITE_PLATFORM', 'fake')
    window.__MDE_FAKE_CONFIG__ = { windowName: 'window-9' }

    const { platform } = await import('./index')

    expect(window.__mde).toBe(platform)
    expect(platform.window.name).toBe('window-9')
  })

  it('VITE_PLATFORM 未指定なら wails を選ぶ', async () => {
    vi.stubEnv('VITE_PLATFORM', '')
    vi.doMock('./wails', () => ({ wailsPlatform: { marker: 'wails' } }))

    const { platform } = await import('./index')

    expect((platform as unknown as { marker: string }).marker).toBe('wails')
    expect(window.__mde).toBeUndefined()
  })
})
