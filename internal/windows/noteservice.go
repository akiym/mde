//go:build !nogui

package windows

import (
	"log"

	"github.com/akiym/mde/internal/note"
)

// NoteService is bound to the frontend. Its fields are assigned after
// application.New returns because the note panel needs the app handle.
type NoteService struct {
	Note   *Note
	Hotkey *note.Hotkey
	Store  *note.Store
}

func (s *NoteService) GetHotkey() note.HotkeyStatus {
	if s.Note == nil {
		return note.HotkeyStatus{}
	}
	return s.Hotkey.Status()
}

func (s *NoteService) SetHotkey(accelerator string) error {
	if s.Note == nil {
		return errNoManager
	}
	return s.Hotkey.Set(accelerator)
}

// Reset restores the default hotkey and frame. Visibility is left alone so
// the note does not appear or vanish under the user.
func (s *NoteService) Reset() error {
	if s.Note == nil {
		return errNoManager
	}
	hotkeyErr := s.Hotkey.Set(note.DefaultHotkey)
	if err := s.Store.Update(func(st *note.State) { st.Frame = nil }); err != nil {
		log.Printf("note: reset frame: %v", err)
	}
	s.Note.ResetFrame()
	return hotkeyErr
}

func (s *NoteService) Hide() {
	if s.Note == nil {
		return
	}
	s.Note.Hide()
}
