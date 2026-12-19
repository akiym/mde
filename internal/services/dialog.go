package services

import (
	"errors"
	"strings"

	"github.com/akiym/mde/internal/scope"
)

// FileFilter is the frontend's view of a dialog filter.
type FileFilter struct {
	Name       string   `json:"name"`
	Extensions []string `json:"extensions"`
}

// FilterPattern is the toolkit's view of a filter: a display name and a
// semicolon separated list of globs ("*.md;*.markdown").
type FilterPattern struct {
	DisplayName string
	Pattern     string
}

// FilePrompter shows the native file dialogs. It returns "" when the user
// cancels. The GUI implementation lives in internal/windows so that this
// package stays free of pkg/application.
type FilePrompter interface {
	OpenFile(filters []FilterPattern) (string, error)
	OpenDirectory() (string, error)
	SaveFile(filters []FilterPattern) (string, error)
}

// DialogService runs the file dialogs in Go so that the scope is widened
// only to paths the user actually picked. The webview never gets to name a
// directory itself (it used to call FileService.AllowDirectory with any
// path, which made the scope a no-op against a compromised webview).
type DialogService struct {
	scope *scope.Scope
	// Prompter is assigned after application.New because the GUI dialogs
	// need the app handle.
	Prompter FilePrompter
}

func NewDialogService(s *scope.Scope) *DialogService {
	return &DialogService{scope: s}
}

var errNoPrompter = errors.New("dialogs not ready")

// OpenFile asks for an existing file and grants access to that file.
func (d *DialogService) OpenFile(filters []FileFilter) (string, error) {
	if d.Prompter == nil {
		return "", errNoPrompter
	}
	path, err := d.Prompter.OpenFile(toPatterns(filters))
	if err != nil || path == "" {
		return "", err
	}
	return path, d.scope.AllowFile(path)
}

// OpenDirectory asks for a directory and grants recursive access to it.
func (d *DialogService) OpenDirectory() (string, error) {
	if d.Prompter == nil {
		return "", errNoPrompter
	}
	path, err := d.Prompter.OpenDirectory()
	if err != nil || path == "" {
		return "", err
	}
	return path, d.scope.Allow(path)
}

// SaveFile asks for a destination and grants access to that file.
func (d *DialogService) SaveFile(filters []FileFilter) (string, error) {
	if d.Prompter == nil {
		return "", errNoPrompter
	}
	path, err := d.Prompter.SaveFile(toPatterns(filters))
	if err != nil || path == "" {
		return "", err
	}
	return path, d.scope.AllowFile(path)
}

func toPatterns(filters []FileFilter) []FilterPattern {
	if len(filters) == 0 {
		return nil
	}
	out := make([]FilterPattern, 0, len(filters))
	for _, f := range filters {
		globs := make([]string, 0, len(f.Extensions))
		for _, ext := range f.Extensions {
			globs = append(globs, "*."+strings.TrimPrefix(ext, "."))
		}
		out = append(out, FilterPattern{DisplayName: f.Name, Pattern: strings.Join(globs, ";")})
	}
	return out
}
