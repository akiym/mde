package windows

import (
	"sync/atomic"
	"testing"
	"time"
)

func TestDebouncerCoalesces(t *testing.T) {
	var calls atomic.Int32
	d := NewDebouncer(20*time.Millisecond, func() { calls.Add(1) })
	d.Schedule()
	d.Schedule()
	d.Schedule()
	time.Sleep(100 * time.Millisecond)
	if got := calls.Load(); got != 1 {
		t.Fatalf("calls = %d, want 1", got)
	}
}

func TestDebouncerFlushRunsPendingNow(t *testing.T) {
	var calls atomic.Int32
	d := NewDebouncer(20*time.Millisecond, func() { calls.Add(1) })
	d.Schedule()
	d.Flush()
	if got := calls.Load(); got != 1 {
		t.Fatalf("calls after Flush = %d, want 1", got)
	}
	time.Sleep(100 * time.Millisecond)
	if got := calls.Load(); got != 1 {
		t.Fatalf("calls after delay = %d, want 1", got)
	}
}

func TestDebouncerFlushWithoutPendingDoesNothing(t *testing.T) {
	var calls atomic.Int32
	d := NewDebouncer(20*time.Millisecond, func() { calls.Add(1) })
	d.Flush()
	d.Schedule()
	time.Sleep(100 * time.Millisecond)
	d.Flush()
	if got := calls.Load(); got != 1 {
		t.Fatalf("calls = %d, want 1", got)
	}
}
