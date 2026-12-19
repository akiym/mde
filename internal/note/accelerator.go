package note

import (
	"errors"
	"fmt"
	"strings"
)

var errWeakAccelerator = errors.New("use at least two modifier keys (F1–F12 need one)")

// effectiveModifier maps a Wails modifier name to the physical key it means
// on goos, so that aliases of the same key are counted once.
func effectiveModifier(name, goos string) (string, bool) {
	switch strings.ToLower(name) {
	case "ctrl":
		return "ctrl", true
	case "alt", "option", "optionoralt":
		return "alt", true
	case "shift":
		return "shift", true
	case "cmd", "command", "cmdorctrl":
		if goos == "darwin" {
			return "cmd", true
		}
		return "ctrl", true
	case "super":
		if goos == "darwin" {
			return "cmd", true
		}
		return "super", true
	}
	return "", false
}

func isFunctionKey(key string) bool {
	k := strings.ToLower(key)
	for i := 1; i <= 12; i++ {
		if k == fmt.Sprintf("f%d", i) {
			return true
		}
	}
	return false
}

// ValidateAccelerator rejects combinations too common to take system-wide: a
// global hotkey steals the shortcut from every app, mde's own menu included,
// and it persists across restarts. One modifier or Cmd+Shift covers most
// application shortcuts, so ordinary keys need more. An empty accelerator
// (disabled) is valid.
func ValidateAccelerator(accelerator, goos string) error {
	if accelerator == "" {
		return nil
	}
	parts := strings.Split(accelerator, "+")
	key := parts[len(parts)-1]
	if _, isMod := effectiveModifier(key, goos); key == "" || isMod {
		return fmt.Errorf("%q has no key", accelerator)
	}
	mods := map[string]bool{}
	for _, p := range parts[:len(parts)-1] {
		m, ok := effectiveModifier(p, goos)
		if !ok {
			return fmt.Errorf("%q: %q is not a modifier", accelerator, p)
		}
		mods[m] = true
	}
	if isFunctionKey(key) {
		if len(mods) == 0 {
			return fmt.Errorf("%q: %w", accelerator, errWeakAccelerator)
		}
		return nil
	}
	if len(mods) < 2 || (goos == "darwin" && len(mods) == 2 && mods["cmd"] && mods["shift"]) {
		return fmt.Errorf("%q: %w", accelerator, errWeakAccelerator)
	}
	return nil
}
