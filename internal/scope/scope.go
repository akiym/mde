// Package scope keeps the list of files and directories the webview may read
// and write.
//
// The webview can pass any path to the file services, so each call is checked
// against this list. The webview cannot add to it: only the Go side does, for
// paths the user chose (file dialogs, confirmed drops, files opened from the
// OS). Picking a file grants that file alone; only picking a folder grants
// everything below it, so opening ~/todo.md does not hand over the home
// directory.
package scope

import (
	"encoding/json/v2"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"runtime"
	"slices"
	"strings"
	"sync"
)

var (
	ErrRoot       = errors.New("refusing to grant access to the filesystem root")
	ErrEmptyPath  = errors.New("refusing to grant access to an empty path")
	ErrNotAllowed = errors.New("path is outside the allowed directories")
)

// Resolve canonicalises path so that symlinked directories compare equal to
// their targets. For paths that do not exist yet (e.g. a file about to be
// saved) the deepest existing ancestor is canonicalised and the remaining
// segments are re-joined, so a new file inside a symlinked directory still
// resolves under the directory's real location. A dangling symlink resolves
// to where it points.
func Resolve(path string) string {
	return resolve(path, 0)
}

// Same bound the kernel puts on a chain of links (ELOOP).
const maxDanglingLinks = 40

func resolve(path string, depth int) string {
	abs, err := filepath.Abs(path)
	if err != nil {
		abs = filepath.Clean(path)
	}
	cur, rest := abs, ""
	for {
		if resolved, err := filepath.EvalSymlinks(cur); err == nil {
			if rest == "" {
				return resolved
			}
			return filepath.Join(resolved, rest)
		}
		// A link whose target does not exist yet fails EvalSymlinks just like a
		// missing file does, but a write still follows it. Follow it here too,
		// or a dangling link inside an allowed directory creates files outside.
		if target, err := os.Readlink(cur); err == nil && depth < maxDanglingLinks {
			if !filepath.IsAbs(target) {
				// The kernel resolves a relative target against the link's real
				// directory, which exists because the link does.
				target = filepath.Join(resolve(filepath.Dir(cur), depth+1), target)
			}
			return resolve(filepath.Join(target, rest), depth+1)
		}
		parent := filepath.Dir(cur)
		if parent == cur {
			return abs
		}
		rest = filepath.Join(filepath.Base(cur), rest)
		cur = parent
	}
}

// Variables so that the tests can exercise the Windows rules on any OS.
var (
	resolvePath = Resolve
	// On Windows merely looking at \\host\share\x connects to host and offers
	// it the user's credentials, and Resolve has to look.
	sharesAreRemote = runtime.GOOS == "windows"
)

