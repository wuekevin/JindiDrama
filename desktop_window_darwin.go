//go:build cgo && !bindings

package main

/*
#cgo LDFLAGS: -framework AppKit
void jindiDesktopWorkArea(int *width, int *height);
*/
import "C"

func desktopWorkArea() (int, int) {
	var width, height C.int
	C.jindiDesktopWorkArea(&width, &height)
	return int(width), int(height)
}
