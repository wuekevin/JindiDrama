package update

import (
	"bytes"
	"context"
	"crypto/sha256"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"testing"
	"testing/iotest"
	"time"
)

func TestSelectUpdateAsset(t *testing.T) {
	mac := releaseAsset{17, "JindiDrama-macos-universal.zip", "uploaded", 3, fmt.Sprintf("sha256:%x", sha256.Sum256([]byte("zip")))}
	win := mac
	win.ID, win.Name = 31, "JindiDrama-amd64-installer.exe"
	entries := []releaseAsset{mac, win}
	for _, tc := range []struct {
		system, arch string
		id           int64
	}{{"darwin", "arm64", 17}, {"darwin", "amd64", 17}, {"windows", "amd64", 31}} {
		if asset := selectAsset(entries, tc.system, tc.arch); asset == nil || asset.id != tc.id {
			t.Fatalf("%s/%s: %+v", tc.system, tc.arch, asset)
		}
	}
	missingDigest := mac
	missingDigest.Digest = ""
	if selectAsset(entries, "linux", "amd64") != nil ||
		selectAsset([]releaseAsset{missingDigest}, "darwin", "arm64") != nil ||
		selectAsset([]releaseAsset{mac, mac}, "darwin", "arm64") != nil {
		t.Fatal("accepted unsupported, unsigned by digest, or ambiguous download")
	}
}

func TestUpdateDownloadSizeAndDigest(t *testing.T) {
	for _, tc := range []struct{ body, failure string }{
		{"zip", ""}, {"bad", "SHA-256"}, {"zi", "大小"}, {"zipp", "大小"},
	} {
		t.Run(tc.body, func(t *testing.T) {
			server := srv(http.StatusOK, tc.body)
			defer server.Close()
			asset := Asset{size: 3, digest: sha256.Sum256([]byte("zip"))}
			var staged bytes.Buffer
			err := asset.download(context.Background(), &staged, server.Client(), server.URL)
			if tc.failure == "" {
				if err != nil || staged.String() != tc.body {
					t.Fatalf("download: %q, %v", staged.String(), err)
				}
			} else if err == nil || !strings.Contains(err.Error(), tc.failure) {
				t.Fatalf("want size/hash failure, got %v", err)
			}
		})
	}
}

func TestUpdateDownloadHTTPFailure(t *testing.T) {
	for _, tc := range []struct {
		name          string
		status        int
		header, value string
		want          string
		wait          time.Duration
		body          string
	}{
		{"rate limited", http.StatusTooManyRequests, "", "", "下载请求过于频繁", time.Minute, ""},
		{"primary limit", http.StatusForbidden, "X-RateLimit-Remaining", "0", "下载请求过于频繁", time.Minute, ""},
		{"secondary limit", http.StatusForbidden, "Retry-After", "17", "下载请求过于频繁", 17 * time.Second, ""},
		{"secondary limit body", http.StatusForbidden, "X-RateLimit-Remaining", "12", "下载请求过于频繁", time.Minute,
			`{"message":"You have exceeded a secondary rate limit. private response"}`},
		{"permission JSON", http.StatusForbidden, "", "", "确认访问权限", 0,
			`{"message":"Resource not accessible. private response","documentation_url":"https://docs.github.com/#secondary-rate-limits"}`},
		{"forbidden", http.StatusForbidden, "X-RateLimit-Remaining", "10", "确认访问权限", 0, ""},
		{"unauthorized", http.StatusUnauthorized, "", "", "确认访问权限", 0, ""},
		{"unavailable", http.StatusServiceUnavailable, "", "", "下载服务暂时不可用", 0, ""},
		{"missing", http.StatusNotFound, "", "", "重新检查更新", 0, ""},
		{"removed", http.StatusGone, "", "", "重新检查更新", 0, ""},
		{"redirect refused", http.StatusFound, "", "", "前往发布页下载", 0, ""},
	} {
		t.Run(tc.name, func(t *testing.T) {
			server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
				if tc.header != "" {
					w.Header().Set(tc.header, tc.value)
				}
				body := tc.body
				if body != "" {
					w.Header().Set("Content-Type", "application/json")
				} else {
					body = "private response"
				}
				w.WriteHeader(tc.status)
				_, _ = io.WriteString(w, body)
			}))
			defer server.Close()
			var staged bytes.Buffer
			asset := Asset{size: 3}
			before := time.Now()
			err := asset.download(context.Background(), &staged, server.Client(), server.URL)
			var limited DownloadRateLimitError
			if errors.As(err, &limited) != (tc.wait > 0) {
				t.Fatalf("download returned unexpected rate limit result: %v", err)
			}
			if tc.wait > 0 && (limited.RetryAt.Before(before.Add(tc.wait)) || limited.RetryAt.After(time.Now().Add(tc.wait))) {
				t.Fatalf("retry deadline %v does not reflect wait %v after request", limited.RetryAt, tc.wait)
			}
			if err == nil || !strings.Contains(err.Error(), tc.want) || strings.Contains(err.Error(), "private response") {
				t.Fatalf("want %q, got %v", tc.want, err)
			}
			if staged.Len() != 0 {
				t.Fatalf("wrote failed response to staging file: %q", staged.String())
			}
		})
	}
}

