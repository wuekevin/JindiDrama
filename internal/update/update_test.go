package update

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"strconv"
	"strings"
	"testing"
	"time"
	"unicode/utf8"
)

func TestCompare(t *testing.T) {
	cases := []struct {
		a, b string
		want int
	}{
		{"v0.2.0", "0.1.0", 1}, {"0.1.0", "v0.1.0", 0}, {"v0.1.0", "v0.1.1", -1},
		{"v1.0.0", "v1.0.0-rc1", 1}, {"v1.0.0-rc2", "v1.0.0-rc1", 1}, {"v0.10.0", "v0.9.9", 1},
		{"v1.0.0-rc.10", "v1.0.0-rc.2", 1}, {"v1.0.0-1", "v1.0.0-beta", -1},
		{"v1.0.0+macos", "v1.0.0+windows", 0},
	}
	for _, c := range cases {
		got, err := Compare(c.a, c.b)
		if err != nil || got != c.want {
			t.Errorf("Compare(%s,%s)=%d,%v want %d", c.a, c.b, got, err, c.want)
		}
	}
	for _, malformed := range []string{"abc", "v1.2", "v1.2.3-", "1.2.3-rc.01", "01.2.3", "1.2.3+foo..bar", " v1.2.3"} {
		if _, err := Compare(malformed, "0.1.0"); err == nil {
			t.Errorf("应拒绝非法版本号 %q", malformed)
		}
	}
}

func srv(code int, body string) *httptest.Server {
	return httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(code)
		_, _ = w.Write([]byte(body))
	}))
}

func TestCheck(t *testing.T) {
	s := srv(200, `{"draft":false,"prerelease":false,"tag_name":"v0.2.0","html_url":"https://github.com/wuekevin/JindiDrama/releases/tag/v0.2.0","body":"notes"}`)
	defer s.Close()
	r, err := Check(context.Background(), nil, s.URL, "v0.1.0")
	if err != nil || !r.HasUpdate || r.Latest != "v0.2.0" {
		t.Fatalf("got %+v %v", r, err)
	}
	r, _ = Check(context.Background(), nil, s.URL, "v0.2.0")
	if r.HasUpdate {
		t.Error("同版本不应提示更新")
	}
}

func TestCheckNoReleaseAndErrors(t *testing.T) {
	s404 := srv(404, `{}`)
	defer s404.Close()
	r, err := Check(context.Background(), nil, s404.URL, "v0.1.0")
	if err != nil || !r.NoRelease {
		t.Fatalf("404 应视为暂无发布：%+v %v", r, err)
	}
	s500 := srv(500, ``)
	defer s500.Close()
	if _, err := Check(context.Background(), nil, s500.URL, "v0.1.0"); err == nil {
		t.Error("500 应报错")
	}
	sBad := srv(200, `not json`)
	defer sBad.Close()
	if _, err := Check(context.Background(), nil, sBad.URL, "v0.1.0"); err == nil {
		t.Error("坏 JSON 应报错")
	}
	if _, err := Check(context.Background(), nil, "http://127.0.0.1:1", "v0.1.0"); err == nil {
		t.Error("网络不可达应报错")
	}
}

func TestCheckReportsGitHubRateLimit(t *testing.T) {
	const limited = "GitHub 检查更新请求过于频繁，请稍后重试"
	for _, channel := range []struct {
		name  string
		check func(context.Context, *http.Client, string, string) (Result, error)
	}{{"stable", Check}, {"preview", CheckPreview}} {
		for _, tc := range []struct {
			name, header, value, want string
			status                    int
		}{
			{"429", "", "", limited, http.StatusTooManyRequests},
			{"primary", "X-RateLimit-Remaining", "0", limited, http.StatusForbidden},
			{"secondary", "Retry-After", "60", limited, http.StatusForbidden},
			{"forbidden without limit headers", "", "", "检查更新失败：服务返回 403", http.StatusForbidden},
			{"forbidden", "X-RateLimit-Remaining", "5", "检查更新失败：服务返回 403", http.StatusForbidden},
			{"unavailable", "Retry-After", "60", "检查更新失败：服务返回 503", http.StatusServiceUnavailable},
		} {
			t.Run(channel.name+"/"+tc.name, func(t *testing.T) {
				server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
					if tc.header != "" {
						w.Header().Set(tc.header, tc.value)
					}
					w.WriteHeader(tc.status)
					_, _ = w.Write([]byte("remote response details"))
				}))
				defer server.Close()
				result, err := channel.check(t.Context(), nil, server.URL, "v0.1.0")
				if err == nil || err.Error() != tc.want {
					t.Fatalf("check error = %v, want %q", err, tc.want)
				}
				if result.HasUpdate || result.NoRelease || result.URL != "" || result.Download != nil {
					t.Fatalf("check returned unexpected release state: %+v", result)
				}
			})
		}
	}
}

