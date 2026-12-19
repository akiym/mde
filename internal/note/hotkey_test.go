package note

import (
	"errors"
	"slices"
	"testing"
)

type fakeRegistrar struct {
	calls     []string
	failOn    map[string]bool
	callbacks map[string]func()
}

func newFake() *fakeRegistrar {
	return &fakeRegistrar{failOn: map[string]bool{}, callbacks: map[string]func(){}}
}

func (f *fakeRegistrar) Register(acc string, cb func()) error {
	f.calls = append(f.calls, "Register("+acc+")")
	if f.failOn[acc] {
		return errors.New("already taken")
	}
	f.callbacks[acc] = cb
	return nil
}

func (f *fakeRegistrar) Unregister(acc string) error {
	f.calls = append(f.calls, "Unregister("+acc+")")
	delete(f.callbacks, acc)
	return nil
}

func newHotkey(t *testing.T, reg *fakeRegistrar, stored string) (*Hotkey, *Store, *int) {
	t.Helper()
	return newHotkeyOn(t, reg, stored, "darwin")
}

func newHotkeyOn(t *testing.T, reg *fakeRegistrar, stored, goos string) (*Hotkey, *Store, *int) {
	t.Helper()
	store, _ := Load("")
	_ = store.Update(func(s *State) { s.Hotkey = stored })
	presses := 0
	return NewHotkey(reg, store, goos, func() { presses++ }), store, &presses
}

func assertCalls(t *testing.T, reg *fakeRegistrar, want ...string) {
	t.Helper()
	if !slices.Equal(reg.calls, want) {
		t.Fatalf("calls = %v, want %v", reg.calls, want)
	}
}

func TestStartRegistersStoredHotkey(t *testing.T) {
	reg := newFake()
	h, _, _ := newHotkey(t, reg, DefaultHotkey)
	h.Start()
	assertCalls(t, reg, "Register(Ctrl+Shift+D)")
	if got := h.Status(); got != (HotkeyStatus{"Ctrl+Shift+D", ""}) {
		t.Fatalf("Status = %+v", got)
	}
}

func TestStartWithEmptyHotkeyRegistersNothing(t *testing.T) {
	reg := newFake()
	h, _, _ := newHotkey(t, reg, "")
	h.Start()
	assertCalls(t, reg)
	if got := h.Status(); got != (HotkeyStatus{}) {
		t.Fatalf("Status = %+v", got)
	}
}

func TestStartFailureIsReportedInStatus(t *testing.T) {
	reg := newFake()
	reg.failOn["Ctrl+Shift+D"] = true
	h, _, _ := newHotkey(t, reg, DefaultHotkey)
	h.Start()
	got := h.Status()
	if got.Error == "" || got.Accelerator != "Ctrl+Shift+D" {
		t.Fatalf("Status = %+v", got)
	}
}

func TestSetRegistersNewBeforeUnregisteringOld(t *testing.T) {
	reg := newFake()
	h, store, _ := newHotkey(t, reg, DefaultHotkey)
	h.Start()
	if err := h.Set("Ctrl+Option+N"); err != nil {
		t.Fatalf("Set: %v", err)
	}
	assertCalls(t, reg, "Register(Ctrl+Shift+D)", "Register(Ctrl+Option+N)", "Unregister(Ctrl+Shift+D)")
	if got := store.Get().Hotkey; got != "Ctrl+Option+N" {
		t.Fatalf("stored = %q", got)
	}
	if got := h.Status(); got != (HotkeyStatus{"Ctrl+Option+N", ""}) {
		t.Fatalf("Status = %+v", got)
	}
}

func TestSetFailureKeepsOld(t *testing.T) {
	reg := newFake()
	reg.failOn["Ctrl+Option+N"] = true
	h, store, _ := newHotkey(t, reg, DefaultHotkey)
	h.Start()
	if err := h.Set("Ctrl+Option+N"); err == nil {
		t.Fatal("Set: want error")
	}
	assertCalls(t, reg, "Register(Ctrl+Shift+D)", "Register(Ctrl+Option+N)")
	if got := store.Get().Hotkey; got != DefaultHotkey {
		t.Fatalf("stored = %q", got)
	}
	if got := h.Status(); got != (HotkeyStatus{DefaultHotkey, ""}) {
		t.Fatalf("Status = %+v", got)
	}
}

func TestSetSameHotkeyIsNoop(t *testing.T) {
	reg := newFake()
	h, _, _ := newHotkey(t, reg, DefaultHotkey)
	h.Start()
	if err := h.Set("ctrl+shift+d"); err != nil {
		t.Fatalf("Set: %v", err)
	}
	assertCalls(t, reg, "Register(Ctrl+Shift+D)")
}

