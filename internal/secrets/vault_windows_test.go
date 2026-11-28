package secrets

import (
	"bytes"
	"crypto/rand"
	"errors"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"golang.org/x/sys/windows"

	"jindi-drama/internal/fileprivacy"
)

func TestDPAPIProfileAndProviderBinding(t *testing.T) {
	profile := t.TempDir()
	otherProfile := t.TempDir()
	vault := openTestVault(t, profile)
	other := openTestVault(t, otherProfile)
	credential := make([]byte, 64)
	rand.Read(credential)
	if err := vault.Save("catalog", credential); err != nil {
		t.Fatal(err)
	}
	dir := filepath.Join(profile, "secrets")
	path := filepath.Join(dir, "provider-catalog.dpapi")
	ciphertext, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	if bytes.Contains(ciphertext, credential) {
		t.Fatal("on-disk data contains the plaintext credential")
	}
	entries, err := os.ReadDir(dir)
	if err != nil || len(entries) != 1 {
		t.Fatalf("unexpected credential directory entries: %v", err)
	}
	if err := os.WriteFile(filepath.Join(dir, "provider-media.dpapi"), ciphertext, 0600); err != nil {
		t.Fatal(err)
	}
	assertUnavailable(t, vault, "media")

	otherDir := filepath.Join(otherProfile, "secrets")
	if err := os.Mkdir(otherDir, 0700); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(otherDir, "provider-catalog.dpapi"), ciphertext, 0600); err != nil {
		t.Fatal(err)
	}
	assertUnavailable(t, other, "catalog")

	if err := os.WriteFile(path, make([]byte, maxCiphertextBytes+1), 0600); err != nil {
		t.Fatal(err)
	}
	assertUnavailable(t, vault, "catalog")
}

func TestDPAPINewVaultCreatesProtectedCiphertext(t *testing.T) {
	profile := profileWithInheritedWindowsAccess(t)
	vault := openTestVault(t, profile)
	credential := []byte(rand.Text())
	if err := vault.Save("catalog", credential); err != nil {
		t.Fatal(err)
	}
	dir := filepath.Join(profile, "secrets")
	expectedDir, err := fileprivacy.WindowsDirectoryDescriptor()
	if err != nil {
		t.Fatal(err)
	}
	assertProtectedWindowsObject(t, dir, expectedDir)
	expectedFile, err := fileprivacy.WindowsFileDescriptor()
	if err != nil {
		t.Fatal(err)
	}
	assertProtectedWindowsObject(t, filepath.Join(dir, "provider-catalog.dpapi"), expectedFile)
	assertCredential(t, vault, "catalog", credential)
}

func TestDPAPIFailedPrivateReplacementPreservesLegacyCredential(t *testing.T) {
	profile := profileWithInheritedWindowsAccess(t)
	vault := openTestVault(t, profile).(dpapiVault)
	dir := filepath.Join(profile, "secrets")
	if err := os.Mkdir(dir, 0700); err != nil {
		t.Fatal(err)
	}
	const provider = "catalog"
	const filename = "provider-catalog.dpapi"
	path := filepath.Join(dir, filename)
	original, replacement := []byte(rand.Text()), []byte(rand.Text())
	legacy, err := vault.transform(provider, original, false)
	if err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(path, legacy, 0600); err != nil {
		t.Fatal(err)
	}
	info, err := windows.GetNamedSecurityInfo(path, windows.SE_FILE_OBJECT, windows.DACL_SECURITY_INFORMATION)
	if err != nil || info == nil || !strings.Contains(info.String(), ";;;WD)") {
		t.Fatalf("legacy ciphertext did not inherit the broader test access: %v", err)
	}
	assertCredential(t, vault, provider, original)

	if err := os.Chmod(path, 0400); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = os.Chmod(path, 0600) })
	if err := vault.Save(provider, replacement); !errors.Is(err, ErrUnavailable) {
		t.Fatalf("replace read-only ciphertext: %v", err)
	}
	ciphertext, err := os.ReadFile(path)
	if err != nil || !bytes.Equal(ciphertext, legacy) {
		t.Fatalf("failed replacement changed the legacy ciphertext: %v", err)
	}
	entries, err := os.ReadDir(dir)
	if err != nil || len(entries) != 1 || entries[0].Name() != filename {
		t.Fatalf("failed replacement retained a temporary file: %v, %v", entries, err)
	}
	assertCredential(t, vault, provider, original)

	if err := os.Chmod(path, 0600); err != nil {
		t.Fatal(err)
	}
	if err := vault.Save(provider, replacement); err != nil {
		t.Fatal(err)
	}
	expected, err := fileprivacy.WindowsFileDescriptor()
	if err != nil {
		t.Fatal(err)
	}
	assertProtectedWindowsObject(t, path, expected)
	assertCredential(t, vault, provider, replacement)
}

