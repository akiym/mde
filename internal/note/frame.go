package note

const (
	DefaultWidth, DefaultHeight = 320, 240
	MinWidth, MinHeight         = 200, 150
)

type Frame struct {
	X      int `json:"x"`
	Y      int `json:"y"`
	Width  int `json:"width"`
	Height int `json:"height"`
}

// Intersects reports whether f overlaps any of areas by a non-zero area;
// frames that merely share an edge do not count.
func (f Frame) Intersects(areas []Frame) bool {
	for _, a := range areas {
		if f.X < a.X+a.Width && a.X < f.X+f.Width &&
			f.Y < a.Y+a.Height && a.Y < f.Y+f.Height {
			return true
		}
	}
	return false
}

// InitialFrame returns the saved frame when it is still usable. ok is false
// when the caller should place a default-sized window at the centre instead,
// e.g. because the display the note was on has been unplugged.
func InitialFrame(saved *Frame, workAreas []Frame) (frame Frame, ok bool) {
	if saved == nil || saved.Width <= 0 || saved.Height <= 0 || !saved.Intersects(workAreas) {
		return Frame{}, false
	}
	frame = *saved
	frame.Width = max(frame.Width, MinWidth)
	frame.Height = max(frame.Height, MinHeight)
	return frame, true
}
