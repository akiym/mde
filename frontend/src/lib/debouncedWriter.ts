export interface DebouncedWriter<T> {
  /** 最後の schedule から delay 後に value を書く。待っている値は置き換える */
  schedule(value: T): void
  /** 待っている値があれば今すぐ書く */
  flush(): void
  /** 待っている値を書かずに捨てる */
  cancel(): void
}

export function createDebouncedWriter<T>(
  delayMs: number,
  write: (value: T) => void,
): DebouncedWriter<T> {
  let timer: number | null = null
  let pending: { value: T } | null = null

  const cancel = () => {
    if (timer !== null) {
      clearTimeout(timer)
      timer = null
    }
    pending = null
  }

  const flush = () => {
    const waiting = pending
    cancel()
    if (waiting) write(waiting.value)
  }

  return {
    schedule(value) {
      if (timer !== null) clearTimeout(timer)
      pending = { value }
      timer = window.setTimeout(flush, delayMs)
    },
    flush,
    cancel,
  }
}
