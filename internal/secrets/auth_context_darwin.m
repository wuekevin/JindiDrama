//go:build darwin && cgo

#import <LocalAuthentication/LocalAuthentication.h>
#import <Security/Security.h>
#include <stdbool.h>

bool JindiSetCredentialAuthContext(CFMutableDictionaryRef query) {
    @autoreleasepool {
        LAContext *context = [[LAContext alloc] init];
        if (!context) {
            return false;
        }
        context.interactionNotAllowed = YES;
        CFDictionarySetValue(query, kSecUseAuthenticationContext, context);
        [context release];
        return true;
    }
}
