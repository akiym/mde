package windows

// NoteWindowName is the name of the floating note panel window.
const NoteWindowName = "note"

// IsReservedName reports whether name cannot be used for a regular editor
// window created by the frontend.
func IsReservedName(name string) bool {
	return name == NoteWindowName
}
