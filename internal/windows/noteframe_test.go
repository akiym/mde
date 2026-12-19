package windows

import (
	"testing"

	"github.com/akiym/mde/internal/note"
)

func TestShouldResetNoteFrame(t *testing.T) {
	areas := []note.Frame{{X: 0, Y: 0, Width: 1440, Height: 900}}
	tests := []struct {
		name  string
		saved *note.Frame
		areas []note.Frame
		want  bool
	}{
		{"no saved frame", nil, areas, false},
		{"on screen", &note.Frame{X: 100, Y: 100, Width: 320, Height: 240}, areas, false},
		{"off screen", &note.Frame{X: 3000, Y: 100, Width: 320, Height: 240}, areas, true},
		{"unusable size", &note.Frame{X: 100, Y: 100, Width: 0, Height: 240}, areas, true},
		{"screens not known yet", &note.Frame{X: 3000, Y: 100, Width: 320, Height: 240}, nil, false},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			if got := shouldResetNoteFrame(tt.saved, tt.areas); got != tt.want {
				t.Fatalf("shouldResetNoteFrame = %v, want %v", got, tt.want)
			}
		})
	}
}
