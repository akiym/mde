import type { FoldState } from '@akiym/mde-editor'

export const FOLD_STATE_KEY = 'mde-fold-state'
export const FOLD_STATE_MAX_FILES = 200

type Entry = { folds: FoldState; at: number }

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v)
}

function sanitizeFolds(v: unknown): FoldState {
  if (!Array.isArray(v)) return []
  return v.flatMap((f): FoldState => {
    if (isRecord(f) && Number.isInteger(f.line) && typeof f.text === 'string') {
      return [{ line: f.line as number, text: f.text }]
    }
    return []
  })
}

function readAll(): Record<string, Entry> {
  let parsed: unknown
  try {
    parsed = JSON.parse(localStorage.getItem(FOLD_STATE_KEY) ?? 'null')
  } catch {
    return {}
  }
  if (!isRecord(parsed)) return {}
  const all: Record<string, Entry> = {}
  for (const [path, entry] of Object.entries(parsed)) {
    if (!isRecord(entry)) continue
    const folds = sanitizeFolds(entry.folds)
    if (folds.length === 0) continue
    all[path] = { folds, at: typeof entry.at === 'number' ? entry.at : 0 }
  }
  return all
}

export function loadFolds(filePath: string): FoldState {
  return readAll()[filePath]?.folds ?? []
}

export function saveFolds(filePath: string, folds: FoldState, now: number = Date.now()): void {
  // 別ウィンドウの書き込みを消さないよう、毎回読み直してから差分だけ当てる
  const all = readAll()
  if (folds.length === 0) delete all[filePath]
  else all[filePath] = { folds, at: now }

  const paths = Object.keys(all)
  if (paths.length > FOLD_STATE_MAX_FILES) {
    paths.sort((a, b) => all[a].at - all[b].at)
    for (const p of paths.slice(0, paths.length - FOLD_STATE_MAX_FILES)) delete all[p]
  }

  try {
    localStorage.setItem(FOLD_STATE_KEY, JSON.stringify(all))
  } catch {
    // 容量超過などで書けなくても、開閉状態が残らないだけでエディタは使える
  }
}
