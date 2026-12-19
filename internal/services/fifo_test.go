//go:build unix

package services

import (
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"syscall"
	"testing"
	"time"

	"github.com/akiym/mde/internal/scope"
)

// Opening a FIFO blocks until the other end is opened, which nobody does.
func fifoIn(t *testing.T, name string) (*scope.Scope, string) {
	t.Helper()
	dir := t.TempDir()
	path := filepath.Join(dir, name)
	if err := syscall.Mkfifo(path, 0o600); err != nil {
		t.Skipf("mkfifo: %v", err)
	}
	s := scope.New()
	if err := s.Allow(dir); err != nil {
		t.Fatal(err)
	}
	return s, path
}

func returns(t *testing.T, call func()) {
	t.Helper()
	done := make(chan struct{})
	go func() {
		call()
		close(done)
	}()
	select {
	case <-done:
	case <-time.After(2 * time.Second):
		t.Fatal("blocked on the FIFO")
	}
}

func TestLocalFileRefusesAFIFOWithoutOpeningIt(t *testing.T) {
	s, path := fifoIn(t, "a.png")
	var rec *httptest.ResponseRecorder

	returns(t, func() { rec = serveLocal(t, NewLocalFileService(s), http.MethodGet, path) })

	if rec.Code != http.StatusNotFound {
		t.Fatalf("got %d", rec.Code)
	}
}

func TestReadTextFileRefusesAFIFOWithoutOpeningIt(t *testing.T) {
	s, path := fifoIn(t, "a.md")
	var err error

	returns(t, func() { _, err = NewFileService(s).ReadTextFile(path) })

	if err == nil {
		t.Fatal("expected an error")
	}
}

func TestWriteTextFileRefusesAFIFOWithoutOpeningIt(t *testing.T) {
	s, path := fifoIn(t, "a.md")
	var err error

	returns(t, func() { err = NewFileService(s).WriteTextFile(path, "x") })

	if err == nil {
		t.Fatal("expected an error")
	}
}
