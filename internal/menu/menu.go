package menu

import (
	"runtime"

	"github.com/wailsapp/wails/v3/pkg/application"

	"github.com/akiym/mde/internal/windows"
)

// emit returns a click handler that sends name to the focused window,
// falling back to any editor window. The fallback skips the note, which
// ignores menu events; a focused note still gets them and ignores them.
func emit(app *application.App, name string) func(*application.Context) {
	return func(*application.Context) {
		w := app.Window.Current()
		if w == nil {
			for _, c := range app.Window.GetAll() {
				if !windows.IsReservedName(c.Name()) {
					w = c
					break
				}
			}
			if w == nil {
				return
			}
		}
		w.EmitEvent(name, nil)
	}
}

func Build(app *application.App, toggleNote func()) *application.Menu {
	menu := app.NewMenu()

	settingsLabel, settingsAccel := "Settings...", "CmdOrCtrl+,"

	if runtime.GOOS == "darwin" {
		// The AppMenu role is not used: Wails can only append to it, which
		// would put Settings below Quit instead of under About.
		appMenu := menu.AddSubmenu(app.Config().Name)
		appMenu.AddRole(application.About)
		appMenu.AddSeparator()
		appMenu.Add(settingsLabel).SetAccelerator(settingsAccel).OnClick(emit(app, EventSettings))
		appMenu.AddSeparator()
		appMenu.AddRole(application.ServicesMenu)
		appMenu.AddSeparator()
		appMenu.AddRole(application.Hide)
		appMenu.AddRole(application.HideOthers)
		appMenu.AddRole(application.UnHide)
		appMenu.AddSeparator()
		appMenu.AddRole(application.Quit)
	}

	file := menu.AddSubmenu("File")
	file.Add("New Window").SetAccelerator("CmdOrCtrl+N").OnClick(emit(app, EventNewWindow))
	file.Add("New File").SetAccelerator("CmdOrCtrl+Shift+N").OnClick(emit(app, EventNewFile))
	file.Add("Close Window").SetAccelerator("CmdOrCtrl+W").OnClick(emit(app, EventCloseWindow))
	file.AddSeparator()
	file.Add("Open").SetAccelerator("CmdOrCtrl+O").OnClick(emit(app, EventOpen))
	file.Add("Open Folder...").SetAccelerator("CmdOrCtrl+Shift+O").OnClick(emit(app, EventOpenFolder))
	file.Add("Save").SetAccelerator("CmdOrCtrl+S").OnClick(emit(app, EventSave))
	file.Add("Save As...").SetAccelerator("CmdOrCtrl+Shift+S").OnClick(emit(app, EventSaveAs))

	edit := menu.AddSubmenu("Edit")
	edit.AddRole(application.Undo)
	edit.AddRole(application.Redo)
	edit.AddSeparator()
	edit.AddRole(application.Cut)
	edit.AddRole(application.Copy)
	edit.AddRole(application.Paste)
	edit.AddRole(application.SelectAll)
	if runtime.GOOS != "darwin" {
		edit.AddSeparator()
		edit.Add(settingsLabel).SetAccelerator(settingsAccel).OnClick(emit(app, EventSettings))
	}

	view := menu.AddSubmenu("View")
	view.Add("Toggle Sidebar").SetAccelerator("CmdOrCtrl+B").OnClick(emit(app, EventToggleSidebar))
	// No accelerator: the global hotkey already toggles it.
	view.Add("Floating Note").OnClick(func(*application.Context) { toggleNote() })
	view.AddSeparator()
	view.Add("Presentation Mode").OnClick(emit(app, EventPresentation))
	view.AddSeparator()
	view.Add("Reload").SetAccelerator("CmdOrCtrl+Shift+R").OnClick(emit(app, EventReload))
	view.AddSeparator()
	view.Add("Clear App Data...").OnClick(emit(app, EventClearAppData))

	return menu
}

// BuildMermaidContextMenu is attached to Mermaid widgets via the CSS custom
// property `--custom-contextmenu: mermaid`; the widget id travels in
// `--custom-contextmenu-data` and comes back through ContextMenuData().
func BuildMermaidContextMenu(app *application.App) *application.ContextMenu {
	cm := app.ContextMenu.New()
	cm.Add("Save as SVG...").OnClick(func(ctx *application.Context) {
		w := app.Window.Current()
		if w == nil {
			return
		}
		w.EmitEvent(EventMermaidSaveSVG, ctx.ContextMenuData())
	})
	return cm
}