func TestUpdateDownloadStalledForbiddenBody(t *testing.T) {
	for _, tc := range []struct {
		name         string
		cancelOnRead bool
	}{{"classification timeout", false}, {"user cancellation", true}} {
		t.Run(tc.name, func(t *testing.T) {
			server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, req *http.Request) {
				w.Header().Set("Content-Type", "application/json")
				w.WriteHeader(http.StatusForbidden)
				_, _ = io.WriteString(w, `{"message":`)
				w.(http.Flusher).Flush()
				<-req.Context().Done()
			}))
			defer server.Close()
			ctx, cancel := context.WithCancel(t.Context())
			defer cancel()
			client := server.Client()
			client.Timeout = gitHubErrorBodyTimeout + 4*time.Second
			if tc.cancelOnRead {
				base := client.Transport
				client.Transport = downloadTestTransport(func(req *http.Request) (*http.Response, error) {
					response, err := base.RoundTrip(req)
					if err == nil {
						response.Body = cancelReadBody{response.Body, cancel}
					}
					return response, err
				})
			}
			asset := Asset{size: 3}
			var staged bytes.Buffer
			start := time.Now()
			err := asset.download(ctx, &staged, client, server.URL)
			if tc.cancelOnRead {
				if !errors.Is(err, context.Canceled) {
					t.Fatalf("canceled response inspection: %v", err)
				}
			} else if err == nil || !strings.Contains(err.Error(), "确认访问权限") ||
				time.Since(start) >= gitHubErrorBodyTimeout+2*time.Second {
				t.Fatalf("stalled response inspection: %v after %v", err, time.Since(start))
			}
			if staged.Len() != 0 {
				t.Fatalf("error response produced %d staged bytes", staged.Len())
			}
		})
	}
}

type cancelReadBody struct {
	io.ReadCloser
	cancel context.CancelFunc
}

func (r cancelReadBody) Read(p []byte) (int, error) {
	r.cancel()
	return r.ReadCloser.Read(p)
}

type downloadTestWriter func([]byte) (int, error)

func (w downloadTestWriter) Write(p []byte) (int, error) { return w(p) }

func TestUpdateDownloadWriteFailure(t *testing.T) {
	server := srv(http.StatusOK, "zip")
	defer server.Close()
	asset := Asset{size: 3}
	for _, tc := range []struct {
		name   string
		err    error
		cancel bool
	}{
		{"write error", errors.New("write /private/staging: disk full"), false},
		{"short write", nil, false},
		{"write error with concurrent cancellation", errors.New("write /private/staging: disk full"), true},
	} {
		t.Run(tc.name, func(t *testing.T) {
			ctx, cancel := context.WithCancel(context.Background())
			defer cancel()
			writer := downloadTestWriter(func([]byte) (int, error) {
				if tc.cancel {
					cancel()
				}
				return 1, tc.err
			})
			err := asset.download(ctx, writer, server.Client(), server.URL)
			if err == nil || err.Error() != "无法写入更新文件，请检查保存位置和可用空间" {
				t.Fatalf("want safe write failure, got %v", err)
			}
		})
	}
}

type downloadTestTransport func(*http.Request) (*http.Response, error)

func (f downloadTestTransport) RoundTrip(req *http.Request) (*http.Response, error) { return f(req) }

func TestUpdateDownloadNetworkFailure(t *testing.T) {
	asset := Asset{size: 3}
	for _, tc := range []struct {
		name string
		err  error
		want string
	}{
		{"timeout", context.DeadlineExceeded, "下载更新超时"},
		{"connection", errors.New("private connection failure"), "无法连接到 GitHub"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			client := &http.Client{Transport: downloadTestTransport(func(*http.Request) (*http.Response, error) {
				return nil, tc.err
			})}
			err := asset.download(context.Background(), io.Discard, client, "https://test.invalid/asset")
			if err == nil || !strings.Contains(err.Error(), tc.want) || strings.Contains(err.Error(), "private") {
				t.Fatalf("want safe %q error, got %v", tc.want, err)
			}

			ctx, cancel := context.WithCancel(context.Background())
			cancel()
			if err := asset.download(ctx, io.Discard, client, "https://test.invalid/asset"); !errors.Is(err, context.Canceled) {
				t.Fatalf("want cancellation, got %v", err)
			}

			concurrent, cancelConcurrent := context.WithCancel(context.Background())
			defer cancelConcurrent()
			client.Transport = downloadTestTransport(func(*http.Request) (*http.Response, error) {
				cancelConcurrent()
				return nil, tc.err
			})
			if err := asset.download(concurrent, io.Discard, client, "https://test.invalid/asset"); err == nil || !strings.Contains(err.Error(), tc.want) {
				t.Fatalf("want %q with cancellation, got %v", tc.want, err)
			}
		})
	}
}

