// Paths come from the OS file dialog, so Windows ones use `\`.
const SEPARATOR = /[\\/]/

export function basename(path: string | null, fallback = 'Untitled'): string {
  return path?.split(SEPARATOR).pop() || fallback
}
