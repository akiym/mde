//go:build !nogui

package windows

import (
	"sync"
	"time"

	"github.com/wailsapp/wails/v3/pkg/application"
	"github.com/wailsapp/wails/v3/pkg/events"

	"github.com/akiym/mde/internal/scope"
	"github.com/akiym/mde/internal/watch"
)

const (
	EventCloseRequested = "close-requested"
	EventFileDrop       = "file-drop"
	EventOpenFiles      = "open-files"
	EventFileChanged    = "file-changed"
)

const fileChangeDelay = 100 * time.Millisecond

type Manager struct {
	app        *application.App
	approvals  *Approvals
	closings   *Closings
	opened     *OpenQueue
	openedDirs *OpenQueue
	scope      *scope.Scope
	watcher    *watch.Watcher
	// One confirmation at a time, so a burst of drops cannot stack dialogs.
	dropMu sync.Mutex
}

func NewManager(app *application.App, s *scope.Scope) *Manager {
	m := &Manager{app: app, approvals: NewApprovals(), closings: NewClosings(), opened: NewOpenQueue(), openedDirs: NewOpenQueue(), scope: s}
	// The event carries no path or content: the window reads its own file
	// through FileService, so the scope check stays in one place.
	m.watcher = watch.New(fileChangeDelay, func(name string) {
		if w, ok := app.Window.GetByName(name); ok {
			w.EmitEvent(EventFileChanged, nil)
		}
	})
	return m
}

// WatchFile makes the window named name watch path, replacing the file it
// watched before. An empty path stops watching.
func (m *Manager) WatchFile(name, path string) error {
	if path == "" {
		m.watcher.Unwatch(name)
		return nil
	}
	resolved, err := m.scope.Checked(path)
	if err != nil {
		return err
	}
	return m.watcher.Watch(name, resolved)
}

// Create opens a window named name (the frontend's localStorage key) at "/".
func (m *Manager) Create(name string) *application.WebviewWindow {
	w := m.app.Window.NewWithOptions(application.WebviewWindowOptions{
		Name:               name,
		Title:              "Untitled",
		Width:              800,
		Height:             600,
		URL:                "/",
		EnableFileDrop:     true,
		UseApplicationMenu: true,
	})

	w.RegisterHook(events.Common.WindowClosing, func(e *application.WindowEvent) {
		if m.approvals.Take(w.ID()) {
			m.watcher.Unwatch(name)
			// The hidden note panel keeps the app alive, so the platform's
			// quit-after-last-window behavior never fires. Quit runs an
			// InvokeSync and closes every window; do it off the hook to avoid
			// re-entering window teardown.
			var open []OpenWindow
			for _, win := range m.app.Window.GetAll() {
				open = append(open, OpenWindow{ID: win.ID(), Name: win.Name()})
			}
			if m.closings.Close(w.ID(), open) {
				go m.app.Quit()
			}
			return
		}
		// Not confirmed yet: ask the frontend, which runs the unsaved-changes
		// dialog and calls WindowService.CloseCurrent when it is done.
		e.Cancel()
		w.EmitEvent(EventCloseRequested, nil)
	})

	w.OnWindowEvent(events.Common.WindowFilesDropped, func(e *application.WindowEvent) {
		// Grant before emitting so the frontend can read the file at once.
		// Listeners run on their own goroutine, so waiting for the dialog
		// here blocks nothing else.
		m.dropMu.Lock()
		files := acceptDropped(m.scope, e.Context().DroppedFiles(), m.confirmDrop)
		m.dropMu.Unlock()
		if len(files) > 0 {
			w.EmitEvent(EventFileDrop, files)
		}
	})

	return w
}

// confirmDrop asks, in a native dialog, whether the dropped paths may be
// opened. Cancel is the default so that a dialog nobody expected is not
// accepted by a stray Enter.
func (m *Manager) confirmDrop(paths []string) bool {
	answer := make(chan bool, 1)
	d := m.app.Dialog.Question().SetTitle("Open Dropped File").SetMessage(dropMessage(paths))
	d.AddButton("Open").OnClick(func() { answer <- true })
	d.AddButton("Cancel").SetAsDefault().SetAsCancel().OnClick(func() { answer <- false })
	d.Show()
	return <-answer
}

// Get returns the window named name, if it is open.
func (m *Manager) Get(name string) (application.Window, bool) {
	return m.app.Window.GetByName(name)
}

// CloseApproved closes w without asking the frontend again.
func (m *Manager) CloseApproved(w application.Window) {
	m.approvals.Approve(w.ID())
	w.Close()
}

// OpenFile handles a file or a directory the OS asked the app to open
// (open -a, a file association). The event only tells a window to look at the queue: the one
// that launched the app has no listener yet and takes the queue once it has
// finished starting up.
func (m *Manager) OpenFile(path string) {
	if !acceptOpened(m.scope, m.opened, m.openedDirs, path) {
		return
	}
	if w := m.editorWindow(); w != nil {
		w.EmitEvent(EventOpenFiles, nil)
	}
}

// TakeOpenedFiles hands the queued files to the calling window.
func (m *Manager) TakeOpenedFiles() []string {
	return m.opened.Take()
}

// TakeOpenedDirectories hands the queued directories to the calling window.
func (m *Manager) TakeOpenedDirectories() []string {
	return m.openedDirs.Take()
}

// editorWindow prefers the focused window; the note does not open files.
func (m *Manager) editorWindow() application.Window {
	if w := m.app.Window.Current(); w != nil && !IsReservedName(w.Name()) {
		return w
	}
	for _, w := range m.app.Window.GetAll() {
		if !IsReservedName(w.Name()) {
			return w
		}
	}
	return nil
}
