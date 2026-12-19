import type { FileFilter } from '../platform/types'

export const MARKDOWN_FILE_FILTER: FileFilter = { name: 'Markdown', extensions: ['md', 'markdown'] }

export const isMarkdownFileName = (name: string): boolean => {
  const dot = name.lastIndexOf('.')
  return dot >= 0 && MARKDOWN_FILE_FILTER.extensions.includes(name.slice(dot + 1).toLowerCase())
}
