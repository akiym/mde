package windows

import "github.com/akiym/mde/internal/note"

// shouldResetNoteFrame reports whether the saved frame must be replaced by the
// default one. With no screens known yet the answer is unknown, so it keeps
// the frame rather than throwing away a good position.
func shouldResetNoteFrame(saved *note.Frame, workAreas []note.Frame) bool {
	if saved == nil || len(workAreas) == 0 {
		return false
	}
	_, ok := note.InitialFrame(saved, workAreas)
	return !ok
}
