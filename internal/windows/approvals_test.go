package windows

import "testing"

func TestTakeIsFalseForAWindowThatWasNeverApproved(t *testing.T) {
	if NewApprovals().Take(1) {
		t.Fatal("expected false")
	}
}

func TestTakeReturnsTrueOnceAfterApprove(t *testing.T) {
	a := NewApprovals()
	a.Approve(7)
	if !a.Take(7) {
		t.Fatal("first take should be true")
	}
	if a.Take(7) {
		t.Fatal("second take should be false")
	}
}

func TestApprovalsAreScopedPerWindow(t *testing.T) {
	a := NewApprovals()
	a.Approve(1)
	if a.Take(2) {
		t.Fatal("window 2 was not approved")
	}
	if !a.Take(1) {
		t.Fatal("window 1 was approved")
	}
}
