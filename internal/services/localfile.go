package services

import (
	"errors"
	"io"
	"mime"
	"net/http"
	"os"
	"path/filepath"
	"strings"

	"github.com/akiym/mde/internal/scope"
)

// LocalFileService serves images from the user's disk to the webview. It is
// mounted on the asset server (Route "/local-file").
//
// It is same-origin with the app, so it must never hand the webview a
// document that could run: only image/* is served, with nosniff and a
// sandbox CSP so that even an SVG opened as a top-level document is inert.
type LocalFileService struct {
	scope *scope.Scope
}

var errNotImage = errors.New("not an image")

func NewLocalFileService(s *scope.Scope) *LocalFileService {
	return &LocalFileService{scope: s}
}

func (l *LocalFileService) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet && r.Method != http.MethodHead {
		http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
		return
	}
	path := r.URL.Query().Get("path")
	if path == "" {
		http.Error(w, "missing path", http.StatusBadRequest)
		return
	}
	// A document opened on its own is granted as one file; its images sit
	// beside it.
	resolved, err := l.scope.CheckedAsset(path)
	if err != nil {
		http.Error(w, "forbidden", http.StatusForbidden)
		return
	}
	if err := requireRegular(resolved, false); err != nil {
		http.NotFound(w, r)
		return
	}
	f, err := os.Open(resolved)
	if err != nil {
		http.NotFound(w, r)
		return
	}
	defer func() { _ = f.Close() }()
	info, err := f.Stat()
	if err != nil || !info.Mode().IsRegular() {
		http.NotFound(w, r)
		return
	}
	contentType, err := imageContentType(resolved, f)
	if err != nil {
		http.NotFound(w, r)
		return
	}
	w.Header().Set("Content-Type", contentType)
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.Header().Set("Content-Security-Policy", "sandbox")
	http.ServeContent(w, r, "", info.ModTime(), f)
}

// imageContentType returns the image MIME type of f, by extension first and
// by sniffing the first bytes when the extension is unknown. Anything that is
// not an image is an error.
func imageContentType(path string, f io.ReadSeeker) (string, error) {
	contentType := mime.TypeByExtension(filepath.Ext(path))
	if contentType == "" {
		var head [512]byte
		n, _ := io.ReadFull(f, head[:])
		if _, err := f.Seek(0, io.SeekStart); err != nil {
			return "", err
		}
		contentType = http.DetectContentType(head[:n])
	}
	if !strings.HasPrefix(contentType, "image/") {
		return "", errNotImage
	}
	return contentType, nil
}
