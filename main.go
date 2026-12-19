// Command mde is a Markdown editor built on Wails v3 with a CodeMirror-based
// frontend (frontend/).
package main

import (
	"embed"
	"log"
	"os"
	"path/filepath"
	"runtime"

	"github.com/wailsapp/wails/v3/pkg/application"
	"github.com/wailsapp/wails/v3/pkg/events"

	"github.com/akiym/mde/internal/menu"
	"github.com/akiym/mde/internal/note"
	"github.com/akiym/mde/internal/scope"
	"github.com/akiym/mde/internal/services"
	"github.com/akiym/mde/internal/windows"
)

//go:embed all:frontend/dist
var assets embed.FS

// allowedDirectoriesFile is where the scope persists the files and folders
// the user has picked, so that restoring the last file on startup still works.
func allowedDirectoriesFile() string {
	dir, err := os.UserConfigDir()
	if err != nil {
		log.Printf("scope: no user config dir (%v); allowed directories will not persist", err)
		return ""
	}
	return filepath.Join(dir, "mde", "allowed-directories.json")
}

func loadNoteStore() *note.Store {
	file := ""
	if dir, err := os.UserConfigDir(); err != nil {
		log.Printf("note: no user config dir (%v); note state will not persist", err)
	} else {
		file = filepath.Join(dir, "mde", "note.json")
	}
	store, err := note.Load(file)
	if err != nil {
		log.Printf("%v; starting with the default note state", err)
	}
	return store
}

func loadScope() *scope.Scope {
	file := allowedDirectoriesFile()
	if file == "" {
		return scope.New()
	}
	sc, err := scope.Load(file)
	if err != nil {
		log.Printf("%v; starting with no allowed directories", err)
	}
	return sc
}

func main() {
	sc := loadScope()
	noteStore := loadNoteStore()
	windowService := &windows.WindowService{}
	noteService := &windows.NoteService{}
	dialogService := services.NewDialogService(sc)

	app := application.New(application.Options{
		Name:        "mde",
		Description: "Markdown editor",
		Services: []application.Service{
			application.NewService(services.NewFileService(sc)),
			application.NewServiceWithOptions(services.NewLocalFileService(sc), application.ServiceOptions{
				Route: "/local-file",
			}),
			application.NewService(dialogService),
			application.NewService(windowService),
			application.NewService(noteService),
		},
		Assets: application.AssetOptions{
			Handler:    application.AssetFileServerFS(assets),
			Middleware: services.RuntimeGuard,
		},
		Mac: application.MacOptions{
			ApplicationShouldTerminateAfterLastWindowClosed: true,
		},
	})

	windowService.Manager = windows.NewManager(app, sc)
	dialogService.Prompter = windows.NewPrompter(app)

	noteWindow := windows.NewNote(app, noteStore)
	hotkey := note.NewHotkey(app.GlobalShortcut, noteStore, runtime.GOOS, noteWindow.Toggle)
	noteService.Note = noteWindow
	noteService.Hotkey = hotkey
	noteService.Store = noteStore
	app.Event.OnApplicationEvent(events.Common.ApplicationStarted, func(*application.ApplicationEvent) {
		// Registering before the app runs only queues the shortcut, and an OS
		// refusal is then never returned; registering now lets Start record it.
		hotkey.Start()
		// Listeners run on their own goroutine, so this may wait for screens.
		noteWindow.RestoreVisibility()
	})

	app.Event.OnApplicationEvent(events.Common.ApplicationOpenedWithFile, func(e *application.ApplicationEvent) {
		windowService.Manager.OpenFile(e.Context().Filename())
	})

	app.Menu.Set(menu.Build(app, noteWindow.Toggle))
	app.ContextMenu.Add("mermaid", menu.BuildMermaidContextMenu(app))

	windowService.Manager.Create("main")

	if err := app.Run(); err != nil {
		log.Fatal(err)
	}
}
