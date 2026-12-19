interface Window {
  mdeCompare: {
    render: (doc: string, dark: boolean) => Promise<void>
    show: (pane: 'editor' | 'static') => Promise<void>
  }
}