func TestGitHubSecondaryRateLimitErrorBody(t *testing.T) {
	const limited = `{"message":"You have exceeded a secondary rate limit. Try again later."}`
	for _, tc := range []struct {
		name, contentType, body string
		status                  int
		length                  int64
		wantLimited             bool
		wantRead                int
	}{
		{"json", "application/json; charset=utf-8", limited, http.StatusForbidden, int64(len(limited)), true, len(limited)},
		{"vendor JSON", "application/vnd.github+json", `{"message":"YOU HAVE EXCEEDED THE SECONDARY RATE LIMIT"}`, http.StatusForbidden, -1, true, -1},
		{"chunked too large", "application/json", limited + strings.Repeat(" ", maxGitHubErrorBody), http.StatusForbidden, -1, false, maxGitHubErrorBody + 1},
		{"known too large", "application/json", limited, http.StatusForbidden, maxGitHubErrorBody + 1, false, 0},
		{"html", "text/html", limited, http.StatusForbidden, -1, false, 0},
		{"wrong status", "application/json", limited, http.StatusUnauthorized, -1, false, 0},
		{"429 does not read body", "application/json", limited, http.StatusTooManyRequests, -1, true, 0},
		{"only in documentation URL", "application/json", `{"message":"Forbidden","documentation_url":"https://docs.github.com/#secondary-rate-limits"}`, http.StatusForbidden, -1, false, -1},
		{"unrelated message", "application/json", `{"message":"Permission denied. See how to avoid a secondary rate limit."}`, http.StatusForbidden, -1, false, -1},
		{"similar but distinct word", "application/json", `{"message":"You have exceeded a secondary rate limiter count."}`, http.StatusForbidden, -1, false, -1},
		{"trailing invalid JSON", "application/json", limited + "!", http.StatusForbidden, -1, false, -1},
	} {
		t.Run(tc.name, func(t *testing.T) {
			body := strings.NewReader(tc.body)
			resp := &http.Response{StatusCode: tc.status, ContentLength: tc.length, Body: io.NopCloser(body),
				Header: http.Header{"Content-Type": {tc.contentType}}}
			if got := isGitHubRateLimited(resp, func() {}); got != tc.wantLimited {
				t.Fatalf("limited = %v, want %v", got, tc.wantLimited)
			}
			wantRead := tc.wantRead
			if wantRead < 0 {
				wantRead = len(tc.body)
			}
			if got := len(tc.body) - body.Len(); got != wantRead {
				t.Fatalf("read %d bytes, want %d", got, wantRead)
			}
		})
	}
}

func TestCheckPreviewSecondaryRateLimitFromHTTP(t *testing.T) {
	const detail = `{"message":"You have exceeded a secondary rate limit. Try again later."}`
	for _, tc := range []struct {
		name     string
		tooLarge bool
	}{{"secondary limit", false}, {"oversized chunked body", true}} {
		t.Run(tc.name, func(t *testing.T) {
			server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
				w.Header().Set("Content-Type", "application/json")
				w.Header().Set("X-RateLimit-Remaining", "10")
				w.WriteHeader(http.StatusForbidden)
				w.(http.Flusher).Flush()
				_, _ = io.WriteString(w, detail)
				if tc.tooLarge {
					_, _ = io.WriteString(w, strings.Repeat(" ", maxGitHubErrorBody))
				}
			}))
			defer server.Close()
			result, err := CheckPreview(t.Context(), nil, server.URL, "v0.1.0")
			if result.HasUpdate || result.URL != "" || err == nil {
				t.Fatalf("unexpected preview result: %+v, %v", result, err)
			}
			if tc.tooLarge {
				if err.Error() != "检查更新失败：服务返回 403" {
					t.Fatalf("oversized message should be an ordinary rejection: %v", err)
				}
			} else {
				var limited CheckRateLimitError
				if !errors.As(err, &limited) || !limited.RetryAt.After(time.Now()) {
					t.Fatalf("expected secondary limit with a retry deadline: %v", err)
				}
			}
		})
	}
}

