package windows

import (
	"errors"
	"os"
	"path/filepath"
	"reflect"
	"testing"

	"github.com/akiym/mde/internal/scope"
)

func TestOpenQueueTakeReturnsEachPathOnce(t *testing.T) {
	q := NewOpenQueue()
	q.Push("/a.md")
	q.Push("/b.md")

	if got := q.Take(); !reflect.DeepEqual(got, []string{"/a.md", "/b.md"}) {
		t.Fatalf("first take: %v", got)
	}
	// The binding serializes nil as null, which the frontend would not iterate.
	if got := q.Take(); got == nil || len(got) != 0 {
		t.Fatalf("second take: %#v", got)
	}
}

func TestAcceptOpenedQueuesTheFileAndGrantsOnlyThatFile(t *testing.T) {
	dir := t.TempDir()
	file := filepath.Join(dir, "one.md")
	if err := os.WriteFile(file, nil, 0o600); err != nil {
		t.Fatal(err)
	}
	s := scope.New()
	q := NewOpenQueue()

	if !acceptOpened(s, q, file) {
		t.Fatal("file was refused")
	}

	if err := s.Check(file); err != nil {
		t.Fatalf("file not allowed: %v", err)
	}
	if err := s.Check(filepath.Join(dir, "other.md")); !errors.Is(err, scope.ErrNotAllowed) {
		t.Fatalf("sibling allowed: %v", err)
	}
	if got := q.Take(); !reflect.DeepEqual(got, []string{file}) {
		t.Fatalf("queue: %v", got)
	}
}

func TestAcceptOpenedRefusesDirectoriesAndMissingFiles(t *testing.T) {
	dir := t.TempDir()
	sub := filepath.Join(dir, "sub")
	if err := os.Mkdir(sub, 0o700); err != nil {
		t.Fatal(err)
	}
	s := scope.New()
	q := NewOpenQueue()

	for _, path := range []string{sub, filepath.Join(dir, "missing.md"), ""} {
		if acceptOpened(s, q, path) {
			t.Fatalf("%q was accepted", path)
		}
	}

	if err := s.Check(filepath.Join(dir, "other.md")); !errors.Is(err, scope.ErrNotAllowed) {
		t.Fatalf("scope was widened: %v", err)
	}
	if got := q.Take(); len(got) != 0 {
		t.Fatalf("queue: %v", got)
	}
}
