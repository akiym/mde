package note

import "testing"

func TestValidateAccelerator(t *testing.T) {
	cases := []struct {
		acc  string
		goos string
		ok   bool
	}{
		{"", "darwin", true},
		{"", "windows", true},
		{"Ctrl+Shift+D", "darwin", true},
		{"Ctrl+Shift+D", "windows", true},
		{"Ctrl+Option+N", "darwin", true},
		{"Option+Cmd+N", "darwin", true},
		{"Ctrl+Alt+N", "linux", true},
		{"ctrl+shift+d", "darwin", true},
		{"Ctrl+F5", "darwin", true},
		{"Cmd+F12", "darwin", true},
		{"Alt+F1", "windows", true},
		{"Cmd+Shift+N", "windows", true}, // Cmd is Ctrl off macOS
		{"Super+Shift+N", "linux", true},
		{"Ctrl+Option+Cmd+Shift+N", "darwin", true},

		{"Cmd+W", "darwin", false},
		{"Ctrl+D", "windows", false},
		{"Cmd+Shift+N", "darwin", false},
		{"cmdorctrl+SHIFT+n", "darwin", false},
		{"Super+Shift+N", "darwin", false}, // Super is Cmd on macOS
		{"Cmd+Super+N", "darwin", false},   // the same modifier twice
		{"CmdOrCtrl+Ctrl+N", "windows", false},
		{"F5", "darwin", false},
		{"F13", "darwin", false},
		{"Ctrl+F13", "darwin", false},
		{"D", "darwin", false},
		{"Ctrl+Shift", "darwin", false},
		{"Ctrl+Hyper+D", "darwin", false},
		{"Ctrl+Shift+", "darwin", false},
		{"Ctrl+Shift+Enter", "darwin", true},
	}
	for _, c := range cases {
		err := ValidateAccelerator(c.acc, c.goos)
		if (err == nil) != c.ok {
			t.Errorf("ValidateAccelerator(%q, %q) = %v, want ok=%v", c.acc, c.goos, err, c.ok)
		}
	}
}
