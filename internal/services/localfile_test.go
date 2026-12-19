package services

import (
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"testing"

	"github.com/akiym/mde/internal/scope"
)

func serveLocal(t *testing.T, svc *LocalFileService, method, path string) *httptest.ResponseRecorder {
	t.Helper()
	req := httptest.NewRequest(method, "/local-file?path="+url.QueryEscape(path), nil)
	rec := httptest.NewRecorder()
	svc.ServeHTTP(rec, req)
	return rec
}

func TestLocalFileServesAnAllowedFile(t *testing.T) {
	dir := t.TempDir()
	s := scope.New()
	if err := s.Allow(dir); err != nil {
		t.Fatal(err)
	}
	path := filepath.Join(dir, "a.png")
	if err := os.WriteFile(path, []byte("PNGDATA"), 0o644); err != nil {
		t.Fatal(err)
	}

	rec := serveLocal(t, NewLocalFileService(s), http.MethodGet, path)

	if rec.Code != http.StatusOK || rec.Body.String() != "PNGDATA" {
		t.Fatalf("got %d %q", rec.Code, rec.Body.String())
	}
}

func TestLocalFileRefusesPathsOutsideTheScope(t *testing.T) {
	dir := t.TempDir()
	s := scope.New()
	if err := s.Allow(dir); err != nil {
		t.Fatal(err)
	}
	outside := filepath.Join(t.TempDir(), "secret.txt")
	if err := os.WriteFile(outside, []byte("x"), 0o644); err != nil {
		t.Fatal(err)
	}

	rec := serveLocal(t, NewLocalFileService(s), http.MethodGet, outside)

	if rec.Code != http.StatusForbidden {
		t.Fatalf("got %d", rec.Code)
	}
}

func TestLocalFileReturns404ForMissingFilesAndDirectories(t *testing.T) {
	dir := t.TempDir()
	s := scope.New()
	if err := s.Allow(dir); err != nil {
		t.Fatal(err)
	}
	svc := NewLocalFileService(s)

	if rec := serveLocal(t, svc, http.MethodGet, filepath.Join(dir, "missing.png")); rec.Code != http.StatusNotFound {
		t.Fatalf("missing: got %d", rec.Code)
	}
	if rec := serveLocal(t, svc, http.MethodGet, dir); rec.Code != http.StatusNotFound {
		t.Fatalf("directory: got %d", rec.Code)
	}
}

func TestLocalFileRejectsNonGetAndEmptyPath(t *testing.T) {
	svc := NewLocalFileService(scope.New())
	if rec := serveLocal(t, svc, http.MethodPost, "/x"); rec.Code != http.StatusMethodNotAllowed {
		t.Fatalf("post: got %d", rec.Code)
	}
	if rec := serveLocal(t, svc, http.MethodGet, ""); rec.Code != http.StatusBadRequest {
		t.Fatalf("empty: got %d", rec.Code)
	}
}

func TestLocalFileDoesNotFollowASymlinkThenDotDotOutOfTheScope(t *testing.T) {
	if runtime.GOOS == "windows" {
		t.Skip("symlink creation needs privileges on windows")
	}
	allowed := t.TempDir()
	outside := t.TempDir()
	secret := filepath.Join(outside, "secret.txt")
	if err := os.WriteFile(secret, []byte("SECRET"), 0o644); err != nil {
		t.Fatal(err)
	}
	// allowed/link -> outside/sub ; request allowed/link/../secret.txt
	sub := filepath.Join(outside, "sub")
	if err := os.Mkdir(sub, 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.Symlink(sub, filepath.Join(allowed, "link")); err != nil {
		t.Fatal(err)
	}
	s := scope.New()
	if err := s.Allow(allowed); err != nil {
		t.Fatal(err)
	}

	rec := serveLocal(t, NewLocalFileService(s), http.MethodGet, allowed+"/link/../secret.txt")

	if rec.Code == http.StatusOK || rec.Body.String() == "SECRET" {
		t.Fatalf("served a file outside the scope: %d %q", rec.Code, rec.Body.String())
	}
}

func TestLocalFileRefusesNonImageFiles(t *testing.T) {
	dir := t.TempDir()
	s := scope.New()
	if err := s.Allow(dir); err != nil {
		t.Fatal(err)
	}
	svc := NewLocalFileService(s)
	for name, body := range map[string]string{
		"page.html": "<script>alert(1)</script>",
		"notes.md":  "# hi",
		"noext":     "<!DOCTYPE html><html></html>",
	} {
		path := filepath.Join(dir, name)
		if err := os.WriteFile(path, []byte(body), 0o644); err != nil {
			t.Fatal(err)
		}
		if rec := serveLocal(t, svc, http.MethodGet, path); rec.Code != http.StatusNotFound {
			t.Fatalf("%s: got %d", name, rec.Code)
		}
	}
}

func TestLocalFileSniffsImagesWithoutAnExtension(t *testing.T) {
	dir := t.TempDir()
	s := scope.New()
	if err := s.Allow(dir); err != nil {
		t.Fatal(err)
	}
	path := filepath.Join(dir, "pasted")
	if err := os.WriteFile(path, []byte("\x89PNG\r\n\x1a\nrest"), 0o644); err != nil {
		t.Fatal(err)
	}

	rec := serveLocal(t, NewLocalFileService(s), http.MethodGet, path)

	if rec.Code != http.StatusOK || rec.Header().Get("Content-Type") != "image/png" {
		t.Fatalf("got %d %q", rec.Code, rec.Header().Get("Content-Type"))
	}
}

func TestLocalFileSetsHardeningHeadersOnImages(t *testing.T) {
	dir := t.TempDir()
	s := scope.New()
	if err := s.Allow(dir); err != nil {
		t.Fatal(err)
	}
	path := filepath.Join(dir, "d.svg")
	if err := os.WriteFile(path, []byte(`<svg xmlns="http://www.w3.org/2000/svg"><script>1</script></svg>`), 0o644); err != nil {
		t.Fatal(err)
	}

	rec := serveLocal(t, NewLocalFileService(s), http.MethodGet, path)

	if rec.Code != http.StatusOK {
		t.Fatalf("got %d", rec.Code)
	}
	if got := rec.Header().Get("Content-Type"); !strings.HasPrefix(got, "image/svg+xml") {
		t.Fatalf("content type %q", got)
	}
	if rec.Header().Get("X-Content-Type-Options") != "nosniff" {
		t.Fatalf("nosniff missing: %v", rec.Header())
	}
	if rec.Header().Get("Content-Security-Policy") != "sandbox" {
		t.Fatalf("csp missing: %v", rec.Header())
	}
}

func TestLocalFileServesAnImageBesideAGrantedFile(t *testing.T) {
	dir := t.TempDir()
	s := scope.New()
	if err := s.AllowFile(filepath.Join(dir, "a.md")); err != nil {
		t.Fatal(err)
	}
	path := filepath.Join(dir, "img", "a.png")
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(path, []byte("PNGDATA"), 0o644); err != nil {
		t.Fatal(err)
	}

	rec := serveLocal(t, NewLocalFileService(s), http.MethodGet, path)

	if rec.Code != http.StatusOK || rec.Body.String() != "PNGDATA" {
		t.Fatalf("got %d %q", rec.Code, rec.Body.String())
	}
}
