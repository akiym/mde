//go:build !nogui

package windows

import (
	"log"
	"sync"
	"sync/atomic"
	"time"

	"github.com/wailsapp/wails/v3/pkg/application"
	"github.com/wailsapp/wails/v3/pkg/events"

	"github.com/akiym/mde/internal/note"
)

const EventNoteShown = "note-shown"

const (
	frameSaveDelay = 500 * time.Millisecond
	// The screen cache is filled by a listener that races ours at startup.
	screensWait, screensPoll = 2 * time.Second, 50 * time.Millisecond
)

type Note struct {
	app      *application.App
	store    *note.Store
	window   *application.WebviewWindow
	saveSoon *Debouncer
	// mu serialises showing and hiding so that a hotkey press and a menu click
	// cannot both show the note. Holding it across Wails calls that wait on the
	// main thread is safe only because no caller runs on the main thread: the
	// hotkey, menu clicks, window hooks, bound services and application event
	// listeners all arrive on their own goroutines.
	mu sync.Mutex
	// quitting lets the shutdown close go through and keeps it from being
	// recorded as the user hiding the note.
	quitting atomic.Bool
}

// NewNote creates the note panel hidden.
func NewNote(app *application.App, store *note.Store) *Note {
	opts := application.WebviewWindowOptions{
		Name:                NoteWindowName,
		Title:               "Note",
		Width:               note.DefaultWidth,
		Height:              note.DefaultHeight,
		MinWidth:            note.MinWidth,
		MinHeight:           note.MinHeight,
		URL:                 "/",
		Hidden:              true,
		AlwaysOnTop:         true, // stand-in off macOS; there FloatingPanel sets the same level
		UseApplicationMenu:  true,
		MinimiseButtonState: application.ButtonHidden,
		MaximiseButtonState: application.ButtonHidden,
		CloseButtonState:    application.ButtonHidden,
		Mac: application.MacWindow{
			WindowClass: application.MacWindowClassPanel,
			PanelPreferences: application.MacPanelPreferences{
				FloatingPanel: true,
				NonActivating: true,
				UtilityWindow: true,
			},
			CollectionBehavior: application.MacWindowCollectionBehaviorCanJoinAllSpaces |
				application.MacWindowCollectionBehaviorFullScreenAuxiliary,
			TitleBar: application.MacTitleBar{
				AppearsTransparent: true,
				HideTitle:          true,
				FullSizeContent:    true,
			},
			InvisibleTitleBarHeight: 16,
		},
	}
	// Only a first approximation for a note shown before RestoreVisibility has
	// run: Width/Height here are the content size, not the frame that was
	// saved, and SetSize/SetPosition do nothing until the app runs.
	if f := store.Get().Frame; f != nil && f.Width > 0 && f.Height > 0 {
		opts.InitialPosition = application.WindowXY
		opts.X, opts.Y = f.X, f.Y
		opts.Width = max(f.Width, note.MinWidth)
		opts.Height = max(f.Height, note.MinHeight)
	}

	n := &Note{app: app, store: store}
	n.window = app.Window.NewWithOptions(opts)
	n.saveSoon = NewDebouncer(frameSaveDelay, n.saveFrame)

	onFrameChange := func(*application.WindowEvent) {
		if n.window.IsVisible() {
			n.saveSoon.Schedule()
		}
	}
	n.window.OnWindowEvent(events.Common.WindowDidMove, onFrameChange)
	n.window.OnWindowEvent(events.Common.WindowDidResize, onFrameChange)

	n.window.RegisterHook(events.Common.WindowClosing, func(e *application.WindowEvent) {
		if n.quitting.Load() {
			return
		}
		e.Cancel()
		n.Hide()
	})

	app.OnShutdown(func() {
		n.quitting.Store(true)
		// Not Flush: a timer that has just fired is no longer pending but its
		// save is stuck waiting for the main thread, which is running this.
		n.saveFrame()
	})

	return n
}

func (n *Note) saveFrame() {
	if !n.window.IsVisible() {
		return
	}
	b := n.window.Bounds()
	f := note.Frame{X: b.X, Y: b.Y, Width: b.Width, Height: b.Height}
	if err := n.store.Update(func(s *note.State) { s.Frame = &f }); err != nil {
		log.Printf("note: save frame: %v", err)
	}
}

func (n *Note) setVisible(v bool) {
	if err := n.store.Update(func(s *note.State) { s.Visible = v }); err != nil {
		log.Printf("note: save visibility: %v", err)
	}
}

func (n *Note) Toggle() {
	n.mu.Lock()
	defer n.mu.Unlock()
	if n.window.IsVisible() {
		n.hideLocked()
		return
	}
	// Also covers a display unplugged while the app runs, and a startup where
	// the screens were not known yet.
	n.keepOnScreen()
	n.window.Show()
	n.window.Focus()
	n.window.EmitEvent(EventNoteShown, nil)
	n.setVisible(true)
}

func (n *Note) Hide() {
	n.mu.Lock()
	defer n.mu.Unlock()
	n.hideLocked()
}

func (n *Note) hideLocked() {
	n.saveSoon.Flush()
	n.window.Hide()
	n.setVisible(false)
}

// RestoreVisibility applies the saved frame and shows the note without taking
// key focus when it was visible last time. It must run after the app has started and off the main
// thread, because it waits for the screen list to check the saved frame.
func (n *Note) RestoreVisibility() {
	for deadline := time.Now().Add(screensWait); len(n.app.Screen.GetAll()) == 0 && time.Now().Before(deadline); {
		time.Sleep(screensPoll)
	}
	n.mu.Lock()
	defer n.mu.Unlock()
	n.keepOnScreen()
	n.applySavedFrame()
	if n.store.Get().Visible {
		n.window.Show()
	}
}

// applySavedFrame puts the window at the frame saveFrame recorded. On macOS
// Bounds, SetSize and SetPosition all work on the window frame (title bar
// included) in the same top-left, Y-down space, whereas the creation options
// are a content size, so only this round-trips without growing each launch.
// Size goes first because a macOS resize keeps the bottom-left corner fixed
// and would otherwise move the top edge away from the saved position.
func (n *Note) applySavedFrame() {
	f := n.store.Get().Frame
	if f == nil || f.Width <= 0 || f.Height <= 0 {
		return
	}
	n.window.SetSize(max(f.Width, note.MinWidth), max(f.Height, note.MinHeight))
	n.window.SetPosition(f.X, f.Y)
}

// keepOnScreen moves the note back to the default frame when the saved one no
// longer overlaps any screen.
func (n *Note) keepOnScreen() {
	var areas []note.Frame
	for _, s := range n.app.Screen.GetAll() {
		a := s.WorkArea
		areas = append(areas, note.Frame{X: a.X, Y: a.Y, Width: a.Width, Height: a.Height})
	}
	if !shouldResetNoteFrame(n.store.Get().Frame, areas) {
		return
	}
	// Forget the bad frame too: resizing a hidden window is not saved, so it
	// would otherwise be checked and reset again on every show.
	if err := n.store.Update(func(s *note.State) { s.Frame = nil }); err != nil {
		log.Printf("note: reset frame: %v", err)
	}
	n.ResetFrame()
}

// ResetFrame puts a default-sized note at the centre.
func (n *Note) ResetFrame() {
	n.window.SetSize(note.DefaultWidth, note.DefaultHeight)
	n.window.Center()
}
