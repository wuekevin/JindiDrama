package app

import (
	"errors"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"jindi-drama/internal/storage/sqlite"
	"jindi-drama/internal/update"
)

const validReleasePage = "https://github.com/wuekevin/JindiDrama/releases/tag/v2.0.0"
const stableReleaseFixture = `{"draft":false,"prerelease":false,"tag_name":"v2.0.0","html_url":"` + validReleasePage + `"}`

func expectReleasePageError(t *testing.T, a *App, link, want string) {
	t.Helper()
	if err := a.OpenReleasePage(link); err == nil || err.Error() != want {
		t.Fatalf("OpenReleasePage(%q) = %v, want %q", link, err, want)
	}
}

func TestOpenReleasePageRequiresLatestVerifiedCheck(t *testing.T) {
	a := New()
	expectReleasePageError(t, a, validReleasePage, "不允许打开该链接")
	stable := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		_, _ = w.Write([]byte(stableReleaseFixture))
	}))
	defer stable.Close()
	if result, err := a.checkReleaseUpdate(t.Context(), stable.URL, "", "v1.0.0"); err != nil || !result.HasUpdate {
		t.Fatalf("fixture check = %+v, %v", result, err)
	}
	// The URL is authorized. This unit test has no Wails window to open it.
	expectReleasePageError(t, a, validReleasePage, "窗口尚未就绪")
	expectReleasePageError(t, a, validReleasePage+"-other", "不允许打开该链接")

	failed := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusBadGateway)
	}))
	defer failed.Close()
	if _, err := a.checkReleaseUpdate(t.Context(), failed.URL, "", "v1.0.0"); err == nil {
		t.Fatal("expected failed check")
	}
	expectReleasePageError(t, a, validReleasePage, "不允许打开该链接")
}

func TestUpdateRateLimitBlocksChecksAcrossChannels(t *testing.T) {
	t.Run("explicit retry delay", func(t *testing.T) { verifyUpdateRateLimitAcrossChannels(t, http.StatusTooManyRequests, "60", "") })
	t.Run("missing retry delay", func(t *testing.T) { verifyUpdateRateLimitAcrossChannels(t, http.StatusTooManyRequests, "", "") })
	t.Run("secondary limit in forbidden response", func(t *testing.T) {
		verifyUpdateRateLimitAcrossChannels(t, http.StatusForbidden, "", `{"message":"You have exceeded a secondary rate limit. Try again later."}`)
	})
}

func verifyUpdateRateLimitAcrossChannels(t *testing.T, status int, retryAfter, body string) {
	t.Helper()
	a := New()
	var err error
	a.store, err = sqlite.Open(filepath.Join(t.TempDir(), "settings.db"))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = a.store.Close() })
	var requests atomic.Int32
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, req *http.Request) {
		count := requests.Add(1)
		if req.URL.Path == "/latest" && count == 1 {
			_, _ = w.Write([]byte(stableReleaseFixture))
			return
		}
		if req.URL.Path == "/releases" {
			_, _ = w.Write([]byte(`[` + stableReleaseFixture + `]`))
			return
		}
		if retryAfter != "" {
			w.Header().Set("Retry-After", retryAfter)
		}
		if body != "" {
			w.Header().Set("Content-Type", "application/json; charset=utf-8")
			w.Header().Set("X-RateLimit-Remaining", "5")
		}
		w.WriteHeader(status)
		_, _ = w.Write([]byte(body))
	}))
	defer server.Close()
	stableAPI, previewAPI := server.URL+"/latest", server.URL+"/releases"
	check := func() error {
		_, err := a.checkReleaseUpdate(t.Context(), stableAPI, previewAPI, "v1.0.0")
		return err
	}
	if err := check(); err != nil {
		t.Fatal(err)
	}
	expectReleasePageError(t, a, validReleasePage, "窗口尚未就绪")
	const limited = "GitHub 检查更新请求过于频繁，请稍后重试"
	expectLimit := func() {
		t.Helper()
		if err := check(); err == nil || err.Error() != limited {
			t.Fatalf("check error = %v, want %q", err, limited)
		}
	}
	expectLimit()
	expectReleasePageError(t, a, validReleasePage, "不允许打开该链接")
	expectLimit()
	if err := a.SetUpdateChannel("preview"); err != nil {
		t.Fatal(err)
	}
	expectLimit()
	if count := requests.Load(); count != 2 {
		t.Fatalf("requests before the retry window ended = %d, want 2", count)
	}
	a.updateMu.Lock()
	a.updateRetryAt = time.Now().Add(-time.Second)
	a.updateMu.Unlock()
	if err := check(); err != nil {
		t.Fatal(err)
	}
	if count := requests.Load(); count != 3 {
		t.Fatalf("requests after the retry window ended = %d, want 3", count)
	}
	expectReleasePageError(t, a, validReleasePage, "窗口尚未就绪")
}

