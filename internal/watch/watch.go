// Package watch tells a subscriber when a file changes on disk, using the
// OS notification API (FSEvents on macOS, inotify on Linux,
// ReadDirectoryChangesW on Windows).
//
// Nothing here imports pkg/application so the package can be tested on a
// machine without the GUI toolkits.
package watch

import (
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"

	"github.com/rjeczalik/notify"
)

// Watcher keeps one watched file per key (a window name).
type Watcher struct {
	delay   time.Duration
	changed func(key string)

	mu   sync.Mutex
	subs map[string]*subscription
}

type subscription struct {
	events chan notify.EventInfo
	done   chan struct{}
}

// New returns a watcher that calls changed(key) after the file watched for
// key changes. A burst of events within delay becomes one call: a save is
// often several events (truncate and write, or write a temp file and rename),
// and reading in the middle of one would show a half-written file.
func New(delay time.Duration, changed func(key string)) *Watcher {
	return &Watcher{delay: delay, changed: changed, subs: make(map[string]*subscription)}
}

// Watch replaces what key watches with path. The events are only a hint that
// something happened to the file; the subscriber decides what really changed.
func (w *Watcher) Watch(key, path string) error {
	sub := &subscription{
		// The library drops events when the channel is full. One is enough to
		// trigger the call, so a small buffer loses nothing that matters.
		events: make(chan notify.EventInfo, 16),
		done:   make(chan struct{}),
	}
	// The directory, not the file: a save by rename replaces the file, and a
	// watch on the old one would go quiet.
	if err := notify.Watch(filepath.Dir(path), sub.events, notify.All); err != nil {
		return err
	}

	w.mu.Lock()
	old := w.subs[key]
	w.subs[key] = sub
	w.mu.Unlock()
	old.stop()

	go w.run(key, path, sub)
	return nil
}

func (w *Watcher) Unwatch(key string) {
	w.mu.Lock()
	old := w.subs[key]
	delete(w.subs, key)
	w.mu.Unlock()
	old.stop()
}

func (s *subscription) stop() {
	if s == nil {
		return
	}
	notify.Stop(s.events)
	close(s.done)
}

func (w *Watcher) run(key, path string, sub *subscription) {
	// The timer is not restarted by later events, so a file that keeps
	// changing still reports every delay instead of never.
	var pending <-chan time.Time
	for {
		select {
		case <-sub.done:
			return
		case event := <-sub.events:
			if pending == nil && sameFile(event.Path(), path) {
				pending = time.After(w.delay)
			}
		case <-pending:
			pending = nil
			w.changed(key)
		}
	}
}

// sameFile reports whether an event for eventPath is about path. The OS
// reports the name as stored on disk, which on a case-insensitive or
// normalizing filesystem can be spelled differently from the name the file
// was opened with.
func sameFile(eventPath, path string) bool {
	if strings.EqualFold(filepath.Base(eventPath), filepath.Base(path)) {
		return true
	}
	a, errA := os.Stat(eventPath)
	b, errB := os.Stat(path)
	return errA == nil && errB == nil && os.SameFile(a, b)
}
