//go:build !nogui

package windows

import (
	"context"
	"errors"

	"github.com/wailsapp/wails/v3/pkg/application"
)

var errNoManager = errors.New("window manager not ready")

// WindowService is bound to the frontend. Manager is assigned after
// application.New returns because the manager needs the app handle.
type WindowService struct {
	Manager *Manager
}

func (s *WindowService) Open(name string) error {
	if s.Manager == nil {
		return errNoManager
	}
	if IsReservedName(name) {
		return errors.New("reserved window name")
	}
	s.Manager.Create(name)
	return nil
}

func (s *WindowService) Exists(name string) bool {
	if s.Manager == nil {
		return false
	}
	_, ok := s.Manager.Get(name)
	return ok
}

// Focus brings the named window to the front. It exists because the Wails
// runtime overwrites the x-wails-window-name header with the calling window,
// so Window.Get(name).Focus() from JavaScript always targets the caller.
func (s *WindowService) Focus(name string) bool {
	if s.Manager == nil || IsReservedName(name) {
		return false
	}
	w, ok := s.Manager.Get(name)
	if !ok {
		return false
	}
	w.Focus()
	return true
}

// TakeOpenedFiles returns the files the OS asked the app to open and that no
// window has taken yet. They are already in the scope.
func (s *WindowService) TakeOpenedFiles() []string {
	if s.Manager == nil {
		return []string{}
	}
	return s.Manager.TakeOpenedFiles()
}

// TakeOpenedDirectories returns the directories the OS asked the app to open
// and that no window has taken yet. They are already in the scope.
func (s *WindowService) TakeOpenedDirectories() []string {
	if s.Manager == nil {
		return []string{}
	}
	return s.Manager.TakeOpenedDirectories()
}

// WatchCurrentFile reports later changes to path to the calling window as a
// file-changed event. Each window watches one file; an empty path stops.
func (s *WindowService) WatchCurrentFile(ctx context.Context, path string) error {
	if s.Manager == nil {
		return errNoManager
	}
	w, ok := ctx.Value(application.WindowKey).(application.Window)
	if !ok || w == nil {
		return errors.New("no calling window")
	}
	return s.Manager.WatchFile(w.Name(), path)
}

// CloseCurrent closes the window that made the call.
func (s *WindowService) CloseCurrent(ctx context.Context) error {
	if s.Manager == nil {
		return errNoManager
	}
	w, ok := ctx.Value(application.WindowKey).(application.Window)
	if !ok || w == nil {
		return errors.New("no calling window")
	}
	s.Manager.CloseApproved(w)
	return nil
}
