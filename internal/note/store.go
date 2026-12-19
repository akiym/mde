// Package note holds the state of the floating note window that does not
// depend on the GUI toolkit.
package note

import (
	"encoding/json/v2"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"sync"
)

const DefaultHotkey = "Ctrl+Shift+D"

type State struct {
	Frame   *Frame `json:"frame,omitempty"`
	Visible bool   `json:"visible"`
	// Hotkey is empty when the global hotkey is disabled.
	Hotkey string `json:"hotkey"`
}

func DefaultState() State {
	return State{Hotkey: DefaultHotkey}
}

type Store struct {
	mu    sync.Mutex
	state State
	// file is where the state is persisted; empty for an in-memory store.
	file string
}

// Load returns a usable Store even when file is missing or corrupt (the error
// is for logging). An empty file name keeps the state in memory only.
func Load(file string) (*Store, error) {
	s := &Store{state: DefaultState(), file: file}
	if file == "" {
		return s, nil
	}
	data, err := os.ReadFile(file)
	if errors.Is(err, os.ErrNotExist) {
		return s, nil
	}
	if err != nil {
		return s, fmt.Errorf("note: read %s: %w", file, err)
	}
	// Decode into a copy so a half-parsed corrupt file cannot leak in.
	st := DefaultState()
	if err := json.Unmarshal(data, &st); err != nil {
		return s, fmt.Errorf("note: parse %s: %w", file, err)
	}
	s.state = st
	return s, nil
}

func (s *Store) Get() State {
	s.mu.Lock()
	defer s.mu.Unlock()
	return clone(s.state)
}

// Update applies fn and persists the result. The in-memory state is updated
// even when persisting fails; the error only reports the failed write.
func (s *Store) Update(fn func(*State)) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	st := clone(s.state)
	fn(&st)
	s.state = st
	return s.saveLocked()
}

func clone(st State) State {
	if st.Frame != nil {
		f := *st.Frame
		st.Frame = &f
	}
	return st
}

func (s *Store) saveLocked() error {
	if s.file == "" {
		return nil
	}
	data, err := json.Marshal(s.state)
	if err != nil {
		return fmt.Errorf("note: encode state: %w", err)
	}
	if err := os.MkdirAll(filepath.Dir(s.file), 0o700); err != nil {
		return fmt.Errorf("note: create %s: %w", filepath.Dir(s.file), err)
	}
	tmp := s.file + ".tmp"
	if err := os.WriteFile(tmp, data, 0o600); err != nil {
		return fmt.Errorf("note: write %s: %w", tmp, err)
	}
	if err := os.Rename(tmp, s.file); err != nil {
		return fmt.Errorf("note: replace %s: %w", s.file, err)
	}
	return nil
}
