package windows

import "testing"

func TestIsReservedName(t *testing.T) {
	for name, want := range map[string]bool{"note": true, "main": false, "window-1": false, "": false} {
		if got := IsReservedName(name); got != want {
			t.Errorf("IsReservedName(%q) = %v, want %v", name, got, want)
		}
	}
}
