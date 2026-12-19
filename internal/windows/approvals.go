// Package windows creates application windows and implements the
// "ask the frontend before closing" handshake.
package windows

import "sync"

// Approvals records which windows the frontend has agreed to close. Wails has
// no Destroy(); every Close() dispatches WindowClosing, so the hook needs a
// way to tell a user-initiated close from one the frontend already confirmed.
type Approvals struct {
	mu       sync.Mutex
	approved map[uint]bool
}

func NewApprovals() *Approvals {
	return &Approvals{approved: map[uint]bool{}}
}

func (a *Approvals) Approve(id uint) {
	a.mu.Lock()
	defer a.mu.Unlock()
	a.approved[id] = true
}

// Take reports whether id was approved and clears the flag.
func (a *Approvals) Take(id uint) bool {
	a.mu.Lock()
	defer a.mu.Unlock()
	ok := a.approved[id]
	delete(a.approved, id)
	return ok
}