func TestCheckRetryAt(t *testing.T) {
	now := time.Date(2026, 11, 28, 3, 0, 0, 0, time.UTC)
	seconds := func(offset time.Duration) string { return strconv.FormatInt(now.Add(offset).Unix(), 10) }
	date := func(offset time.Duration) string { return now.Add(offset).Format(http.TimeFormat) }
	for _, tc := range []struct {
		name, retry, remaining, reset string
		wait                          time.Duration
	}{
		{"delay", " 60 ", "", "", time.Minute},
		{"date", date(40 * time.Second), "", "", 40 * time.Second},
		{"reset", "", "0", seconds(time.Minute), time.Minute},
		{"longer reset", "30", "0", seconds(time.Minute), time.Minute},
		{"longer delay", "60", "0", seconds(30 * time.Second), time.Minute},
		{"malformed delay with reset", "invalid", "0", seconds(time.Minute), time.Minute},
		{"reset with quota", "", "3", seconds(90 * time.Second), time.Minute},
		{"expired date", date(-time.Minute), "", "", time.Minute},
		{"expired reset", "", "0", seconds(-time.Minute), time.Minute},
		{"zero delay", "0", "", "", time.Minute},
		{"invalid delay", "-1", "", "", time.Minute},
		{"overflowing delay", "9223372036854775807", "", "", time.Minute},
		{"overflowing reset", "", "0", "9223372036854775807", time.Minute},
		{"no headers", "", "", "", time.Minute},
	} {
		t.Run(tc.name, func(t *testing.T) {
			headers := make(http.Header)
			headers.Set("Retry-After", tc.retry)
			headers.Set("X-RateLimit-Remaining", tc.remaining)
			headers.Set("X-RateLimit-Reset", tc.reset)
			want := now.Add(tc.wait)
			if got := checkRetryAt(headers, now); !got.Equal(want) {
				t.Fatalf("retry deadline = %v, want %v", got, want)
			}
		})
	}
}

func TestCheckPreviewDoesNotOfferPartialResultsWhenRateLimited(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, req *http.Request) {
		if req.URL.Query().Get("page") == "1" {
			w.Header().Set("Link", `<https://example.invalid/releases?page=2>; rel="next"`)
			_, _ = w.Write([]byte(`[{"draft":false,"prerelease":true,"tag_name":"v2.0.0-rc.1","html_url":"` + releaseURLPrefix + `v2.0.0-rc.1"}]`))
			return
		}
		w.WriteHeader(http.StatusTooManyRequests)
	}))
	defer server.Close()
	result, err := CheckPreview(t.Context(), nil, server.URL, "v1.0.0")
	if err == nil || err.Error() != "GitHub 检查更新请求过于频繁，请稍后重试" || result.HasUpdate || result.URL != "" {
		t.Fatalf("preview must discard a partial candidate when rate limited: %+v, %v", result, err)
	}
}

func TestReleasePageTag(t *testing.T) {
	for _, link := range []string{
		releaseURLPrefix + "v1.2.3", releaseURLPrefix + "v1.2.3-rc.2", releaseURLPrefix + "1.2.3", releaseURLPrefix + "v1.2.3%2Bbuild",
	} {
		if _, ok := releasePageTag(link); !ok {
			t.Errorf("valid release page rejected: %s", link)
		}
	}
	for _, link := range []string{
		releaseURLPrefix + "v1", releaseURLPrefix + "v1.2.3?foo=bar",
		releaseURLPrefix + "v1.2.3#assets", releaseURLPrefix + "%2E%2E", releaseURLPrefix + "v1.2.3%2Fother",
		"https://github.com/wuekevin/JindiDrama/issues/1", "https://github.com/other/JindiDrama/releases/tag/v1.2.3",
		"https://github.com.evil.example/wuekevin/JindiDrama/releases/tag/v1.2.3",
		"https://github.com@evil.example/wuekevin/JindiDrama/releases/tag/v1.2.3", "file:///etc/passwd",
	} {
		if _, ok := releasePageTag(link); ok {
			t.Errorf("invalid release page allowed: %s", link)
		}
	}
}