func TestUpdateDownloadBodyTimeout(t *testing.T) {
	client := &http.Client{Transport: downloadTestTransport(func(*http.Request) (*http.Response, error) {
		return &http.Response{
			StatusCode:    http.StatusOK,
			ContentLength: -1,
			Body:          io.NopCloser(iotest.ErrReader(context.DeadlineExceeded)),
		}, nil
	})}
	asset := Asset{size: 3}
	err := asset.download(context.Background(), io.Discard, client, "https://test.invalid/asset")
	if err == nil || !strings.Contains(err.Error(), "下载更新超时") {
		t.Fatalf("want timeout in response body, got %v", err)
	}
}

func TestUpdateDownloadRechecksCooldownBeforeRedirect(t *testing.T) {
	var deadline time.Time
	client := assetClient(func() time.Time { return deadline })
	transport := client.Transport.(retryTransport)
	calls := 0
	transport.RoundTripper = downloadTestTransport(func(req *http.Request) (*http.Response, error) {
		calls++
		if req.URL.Host != "api.github.com" {
			t.Fatalf("unexpected request during cooldown: %s", req.URL.Host)
		}
		deadline = time.Now().Add(time.Minute)
		header := http.Header{"Location": {"https://release-assets.githubusercontent.com/archive.zip"}}
		return &http.Response{StatusCode: http.StatusFound, Header: header, Body: http.NoBody}, nil
	})
	client.Transport = transport
	asset := Asset{size: 3}
	var staged bytes.Buffer
	var limited DownloadRateLimitError
	err := asset.download(t.Context(), &staged, client, DefaultPreviewAPI+"/assets/17")
	if !errors.As(err, &limited) || !limited.RetryAt.Equal(deadline) || calls != 1 || staged.Len() != 0 {
		t.Fatalf("redirect cooldown = %v, requests %d, staged %d bytes", err, calls, staged.Len())
	}
}

func TestUpdateRedirectPolicy(t *testing.T) {
	redirect := assetClient(nil).CheckRedirect
	for _, tc := range []struct {
		link    string
		hops    int
		allowed bool
	}{
		{"https://release-assets.githubusercontent.com/path?key=1", 1, true},
		{"https://objects.githubusercontent.com/path", 2, true},
		{"https://release-assets.githubusercontent.com/path", 4, false},
		{"https://release-assets.githubusercontent.com.evil.test/path", 1, false},
		{"https://release-assets.githubusercontent.com@evil.test/path", 1, false},
		{"http://objects.githubusercontent.com/path", 1, false},
	} {
		u, err := url.Parse(tc.link)
		if err != nil {
			t.Fatal(err)
		}
		if got := redirect(&http.Request{URL: u}, make([]*http.Request, tc.hops)) == nil; got != tc.allowed {
			t.Errorf("%v: allowed=%v", tc, got)
		}
	}
}

func TestVerifySavedChecksReleaseBytes(t *testing.T) {
	asset := Asset{size: 3, digest: sha256.Sum256([]byte("zip"))}
	for _, tc := range []struct {
		body, failure string
	}{
		{"zip", ""},
		{"bad", "SHA-256"},
		{"zi", "大小"},
		{"zipp", "大小"},
	} {
		t.Run(tc.body, func(t *testing.T) {
			source := strings.NewReader(tc.body)
			err := asset.VerifySaved(t.Context(), source)
			if tc.failure == "" && err != nil || tc.failure != "" && (err == nil || !strings.Contains(err.Error(), tc.failure)) {
				t.Errorf("verification error: %v, want %q", err, tc.failure)
			}
		})
	}
	source := strings.NewReader("zip and ignored rest")
	if err := asset.VerifySaved(t.Context(), source); err == nil || source.Len() != len("and ignored rest") {
		t.Errorf("readback did not stop after size + 1: %v, remaining=%d", err, source.Len())
	}
	ctx, cancel := context.WithCancel(t.Context())
	cancel()
	if err := asset.VerifySaved(ctx, source); !errors.Is(err, context.Canceled) {
		t.Errorf("cancelled readback: %v", err)
	}
	if err := asset.VerifySaved(t.Context(), iotest.ErrReader(errors.New("/private/path"))); err == nil || err.Error() != "无法回读更新安装包" {
		t.Errorf("read failure: %v", err)
	}
}
