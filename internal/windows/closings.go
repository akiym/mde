package windows

import "sync"

type OpenWindow struct {
	ID   uint
	Name string
}

// Closings decides whether an approved close leaves no editor window. A window
// stays in the window list until Wails has torn it down, so two windows closing
// at nearly the same time would each see the other and neither would quit; the
// windows already closing are therefore counted as gone.
type Closings struct {
	mu  sync.Mutex
	ids map[uint]bool
}

func NewClosings() *Closings {
	return &Closings{ids: map[uint]bool{}}
}

// Close records id as closing and reports whether no editor window remains
// once every closing window is gone. open is the current window list.
func (c *Closings) Close(id uint, open []OpenWindow) bool {
	c.mu.Lock()
	defer c.mu.Unlock()
	c.ids[id] = true
	listed := make(map[uint]bool, len(open))
	remains := false
	for _, w := range open {
		listed[w.ID] = true
		if !c.ids[w.ID] && !IsReservedName(w.Name) {
			remains = true
		}
	}
	for closing := range c.ids {
		if !listed[closing] {
			delete(c.ids, closing)
		}
	}
	return !remains
}