func TestCheckRejectsNonStableAndInvalidReleaseData(t *testing.T) {
	for _, tc := range []struct {
		name      string
		body      string
		noRelease bool
	}{
		{"prerelease flag", `{"tag_name":"v2.0.0","prerelease":true,"draft":false}`, true},
		{"draft flag", `{"tag_name":"v2.0.0","draft":true,"prerelease":false}`, true},
		{"prerelease tag", `{"draft":false,"prerelease":false,"tag_name":"v2.0.0-rc.10"}`, true},
		{"incorrect version", `{"draft":false,"prerelease":false,"tag_name":"v02.0.0"}`, false},
		{"mismatched tag", `{"draft":false,"prerelease":false,"tag_name":"v2.0.0","html_url":"https://github.com/wuekevin/JindiDrama/releases/tag/v3.0.0"}`, false},
		{"external url", `{"draft":false,"prerelease":false,"tag_name":"v2.0.0","html_url":"https://evil.example/releases/tag/v2.0.0"}`, false},
		{"missing flag", `{"tag_name":"v2.0.0","draft":false,"html_url":"https://github.com/wuekevin/JindiDrama/releases/tag/v2.0.0"}`, false},
		{"null flag", `{"tag_name":"v2.0.0","draft":null,"prerelease":false,"html_url":"https://github.com/wuekevin/JindiDrama/releases/tag/v2.0.0"}`, false},
		{"extra json", `{"tag_name":"v2.0.0"} {}`, false},
		{"oversized body", strings.Repeat(" ", maxResponse+1), false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			server := srv(200, tc.body)
			defer server.Close()
			result, err := Check(t.Context(), nil, server.URL, "v1.2.3")
			if (err == nil) != tc.noRelease || result.NoRelease != tc.noRelease ||
				result.HasUpdate || result.Latest != "" || result.URL != "" {
				t.Fatalf("result = %+v, err = %v", result, err)
			}
		})
	}
}

func TestCheckNeverOffersDowngradeAndPreservesUTF8(t *testing.T) {
	notes := strings.Repeat("更新🎬", maxNotes)
	body, err := json.Marshal(map[string]any{
		"draft": false, "prerelease": false,
		"tag_name": "v1.2.3+build", "html_url": releaseURLPrefix + "v1.2.3%2Bbuild", "body": notes,
	})
	if err != nil {
		t.Fatal(err)
	}
	server := srv(200, string(body))
	defer server.Close()
	for _, installed := range []string{"v1.2.3+older", "v2.0.0"} {
		result, err := Check(t.Context(), nil, server.URL, installed)
		if err != nil || result.HasUpdate || result.URL != "" || result.Notes != "" || result.NotesTruncated {
			t.Fatalf("unexpected downgrade or equal-version link: %+v, %v", result, err)
		}
	}
	result, err := Check(t.Context(), nil, server.URL, "v1.2.3-rc.10")
	if err != nil || !result.HasUpdate || result.URL != releaseURLPrefix+"v1.2.3+build" ||
		!result.NotesTruncated || !utf8.ValidString(result.Notes) || len([]rune(result.Notes)) != maxNotes {
		t.Fatalf("expected a stable release page and bounded UTF-8 notes, got version %q, %v", result.Latest, err)
	}
}

func TestReleaseNotesExactlyAtLimitAreComplete(t *testing.T) {
	const tag = "v1.2.3"
	notes := strings.Repeat("剧", maxNotes)
	result, err := releaseResult(Result{}, release{Tag: tag, URL: releaseURLPrefix + tag, Body: notes}, "v1.2.2", tag)
	if err != nil || !result.HasUpdate || result.Notes != notes || result.NotesTruncated {
		t.Fatalf("notes at the limit: update=%v length=%d truncated=%v err=%v",
			result.HasUpdate, len([]rune(result.Notes)), result.NotesTruncated, err)
	}
}

