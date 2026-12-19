package note

import (
	"os"
	"path/filepath"
	"testing"
)

func writeFile(t *testing.T, content string) string {
	t.Helper()
	file := filepath.Join(t.TempDir(), "note.json")
	if err := os.WriteFile(file, []byte(content), 0o600); err != nil {
		t.Fatal(err)
	}
	return file
}

func TestLoadMissingFileReturnsDefaults(t *testing.T) {
	s, err := Load(filepath.Join(t.TempDir(), "note.json"))
	if err != nil {
		t.Fatalf("Load: %v", err)
	}
	if got := s.Get(); got != DefaultState() {
		t.Fatalf("Get() = %+v, want defaults", got)
	}
}

func TestLoadCorruptFileReturnsDefaultsAndError(t *testing.T) {
	s, err := Load(writeFile(t, "{"))
	if err == nil {
		t.Fatal("Load: want error for corrupt file")
	}
	if got := s.Get(); got != DefaultState() {
		t.Fatalf("Get() = %+v, want defaults", got)
	}
}

func TestLoadKeepsDefaultsForMissingKeys(t *testing.T) {
	s, err := Load(writeFile(t, `{"visible":true}`))
	if err != nil {
		t.Fatalf("Load: %v", err)
	}
	got := s.Get()
	if got.Hotkey != "Ctrl+Shift+D" || !got.Visible {
		t.Fatalf("Get() = %+v", got)
	}
}

func TestLoadKeepsEmptyHotkey(t *testing.T) {
	s, err := Load(writeFile(t, `{"hotkey":""}`))
	if err != nil {
		t.Fatalf("Load: %v", err)
	}
	if got := s.Get().Hotkey; got != "" {
		t.Fatalf("Hotkey = %q, want empty", got)
	}
}

func TestUpdatePersists(t *testing.T) {
	file := filepath.Join(t.TempDir(), "sub", "note.json")
	s, _ := Load(file)
	err := s.Update(func(st *State) {
		st.Visible = true
		st.Frame = &Frame{10, 20, 300, 200}
	})
	if err != nil {
		t.Fatalf("Update: %v", err)
	}
	reloaded, err := Load(file)
	if err != nil {
		t.Fatalf("Load: %v", err)
	}
	got := reloaded.Get()
	if !got.Visible || got.Frame == nil || *got.Frame != (Frame{10, 20, 300, 200}) {
		t.Fatalf("reloaded = %+v", got)
	}
	if info, err := os.Stat(file); err != nil || info.Mode().Perm() != 0o600 {
		t.Fatalf("file mode = %v, err = %v", info, err)
	}
}

func TestUpdateUnwritablePathKeepsMemory(t *testing.T) {
	blocker := writeFile(t, "")
	s, _ := Load(filepath.Join(blocker, "note.json"))
	if err := s.Update(func(st *State) { st.Visible = true }); err == nil {
		t.Fatal("Update: want error")
	}
	if !s.Get().Visible {
		t.Fatal("in-memory state was not updated")
	}
}

func TestEmptyFileNameIsMemoryOnly(t *testing.T) {
	s, err := Load("")
	if err != nil {
		t.Fatalf("Load: %v", err)
	}
	if err := s.Update(func(st *State) { st.Visible = true }); err != nil {
		t.Fatalf("Update: %v", err)
	}
	if !s.Get().Visible {
		t.Fatal("state not updated")
	}
}

func TestGetReturnsIndependentFrame(t *testing.T) {
	s, _ := Load("")
	_ = s.Update(func(st *State) { st.Frame = &Frame{1, 2, 3, 4} })
	s.Get().Frame.X = 99
	if s.Get().Frame.X != 1 {
		t.Fatal("mutating Get() result leaked into the store")
	}
}
