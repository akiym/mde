// Package menu builds the application menu and forwards clicks to the
// focused window as "menu-xxx" events.
package menu

const (
	EventNewWindow      = "menu-new-window"
	EventNewFile        = "menu-new-file"
	EventOpen           = "menu-open"
	EventOpenFolder     = "menu-open-folder"
	EventCloseWindow    = "menu-close-window"
	EventSave           = "menu-save"
	EventSaveAs         = "menu-save-as"
	EventSettings       = "menu-settings"
	EventToggleSidebar  = "menu-toggle-sidebar"
	EventReload         = "menu-reload"
	EventPresentation   = "menu-presentation"
	EventClearAppData   = "menu-clear-app-data"
	EventMermaidSaveSVG = "mermaid-save-svg"
)
