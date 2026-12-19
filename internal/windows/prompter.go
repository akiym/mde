//go:build !nogui

package windows

import (
	"github.com/wailsapp/wails/v3/pkg/application"

	"github.com/akiym/mde/internal/services"
)

// Prompter shows the native file dialogs through Wails. Dialogs are not
// attached to a window on purpose: a sheet is still closing when its result
// arrives and AppKit then re-keys the parent window, which undid the Focus()
// the frontend calls when the picked file is already open elsewhere.
type Prompter struct {
	app *application.App
}

func NewPrompter(app *application.App) *Prompter {
	return &Prompter{app: app}
}

func (p *Prompter) OpenFile(filters []services.FilterPattern) (string, error) {
	d := p.app.Dialog.OpenFile().CanChooseFiles(true).CanChooseDirectories(false)
	for _, f := range filters {
		d.AddFilter(f.DisplayName, f.Pattern)
	}
	return d.PromptForSingleSelection()
}

func (p *Prompter) OpenDirectory() (string, error) {
	return p.app.Dialog.OpenFile().CanChooseFiles(false).CanChooseDirectories(true).PromptForSingleSelection()
}

func (p *Prompter) SaveFile(filters []services.FilterPattern) (string, error) {
	d := p.app.Dialog.SaveFile()
	for _, f := range filters {
		d.AddFilter(f.DisplayName, f.Pattern)
	}
	return d.PromptForSingleSelection()
}
