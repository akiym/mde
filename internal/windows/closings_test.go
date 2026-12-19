package windows

import "testing"

func TestClosingsLastEditorQuits(t *testing.T) {
	c := NewClosings()
	if !c.Close(1, []OpenWindow{{1, "main"}, {2, "note"}}) {
		t.Fatal("closing the only editor: want quit")
	}
}

func TestClosingsWithoutNote(t *testing.T) {
	c := NewClosings()
	if !c.Close(1, []OpenWindow{{1, "main"}}) {
		t.Fatal("want quit")
	}
}

func TestClosingsAnotherEditorKeepsRunning(t *testing.T) {
	c := NewClosings()
	if c.Close(1, []OpenWindow{{1, "main"}, {3, "window-1"}, {2, "note"}}) {
		t.Fatal("another editor is open: want no quit")
	}
}

func TestClosingsSimultaneousClosesQuitOnce(t *testing.T) {
	c := NewClosings()
	open := []OpenWindow{{1, "main"}, {3, "window-1"}, {2, "note"}}
	if c.Close(1, open) {
		t.Fatal("first close: want no quit")
	}
	// The first window is still listed while it is being torn down.
	if !c.Close(3, open) {
		t.Fatal("second close: want quit")
	}
}

func TestClosingsForgetsWindowsThatAreGone(t *testing.T) {
	c := NewClosings()
	c.Close(1, []OpenWindow{{1, "main"}, {3, "window-1"}, {2, "note"}})
	// Window 1 is gone; window 4 opened since.
	c.Close(3, []OpenWindow{{3, "window-1"}, {4, "window-2"}, {2, "note"}})
	if len(c.ids) != 1 || !c.ids[3] {
		t.Fatalf("ids = %v, want only 3", c.ids)
	}
	if !c.Close(4, []OpenWindow{{4, "window-2"}, {2, "note"}}) {
		t.Fatal("want quit")
	}
}
