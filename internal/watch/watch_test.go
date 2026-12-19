package watch

import (
	"os"
	"path/filepath"
	"testing"
	"time"
)

const delay = 20 * time.Millisecond

type recorder struct {
	calls chan string
}

func newRecorder() *recorder {
	return &recorder{calls: make(chan string, 100)}
}

func (r *recorder) changed(key string) {
	r.calls <- key
}

func (r *recorder) expect(t *testing.T, key string) {
	t.Helper()
	select {
	case got := <-r.calls:
		if got != key {
			t.Fatalf("changed(%q), want %q", got, key)
		}
	case <-time.After(2 * time.Second):
		t.Fatalf("no call for %q", key)
	}
}

func (r *recorder) expectNone(t *testing.T) {
	t.Helper()
	select {
	case got := <-r.calls:
		t.Fatalf("unexpected changed(%q)", got)
	case <-time.After(10 * delay):
	}
}

func write(t *testing.T, path, content string) {
	t.Helper()
	if err := os.WriteFile(path, []byte(content), 0o644); err != nil {
		t.Fatal(err)
	}
}

func setup(t *testing.T) (*Watcher, *recorder, string) {
	t.Helper()
	// The OS reports resolved paths, and the temp dir can be behind a symlink.
	dir, err := filepath.EvalSymlinks(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	file := filepath.Join(dir, "a.md")
	write(t, file, "one")
	// Written before any watch exists: events still queued in the kernel
	// when a watch is added would be delivered to it.
	write(t, filepath.Join(dir, "b.md"), "other")
	rec := newRecorder()
	w := New(delay, rec.changed)
	t.Cleanup(func() { w.Unwatch("main") })
	if err := w.Watch("main", file); err != nil {
		t.Fatal(err)
	}
	return w, rec, file
}

func TestWriteIsReported(t *testing.T) {
	_, rec, file := setup(t)

	write(t, file, "two")

	rec.expect(t, "main")
	rec.expectNone(t)
}

func TestSaveByRenameIsReported(t *testing.T) {
	_, rec, file := setup(t)

	for _, content := range []string{"two", "three"} {
		tmp := file + ".tmp"
		write(t, tmp, content)
		if err := os.Rename(tmp, file); err != nil {
			t.Fatal(err)
		}
		rec.expect(t, "main")
		rec.expectNone(t)
	}
}

func TestRemoveIsReported(t *testing.T) {
	_, rec, file := setup(t)

	if err := os.Remove(file); err != nil {
		t.Fatal(err)
	}

	rec.expect(t, "main")
}

func TestOtherFilesInTheDirectoryAreIgnored(t *testing.T) {
	_, rec, file := setup(t)

	write(t, filepath.Join(filepath.Dir(file), "b.md"), "changed")

	rec.expectNone(t)
}

func TestWatchReplacesTheFileOfTheKey(t *testing.T) {
	w, rec, file := setup(t)
	other := filepath.Join(filepath.Dir(file), "b.md")
	if err := w.Watch("main", other); err != nil {
		t.Fatal(err)
	}

	write(t, file, "two")
	rec.expectNone(t)

	write(t, other, "changed")
	rec.expect(t, "main")
}

func TestUnwatchStopsReports(t *testing.T) {
	w, rec, file := setup(t)
	w.Unwatch("main")

	write(t, file, "two")

	rec.expectNone(t)
}

func TestEachKeyIsReportedForItsOwnFile(t *testing.T) {
	w, rec, file := setup(t)
	other := filepath.Join(filepath.Dir(file), "b.md")
	if err := w.Watch("second", other); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { w.Unwatch("second") })

	write(t, other, "changed")

	rec.expect(t, "second")
	rec.expectNone(t)
}

func TestWatchFailsForMissingDirectory(t *testing.T) {
	w := New(delay, func(string) {})

	if err := w.Watch("main", filepath.Join(t.TempDir(), "missing", "a.md")); err == nil {
		t.Fatal("want an error")
	}
}