func TestCheckDoesNotFollowRedirect(t *testing.T) {
	target := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		t.Error("update checker followed an HTTP redirect")
	}))
	defer target.Close()
	redirect := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		http.Redirect(w, r, target.URL, http.StatusFound)
	}))
	defer redirect.Close()
	if _, err := Check(t.Context(), nil, redirect.URL, "1.2.3"); err == nil {
		t.Fatal("redirect must be reported as a failed check")
	}
}

func TestCheckPreviewSelectsHighestAcrossPages(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, req *http.Request) {
		if req.URL.Query().Get("per_page") != "20" {
			t.Errorf("missing page size: %v", req.URL)
		}
		switch req.URL.Query().Get("page") {
		case "1":
			w.Header().Set("Link", `<https://example.invalid/releases?page=2>; rel="next"`)
			_, _ = w.Write([]byte(`[
				{"tag_name":"v9.0.0","draft":true,"prerelease":false},
				{"tag_name":"v8.0.0","draft":false,"prerelease":true},
				{"tag_name":"v7.0.0-rc.1","draft":false,"prerelease":true,"html_url":"https://example.invalid/v7.0.0-rc.1"},
				{"tag_name":"v2.0.0-rc.2","draft":false,"prerelease":true,"html_url":"` + releaseURLPrefix + `v2.0.0-rc.2"},
				{"tag_name":"v1.5.0","draft":false,"prerelease":false,"html_url":"` + releaseURLPrefix + `v1.5.0"}
			]`))
		case "2":
			_, _ = w.Write([]byte(`[
				{"tag_name":"v2.0.0-rc.10","draft":false,"prerelease":true,"html_url":"` + releaseURLPrefix + `v2.0.0-rc.10","body":"preview"}
			]`))
		default:
			t.Errorf("unexpected page: %v", req.URL)
			w.WriteHeader(http.StatusBadRequest)
		}
	}))
	defer server.Close()

	result, err := CheckPreview(t.Context(), nil, server.URL, "v1.5.0")
	if err != nil || !result.HasUpdate || !result.Preview || result.Latest != "v2.0.0-rc.10" ||
		result.URL != releaseURLPrefix+"v2.0.0-rc.10" || result.Notes != "preview" {
		t.Fatalf("preview = %+v, %v", result, err)
	}
	result, err = CheckPreview(t.Context(), nil, server.URL, "v2.0.0-rc.11")
	if err != nil || result.HasUpdate || result.URL != "" {
		t.Fatalf("preview should not downgrade: %+v, %v", result, err)
	}
}

func TestCheckPreviewOffersStablePromotion(t *testing.T) {
	server := srv(200, `[
		{"tag_name":"v2.0.0-rc.10","draft":false,"prerelease":true,"html_url":"`+releaseURLPrefix+`v2.0.0-rc.10"},
		{"tag_name":"v2.0.0","draft":false,"prerelease":false,"html_url":"`+releaseURLPrefix+`v2.0.0"}
	]`)
	defer server.Close()
	result, err := CheckPreview(t.Context(), nil, server.URL, "v2.0.0-rc.10")
	if err != nil || !result.HasUpdate || result.Preview || result.Latest != "v2.0.0" {
		t.Fatalf("preview should offer the stable promotion: %+v, %v", result, err)
	}
}

func TestCheckPreviewRejectsUnsafeOrIncompleteResults(t *testing.T) {
	for _, tc := range []struct {
		name, body, link string
		wantEmpty        bool
	}{
		{"empty", "[]", "", true},
		{"null", "null", "", false},
		{"missing flag", `[{"tag_name":"v2.0.0","draft":false}]`, "", false},
		{"unsafe winner", `[{"tag_name":"v2.0.0-rc.2","draft":false,"prerelease":true,"html_url":"https://example.invalid/v2.0.0-rc.2"}]`, "", false},
		{"pagination limit", "[]", `<https://example.invalid>; rel="next"`, false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
				w.Header().Set("Link", tc.link)
				_, _ = w.Write([]byte(tc.body))
			}))
			defer server.Close()
			result, err := CheckPreview(t.Context(), nil, server.URL, "v1.0.0")
			if (err == nil) != tc.wantEmpty || result.NoRelease != tc.wantEmpty || result.URL != "" || result.HasUpdate {
				t.Fatalf("result = %+v, err = %v", result, err)
			}
		})
	}
}