func TestUpdateRateLimitKeepsLongestOverlappingWindow(t *testing.T) {
	for _, tc := range []struct {
		name, older, newer string
		olderIsLonger      bool
	}{
		{"older longer", "120", "30", true},
		{"newer longer", "30", "120", false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			a := New()
			started := make(chan struct{})
			complete := make(chan struct{})
			release := sync.OnceFunc(func() { close(complete) })
			server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, req *http.Request) {
				delay := tc.newer
				if req.URL.Path == "/older" {
					close(started)
					<-complete
					delay = tc.older
				}
				w.Header().Set("Retry-After", delay)
				w.WriteHeader(http.StatusTooManyRequests)
			}))
			defer server.Close()
			defer release()

			older := make(chan error, 1)
			go func() {
				_, err := a.checkReleaseUpdate(t.Context(), server.URL+"/older", "", "v1.0.0")
				older <- err
			}()
			select {
			case <-started:
			case <-time.After(10 * time.Second):
				t.Fatal("older request never started")
			}
			_, err := a.checkReleaseUpdate(t.Context(), server.URL+"/newer", "", "v1.0.0")
			var newer update.CheckRateLimitError
			if !errors.As(err, &newer) || newer.RetryAt.IsZero() {
				t.Fatalf("newer check returned no retry deadline: %v", err)
			}
			release()
			if err := <-older; err == nil || err.Error() != "已有较新的版本检查请求" {
				t.Fatalf("older check returned %v, want superseded error", err)
			}
			a.updateMu.Lock()
			deadline := a.updateRetryAt
			a.updateMu.Unlock()
			if tc.olderIsLonger && !deadline.After(newer.RetryAt) || !tc.olderIsLonger && !deadline.Equal(newer.RetryAt) {
				t.Fatalf("retry deadline %v did not keep the longer window, newer deadline %v", deadline, newer.RetryAt)
			}
		})
	}
}

func TestUpdateRateLimitStopsAnOverlappingPreviewPage(t *testing.T) {
	a := New()
	var err error
	a.store, err = sqlite.Open(filepath.Join(t.TempDir(), "settings.db"))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = a.store.Close() })
	if err := a.SetUpdateChannel("preview"); err != nil {
		t.Fatal(err)
	}
	started := make(chan struct{})
	complete := make(chan struct{})
	release := sync.OnceFunc(func() { close(complete) })
	var secondPages atomic.Int32
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, req *http.Request) {
		if req.URL.Path == "/limited" {
			w.Header().Set("Retry-After", "60")
			w.WriteHeader(http.StatusTooManyRequests)
			return
		}
		if req.URL.Query().Get("page") == "1" {
			close(started)
			<-complete
			w.Header().Set("Link", `<https://example.invalid/releases?page=2>; rel="next"`)
		} else {
			secondPages.Add(1)
		}
		_, _ = w.Write([]byte(`[` + stableReleaseFixture + `]`))
	}))
	defer server.Close()
	defer release()

	older := make(chan error, 1)
	go func() {
		_, err := a.checkReleaseUpdate(t.Context(), "", server.URL+"/preview", "v1.0.0")
		older <- err
	}()
	select {
	case <-started:
	case <-time.After(10 * time.Second):
		t.Fatal("preview page never started")
	}
	_, err = a.checkReleaseUpdate(t.Context(), "", server.URL+"/limited", "v1.0.0")
	var limited update.CheckRateLimitError
	if !errors.As(err, &limited) || limited.RetryAt.IsZero() {
		t.Fatalf("expected active retry window: %v", err)
	}
	release()
	if err := <-older; err == nil {
		t.Fatal("superseded preview check must not expose a candidate")
	}
	if count := secondPages.Load(); count != 0 {
		t.Fatalf("preview requested %d second pages during cooldown, want 0", count)
	}
}

