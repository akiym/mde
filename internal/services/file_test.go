package services

import (
	"errors"
	"os"
	"path/filepath"
	"runtime"
	"testing"

	"github.com/akiym/mde/internal/scope"
)

func newAllowedFileService(t *testing.T) (*FileService, string) {
	t.Helper()
	dir := t.TempDir()
	s := scope.New()
	if err := s.Allow(dir); err != nil {
		t.Fatal(err)
	}
	return NewFileService(s), dir
}

func TestReadTextFileReturnsTheContent(t *testing.T) {
	f, dir := newAllowedFileService(t)
	path := filepath.Join(dir, "a.md")
	if err := os.WriteFile(path, []byte("# A"), 0o644); err != nil {
		t.Fatal(err)
	}

	got, err := f.ReadTextFile(path)
	if err != nil || got != "# A" {
		t.Fatalf("got %q, %v", got, err)
	}
}

func TestReadTextFileRefusesPathsOutsideTheScope(t *testing.T) {
	f, _ := newAllowedFileService(t)
	outside := filepath.Join(t.TempDir(), "b.md")
	if err := os.WriteFile(outside, []byte("x"), 0o644); err != nil {
		t.Fatal(err)
	}

	_, err := f.ReadTextFile(outside)
	if !errors.Is(err, scope.ErrNotAllowed) {
		t.Fatalf("got %v", err)
	}
}

func TestWriteTextFileThenReadRoundTrips(t *testing.T) {
	f, dir := newAllowedFileService(t)
	path := filepath.Join(dir, "new.md")

	if err := f.WriteTextFile(path, "body"); err != nil {
		t.Fatal(err)
	}
	got, _ := f.ReadTextFile(path)
	if got != "body" {
		t.Fatalf("got %q", got)
	}
}

func TestReadDirListsEntriesWithDirectoryFlags(t *testing.T) {
	f, dir := newAllowedFileService(t)
	if err := os.Mkdir(filepath.Join(dir, "sub"), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(dir, "a.md"), nil, 0o644); err != nil {
		t.Fatal(err)
	}

	entries, err := f.ReadDir(dir)
	if err != nil {
		t.Fatal(err)
	}
	want := map[string]bool{"sub": true, "a.md": false}
	if len(entries) != len(want) {
		t.Fatalf("got %d entries", len(entries))
	}
	for _, e := range entries {
		if isDir, ok := want[e.Name]; !ok || isDir != e.IsDirectory {
			t.Fatalf("unexpected entry %+v", e)
		}
	}
}

func TestStatReturnsTheModificationTimeInMilliseconds(t *testing.T) {
	f, dir := newAllowedFileService(t)
	path := filepath.Join(dir, "a.md")
	if err := os.WriteFile(path, nil, 0o644); err != nil {
		t.Fatal(err)
	}
	info, _ := os.Stat(path)

	got, err := f.Stat(path)
	if err != nil {
		t.Fatal(err)
	}
	if got.MtimeMs != info.ModTime().UnixMilli() {
		t.Fatalf("got %d want %d", got.MtimeMs, info.ModTime().UnixMilli())
	}
}

func TestForgetAllowedDirectoriesRevokesAccess(t *testing.T) {
	f, dir := newAllowedFileService(t)
	path := filepath.Join(dir, "a.md")
	if err := os.WriteFile(path, []byte("# A"), 0o644); err != nil {
		t.Fatal(err)
	}

	if err := f.ForgetAllowedDirectories(); err != nil {
		t.Fatal(err)
	}

	if _, err := f.ReadTextFile(path); !errors.Is(err, scope.ErrNotAllowed) {
		t.Fatalf("got %v", err)
	}
}

func TestReadTextFileDoesNotFollowASymlinkThenDotDotOutOfTheScope(t *testing.T) {
	if runtime.GOOS == "windows" {
		t.Skip("symlink creation needs privileges on windows")
	}
	f, allowed := newAllowedFileService(t)
	outside := t.TempDir()
	if err := os.WriteFile(filepath.Join(outside, "secret.txt"), []byte("SECRET"), 0o644); err != nil {
		t.Fatal(err)
	}
	sub := filepath.Join(outside, "sub")
	if err := os.Mkdir(sub, 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.Symlink(sub, filepath.Join(allowed, "link")); err != nil {
		t.Fatal(err)
	}

	got, err := f.ReadTextFile(allowed + "/link/../secret.txt")

	if err == nil || got == "SECRET" {
		t.Fatalf("read a file outside the scope: %q, %v", got, err)
	}
}
