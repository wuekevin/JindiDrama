package secrets

import (
	"crypto/rand"
	"crypto/sha256"
	"errors"
	"io"
	"io/fs"
	"os"
	"runtime"
	"unsafe"

	"golang.org/x/sys/windows"

	"jindi-drama/internal/fileprivacy"
)

const maxCiphertextBytes = 128 * 1024

type dpapiVault struct {
	profile string
	scope   string
}

func openNative(profile string) (Vault, error) {
	return dpapiVault{profile: profile, scope: profileScope(profile)}, nil
}

func (v dpapiVault) Load(provider string) ([]byte, error) {
	if !providerID.MatchString(provider) {
		return nil, ErrInvalid
	}
	dir, err := v.openDirectory(false)
	if err != nil {
		return nil, err
	}
	defer dir.Close()

	name := "provider-" + provider + ".dpapi"
	info, err := dir.Lstat(name)
	if errors.Is(err, fs.ErrNotExist) {
		return nil, ErrMissing
	}
	if err != nil || !info.Mode().IsRegular() {
		return nil, ErrUnavailable
	}
	file, err := dir.Open(name)
	if errors.Is(err, fs.ErrNotExist) {
		return nil, ErrMissing
	}
	if err != nil {
		return nil, ErrUnavailable
	}
	defer file.Close()
	actual, err := file.Stat()
	if err != nil || !actual.Mode().IsRegular() {
		return nil, ErrUnavailable
	}
	ciphertext, err := io.ReadAll(io.LimitReader(file, maxCiphertextBytes+1))
	if err != nil || len(ciphertext) == 0 || len(ciphertext) > maxCiphertextBytes {
		return nil, ErrUnavailable
	}
	return v.transform(provider, ciphertext, true)
}

func (v dpapiVault) Save(provider string, credential []byte) error {
	if !providerID.MatchString(provider) || !validCredential(credential) {
		return ErrInvalid
	}
	ciphertext, err := v.transform(provider, credential, false)
	if err != nil {
		return err
	}
	dir, err := v.openDirectory(true)
	if err != nil {
		return err
	}
	defer dir.Close()

	parent, err := dir.Open(".")
	if err != nil {
		return ErrUnavailable
	}
	defer parent.Close()
	descriptor, err := fileprivacy.WindowsFileDescriptor()
	if err != nil {
		return ErrUnavailable
	}
	tempName := "." + rand.Text() + ".tmp"
	handle, err := fileprivacy.CreateWindowsObject(windows.Handle(parent.Fd()), tempName,
		windows.GENERIC_WRITE|windows.READ_CONTROL|windows.DELETE, windows.FILE_SHARE_READ, windows.FILE_NON_DIRECTORY_FILE, descriptor)
	if err != nil {
		return ErrUnavailable
	}
	file := os.NewFile(uintptr(handle), tempName)
	published := false
	defer func() {
		if !published {
			discardCredentialFile(handle)
		}
		_ = file.Close()
	}()
	if err := fileprivacy.VerifyWindowsDACL(handle, descriptor); err != nil {
		return ErrUnavailable
	}
	if _, err := file.Write(ciphertext); err != nil {
		return ErrUnavailable
	}
	if err := file.Sync(); err != nil {
		return ErrUnavailable
	}
	target := "provider-" + provider + ".dpapi"
	if err := fileprivacy.RenameWindowsObject(handle, windows.Handle(parent.Fd()), target, true); err != nil {
		return ErrUnavailable
	}
	published = true
	return nil
}

func discardCredentialFile(handle windows.Handle) {
	// On volumes with POSIX disposition, the staging name is removed when
	// this handle closes, even if a reader still holds the ciphertext.
	disposition := uint32(windows.FILE_DISPOSITION_DELETE | windows.FILE_DISPOSITION_POSIX_SEMANTICS)
	if err := windows.SetFileInformationByHandle(handle, windows.FileDispositionInfoEx,
		(*byte)(unsafe.Pointer(&disposition)), uint32(unsafe.Sizeof(disposition))); err != nil {
		remove := byte(1)
		_ = windows.SetFileInformationByHandle(handle, windows.FileDispositionInfo, &remove, 1)
	}
}

func (v dpapiVault) Delete(provider string) error {
	if !providerID.MatchString(provider) {
		return ErrInvalid
	}
	dir, err := v.openDirectory(false)
	if errors.Is(err, ErrMissing) {
		return nil
	}
	if err != nil {
		return err
	}
	defer dir.Close()
	if err := dir.Remove("provider-" + provider + ".dpapi"); err != nil && !errors.Is(err, fs.ErrNotExist) {
		return ErrUnavailable
	}
	return nil
}

func (v dpapiVault) openDirectory(create bool) (*os.Root, error) {
	profile, err := os.OpenRoot(v.profile)
	if err != nil {
		return nil, ErrUnavailable
	}
	defer profile.Close()
	const name = "secrets"
	info, err := profile.Lstat(name)
	if create && errors.Is(err, fs.ErrNotExist) {
		dir, createErr := fileprivacy.CreatePrivateDirectory(profile, name)
		if createErr == nil {
			return dir, nil
		}
		if !errors.Is(createErr, fs.ErrExist) {
			return nil, ErrUnavailable
		}
		// A concurrent save may have created the directory first.
		info, err = profile.Lstat(name)
	}
	if errors.Is(err, fs.ErrNotExist) && !create {
		return nil, ErrMissing
	}
	if err != nil || !info.IsDir() {
		return nil, ErrUnavailable
	}
	dir, err := profile.OpenRoot(name)
	if err != nil {
		return nil, ErrUnavailable
	}
	actual, err := dir.Stat(".")
	if err != nil || !os.SameFile(info, actual) {
		dir.Close()
		return nil, ErrUnavailable
	}
	return dir, nil
}

func (v dpapiVault) transform(provider string, data []byte, decrypt bool) ([]byte, error) {
	entropy := sha256.Sum256([]byte(v.scope + "\x00" + provider))
	input := windows.DataBlob{Size: uint32(len(data)), Data: unsafe.SliceData(data)}
	salt := windows.DataBlob{Size: uint32(len(entropy)), Data: &entropy[0]}
	var output windows.DataBlob
	var err error
	limit := uint32(maxCiphertextBytes)
	if decrypt {
		limit = maxCredentialBytes
		err = windows.CryptUnprotectData(&input, nil, &salt, 0, nil, windows.CRYPTPROTECT_UI_FORBIDDEN, &output)
	} else {
		err = windows.CryptProtectData(&input, nil, &salt, 0, nil, windows.CRYPTPROTECT_UI_FORBIDDEN, &output)
	}
	runtime.KeepAlive(data)
	runtime.KeepAlive(&entropy)
	if output.Data != nil {
		defer windows.LocalFree(windows.Handle(uintptr(unsafe.Pointer(output.Data))))
	}
	if err != nil || output.Data == nil || output.Size == 0 || output.Size > limit {
		return nil, ErrUnavailable
	}
	bytes := unsafe.Slice(output.Data, int(output.Size))
	if decrypt {
		defer clear(bytes)
	}
	return append([]byte(nil), bytes...), nil
}
