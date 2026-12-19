package services

import (
	"errors"
	"os"
	"path/filepath"
	"testing"

	"github.com/akiym/mde/internal/scope"
)

type fakePrompter struct {
	result  string
	err     error
	gotOpen []FilterPattern
	gotSave []FilterPattern
	dirs    int
}

func (p *fakePrompter) OpenFile(filters []FilterPattern) (string, error) {
	p.gotOpen = filters
	return p.result, p.err
}

func (p *fakePrompter) OpenDirectory() (string, error) {
	p.dirs++
	return p.result, p.err
}

func (p *fakePrompter) SaveFile(filters []FilterPattern) (string, error) {
	p.gotSave = filters
	return p.result, p.err
}

func newDialogService(result string) (*DialogService, *scope.Scope, *fakePrompter) {
	s := scope.New()
	p := &fakePrompter{result: result}
	d := NewDialogService(s)
	d.Prompter = p
	return d, s, p
}

func TestOpenFileGrantsOnlyThePickedFile(t *testing.T) {
	dir := t.TempDir()
	picked := filepath.Join(dir, "a.md")
	if err := os.WriteFile(picked, []byte("x"), 0o644); err != nil {
		t.Fatal(err)
	}
	d, s, _ := newDialogService(picked)

	got, err := d.OpenFile(nil)
	if err != nil || got != picked {
		t.Fatalf("got %q, %v", got, err)
	}
	if err := s.Check(picked); err != nil {
		t.Fatalf("picked file not allowed: %v", err)
	}
	if err := s.Check(filepath.Join(dir, "other.md")); !errors.Is(err, scope.ErrNotAllowed) {
		t.Fatalf("sibling allowed: %v", err)
	}
}

func TestOpenFileReturnsEmptyOnCancelWithoutGrantingAnything(t *testing.T) {
	d, s, _ := newDialogService("")

	got, err := d.OpenFile(nil)
	if err != nil || got != "" {
		t.Fatalf("got %q, %v", got, err)
	}
	if err := s.Check(os.TempDir()); !errors.Is(err, scope.ErrNotAllowed) {
		t.Fatalf("something was allowed: %v", err)
	}
}

func TestOpenDirectoryGrantsTheDirectoryItself(t *testing.T) {
	dir := t.TempDir()
	d, s, p := newDialogService(dir)

	got, err := d.OpenDirectory()
	if err != nil || got != dir {
		t.Fatalf("got %q, %v", got, err)
	}
	if p.dirs != 1 {
		t.Fatalf("prompter called %d times", p.dirs)
	}
	if err := s.Check(filepath.Join(dir, "sub", "a.md")); err != nil {
		t.Fatalf("nested file: %v", err)
	}
}

func TestSaveFileGrantsOnlyTheNewFile(t *testing.T) {
	dir := t.TempDir()
	target := filepath.Join(dir, "new.md")
	d, s, _ := newDialogService(target)

	got, err := d.SaveFile([]FileFilter{{Name: "Markdown", Extensions: []string{"md"}}})
	if err != nil || got != target {
		t.Fatalf("got %q, %v", got, err)
	}
	if err := s.Check(target); err != nil {
		t.Fatalf("new file not allowed: %v", err)
	}
	if err := s.Check(filepath.Join(dir, "other.md")); !errors.Is(err, scope.ErrNotAllowed) {
		t.Fatalf("sibling allowed: %v", err)
	}
}

func TestFiltersBecomeSemicolonSeparatedGlobPatterns(t *testing.T) {
	d, _, p := newDialogService("")
	filters := []FileFilter{
		{Name: "Markdown", Extensions: []string{"md", "markdown"}},
		{Name: "JSON", Extensions: []string{"json"}},
	}

	_, _ = d.OpenFile(filters)
	_, _ = d.SaveFile(filters)

	want := []FilterPattern{
		{DisplayName: "Markdown", Pattern: "*.md;*.markdown"},
		{DisplayName: "JSON", Pattern: "*.json"},
	}
	for _, got := range [][]FilterPattern{p.gotOpen, p.gotSave} {
		if len(got) != len(want) {
			t.Fatalf("got %+v", got)
		}
		for i := range want {
			if got[i] != want[i] {
				t.Fatalf("got %+v want %+v", got[i], want[i])
			}
		}
	}
}

func TestDialogsFailBeforeThePrompterIsAttached(t *testing.T) {
	d := NewDialogService(scope.New())
	if _, err := d.OpenFile(nil); err == nil {
		t.Fatal("expected an error")
	}
	if _, err := d.OpenDirectory(); err == nil {
		t.Fatal("expected an error")
	}
	if _, err := d.SaveFile(nil); err == nil {
		t.Fatal("expected an error")
	}
}

func TestDialogsPropagatePrompterErrors(t *testing.T) {
	d, _, p := newDialogService("")
	p.err = errors.New("boom")
	if _, err := d.OpenFile(nil); err == nil {
		t.Fatal("expected an error")
	}
}
