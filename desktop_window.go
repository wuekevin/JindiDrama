package main

const (
	defaultWindowWidth  = 1448
	defaultWindowHeight = 1086
	minimumWindowWidth  = 1180
	minimumWindowHeight = 720
)

func startupWindowSize(workWidth, workHeight int) (int, int) {
	if workWidth <= 0 || workHeight <= 0 {
		return defaultWindowWidth, defaultWindowHeight
	}
	return max(minimumWindowWidth, min(defaultWindowWidth, workWidth)),
		max(minimumWindowHeight, min(defaultWindowHeight, workHeight))
}
