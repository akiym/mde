// Package services holds the Go services bound to the frontend.
//
// Nothing here imports pkg/application so the package can be tested on a
// machine without the GUI toolkits.
package services

import (
	"errors"
	"os"

	"github.com/akiym/mde/internal/scope"
)

type DirEntry struct {
	Name        string `json:"name"`
	IsDirectory bool   `json:"isDirectory"`
}

type FileInfo struct {
	MtimeMs int64 `json:"mtimeMs"`
}

// FileService is the webview's filesystem API. Every path is checked against
// the scope before touching the disk. The scope is widened only by
// DialogService (paths the user picked), by drops the user confirmed and by
// files and folders opened from the OS.
type FileService struct {
	scope *scope.Scope
}

func NewFileService(s *scope.Scope) *FileService {
	return &FileService{scope: s}
}

// checked resolves path and verifies it is inside the scope. Callers must
// use the returned path for the actual filesystem call so that what was
// checked is what gets accessed.
func (f *FileService) checked(path string) (string, error) {
	return f.scope.Checked(path)
}

var errNotRegular = errors.New("not a regular file")

// requireRegular refuses FIFOs, devices and the like before they are opened:
// opening a FIFO waits for its other end, which would hang the call for good.
// A path that does not exist yet passes when missingOK (a file to be created).
func requireRegular(path string, missingOK bool) error {
	info, err := os.Stat(path)
	if err != nil {
		if missingOK && errors.Is(err, os.ErrNotExist) {
			return nil
		}
		return err
	}
	if !info.Mode().IsRegular() {
		return errNotRegular
	}
	return nil
}

// ForgetAllowedDirectories revokes every grant (used by "Clear App Data").
// Widening the scope is deliberately not exposed to the frontend; that only
// happens through DialogService, confirmed drops and files opened from the
// OS, where Go knows which path the user picked.
func (f *FileService) ForgetAllowedDirectories() error {
	return f.scope.Clear()
}

func (f *FileService) ReadTextFile(path string) (string, error) {
	resolved, err := f.checked(path)
	if err != nil {
		return "", err
	}
	if err := requireRegular(resolved, false); err != nil {
		return "", err
	}
	data, err := os.ReadFile(resolved)
	if err != nil {
		return "", err
	}
	return string(data), nil
}

func (f *FileService) WriteTextFile(path string, content string) error {
	resolved, err := f.checked(path)
	if err != nil {
		return err
	}
	if err := requireRegular(resolved, true); err != nil {
		return err
	}
	return os.WriteFile(resolved, []byte(content), 0o644)
}

func (f *FileService) ReadDir(path string) ([]DirEntry, error) {
	resolved, err := f.checked(path)
	if err != nil {
		return nil, err
	}
	entries, err := os.ReadDir(resolved)
	if err != nil {
		return nil, err
	}
	result := make([]DirEntry, 0, len(entries))
	for _, e := range entries {
		result = append(result, DirEntry{Name: e.Name(), IsDirectory: e.IsDir()})
	}
	return result, nil
}

func (f *FileService) Stat(path string) (FileInfo, error) {
	resolved, err := f.checked(path)
	if err != nil {
		return FileInfo{}, err
	}
	info, err := os.Stat(resolved)
	if err != nil {
		return FileInfo{}, err
	}
	return FileInfo{MtimeMs: info.ModTime().UnixMilli()}, nil
}
