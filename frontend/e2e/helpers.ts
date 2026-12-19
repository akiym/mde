import type { JSHandle, Page } from '@playwright/test'

type CmView = {
  state: {
    doc: { toString(): string; line(n: number): { from: number } }
    selection: { main: { head: number } }
  }
  coordsAtPos(pos: number): { left: number; top: number; bottom: number } | null
  dispatch(spec: { selection: { anchor: number; head: number } }): void
  focus(): void
}

/** CodeMirror の view を DOM から取り出す。各ヘルパーはこの handle に対して evaluate する */
async function viewHandle(page: Page): Promise<JSHandle<CmView>> {
  return page.evaluateHandle(() => {
    type ViewHolder = { view?: CmView }
    const content = document.querySelector('.cm-content') as unknown as {
      // CodeMirror 6.39 hangs the view off `cmTile`; older builds use `cmView`.
      cmTile?: ViewHolder
      cmView?: { rootView?: ViewHolder }
    } | null
    const view = content?.cmTile?.view ?? content?.cmView?.rootView?.view
    if (!view) throw new Error('could not reach the CodeMirror view from the DOM')
    return view
  })
}

/**
 * The editor's document, read straight from the CodeMirror state.
 *
 * Reading the rendered text is not enough: the decoration plugins hide list
 * markers, heading marks and so on, so the DOM does not show the source.
 */
export async function docText(page: Page): Promise<string> {
  const view = await viewHandle(page)
  return view.evaluate((view) => view.state.doc.toString())
}

/** 主カーソルの文書位置 */
export async function cursorHead(page: Page): Promise<number> {
  const view = await viewHandle(page)
  return view.evaluate((view) => view.state.selection.main.head)
}

/** エディタにフォーカスを置き、文書位置で選択する */
export async function selectRange(page: Page, anchor: number, head: number): Promise<void> {
  const view = await viewHandle(page)
  await view.evaluate(
    (view, selection) => {
      view.focus()
      view.dispatch({ selection })
    },
    { anchor, head },
  )
}

/** 指定した行・桁の文字が描かれている画面上の点（行の縦中央） */
export async function pointAt(
  page: Page,
  line: number,
  col: number,
): Promise<{ x: number; y: number }> {
  const view = await viewHandle(page)
  return view.evaluate(
    (view, { line, col }) => {
      const rect = view.coordsAtPos(view.state.doc.line(line).from + col)
      if (!rect) throw new Error(`position ${line}:${col} is not rendered`)
      return { x: rect.left, y: (rect.top + rect.bottom) / 2 }
    },
    { line, col },
  )
}

/** Focus the editor and type text into it. */
export async function typeInEditor(page: Page, text: string) {
  await page.locator('.cm-content').click()
  await page.keyboard.type(text)
}
