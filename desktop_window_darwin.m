//go:build darwin && cgo && !bindings

#import <AppKit/AppKit.h>

void jindiDesktopWorkArea(int *width, int *height) {
    @autoreleasepool {
        if (![NSThread isMainThread]) {
            return;
        }
        NSScreen *primary = NSScreen.screens.firstObject;
        if (primary == nil) {
            return;
        }
        NSSize visible = primary.visibleFrame.size;
        *width = (int)visible.width;
        *height = (int)visible.height;
    }
}
