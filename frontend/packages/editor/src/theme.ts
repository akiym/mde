import { type Extension } from '@codemirror/state'
import { EditorView } from '@codemirror/view'

export interface EditorFontSettings {
  fontFamily: string
  fontSize: number
  lineHeight: number
}

/** CodeMirror の中でしか使わないもの。色は @akiym/mde-markdown/styles.css の変数を参照する */
const editorOnlyTheme = (isDark: boolean) =>
  EditorView.theme(
    {
      '.cm-gutters': {
        backgroundColor: isDark ? '#2a2a2a' : '#f5f5f5',
        borderRight: '1px solid var(--mde-border)',
      },
      '.cm-lineNumbers': {
        minWidth: '64px',
      },
      '.cm-lineNumbers .cm-gutterElement': {
        paddingLeft: '16px',
        paddingRight: '8px',
        textAlign: 'right',
      },
      '.cm-content': {
        caretColor: isDark ? '#ffffff' : '#000000',
      },
      // アプリでは highlightActiveLine を使わないが、埋め込み側が足したときの配色(createEditorTheme は公開 API)
      '.cm-activeLine': {
        backgroundColor: isDark ? '#2a2a2a' : '#f0f0f0',
      },
      '.cm-selectionBackground, ::selection': {
        backgroundColor: isDark ? '#264f78' : '#b3d7ff',
      },
      // drawSelection の既定色（.cm-focused > .cm-scroller > .cm-selectionLayer）と同じ詳細度にしないと負ける
      '&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground, &.cm-focused ::selection':
        {
          backgroundColor: isDark ? '#264f78' : '#b3d7ff',
        },
      '.cm-cursor': {
        borderLeftColor: isDark ? '#ffffff' : '#000000',
      },
      '.cm-searchMatch': {
        backgroundColor: isDark ? '#5a4a00' : '#ffff00',
        outline: `1px solid ${isDark ? '#7a6a00' : '#cccc00'}`,
      },
      '.cm-searchMatch.cm-searchMatch-selected': {
        backgroundColor: isDark ? '#ffa500' : '#ff8800',
        outline: `1px solid ${isDark ? '#cc8400' : '#cc6600'}`,
      },
      '.cm-checkbox-picker': {
        backgroundColor: isDark ? '#2a2a2a' : '#ffffff',
        border: '1px solid var(--mde-border-strong)',
        borderRadius: '4px',
        padding: '4px 0',
        boxShadow: '0 2px 8px rgba(0,0,0,0.2)',
        fontFamily: 'ui-monospace, SFMono-Regular, "SF Mono", Menlo, monospace',
        fontSize: '13px',
        minWidth: '160px',
      },
      '.cm-checkbox-picker-item': {
        padding: '4px 12px',
        cursor: 'pointer',
        color: isDark ? '#e0e0e0' : '#333333',
      },
      '.cm-checkbox-picker-item:hover': {
        backgroundColor: isDark ? '#3a3a3a' : '#f0f0f0',
      },
      '.cm-checkbox-picker-item-selected': {
        backgroundColor: isDark ? '#264f78' : 'var(--mde-accent)',
        color: '#ffffff',
      },
      '.cm-checkbox-picker-item-selected:hover': {
        backgroundColor: isDark ? '#264f78' : 'var(--mde-accent)',
      },
      '.cm-panels': {
        backgroundColor: 'transparent',
        border: 'none',
      },
      '.cm-panels-top': {
        borderBottom: 'none',
      },
      '.cm-search-panel': {
        backgroundColor: isDark ? '#2a2a2a' : '#f5f5f5',
        color: 'var(--mde-text)',
        borderBottom: '1px solid var(--mde-border)',
        padding: '8px 12px',
        display: 'flex',
        flexDirection: 'column',
        gap: '8px',
        boxShadow: '0 2px 8px rgba(0, 0, 0, 0.1)',
      },
      '.cm-search-panel-row': {
        display: 'flex',
        alignItems: 'center',
        gap: '8px',
      },
      '.cm-search-panel-group': {
        display: 'flex',
        gap: '4px',
        flex: '1',
      },
      '.cm-search-panel-actions': {
        flex: '0 0 auto',
      },
      '.cm-search-panel-input': {
        flex: '1',
        minWidth: '0',
        height: '29px',
        boxSizing: 'border-box',
        backgroundColor: isDark ? '#1f1f1f' : '#ffffff',
        color: 'var(--mde-text)',
        border: '1px solid var(--mde-border)',
        borderRadius: '3px',
        padding: '4px 8px',
        fontSize: '13px',
        outline: 'none',
      },
      '.cm-search-panel-button': {
        height: '29px',
        backgroundColor: isDark ? '#3a3a3a' : '#e0e0e0',
        color: 'var(--mde-text)',
        border: 'none',
        borderRadius: '3px',
        padding: '0 8px',
        fontSize: '12px',
        cursor: 'pointer',
      },
      '.cm-search-panel-toggle': {
        width: '40px',
        padding: '0',
        flexShrink: '0',
      },
      '.cm-search-panel-replace': {
        padding: '0 12px',
      },
      '.cm-search-panel-button-active': {
        backgroundColor: 'var(--mde-accent)',
        color: '#ffffff',
      },
      '.cm-search-panel-button:disabled': {
        backgroundColor: isDark ? '#2a2a2a' : '#f0f0f0',
        color: isDark ? '#666666' : '#999999',
        cursor: 'not-allowed',
      },
      '.cm-search-panel-count': {
        minWidth: '60px',
        fontSize: '12px',
        whiteSpace: 'nowrap',
        textAlign: 'right',
      },
      '.cm-foldGutter': {
        width: '28px',
        paddingRight: '4px',
      },
      '.cm-foldGutter .cm-gutterElement': {
        display: 'flex',
        justifyContent: 'flex-end',
        cursor: 'pointer',
      },
    },
    { dark: isDark },
  )

const fontStyle = ({ fontFamily, fontSize, lineHeight }: EditorFontSettings) =>
  [
    // 'inherit' は CSS 変数の値としてはキーワードにならないので、変数を出さずに継承させる
    fontFamily === 'inherit' ? null : `--mde-font-family: ${fontFamily}`,
    `--mde-font-size: ${fontSize}px`,
    `--mde-line-height: ${lineHeight}`,
  ]
    .filter((s): s is string => s !== null)
    .join('; ')

export const createEditorTheme = (settings: EditorFontSettings, isDark: boolean): Extension => [
  EditorView.editorAttributes.of({
    class: isDark ? 'mde-markdown mde-dark' : 'mde-markdown',
    style: fontStyle(settings),
  }),
  editorOnlyTheme(isDark),
]
