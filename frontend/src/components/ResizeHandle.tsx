import { useEffect, useRef } from 'react'

interface ResizeHandleProps {
  label: string
  width: number
  onResize: (width: number) => void
  onReset: () => void
}

/** Drag the handle to resize the pane on its left; double-click restores the default width. */
export function ResizeHandle({ label, width, onResize, onReset }: ResizeHandleProps) {
  const stopDragRef = useRef<(() => void) | null>(null)

  useEffect(() => () => stopDragRef.current?.(), [])

  const startDrag = (startX: number) => {
    // Listen on window rather than using pointer capture so the drag keeps
    // following the pointer once it leaves the 4px handle.
    const move = (e: PointerEvent) => onResize(width + e.clientX - startX)
    const stop = () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', stop)
      window.removeEventListener('pointercancel', stop)
      document.body.classList.remove('sidebar-resizing')
      stopDragRef.current = null
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', stop)
    window.addEventListener('pointercancel', stop)
    document.body.classList.add('sidebar-resizing')
    stopDragRef.current = stop
  }

  return (
    <div
      role="separator"
      aria-label={label}
      aria-orientation="vertical"
      aria-valuenow={width}
      className="w-1 shrink-0 cursor-col-resize hover:bg-blue-400 dark:hover:bg-blue-500"
      onPointerDown={(e) => {
        if (e.button !== 0) return
        e.preventDefault()
        stopDragRef.current?.()
        startDrag(e.clientX)
      }}
      onDoubleClick={onReset}
    />
  )
}
