# mde

A Markdown editor that styles the text in place and keeps the syntax visible.

It is built with [Wails v3](https://v3.wails.io/), React and CodeMirror 6.

- In-place rendering of headings, lists, checkboxes, links, images, tables, math (KaTeX), Mermaid diagrams and highlighted code blocks.
- List editing with the bare arrow keys: `↑` / `↓` swap items, `→` / `←` indent and outdent. Click a list marker to fold its children; the fold state is remembered per file.
- Checkboxes with more states than done and not done: `[ ]`, `[x]`, `[-]`, `[?]` and `[!]`.
- Visible whitespace that tells tabs, trailing spaces and the two trailing spaces of a Markdown line break apart.
- A floating note that a global hotkey brings up over any application.
- A presentation mode that shows the pages between horizontal rules as slides.
- A folder sidebar, multiple windows, search and replace, automatic backup and restore, dark mode, and font settings.

## Install

Download `mde-<version>-macos-universal.zip` from [Releases](https://github.com/akiym/mde/releases), unzip it and move `mde.app` to `/Applications`. The build requires macOS 12 or later, and is signed with a Developer ID and notarized.

Only the macOS build is distributed so far. `build/linux` and `build/windows` are the unmodified Wails templates and have never been built or tested.

## Build

You need Go (the version in `go.mod`), Node.js 22, pnpm and the `wails3` CLI at the same version as the Wails module in `go.mod`.

```sh
go install "github.com/wailsapp/wails/v3/cmd/wails3@$(go list -m -f '{{.Version}}' github.com/wailsapp/wails/v3)"
scripts/bundle.sh
open bin/mde.app
```

## Usage

Open a Markdown file or a folder and type. The syntax stays in the text; mde styles it where it is, and shows the raw form of what the cursor is on.

| Key | Action |
|---|---|
| `↑` / `↓` | Move the list item up / down |
| `→` / `←` | Indent / outdent the line |
| `cmd+shift+u` | Pick the checkbox state |
| `cmd+enter` | Toggle the checkbox and move to the next sibling |
| `cmd+-` / `cmd+=` | Fold / unfold the list at the cursor |
| `cmd+click` | Open the link |

The bare arrow keys edit lists instead of moving the cursor. This is intended. The full list of keys is in the settings (`cmd+,`).

## Packages

The editor is split into two packages that work outside mde. Neither depends on React or Wails.

- [`@akiym/mde-editor`](frontend/packages/editor): the CodeMirror 6 editor. Give it a `<div>` and it runs.
- [`@akiym/mde-markdown`](frontend/packages/markdown): the decorations, and a renderer that produces HTML with the same look without CodeMirror.

## Documentation

The documentation is written in Japanese.

- [Development](docs/development.md): development builds, signing, tests, CI, releases
- [AGENTS.md](AGENTS.md): the architecture and the rules the code follows

## License

MIT. `mde.app` bundles the license texts of the third-party works it ships under `Contents/Resources/ThirdPartyLicenses/`.
Most of them are MIT, ISC, BSD or Apache-2.0. [elkjs](https://github.com/kieler/elkjs), which lays out Mermaid diagrams, is EPL-2.0 and is bundled unmodified; its source is at the link.
