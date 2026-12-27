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
	files, dirs := NewOpenQueue(), NewOpenQueue()

	if !acceptOpened(s, files, dirs, file) {
		t.Fatal("file was refused")
	}

	if err := s.Check(file); err != nil {
		t.Fatalf("file not allowed: %v", err)
	}
	if err := s.Check(filepath.Join(dir, "other.md")); !errors.Is(err, scope.ErrNotAllowed) {
		t.Fatalf("sibling allowed: %v", err)
	}
	if got := files.Take(); !reflect.DeepEqual(got, []string{file}) {
		t.Fatalf("files: %v", got)
	}
	if got := dirs.Take(); len(got) != 0 {
		t.Fatalf("dirs: %v", got)
	}
}

func TestAcceptOpenedQueuesTheDirectoryAndGrantsWhatIsUnderIt(t *testing.T) {
	parent := t.TempDir()
	dir := filepath.Join(parent, "notes")
	if err := os.Mkdir(dir, 0o700); err != nil {
		t.Fatal(err)
	}
	s := scope.New()
	files, dirs := NewOpenQueue(), NewOpenQueue()

	if !acceptOpened(s, files, dirs, dir) {
		t.Fatal("directory was refused")
	}

	if err := s.Check(filepath.Join(dir, "sub", "one.md")); err != nil {
		t.Fatalf("descendant not allowed: %v", err)
	}
	if err := s.Check(filepath.Join(parent, "other.md")); !errors.Is(err, scope.ErrNotAllowed) {
		t.Fatalf("sibling of the directory allowed: %v", err)
	}
	if got := dirs.Take(); !reflect.DeepEqual(got, []string{dir}) {
		t.Fatalf("dirs: %v", got)
	}
	if got := files.Take(); len(got) != 0 {
		t.Fatalf("files: %v", got)
	}
}

func TestAcceptOpenedRefusesWhatCannotBeGranted(t *testing.T) {
	dir := t.TempDir()
	s := scope.New()
	files, dirs := NewOpenQueue(), NewOpenQueue()

	// The filesystem root is a directory the scope never grants.
	root := filepath.VolumeName(dir) + string(filepath.Separator)
	for _, path := range []string{root, filepath.Join(dir, "missing.md"), ""} {
		if acceptOpened(s, files, dirs, path) {
			t.Fatalf("%q was accepted", path)
		}
	}

	if err := s.Check(filepath.Join(dir, "other.md")); !errors.Is(err, scope.ErrNotAllowed) {
		t.Fatalf("scope was widened: %v", err)
	}
	if got := append(files.Take(), dirs.Take()...); len(got) != 0 {
		t.Fatalf("queues: %v", got)
	}
}