func TestNewerUpdateCheckInvalidatesPendingResponse(t *testing.T) {
	a := New()
	started := make(chan struct{})
	complete := make(chan struct{})
	slow := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		close(started)
		<-complete
		_, _ = w.Write([]byte(stableReleaseFixture))
	}))
	defer slow.Close()
	latest := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusNotFound)
	}))
	defer latest.Close()

	older := make(chan error, 1)
	go func() {
		_, err := a.checkReleaseUpdate(t.Context(), slow.URL, "", "v1.0.0")
		older <- err
	}()
	<-started
	result, err := a.checkReleaseUpdate(t.Context(), latest.URL, "", "v1.0.0")
	close(complete)
	if err != nil || !result.NoRelease {
		t.Fatalf("newer check = %+v, %v", result, err)
	}
	if err := <-older; err == nil {
		t.Fatal("stale check must not publish its result")
	}
	expectReleasePageError(t, a, validReleasePage, "不允许打开该链接")
}

func TestUpdateChannelPersistsAndRevokesPreviewLink(t *testing.T) {
	const previewPage = "https://github.com/wuekevin/JindiDrama/releases/tag/v2.0.0-rc.10"
	path := filepath.Join(t.TempDir(), "settings.db")
	open := func() *App {
		a := New()
		var err error
		a.store, err = sqlite.Open(path)
		if err != nil {
			t.Fatal(err)
		}
		t.Cleanup(func() { _ = a.store.Close() })
		return a
	}

	a := open()
	if channel, err := a.UpdateChannel(); channel != "stable" || err != nil {
		t.Fatalf("new database channel = %q, %v", channel, err)
	}
	if err := a.SetUpdateChannel("invalid"); err == nil {
		t.Fatal("invalid channel must be rejected")
	}
	if err := a.SaveSetting(updateChannelKey, `"preview"`); err == nil {
		t.Fatal("generic settings bridge must not set the update channel")
	}
	if err := a.SetUpdateChannel("preview"); err != nil {
		t.Fatal(err)
	}
	if err := a.store.Close(); err != nil {
		t.Fatal(err)
	}

	a = open()
	if channel, err := a.UpdateChannel(); channel != "preview" || err != nil {
		t.Fatalf("reopened database channel = %q, %v", channel, err)
	}
	preview := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		_, _ = w.Write([]byte(`[{"draft":false,"prerelease":true,"tag_name":"v2.0.0-rc.10","html_url":"` + previewPage + `"}]`))
	}))
	defer preview.Close()
	result, err := a.checkReleaseUpdate(t.Context(), "", preview.URL, "v1.0.0")
	if err != nil || !result.Preview || result.URL != previewPage {
		t.Fatalf("preview check = %+v, %v", result, err)
	}
	expectReleasePageError(t, a, previewPage, "窗口尚未就绪")
	started := make(chan struct{})
	complete := make(chan struct{})
	waiting := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		close(started)
		<-complete
		_, _ = w.Write([]byte(`[{"draft":false,"prerelease":true,"tag_name":"v2.0.0-rc.10","html_url":"` + previewPage + `"}]`))
	}))
	defer waiting.Close()
	older := make(chan error, 1)
	go func() {
		_, err := a.checkReleaseUpdate(t.Context(), "", waiting.URL, "v1.0.0")
		older <- err
	}()
	<-started
	err = a.SetUpdateChannel("stable")
	close(complete)
	if err != nil {
		t.Fatal(err)
	}
	if err := <-older; err == nil {
		t.Fatal("preview check must be discarded after switching to stable")
	}
	expectReleasePageError(t, a, previewPage, "不允许打开该链接")
	if channel, err := a.UpdateChannel(); channel != "stable" || err != nil {
		t.Fatalf("switched database channel = %q, %v", channel, err)
	}
}