func TestSetEmptyDisables(t *testing.T) {
	reg := newFake()
	h, store, _ := newHotkey(t, reg, DefaultHotkey)
	h.Start()
	if err := h.Set(""); err != nil {
		t.Fatalf("Set: %v", err)
	}
	assertCalls(t, reg, "Register(Ctrl+Shift+D)", "Unregister(Ctrl+Shift+D)")
	if got := store.Get().Hotkey; got != "" {
		t.Fatalf("stored = %q", got)
	}
	if got := h.Status(); got != (HotkeyStatus{}) {
		t.Fatalf("Status = %+v", got)
	}
}

func TestSetAfterFailedStartDoesNotUnregisterOld(t *testing.T) {
	reg := newFake()
	reg.failOn["Ctrl+Shift+D"] = true
	h, _, _ := newHotkey(t, reg, DefaultHotkey)
	h.Start()
	if err := h.Set("Ctrl+Option+N"); err != nil {
		t.Fatalf("Set: %v", err)
	}
	assertCalls(t, reg, "Register(Ctrl+Shift+D)", "Register(Ctrl+Option+N)")
	if got := h.Status(); got != (HotkeyStatus{"Ctrl+Option+N", ""}) {
		t.Fatalf("Status = %+v", got)
	}
}

func TestSetSameHotkeyAfterFailedStartRetries(t *testing.T) {
	reg := newFake()
	reg.failOn["Ctrl+Shift+D"] = true
	h, _, _ := newHotkey(t, reg, DefaultHotkey)
	h.Start()
	reg.failOn["Ctrl+Shift+D"] = false
	if err := h.Set("Ctrl+Shift+D"); err != nil {
		t.Fatalf("Set: %v", err)
	}
	assertCalls(t, reg, "Register(Ctrl+Shift+D)", "Register(Ctrl+Shift+D)")
	if got := h.Status(); got != (HotkeyStatus{"Ctrl+Shift+D", ""}) {
		t.Fatalf("Status = %+v", got)
	}
}

func TestCallbackInvokesOnPress(t *testing.T) {
	reg := newFake()
	h, _, presses := newHotkey(t, reg, DefaultHotkey)
	h.Start()
	reg.callbacks["Ctrl+Shift+D"]()
	if *presses != 1 {
		t.Fatalf("presses = %d", *presses)
	}
}

func TestSetEmptyAfterFailedStartDisables(t *testing.T) {
	reg := newFake()
	reg.failOn["Ctrl+Shift+D"] = true
	h, store, _ := newHotkey(t, reg, DefaultHotkey)
	h.Start()
	if err := h.Set(""); err != nil {
		t.Fatalf("Set: %v", err)
	}
	assertCalls(t, reg, "Register(Ctrl+Shift+D)")
	if got := store.Get().Hotkey; got != "" {
		t.Fatalf("stored = %q", got)
	}
	if got := h.Status(); got != (HotkeyStatus{}) {
		t.Fatalf("Status = %+v", got)
	}
}

func TestSetRejectsWeakAcceleratorAndKeepsOld(t *testing.T) {
	for _, acc := range []string{"Cmd+W", "Ctrl+D", "Cmd+Shift+N", "F5"} {
		t.Run(acc, func(t *testing.T) {
			reg := newFake()
			h, store, _ := newHotkey(t, reg, DefaultHotkey)
			h.Start()
			if err := h.Set(acc); err == nil {
				t.Fatal("Set: want error")
			}
			assertCalls(t, reg, "Register(Ctrl+Shift+D)")
			if got := store.Get().Hotkey; got != DefaultHotkey {
				t.Fatalf("stored = %q", got)
			}
			if got := h.Status(); got != (HotkeyStatus{DefaultHotkey, ""}) {
				t.Fatalf("Status = %+v", got)
			}
		})
	}
}

func TestSetChecksTheRuleForItsOS(t *testing.T) {
	reg := newFake()
	h, _, _ := newHotkeyOn(t, reg, "", "windows")
	if err := h.Set("Cmd+Shift+N"); err != nil {
		t.Fatalf("Set on windows: %v", err)
	}
	assertCalls(t, reg, "Register(Cmd+Shift+N)")
}

func TestStartDoesNotRegisterStoredWeakAccelerator(t *testing.T) {
	reg := newFake()
	h, store, _ := newHotkey(t, reg, "Cmd+W")
	h.Start()
	assertCalls(t, reg)
	got := h.Status()
	if got.Accelerator != "Cmd+W" || got.Error == "" {
		t.Fatalf("Status = %+v", got)
	}
	if err := h.Set(DefaultHotkey); err != nil {
		t.Fatalf("Set: %v", err)
	}
	assertCalls(t, reg, "Register(Ctrl+Shift+D)")
	if got := store.Get().Hotkey; got != DefaultHotkey {
		t.Fatalf("stored = %q", got)
	}
}