// networkShare returns the \\host\share prefix of a UNC path, lower-cased,
// or "" for any other path. Device paths (\\?\, \\.\) come out as a share
// that no grant has, which is what refuses them.
func networkShare(path string) string {
	p := strings.ReplaceAll(path, "/", `\`)
	if !strings.HasPrefix(p, `\\`) {
		return ""
	}
	parts := strings.SplitN(p[2:], `\`, 3)
	if len(parts) > 2 {
		parts = parts[:2]
	}
	return strings.ToLower(`\\` + strings.Join(parts, `\`))
}

// IsRemote reports whether touching path could reach out to another machine.
func IsRemote(path string) bool {
	return sharesAreRemote && networkShare(path) != ""
}

type Scope struct {
	mu sync.RWMutex
	// dirs are granted recursively, files one path each.
	dirs  []string
	files []string
	// file is where the list is persisted; empty for an in-memory scope.
	file string
}

type persisted struct {
	Directories []string `json:"directories"`
	Files       []string `json:"files"`
}

// New returns an in-memory scope that forgets everything on exit.
func New() *Scope {
	return &Scope{}
}

// Load returns a scope whose grants are persisted to file, so that what the
// user picked in an earlier session stays readable (the frontend restores the
// last file and the sidebar folder from localStorage on startup and must not
// be able to grant itself access). A missing file yields an empty scope. A
// corrupt file also yields an empty, usable scope together with the error so
// the caller can log it.
func Load(file string) (*Scope, error) {
	s := &Scope{file: file}
	data, err := os.ReadFile(file)
	if errors.Is(err, os.ErrNotExist) {
		return s, nil
	}
	if err != nil {
		return s, fmt.Errorf("scope: read %s: %w", file, err)
	}
	var saved persisted
	if strings.HasPrefix(strings.TrimSpace(string(data)), "[") {
		// Written before files were granted one by one: a bare list of
		// directories. They stay granted until "Clear App Data".
		err = json.Unmarshal(data, &saved.Directories)
	} else {
		err = json.Unmarshal(data, &saved)
	}
	if err != nil {
		return s, fmt.Errorf("scope: parse %s: %w", file, err)
	}
	for _, d := range saved.Directories {
		if grantable(d) {
			s.dirs = append(s.dirs, d)
		}
	}
	for _, f := range saved.Files {
		if f != "" {
			s.files = append(s.files, f)
		}
	}
	return s, nil
}

// grantable reports whether dir is something Allow would accept: a
// non-empty path that is not a filesystem root.
func grantable(dir string) bool {
	return dir != "" && filepath.Dir(dir) != dir
}

// Allow grants recursive access to dir. The grant takes effect in memory
// even when persisting it fails; the error only reports the failed write.
func (s *Scope) Allow(dir string) error {
	if dir == "" {
		return ErrEmptyPath
	}
	target := Resolve(dir)
	if !grantable(target) {
		return ErrRoot
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	if slices.Contains(s.dirs, target) {
		return nil
	}
	s.dirs = append(s.dirs, target)
	return s.saveLocked()
}

// AllowFile grants access to the one file at path, which need not exist yet.
// Like Allow, the grant holds in memory even when persisting it fails.
func (s *Scope) AllowFile(path string) error {
	if path == "" {
		return ErrEmptyPath
	}
	target := Resolve(path)
	s.mu.Lock()
	defer s.mu.Unlock()
	if slices.Contains(s.files, target) {
		return nil
	}
	s.files = append(s.files, target)
	return s.saveLocked()
}

// Clear forgets every grant and removes the persisted list.
func (s *Scope) Clear() error {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.dirs = nil
	s.files = nil
	if s.file == "" {
		return nil
	}
	if err := os.Remove(s.file); err != nil && !errors.Is(err, os.ErrNotExist) {
		return fmt.Errorf("scope: remove %s: %w", s.file, err)
	}
	return nil
}

func (s *Scope) saveLocked() error {
	if s.file == "" {
		return nil
	}
	data, err := json.Marshal(persisted{Directories: s.dirs, Files: s.files})
	if err != nil {
		return fmt.Errorf("scope: encode grants: %w", err)
	}
	if err := os.MkdirAll(filepath.Dir(s.file), 0o700); err != nil {
		return fmt.Errorf("scope: create %s: %w", filepath.Dir(s.file), err)
	}
	tmp := s.file + ".tmp"
	if err := os.WriteFile(tmp, data, 0o600); err != nil {
		return fmt.Errorf("scope: write %s: %w", tmp, err)
	}
	if err := os.Rename(tmp, s.file); err != nil {
		return fmt.Errorf("scope: replace %s: %w", s.file, err)
	}
	return nil
}

func within(dir, target string) bool {
	rel, err := filepath.Rel(dir, target)
	if err != nil {
		return false
	}
	return rel == "." || (rel != ".." && !strings.HasPrefix(rel, ".."+string(filepath.Separator)))
}

// Checked resolves path (cleaning ".." and following symlinks) and verifies
// it is a granted file or inside a granted directory. Callers must use the
// returned path for the actual filesystem call so that what was checked is
// what gets accessed.
func (s *Scope) Checked(path string) (string, error) {
	return s.checked(path, false)
}

// CheckedAsset is Checked for what a document refers to rather than the
// document itself: it also accepts paths below the directory of a granted
// file, where its images live. Only for read-only, content-restricted access.
func (s *Scope) CheckedAsset(path string) (string, error) {
	return s.checked(path, true)
}

func (s *Scope) checked(path string, beside bool) (string, error) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	if !s.reachableLocked(path) {
		return "", fmt.Errorf("%w: %s", ErrNotAllowed, path)
	}
	target := resolvePath(path)
	for _, dir := range s.dirs {
		if within(dir, target) {
			return target, nil
		}
	}
	for _, file := range s.files {
		if file == target {
			return target, nil
		}
		if dir := filepath.Dir(file); beside && grantable(dir) && within(dir, target) {
			return target, nil
		}
	}
	return "", fmt.Errorf("%w: %s", ErrNotAllowed, path)
}

// reachableLocked reports whether path may be resolved at all: a path on a
// network share only when something on that share was granted.
func (s *Scope) reachableLocked(path string) bool {
	if !sharesAreRemote {
		return true
	}
	share := networkShare(path)
	if share == "" {
		return true
	}
	for _, granted := range [][]string{s.dirs, s.files} {
		for _, g := range granted {
			if networkShare(g) == share {
				return true
			}
		}
	}
	return false
}

// Check reports whether path is a granted file or inside a granted directory.
func (s *Scope) Check(path string) error {
	_, err := s.Checked(path)
	return err
}
