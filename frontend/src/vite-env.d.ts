/// <reference types="vite/client" />

import type { FakePlatform, FakePlatformConfig } from './platform/fake'

declare global {
  interface Window {
    /** VITE_PLATFORM=fake のときだけ存在する。e2e から操作する */
    __mde?: FakePlatform
    /** e2e が addInitScript で置く fake の初期設定 */
    __MDE_FAKE_CONFIG__?: FakePlatformConfig
  }
}