func TestDPAPIDiscardRemovesStagingNameWhileReaderIsOpen(t *testing.T) {
	path := t.TempDir()
	parent, err := os.Open(path)
	if err != nil {
		t.Fatal(err)
	}
	defer parent.Close()
	descriptor, err := fileprivacy.WindowsFileDescriptor()
	if err != nil {
		t.Fatal(err)
	}
	const name = ".test-ciphertext.tmp"
	staged, err := fileprivacy.CreateWindowsObject(windows.Handle(parent.Fd()), name,
		windows.GENERIC_WRITE|windows.READ_CONTROL|windows.DELETE, windows.FILE_SHARE_READ, windows.FILE_NON_DIRECTORY_FILE, descriptor)
	if err != nil {
		t.Fatal(err)
	}
	defer func() {
		if staged != 0 {
			discardCredentialFile(staged)
			_ = windows.CloseHandle(staged)
		}
	}()
	named := filepath.Join(path, name)
	readerPath, err := fileprivacy.WindowsPath(named)
	if err != nil {
		t.Fatal(err)
	}
	shares := uint32(windows.FILE_SHARE_READ | windows.FILE_SHARE_WRITE | windows.FILE_SHARE_DELETE)
	reader, err := windows.CreateFile(readerPath, windows.GENERIC_READ, shares, nil, windows.OPEN_EXISTING, 0, 0)
	if err != nil {
		t.Fatal(err)
	}
	file := os.NewFile(uintptr(reader), named)
	defer file.Close()
	discardCredentialFile(staged)
	if err := windows.CloseHandle(staged); err != nil {
		t.Fatal(err)
	}
	staged = 0
	if _, err := os.Lstat(named); !errors.Is(err, os.ErrNotExist) {
		t.Fatalf("staging name remains while the reader holds it: %v", err)
	}
	if _, err := file.Stat(); err != nil {
		t.Fatalf("the existing reader became invalid: %v", err)
	}
}

func profileWithInheritedWindowsAccess(t *testing.T) string {
	t.Helper()
	profile := t.TempDir()
	user, err := windows.GetCurrentProcessToken().GetTokenUser()
	if err != nil {
		t.Fatal(err)
	}
	descriptor, err := windows.SecurityDescriptorFromString(
		"D:P(A;OICI;FA;;;SY)(A;OICI;FA;;;" + user.User.Sid.String() + ")(A;OICI;GR;;;WD)")
	if err != nil {
		t.Fatal(err)
	}
	dacl, _, err := descriptor.DACL()
	if err != nil {
		t.Fatal(err)
	}
	if err := windows.SetNamedSecurityInfo(profile, windows.SE_FILE_OBJECT,
		windows.DACL_SECURITY_INFORMATION|windows.PROTECTED_DACL_SECURITY_INFORMATION,
		nil, nil, dacl, nil); err != nil {
		t.Fatal(err)
	}
	return profile
}

func assertProtectedWindowsObject(t *testing.T, path string, expected *windows.SECURITY_DESCRIPTOR) {
	t.Helper()
	name, err := fileprivacy.WindowsPath(path)
	if err != nil {
		t.Fatal(err)
	}
	handle, err := windows.CreateFile(name, windows.READ_CONTROL, windows.FILE_SHARE_READ|windows.FILE_SHARE_WRITE|windows.FILE_SHARE_DELETE,
		nil, windows.OPEN_EXISTING, windows.FILE_FLAG_BACKUP_SEMANTICS, 0)
	if err != nil {
		t.Fatal(err)
	}
	defer windows.CloseHandle(handle)
	if err := fileprivacy.VerifyWindowsDACL(handle, expected); err != nil {
		t.Fatal(err)
	}
}

func assertUnavailable(t *testing.T, vault Vault, provider string) {
	t.Helper()
	if data, err := vault.Load(provider); data != nil || !errors.Is(err, ErrUnavailable) {
		t.Fatalf("want unavailable credential: %v", err)
	}
}
