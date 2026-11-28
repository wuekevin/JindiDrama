//go:build !darwin || !cgo || bindings

package main

func desktopWorkArea() (int, int) {
	return 0, 0
}
