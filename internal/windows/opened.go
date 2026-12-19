package windows

import (
	"os"
	"sync"

	"github.com/akiym/mde/internal/scope"
)

// OpenQueue holds files the OS asked the app to open until a window takes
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

// Take empties the queue, so that only one window opens each file.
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

// acceptOpened queues a file the OS asked the app to open and grants access
// to it. The path comes from the OS open request, not from the
// webview, so this is the user picking a file just like a dialog is.
// Anything but a regular file is refused without widening the scope.
func acceptOpened(s *scope.Scope, q *OpenQueue, path string) bool {
	info, err := os.Stat(path)
	if err != nil || !info.Mode().IsRegular() {
		return false
	}
	// Persistence errors must not stop the open itself.
	_ = s.AllowFile(path)
	q.Push(path)
	return true
}
