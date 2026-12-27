package windows

import (
	"errors"
	"os"
	"path/filepath"
	"sync"

	"github.com/akiym/mde/internal/scope"
)

// OpenQueue holds paths the OS asked the app to open until a window takes
// them. A queue, not an event payload, because the request that launches the
// app arrives before any window can listen.
type OpenQueue struct {
	mu    sync.Mutex
	paths []string
}

func NewOpenQueue() *OpenQueue {
	return &OpenQueue{}
}

func (q *OpenQueue) Push(path string) {
	q.mu.Lock()
	defer q.mu.Unlock()
	q.paths = append(q.paths, path)
}

// Take empties the queue, so that only one window opens each path.
func (q *OpenQueue) Take() []string {
	q.mu.Lock()
	defer q.mu.Unlock()
	paths := q.paths
	q.paths = nil
	if paths == nil {
		return []string{}
	}
	return paths
}

// acceptOpened queues a file or a directory the OS asked the app to open and
// grants access to it: the one file, or everything under the directory. The
// path comes from the OS open request, not from the webview, so this is the
// user picking it just like a dialog is. Anything else is refused without
// widening the scope.
func acceptOpened(s *scope.Scope, files, dirs *OpenQueue, path string) bool {
	info, err := os.Stat(path)
	if err != nil {
		return false
	}
	switch {
	case info.Mode().IsRegular():
		// Persistence errors must not stop the open itself.
		_ = s.AllowFile(path)
		files.Push(path)
	case info.IsDir():
		// A directory the scope refuses (a filesystem root) would only show
		// an empty sidebar.
		if errors.Is(s.Allow(path), scope.ErrRoot) {
			return false
		}
		// The sidebar names the root after the last path element.
		dirs.Push(filepath.Clean(path))
	default:
		return false
	}
	return true
}
