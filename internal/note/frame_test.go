package note

import "testing"

func TestIntersects(t *testing.T) {
	main := Frame{0, 0, 1440, 900}
	second := Frame{1440, 0, 1920, 1080}
	tests := []struct {
		name  string
		f     Frame
		areas []Frame
		want  bool
	}{
		{"inside", Frame{100, 100, 320, 240}, []Frame{main}, true},
		{"outside", Frame{2000, 100, 320, 240}, []Frame{main}, false},
		{"touching edge only", Frame{1440, 0, 320, 240}, []Frame{main}, false},
		{"on second screen", Frame{2000, 100, 320, 240}, []Frame{main, second}, true},
		{"no areas", Frame{100, 100, 320, 240}, nil, false},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			if got := tt.f.Intersects(tt.areas); got != tt.want {
				t.Fatalf("Intersects = %v, want %v", got, tt.want)
			}
		})
	}
}

func TestInitialFrame(t *testing.T) {
	areas := []Frame{{0, 0, 1440, 900}}
	tests := []struct {
		name   string
		saved  *Frame
		want   Frame
		wantOK bool
	}{
		{"nil", nil, Frame{}, false},
		{"off screen", &Frame{3000, 100, 320, 240}, Frame{}, false},
		{"zero width", &Frame{100, 100, 0, 240}, Frame{}, false},
		{"negative height", &Frame{100, 100, 320, -1}, Frame{}, false},
		{"on screen", &Frame{100, 100, 320, 240}, Frame{100, 100, 320, 240}, true},
		{"smaller than minimum", &Frame{100, 100, 50, 50}, Frame{100, 100, 200, 150}, true},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got, ok := InitialFrame(tt.saved, areas)
			if ok != tt.wantOK || got != tt.want {
				t.Fatalf("InitialFrame = %+v, %v; want %+v, %v", got, ok, tt.want, tt.wantOK)
			}
		})
	}
}
