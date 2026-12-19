package services

import "net/http"

const runtimePath = "/wails/runtime"

// Origins the app itself is served from: the custom scheme on macOS and
// Linux, the virtual host on Windows.
var appOrigins = map[string]bool{
	"wails://localhost":      true,
	"http://wails.localhost": true,
}

// RuntimeGuard rejects calls to the Wails runtime endpoint that the Wails
// runtime script could not have made.
//
// Wails dispatches bound Go methods from /wails/runtime without looking at
// the HTTP method or the origin, and reads the call from the query string
// when the body is empty. Anything that makes the webview fetch a URL (an
// image, a CSS url(), a page the window was navigated to) could therefore
// call FileService without running script, which the CSP does not stop. The
// runtime always POSTs with an x-wails-client-id header; a header is the one
// thing those scriptless requests cannot add.
func RuntimeGuard(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == runtimePath && !fromRuntime(r) {
			http.Error(w, "forbidden", http.StatusForbidden)
			return
		}
		next.ServeHTTP(w, r)
	})
}

func fromRuntime(r *http.Request) bool {
	if r.Method != http.MethodPost || r.Header.Get("x-wails-client-id") == "" {
		return false
	}
	// Not every webview sends Origin for its own scheme, so only a present,
	// foreign one is refused.
	origin := r.Header.Get("Origin")
	return origin == "" || appOrigins[origin]
}
