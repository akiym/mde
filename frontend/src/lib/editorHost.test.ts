import { describe, it, expect, vi } from 'vitest'

import type { FakePlatform } from '../platform/fake'

import { platform } from '../platform'
import { platformEditorHost } from './editorHost'

vi.mock('../platform', async () => {
  const { createFakePlatform } = await import('../platform/fake')
  return { platform: createFakePlatform() }
})

const fake = platform as FakePlatform

describe('platformEditorHost', () => {
  it('openUrl は platform.shell.openUrl に委ねる', async () => {
    platformEditorHost.openUrl('https://example.com')

    await vi.waitFor(() => {
      expect(fake.openedUrls).toContain('https://example.com')
    })
  })

  it('imageUrl は platform.assets.fileUrl に委ねる', () => {
    expect(platformEditorHost.imageUrl('/a.png')).toBe(fake.assets.fileUrl('/a.png'))
  })

  it('attachSaveSvgMenu は platform.contextMenu に委ねる', () => {
    const spy = vi.spyOn(fake.contextMenu, 'attachSaveSvgMenu')
    const el = document.createElement('div')
    const getSvg = () => '<svg/>'

    platformEditorHost.attachSaveSvgMenu(el, getSvg)

    expect(spy).toHaveBeenCalledWith(el, getSvg)
  })
})
