package services

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func guarded(t *testing.T, req *http.Request) (status int, reached bool) {
	t.Helper()
	next := http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		reached = true
		w.WriteHeader(http.StatusOK)
	})
	rec := httptest.NewRecorder()
	RuntimeGuard(next).ServeHTTP(rec, req)
	return rec.Code, reached
}

func runtimeCall(method, target string) *http.Request {
	req := httptest.NewRequest(method, target, strings.NewReader(`{"object":0,"method":0}`))
	req.Header.Set("x-wails-client-id", "abc")
	return req
}

func TestRuntimeGuardPassesACallFromTheRuntime(t *testing.T) {
	for _, origin := range []string{"", "wails://localhost", "http://wails.localhost"} {
		req := runtimeCall(http.MethodPost, "wails://localhost/wails/runtime")
		if origin != "" {
			req.Header.Set("Origin", origin)
		}
		if status, reached := guarded(t, req); !reached {
			t.Fatalf("origin %q: blocked with %d", origin, status)
		}
	}
}

// An <img>, a CSS url() or a link can make the webview GET any URL without
// running script, and Wails reads the call from the query when the body is
// empty.
func TestRuntimeGuardBlocksAGet(t *testing.T) {
	req := runtimeCall(http.MethodGet, "wails://localhost/wails/runtime?object=0&method=0&args=%7B%7D")
	if status, reached := guarded(t, req); reached || status != http.StatusForbidden {
		t.Fatalf("status %d reached %v", status, reached)
	}
}

// A <form method=post> needs no script either, but cannot set a header.
func TestRuntimeGuardBlocksAPostWithoutTheRuntimeHeader(t *testing.T) {
	req := runtimeCall(http.MethodPost, "wails://localhost/wails/runtime")
	req.Header.Del("x-wails-client-id")
	if status, reached := guarded(t, req); reached || status != http.StatusForbidden {
		t.Fatalf("status %d reached %v", status, reached)
	}
}

func TestRuntimeGuardBlocksACallFromAnotherOrigin(t *testing.T) {
	for _, origin := range []string{"http://127.0.0.1:9300", "https://evil.example", "null"} {
		req := runtimeCall(http.MethodPost, "wails://localhost/wails/runtime")
		req.Header.Set("Origin", origin)
		if status, reached := guarded(t, req); reached || status != http.StatusForbidden {
			t.Fatalf("origin %q: status %d reached %v", origin, status, reached)
		}
	}
}

func TestRuntimeGuardLeavesOtherPathsAlone(t *testing.T) {
	for _, target := range []string{"/", "/local-file?path=%2Fa.png", "/wails/runtime.js"} {
		req := httptest.NewRequest(http.MethodGet, "wails://localhost"+target, nil)
		req.Header.Set("Origin", "https://evil.example")
		if status, reached := guarded(t, req); !reached {
			t.Fatalf("%s: blocked with %d", target, status)
		}
	}
}
