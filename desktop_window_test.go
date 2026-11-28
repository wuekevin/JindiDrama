package main

import "testing"

func TestStartupWindowSize(t *testing.T) {
	cases := []struct {
		name       string
		workWidth  int
		workHeight int
		width      int
		height     int
	}{
		{name: "large display", workWidth: 2560, workHeight: 1360, width: 1448, height: 1086},
		{name: "limited height", workWidth: 1920, workHeight: 960, width: 1448, height: 960},
		{name: "limited width", workWidth: 1366, workHeight: 1200, width: 1366, height: 1086},
		{name: "PRD laptop", workWidth: 1366, workHeight: 728, width: 1366, height: 728},
		{name: "small display", workWidth: 1024, workHeight: 640, width: 1180, height: 720},
		{name: "measurement unavailable", workWidth: 0, workHeight: 960, width: 1448, height: 1086},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			width, height := startupWindowSize(tc.workWidth, tc.workHeight)
			if width != tc.width || height != tc.height {
				t.Fatalf("size = %dx%d, want %dx%d", width, height, tc.width, tc.height)
			}
		})
	}
}
