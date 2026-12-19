import { describe, expect, it } from 'vitest'

import { codeFenceBackgroundSource } from './codeFenceBackground.ts'
import { makeContext } from './test/context.ts'

const backgroundLines = (source: string) =>
  codeFenceBackgroundSource(makeContext(source)).map((d) => (d.kind === 'line' ? d.line : d))

describe('codeFenceBackgroundSource', () => {
  it('フロントマターは --- の間の行にコードの背景を付ける', () => {
    expect(backgroundLines('---\ntitle: x\ntags: [a]\n---\nbody')).toEqual([2, 3])
    // 閉じていなければ最後の行まで
    expect(backgroundLines('---\ntitle: x\nbody')).toEqual([2, 3])
  })
})
