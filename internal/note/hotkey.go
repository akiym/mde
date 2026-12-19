package note

import (
	"fmt"
	"log"
	"strings"
	"sync"
)

// Registrar is satisfied by Wails' *application.GlobalShortcutManager.
type Registrar interface {
	Register(accelerator string, callback func()) error
	Unregister(accelerator string) error
}

type HotkeyStatus struct {
	// Accelerator is the configured value; empty means disabled.
	Accelerator string `json:"accelerator"`
	// Error says why the configured value is not registered; empty when fine.
	Error string `json:"error"`
}

type Hotkey struct {
	reg   Registrar
	store *Store
	// goos picks the platform's reading of modifier names in the rule.
	goos    string
	onPress func()

	mu sync.Mutex
	// registered is what the OS currently holds for us, which differs from the
	// stored setting while registration at startup has failed.
	registered string
	err        string
}

func NewHotkey(reg Registrar, store *Store, goos string, onPress func()) *Hotkey {
	return &Hotkey{reg: reg, store: store, goos: goos, onPress: onPress}
}

// Start registers the stored hotkey. A failure is kept in Status rather than
// returned, so a taken shortcut does not stop the app from starting.
func (h *Hotkey) Start() {
	h.mu.Lock()
	defer h.mu.Unlock()
	acc := h.store.Get().Hotkey
	if acc == "" {
		return
	}
	// A value saved before the rule existed, or written by hand, is kept so
	// that the settings show it next to the reason; Set replaces it.
	if err := ValidateAccelerator(acc, h.goos); err != nil {
		h.err = err.Error()
		return
	}
	if err := h.reg.Register(acc, h.onPress); err != nil {
		h.err = fmt.Sprintf("register %s: %v", acc, err)
		return
	}
	h.registered = acc
}

// Set switches to accelerator. The new one is registered before the old one is
// released so a failure leaves the working hotkey in place.
func (h *Hotkey) Set(accelerator string) error {
	h.mu.Lock()
	defer h.mu.Unlock()
	if err := ValidateAccelerator(accelerator, h.goos); err != nil {
		return err
	}
	if strings.EqualFold(accelerator, h.registered) && strings.EqualFold(accelerator, h.store.Get().Hotkey) {
		return nil
	}
	if accelerator != "" {
		if err := h.reg.Register(accelerator, h.onPress); err != nil {
			return fmt.Errorf("register %s: %w", accelerator, err)
		}
	}
	if h.registered != "" {
		if err := h.reg.Unregister(h.registered); err != nil {
			log.Printf("note: unregister %s: %v", h.registered, err)
		}
	}
	h.registered = accelerator
	h.err = ""
	// The hotkey is live at this point, so a failed save must not fail the call.
	if err := h.store.Update(func(s *State) { s.Hotkey = accelerator }); err != nil {
		log.Printf("note: save hotkey: %v", err)
	}
	return nil
}

func (h *Hotkey) Status() HotkeyStatus {
	h.mu.Lock()
	defer h.mu.Unlock()
	return HotkeyStatus{Accelerator: h.store.Get().Hotkey, Error: h.err}
}
