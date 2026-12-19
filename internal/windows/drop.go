package windows

import (
	"fmt"
	"os"
	"strings"

	"github.com/akiym/mde/internal/scope"
)

// acceptDropped returns the dropped files the window may open, granting
// access to those that confirm approves.
//
// Wails hands a native drop to its script in the webview, which reports the
// paths back to Go, so by the time they arrive here they are whatever the
// webview says they are. Granting them unseen would let a script in the
// webview name any file on the disk; confirm puts the paths in front of the
// user in a native dialog, which the webview cannot answer. Files already in
// the scope need no grant and are not asked about. Anything but a regular
// file is ignored, and so is a file on a network share nothing was granted on
// yet (a file dialog opens those).
func acceptDropped(s *scope.Scope, files []string, confirm func(paths []string) bool) []string {
	var regular, unknown []string
	for _, f := range files {
		if f == "" {
			continue
		}
		// Stat on a share connects to its host, which a made-up path must
		// not be able to cause.
		known := s.Check(f) == nil
		if !known && scope.IsRemote(f) {
			continue
		}
		info, err := os.Stat(f)
		if err != nil || !info.Mode().IsRegular() {
			continue
		}
		regular = append(regular, f)
		if !known {
			unknown = append(unknown, f)
		}
	}
	if len(unknown) == 0 {
		return regular
	}
	if !confirm(unknown) {
		accepted := regular[:0]
		for _, f := range regular {
			if s.Check(f) == nil {
				accepted = append(accepted, f)
			}
		}
		return accepted
	}
	for _, f := range unknown {
		// Persistence errors must not stop the drop itself.
		_ = s.AllowFile(f)
	}
	return regular
}

const maxListedDrops = 10

func dropMessage(paths []string) string {
	listed := paths
	more := ""
	if len(paths) > maxListedDrops {
		listed = paths[:maxListedDrops]
		more = fmt.Sprintf("\n…and %d more", len(paths)-maxListedDrops)
	}
	return "Allow mde to read and write:\n\n" + strings.Join(listed, "\n") + more +
		"\n\nCancel if you did not just drop this onto the window."
}
