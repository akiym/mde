package windows

import (
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"reflect"
	"strings"
	"testing"

	"github.com/akiym/mde/internal/scope"
)

func droppedFile(t *testing.T, dir, name string) string {
	t.Helper()
	path := filepath.Join(dir, name)
	if err := os.WriteFile(path, nil, 0o600); err != nil {
		t.Fatal(err)
	}
	return path
}

func TestAcceptDroppedAsksBeforeGrantingFilesOutsideTheScope(t *testing.T) {
	one := droppedFile(t, t.TempDir(), "one.md")
	two := droppedFile(t, t.TempDir(), "two.md")
	s := scope.New()
	var asked []string

	got := acceptDropped(s, []string{one, two}, func(paths []string) bool {
		asked = paths
		return true
	})

	if !reflect.DeepEqual(asked, []string{one, two}) {
		t.Fatalf("asked about %v", asked)
	}
	if !reflect.DeepEqual(got, []string{one, two}) {
		t.Fatalf("got %v", got)
	}
	if err := s.Check(one); err != nil {
		t.Fatalf("confirmed file: %v", err)
	}
	if err := s.Check(filepath.Join(filepath.Dir(one), "other.md")); !errors.Is(err, scope.ErrNotAllowed) {
		t.Fatalf("sibling allowed: %v", err)
	}
}

// The paths of a drop reach Go through the webview, which could make them up.
func TestAcceptDroppedGrantsNothingWhenTheUserDeclines(t *testing.T) {
	file := droppedFile(t, t.TempDir(), "secret.md")
	s := scope.New()

	got := acceptDropped(s, []string{file}, func([]string) bool { return false })

	if len(got) != 0 {
		t.Fatalf("got %v", got)
	}
	if err := s.Check(file); !errors.Is(err, scope.ErrNotAllowed) {
		t.Fatalf("declined file allowed: %v", err)
	}
}

func TestAcceptDroppedDoesNotAskAboutFilesAlreadyInTheScope(t *testing.T) {
	dir := t.TempDir()
	file := droppedFile(t, dir, "one.md")
	s := scope.New()
	if err := s.Allow(dir); err != nil {
		t.Fatal(err)
	}

	got := acceptDropped(s, []string{file}, func([]string) bool {
		t.Fatal("asked")
		return false
	})

	if !reflect.DeepEqual(got, []string{file}) {
		t.Fatalf("got %v", got)
	}
}

func TestAcceptDroppedKeepsFilesInTheScopeWhenTheUserDeclinesTheRest(t *testing.T) {
	dir := t.TempDir()
	known := droppedFile(t, dir, "known.md")
	unknown := droppedFile(t, t.TempDir(), "unknown.md")
	s := scope.New()
	if err := s.Allow(dir); err != nil {
		t.Fatal(err)
	}

	got := acceptDropped(s, []string{unknown, known}, func([]string) bool { return false })

	if !reflect.DeepEqual(got, []string{known}) {
		t.Fatalf("got %v", got)
	}
}

func TestAcceptDroppedIgnoresAnythingButRegularFiles(t *testing.T) {
	dir := t.TempDir()
	s := scope.New()

	got := acceptDropped(s, []string{dir, filepath.Join(dir, "missing.md"), "", "/"}, func([]string) bool {
		t.Fatal("asked")
		return true
	})

	if len(got) != 0 {
		t.Fatalf("got %v", got)
	}
	if err := s.Check(filepath.Join(dir, "a.md")); !errors.Is(err, scope.ErrNotAllowed) {
		t.Fatalf("scope was widened: %v", err)
	}
}

func TestDropMessageListsEveryPathOfASmallDrop(t *testing.T) {
	got := dropMessage([]string{"/a/one.md", "/b/two.md"})
	for _, want := range []string{"/a/one.md", "/b/two.md"} {
		if !strings.Contains(got, want) {
			t.Fatalf("%q is missing from %q", want, got)
		}
	}
	if strings.Contains(got, "more") {
		t.Fatalf("nothing was left out: %q", got)
	}
}

func TestDropMessageCountsThePathsItLeavesOut(t *testing.T) {
	var paths []string
	for i := range 13 {
		paths = append(paths, fmt.Sprintf("/dir/%02d.md", i))
	}

	got := dropMessage(paths)

	if !strings.Contains(got, "/dir/09.md") || strings.Contains(got, "/dir/10.md") {
		t.Fatalf("wrong paths listed: %q", got)
	}
	if !strings.Contains(got, "and 3 more") {
		t.Fatalf("no count of the rest: %q", got)
	}
}
