import type { Plugin } from 'vite'

import babel from '@rolldown/plugin-babel'
import tailwindcss from '@tailwindcss/vite'
import react, { reactCompilerPreset } from '@vitejs/plugin-react'
import { closeSync, openSync } from 'node:fs'
import process from 'node:process'
import { defineConfig } from 'vite'

const CSP =
  "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; " +
  "img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self'"

const CODEMIRROR_PACKAGES = [
  '@codemirror/state',
  '@codemirror/view',
  '@codemirror/language',
  '@codemirror/commands',
  '@codemirror/search',
  '@codemirror/lang-markdown',
  '@codemirror/language-data',
  '@lezer/common',
  '@lezer/highlight',
  '@lezer/lr',
  '@lezer/markdown',
]

// Only production builds get the CSP meta: the dev server's HMR WebSocket is a different origin.
const productionCsp = (): Plugin => ({
  name: 'mde-production-csp',
  apply: 'build',
  transformIndexHtml: () => [
    {
      tag: 'meta',
      attrs: { 'http-equiv': 'Content-Security-Policy', content: CSP },
      injectTo: 'head',
    },
  ],
})

// `//go:embed all:frontend/dist` needs the directory to exist even before the
// first frontend build, so dist/.gitkeep is tracked; vite empties dist on every
// build, so put it back afterwards to keep the tree clean.
const keepGitkeep = (): Plugin => ({
  name: 'mde-keep-gitkeep',
  apply: 'build',
  closeBundle: () => {
    closeSync(openSync('dist/.gitkeep', 'a'))
  },
})

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    babel({ presets: [reactCompilerPreset()] }),
    tailwindcss(),
    productionCsp(),
    keepGitkeep(),
  ],

  // packages/editor と packages/markdown は別リポジトリの pnpm workspace からも install されうるので、
  // 直前にどちらの install が走ったかで node_modules の向き先が別の store になりうる。
  // CodeMirror と lezer は instanceof で拡張を判定するため、常にこのルートの 1 本に寄せる
  resolve: {
    dedupe: CODEMIRROR_PACKAGES,
  },

  // scripts/third-party-licenses.sh がこれを読んで mde.app に同梱する
  build: {
    license: { fileName: '.vite/license.json' },
  },

  // Vite options tailored for Wails development
  clearScreen: false,
  server: {
    host: '127.0.0.1',
    port: Number(process.env.WAILS_VITE_PORT) || 9245,
    strictPort: true,
  },
})
