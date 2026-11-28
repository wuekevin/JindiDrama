package applecms

import (
	"context"
	"crypto/sha256"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"net/url"
	"slices"
	"strconv"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"jindi-drama/internal/provider"
)

const wideID = "90071992547409931234"

func fixtureProvider(t *testing.T, endpoint string, client *http.Client) *Provider {
	t.Helper()
	u, err := url.Parse(endpoint)
	if err != nil {
		t.Fatal(err)
	}
	return New(*u, client, func(raw string) (provider.MediaSource, bool) {
		u, err := url.Parse(raw)
		if err != nil || u.Scheme != "https" {
			return provider.MediaSource{}, false
		}
		if strings.HasSuffix(u.Path, ".mp4") {
			return provider.MediaSource{Src: raw, Type: "video/mp4"}, true
		}
		if strings.HasSuffix(u.Path, ".webm") {
			return provider.MediaSource{Src: raw, Type: "video/webm"}, true
		}
		return provider.MediaSource{}, false
	})
}

func TestRouteNamesKeepSourcePositionsAndIgnoreInformationalErrors(t *testing.T) {
	p := fixtureProvider(t, "https://catalog.example.test/vod", http.DefaultClient)
	const routes = "1$https://media.example.test/main.mp4$$$1$http://media.example.test/blocked.mp4$$$1$https://media.example.test/main.mp4#1$https://media.example.test/backup.webm"
	for _, test := range []struct {
		name, metadata string
		want           []string
	}{
		{"parallel groups", `" 主线路 $$$不可播$$$备用线路_2 "`, []string{"主线路", "备用线路_2"}},
		{"filtered JSON", `"主线路（备用）,不可播,CDN A+B"`, []string{"主线路（备用）", "CDN A+B"}},
		{"combining accent", `"Cafe\u0301$$$不可播$$$备用线路"`, []string{"Cafe\u0301", "备用线路"}},
		{"mismatched", `"主线路$$$备用线路"`, []string{"", ""}},
		{"invalid names", `"https://example.test?token=secret$$$不可播$$$<b>备用</b>"`, []string{"", ""}},
		{"wrong type", `{"name":"主线路"}`, []string{"", ""}},
		{"missing", "", []string{"", ""}},
	} {
		t.Run(test.name, func(t *testing.T) {
			_, episodes := p.normalize(record{PlayURL: routes, PlayFrom: []byte(test.metadata)}, "1", "片源")
			sources := episodes[1]
			if len(sources) != 2 || sources[0].RouteName != test.want[0] || sources[1].RouteName != test.want[1] ||
				sources[0].Quality != "" || sources[1].Quality != "" {
				t.Fatalf("unexpected playback sources: %+v", sources)
			}
		})
	}
}

func TestRouteNamesRespectMediaGroupLimit(t *testing.T) {
	const primary = "主线路"
	raw := []byte(`"` + primary + strings.Repeat("$$$备用线路", maxRoutes+2) + `"`)
	names := playbackRouteNames(raw, maxRoutes+3)
	if len(names) != maxRoutes || names[0] != primary || names[maxRoutes-1] != "备用线路" {
		t.Fatalf("retained names: %q", names)
	}
	if names := playbackRouteNames(raw, maxRoutes+4); names != nil {
		t.Fatalf("mismatched names: %q", names)
	}
}

func TestCatalogPreservesIDsAndPositionsAcrossRoutes(t *testing.T) {
	const routes = "03 集$https://media.example.test/three.mp4?key=synthetic" +
		"#第2集预告$https://media.example.test/extra.mp4#第4集下$https://media.example.test/lower.mp4" +
		"#第6集上$https://media.example.test/upper.mp4#第 1 集$https://media.example.test/one.m3u8" +
		"$$$3\u3000期$https://media.example.test/three.webm#03$https://media.example.test/three.mp4?key=synthetic" +
		"#第\u30005话$https://media.example.test/five.webm" +
		"#0集$https://media.example.test/zero.mp4#1001期$https://media.example.test/overflow.mp4"
	var requests atomic.Int32
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		requests.Add(1)
		q := r.URL.Query()
		if r.Method != http.MethodGet || r.URL.Path != "/vod" || r.Header.Get("Accept") != "application/json" ||
			q.Get("ac") != "detail" || q.Get("at") != "json" || q.Get("token") != "qa" || q.Has("t") {
			t.Errorf("unexpected CMS request: %s %s", r.Method, r.URL)
		}
		item := fmt.Sprintf(`{"vod_id":%s,"vod_name":"<b>海岛来信</b> http://catalog.example.test/vod?access=private","type_id":"007","vod_actor":"<b>林舟</b>，雨岚、林舟; &lt;i&gt;Anne  Marie&lt;/i&gt;，https://example.test/a?key=private","vod_director":"顾远、顾远","type_name":"剧情 <a href='https://media.example.test/a?sig=private'>HTTPS&#58;//media.example.test/a?sig=private&amp;key=hidden</a>","vod_content":"<p>海岛 &amp; 信</p> https://catalog.example.test/vod?access=private","vod_total":"6","vod_play_url":%q}`, wideID, routes)
		if q.Has("ids") {
			if q.Get("ids") != wideID || q.Has("pg") || q.Has("wd") {
				t.Errorf("unexpected detail query: %s", r.URL)
			}
			_, _ = fmt.Fprintf(w, `{"code":"1","list":[%s]}`, item)
			return
		}
		if q.Get("pg") != "1" || (q.Has("wd") && q.Get("wd") != "海岛 & 信") {
			t.Errorf("unexpected list query: %s", r.URL)
		}
		_, _ = fmt.Fprintf(w, `{"code":1,"page":"1","list":[%s,{"vod_id":"007","vod_name":"另一部"},{"vod_id":%q,"vod_name":"重项"},{"vod_id":1e4,"vod_name":"无效编号"}]}`, item, wideID)
	}))
	t.Cleanup(server.Close)
	endpoint := server.URL + "/vod?token=qa&t=old&ids=old&ac=old&pg=2&wd=old&at=old"
	p := fixtureProvider(t, endpoint, server.Client())
	home, err := p.Home(t.Context())
	if err != nil || len(home) != 2 {
		t.Fatalf("home = %+v, %v", home, err)
	}
	drama := home[0]
	if !strings.HasSuffix(drama.ID, ":"+wideID) || !strings.HasSuffix(home[1].ID, ":007") ||
		drama.Title != "海岛来信" || drama.Summary != "海岛 & 信" || len(drama.Tags) != 1 || drama.Tags[0] != "剧情" ||
		drama.EpisodeCount != 6 || drama.UpdatedTo != 5 || drama.AllowExport || drama.IsNewToday {
		t.Fatalf("unexpected home metadata: %+v", home)
	}
	if feed, err := p.HomeFeed(t.Context()); err != nil || feed.CatalogLabel != "片源目录" || len(feed.TodayNew) != 0 || len(feed.Rankings.Hot) != 0 || requests.Load() != 1 {
		t.Fatalf("unexpected CMS feed: %+v, %v", feed, err)
	}
	search, err := p.Search(t.Context(), " 海岛 & 信 ")
	if err != nil || len(search) != 2 || search[0].ID != drama.ID {
		t.Fatalf("search = %+v, %v", search, err)
	}
	detail, err := p.Drama(t.Context(), drama.ID)
	if err != nil || detail.Title != drama.Title || detail.Summary != drama.Summary || !slices.Equal(detail.Tags, drama.Tags) {
		t.Fatalf("detail metadata = %+v, %v", detail, err)
	}
	combined, err := p.CatalogDetail(t.Context(), drama.ID)
	if err != nil || combined.Drama.ID != drama.ID || combined.GenreID != "7" || len(combined.Episodes) != 6 {
		t.Fatalf("combined detail = %+v, %v", combined, err)
	}
	if !slices.Equal(combined.Cast, []string{"林舟", "雨岚", "Anne Marie"}) ||
		!slices.Equal(combined.Directors, []string{"顾远"}) {
		t.Fatalf("unexpected credits: %+v, %+v", combined.Cast, combined.Directors)
	}
	episodes := combined.Episodes
	for index, ep := range episodes {
		if ep.Index != index+1 || ep.DramaID != drama.ID || ep.Available != (ep.Index == 3 || ep.Index == 5) {
			t.Fatalf("unexpected episode at index %d: %+v", index, ep)
		}
	}
	ticket, err := p.ResolvePlayback(t.Context(), drama.ID, 3)
	expiry, expiryErr := time.Parse(time.RFC3339, ticket.ExpiresAt)
	if err != nil || ticket.Kind != "authorized" || ticket.EpisodeID != episodes[2].ID || len(ticket.Sources) != 2 ||
		ticket.Sources[0].Type != "video/mp4" || ticket.Sources[1].Type != "video/webm" ||
		expiryErr != nil || !expiry.After(time.Now()) || time.Until(expiry) > ticketLifetime {
		t.Fatalf("unexpected ticket: %+v, %v", ticket, err)
	}
	if _, err := p.ResolvePlayback(t.Context(), drama.ID, 2); !errors.Is(err, provider.ErrEpisodeUnavailable) {
		t.Fatalf("hole resolved: %v", err)
	}
	changed := fixtureProvider(t, server.URL+"/vod?token=changed", server.Client())
	if _, err = changed.Drama(t.Context(), drama.ID); !errors.Is(err, provider.ErrNotFound) || requests.Load() != 6 {
		t.Fatalf("ID crossed source boundary: %v, %d requests", err, requests.Load())
	}
}

func TestCatalogKeepsApplicationQueryParametersAuthoritative(t *testing.T) {
	operator := url.Values{"year": {"2020-2024"}, "token": {"fixture"}, "metadata[]": {"kept"}, "metadata[unfinished": {"kept"}, "ids-extra[]": {"kept"}}
	legacy := url.Values{
		"ac[]": {"list"}, "at[0]": {"xml"}, "pg[]": {"99"}, " t": {"6"},
		"t[]": {"9"}, "wd[term]": {"injected"}, "ids\x00suffix": {"99"}, "ids[]": {"99"},
		"ids[unfinished": {"99"},
	}
	for key, values := range operator {
		legacy[key] = values
	}
	steps := []url.Values{
		{"ac": {"detail"}, "pg": {"1"}},
		{"ac": {"detail"}, "pg": {"1"}, "wd": {"海岛"}},
		{"ac": {"list"}, "pg": {"1"}},
		{"ac": {"detail"}, "pg": {"2"}, "t": {"7"}},
		{"ac": {"detail"}, "ids": {"42"}},
	}
	var calls atomic.Int32
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		step := int(calls.Add(1)) - 1
		if step >= len(steps) {
			t.Errorf("unexpected additional request %d", step+1)
			http.Error(w, "unexpected request", http.StatusBadRequest)
			return
		}
		want := steps[step]
		want.Set("at", "json")
		for key, values := range operator {
			want[key] = values
		}
		if got := r.URL.RawQuery; got != want.Encode() {
			t.Errorf("request %d query = %q, want %q", step+1, got, want.Encode())
		}
		page := want.Get("pg")
		if page == "" {
			page = "1"
		}
		_, _ = fmt.Fprintf(w, `{"code":1,"page":%s,"class":[{"type_id":7,"type_name":"剧情"}],"list":[{"vod_id":42,"vod_name":"海岛","type_id":7}]}`, page)
	}))
	t.Cleanup(server.Close)
	legacyURL := server.URL + "/vod?" + legacy.Encode()
	fingerprint := sha256.Sum256([]byte(legacyURL))
	legacyID := fmt.Sprintf("apple-cms:%x:42", fingerprint[:16])
	p := fixtureProvider(t, legacyURL+"&ac=old&t=old", server.Client())
	if home, err := p.Home(t.Context()); err != nil || len(home) != 1 || home[0].ID != legacyID {
		t.Fatalf("legacy identifier changed: home=%+v, error=%v, want %s", home, err, legacyID)
	}
	if _, err := p.Search(t.Context(), "海岛"); err != nil {
		t.Fatal(err)
	}
	if _, err := p.CatalogGenres(t.Context()); err != nil {
		t.Fatal(err)
	}
	if _, err := p.CatalogGenrePage(t.Context(), "7", 2); err != nil {
		t.Fatal(err)
	}
	if drama, err := p.Drama(t.Context(), legacyID); err != nil || drama.ID != legacyID || calls.Load() != int32(len(steps)) {
		t.Fatalf("legacy detail=%+v error=%v requests=%d", drama, err, calls.Load())
	}
}

func TestCatalogCompletionPageUsesAndChecksTheUpstreamFilter(t *testing.T) {
	for _, test := range []struct {
		name, completion, preset, flag, record string
		want                                   error
	}{
		{"finished", "finished", "", "1", `"vod_isend":1`, nil},
		{"ongoing", "ongoing", "", "0", `"vod_isend":"0"`, nil},
		{"wrong state", "finished", "", "1", `"vod_isend":0`, errCompletionMismatch},
		{"unknown state", "ongoing", "", "0", `"vod_isend":null`, errCompletionMismatch},
		{"missing state", "finished", "", "1", `"vod_total":2`, errCompletionMismatch},
		{"matching configured state", "finished", "&isend=1", "1", `"vod_isend":1`, nil},
		{"repeated state is preserved", "ongoing", "&isend=1&isend=0", "1", `"vod_isend":1`, errCompletionMismatch},
		{"PHP array state is preserved", "ongoing", "&isend=1&isend%5B%5D=0", "1", `"vod_isend":"0"`, nil},
		{"leading space PHP key is preserved", "ongoing", "&isend=1&%20isend%5Bx%5D=0", "1", `"vod_isend":1`, errCompletionMismatch},
		{"invalid filter", "0", "", "", "", errInvalidCompletion},
	} {
		t.Run(test.name, func(t *testing.T) {
			var calls atomic.Int32
			server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				calls.Add(1)
				q := r.URL.Query()
				preset, err := url.ParseQuery(strings.TrimPrefix(test.preset, "&"))
				if err != nil {
					t.Errorf("invalid test preset: %v", err)
				}
				for key, values := range preset {
					if !slices.Equal(q[key], values) {
						t.Errorf("fixed %s changed: got %v, want %v", key, q[key], values)
					}
				}
				if q.Get("wd") != "海岛" || q.Get("pg") != "2" || q.Get("isend") != test.flag ||
					q.Get("ac") != "detail" || q.Get("token") != "fixture" {
					t.Errorf("unexpected query: %v", q)
				}
				_, _ = fmt.Fprintf(w, `{"code":1,"page":2,"pagecount":3,"list":[{"vod_id":9,"vod_status":0},{"vod_id":"bad","vod_name":"坏行"},{"vod_id":42,"vod_name":"海岛",%s}]}`, test.record)
			}))
			t.Cleanup(server.Close)
			p := fixtureProvider(t, server.URL+"?token=fixture"+test.preset, server.Client())
			page, err := p.CatalogCompletionPage(t.Context(), " 海岛 ", 2, test.completion)
			if !errors.Is(err, test.want) {
				t.Fatalf("page=%+v error=%v, want %v", page, err, test.want)
			}
			if test.want == nil && (page.Page != 2 || !page.HasMore || len(page.Entries) != 1 || page.Entries[0].Title != "海岛") {
				t.Fatalf("unexpected page: %+v", page)
			}
			if test.want != nil && len(page.Entries) != 0 {
				t.Fatalf("unexpected results after error: %+v", page)
			}
			if test.want == errInvalidCompletion && calls.Load() != 0 {
				t.Fatal("invalid filter sent upstream request")
			}
		})
	}
}

func TestCatalogYearPageUsesAndChecksCombinedFilters(t *testing.T) {
	for _, test := range []struct {
		name, preset, completion, requestYear, requestCompletion, rows string
		year                                                           int
		want                                                           error
	}{
		{"year only", "", "", "2024", "", `{"vod_id":42,"vod_name":"海岛","vod_year":2024}`, 2024, nil},
		{"completed year", "", "finished", "2024", "1", `{"vod_id":42,"vod_name":"海岛","vod_year":"2024","vod_isend":1}`, 2024, nil},
		{"ongoing year", "", "ongoing", "2024", "0", `{"vod_id":42,"vod_name":"海岛","vod_year":"2024","vod_isend":"0"}`, 2024, nil},
		{"year mismatch", "", "", "2024", "", `{"vod_id":42,"vod_name":"海岛","vod_year":2023}`, 2024, errYearMismatch},
		{"missing year", "", "", "2024", "", `{"vod_id":42,"vod_name":"海岛"}`, 2024, errYearMismatch},
		{"fixed year preserved", "&year=2024", "", "2024", "", `{"vod_id":42,"vod_name":"海岛","vod_year":2024}`, 2024, nil},
		{"unrecognized range preserved and checked", "&year=2020..2024", "", "2020..2024", "", `{"vod_id":42,"vod_name":"海岛","vod_year":2023}`, 2024, errYearMismatch},
		{"ambiguous range keys remain intact", "&year=2020-2024&year%5B%5D=2023", "", "2020-2024", "", `{"vod_id":42,"vod_name":"海岛","vod_year":2023}`, 2024, errYearMismatch},
		{"repeated year preserved and checked", "&year=2023&year=2024", "", "2023", "", `{"vod_id":42,"vod_name":"海岛","vod_year":2023}`, 2024, errYearMismatch},
		{"PHP array year response is checked", "&year=2023&year%5B%5D=2024", "", "2023", "", `{"vod_id":42,"vod_name":"海岛","vod_year":2023}`, 2024, errYearMismatch},
		{"NUL PHP key is preserved", "&year=2023&year%00extra=2024", "", "2023", "", `{"vod_id":42,"vod_name":"海岛","vod_year":2024}`, 2024, nil},
		{"completion mismatch", "", "finished", "2024", "1", `{"vod_id":42,"vod_name":"海岛","vod_year":2024,"vod_isend":0}`, 2024, errCompletionMismatch},
		{"invalid year", "", "", "", "", "", 24, errInvalidYear},
		{"invalid completion", "", "0", "", "", "", 2024, errInvalidCompletion},
	} {
		t.Run(test.name, func(t *testing.T) {
			var calls atomic.Int32
			server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				calls.Add(1)
				q := r.URL.Query()
				preset, err := url.ParseQuery(strings.TrimPrefix(test.preset, "&"))
				if err != nil {
					t.Errorf("invalid test preset: %v", err)
				}
				for key, values := range preset {
					if !slices.Equal(q[key], values) {
						t.Errorf("fixed %s changed: got %v, want %v", key, q[key], values)
					}
				}
				if q.Get("ac") != "detail" || q.Get("year") != test.requestYear || q.Get("wd") != "海岛" ||
					q.Get("pg") != "2" || q.Get("isend") != test.requestCompletion || q.Get("token") != "fixture" {
					t.Errorf("unexpected query: %v", q)
				}
				_, _ = fmt.Fprintf(w, `{"code":1,"page":2,"pagecount":3,"list":[{"vod_id":3,"vod_status":0},%s]}`, test.rows)
			}))
			t.Cleanup(server.Close)
			p := fixtureProvider(t, server.URL+"?token=fixture"+test.preset, server.Client())
			page, err := p.CatalogYearPage(t.Context(), " 海岛 ", 2, test.year, test.completion)
			if !errors.Is(err, test.want) {
				t.Fatalf("page=%+v error=%v, want %v", page, err, test.want)
			}
			wantCalls := int32(1)
			if test.want == errInvalidYear || test.want == errInvalidCompletion {
				wantCalls = 0
			}
			if calls.Load() != wantCalls {
				t.Fatalf("upstream calls = %d, want %d", calls.Load(), wantCalls)
			}
			if err == nil && (page.Page != 2 || !page.HasMore || len(page.Entries) != 1 || page.Entries[0].Title != "海岛") {
				t.Fatalf("unexpected page: %+v", page)
			}
			if err != nil && len(page.Entries) != 0 {
				t.Fatalf("partial page after error: %+v", page)
			}
		})
	}
}

func TestConflictingFixedCatalogFiltersReturnEmptyWithoutRequest(t *testing.T) {
	for _, tt := range []struct {
		name, preset, completion string
		year                     int
	}{
		{"fixed year", "year=2023", "", 2024},
		{"fixed completed", "isend=1", "ongoing", 0},
		{"fixed ongoing", "isend=0", "finished", 0},
		{"conflicting completion with matching year", "year=2024&isend=1", "ongoing", 2024},
		{"conflicting year with matching completion", "year=2023&isend=1", "finished", 2024},
	} {
		t.Run(tt.name, func(t *testing.T) {
			var calls atomic.Int32
			server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				calls.Add(1)
				query := r.URL.Query()
				_, _ = fmt.Fprintf(w, `{"code":1,"page":2,"pagecount":7,"list":[{"vod_id":42,"vod_name":"海岛","vod_year":%q,"vod_isend":%q}]}`,
					query.Get("year"), query.Get("isend"))
			}))
			t.Cleanup(server.Close)
			p := fixtureProvider(t, server.URL+"?"+tt.preset, server.Client())
			var page CatalogPage
			var err error
			if tt.year != 0 {
				page, err = p.CatalogYearPage(t.Context(), "海岛", 2, tt.year, tt.completion)
			} else {
				page, err = p.CatalogCompletionPage(t.Context(), "海岛", 2, tt.completion)
			}
			if calls.Load() != 0 || err != nil || page.Page != 2 || page.HasMore || page.Entries == nil || len(page.Entries) != 0 {
				t.Fatalf("expected empty second page without a request, got page %+v, %d requests, error %v", page, calls.Load(), err)
			}
		})
	}
}

func TestCatalogYearRangeNarrowsAndRestoresTheUpstreamFilter(t *testing.T) {
	for _, fixed := range []string{"2020-2024", "2024-2020", "0999-2024", "2024-0000"} {
		t.Run(fixed, func(t *testing.T) {
			var calls atomic.Int32
			server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				count := calls.Add(1)
				q := r.URL.Query()
				want, rows := "2024", `{"vod_id":42,"vod_name":"海岛","vod_year":2024,"vod_isend":1}`
				if count == 2 {
					want = fixed
					rows += `,{"vod_id":43,"vod_name":"海岛前篇","vod_year":2023,"vod_isend":1}`
				}
				if !slices.Equal(q["year"], []string{want}) || q.Get("pg") != "2" ||
					q.Get("wd") != "海岛" || q.Get("isend") != "1" || q.Get("token") != "fixture" {
					t.Errorf("request %d changed scope or dropped parameters: %v", count, q)
				}
				_, _ = fmt.Fprintf(w, `{"code":1,"page":2,"pagecount":3,"list":[%s]}`, rows)
			}))
			t.Cleanup(server.Close)
			p := fixtureProvider(t, server.URL+"?token=fixture&year="+fixed, server.Client())
			page, err := p.CatalogYearPage(t.Context(), "海岛", 2, 2024, "finished")
			if err != nil || page.Page != 2 || !page.HasMore || len(page.Entries) != 1 {
				t.Fatalf("filtered page=%+v, error=%v", page, err)
			}
			page, err = p.CatalogYearPage(t.Context(), "海岛", 2, 2025, "finished")
			if err != nil || page.Page != 2 || page.HasMore || page.Entries == nil || len(page.Entries) != 0 || calls.Load() != 1 {
				t.Fatalf("outside page=%+v, error=%v, requests=%d", page, err, calls.Load())
			}
			page, err = p.CatalogCompletionPage(t.Context(), "海岛", 2, "finished")
			if err != nil || page.Page != 2 || !page.HasMore || len(page.Entries) != 2 || calls.Load() != 2 {
				t.Fatalf("cleared page=%+v, error=%v, requests=%d", page, err, calls.Load())
			}
		})
	}
}

func TestCatalogYearQueryHonorsTheV10CalendarBoundaries(t *testing.T) {
	november := time.Date(2026, time.November, 29, 12, 0, 0, 0, time.UTC)
	newYear := time.Date(2026, time.December, 31, 18, 0, 0, 0, time.UTC)
	january := time.Date(2027, time.January, 2, 0, 0, 0, 0, time.UTC)
	for _, tt := range []struct {
		name    string
		year    int
		now     time.Time
		want    string
		outside bool
	}{
		{"below V10 floor", 1899, november, "", true},
		{"V10 floor", 1900, november, "1900", false},
		{"ordinary cap", 2029, november, "2029", false},
		{"above ordinary cap", 2030, november, "", true},
		{"guaranteed within cap across zones", 2029, newYear, "2029", false},
		{"year can differ across zones", 2030, newYear, "", false},
		{"outside all time zones", 2031, newYear, "", true},
		{"inside cap after rollover", 2030, january, "2030", false},
	} {
		t.Run(tt.name, func(t *testing.T) {
			configured := url.Values{"year": {"1800-2035"}}
			if got, outside := catalogYearQuery(configured, tt.year, tt.now); got != tt.want || outside != tt.outside {
				t.Fatalf("query=%q outside=%v, want %q outside=%v", got, outside, tt.want, tt.outside)
			}
		})
	}
}

func TestCatalogYearClearingPreservesKeywordCompletionAndFixedParameters(t *testing.T) {
	for _, preset := range []string{"", "2024"} {
		t.Run("fixed year "+preset, func(t *testing.T) {
			var calls atomic.Int32
			server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				q := r.URL.Query()
				wantYear := preset
				if calls.Add(1) == 1 {
					wantYear = "2024"
				}
				if q.Get("year") != wantYear || q.Get("isend") != "1" ||
					q.Get("token") != "fixture" || q.Get("wd") != "海岛" || q.Get("pg") != "1" {
					t.Errorf("unexpected query: %v", q)
				}
				_, _ = fmt.Fprint(w, `{"code":1,"page":1,"list":[{"vod_id":42,"vod_name":"海岛","vod_year":2024,"vod_isend":1}]}`)
			}))
			t.Cleanup(server.Close)
			endpoint := server.URL + "?token=fixture"
			if preset != "" {
				endpoint += "&year=" + preset
			}
			p := fixtureProvider(t, endpoint, server.Client())
			if _, err := p.CatalogYearPage(t.Context(), "海岛", 1, 2024, "finished"); err != nil {
				t.Fatal(err)
			}
			if _, err := p.CatalogCompletionPage(t.Context(), "海岛", 1, "finished"); err != nil {
				t.Fatal(err)
			}
			if calls.Load() != 2 {
				t.Fatalf("want two requests, got %d", calls.Load())
			}
		})
	}
}

func TestCatalogDetailProjectsValidYearWithoutChangingPlayback(t *testing.T) {
	for _, test := range []struct {
		name, field string
		want        int
	}{
		{"number", `,"vod_year":2024`, 2024},
		{"padded string", `,"vod_year":" 2025 "`, 2025},
		{"missing", "", 0},
		{"null", `,"vod_year":null`, 0},
		{"fraction", `,"vod_year":2024.0`, 0},
		{"zero", `,"vod_year":"0000"`, 0},
		{"extra digits", `,"vod_year":20245`, 0},
		{"object", `,"vod_year":{"year":2024}`, 0},
		{"lower bound", `,"vod_year":1000`, 1000},
		{"upper bound", `,"vod_year":9999`, 9999},
	} {
		t.Run(test.name, func(t *testing.T) {
			server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				if r.URL.Query().Get("ids") != "42" {
					t.Errorf("unexpected query: %s", r.URL.RawQuery)
				}
				_, _ = fmt.Fprintf(w, `{"code":1,"list":[{"vod_id":42,"vod_name":"样片","vod_isend":1,"vod_play_url":"1$https://media.example.test/one.mp4"%s}]}`, test.field)
			}))
			t.Cleanup(server.Close)
			p := fixtureProvider(t, server.URL, server.Client())
			detail, err := p.CatalogDetail(t.Context(), p.idPrefix+"42")
			if err != nil || detail.Year != test.want || detail.Completion != "finished" || len(detail.Episodes) != 1 || !detail.Episodes[0].Available {
				t.Fatalf("unexpected year or playable detail: %+v, %v", detail, err)
			}
			encoded, err := json.Marshal(detail)
			if err != nil {
				t.Fatal(err)
			}
			var bridge map[string]json.RawMessage
			if err := json.Unmarshal(encoded, &bridge); err != nil {
				t.Fatal(err)
			}
			wantField := ""
			if test.want != 0 {
				wantField = strconv.Itoa(test.want)
			}
			if string(bridge["year"]) != wantField {
				t.Fatalf("unexpected bridge year: %s", encoded)
			}
		})
	}
}

func TestCatalogDetailProjectsExplicitCompletion(t *testing.T) {
	for _, test := range []struct {
		name, field, want string
	}{
		{"numeric zero", `,"vod_isend":0`, "ongoing"},
		{"numeric one", `,"vod_isend":1`, "finished"},
		{"string zero", `,"vod_isend":"0"`, "ongoing"},
		{"string one", `,"vod_isend":"1"`, "finished"},
		{"padded string", `,"vod_isend":" 1 "`, "finished"},
		{"missing", "", ""},
		{"null", `,"vod_isend":null`, ""},
		{"empty string", `,"vod_isend":""`, ""},
		{"blank string", `,"vod_isend":"  "`, ""},
		{"unexpected string", `,"vod_isend":"finished"`, ""},
		{"unexpected number", `,"vod_isend":2`, ""},
		{"unexpected numeric spelling", `,"vod_isend":1.0`, ""},
		{"unexpected boolean", `,"vod_isend":false`, ""},
		{"unexpected object", `,"vod_isend":{"isEnd":1}`, ""},
	} {
		t.Run(test.name, func(t *testing.T) {
			server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				if r.URL.Query().Get("ids") != "42" {
					t.Errorf("unexpected query: %s", r.URL.RawQuery)
				}
				_, _ = fmt.Fprintf(w, `{"code":1,"list":[{"vod_id":42,"vod_name":"样片","vod_play_url":"1$https://media.example.test/one.mp4"%s}]}`, test.field)
			}))
			t.Cleanup(server.Close)
			p := fixtureProvider(t, server.URL, server.Client())
			detail, err := p.CatalogDetail(t.Context(), p.idPrefix+"42")
			if err != nil || len(detail.Episodes) != 1 || !detail.Episodes[0].Available {
				t.Fatalf("expected playable detail: %+v, %v", detail, err)
			}
			encoded, err := json.Marshal(detail)
			if err != nil {
				t.Fatal(err)
			}
			var bridge map[string]json.RawMessage
			if err := json.Unmarshal(encoded, &bridge); err != nil {
				t.Fatal(err)
			}
			if want := test.want; want == "" {
				if _, exists := bridge["completion"]; exists {
					t.Fatalf("unknown completion reached the bridge: %s", encoded)
				}
			} else if string(bridge["completion"]) != fmt.Sprintf("%q", want) {
				t.Fatalf("completion %s, want %q", bridge["completion"], want)
			}
		})
	}
}

func TestCreditNamesRejectsInvalidFieldsAndBoundsEntries(t *testing.T) {
	for _, raw := range []string{"", "null", "42", `["林舟"]`, `{"name":"林舟"}`} {
		if names := creditNames([]byte(raw)); len(names) != 0 {
			t.Errorf("unexpected names for %q: %v", raw, names)
		}
	}
	entries := []string{strings.Repeat("名", 81), "//example.test/credit", ""}
	for i := 1; i <= 14; i++ {
		entries = append(entries, fmt.Sprintf("主演%d", i))
	}
	data := []byte(fmt.Sprintf("%q", strings.Join(entries, "、")))
	if names := creditNames(data); len(names) != 12 || names[0] != "主演1" || names[11] != "主演12" {
		t.Fatalf("unexpected bounded names: %v", names)
	}
}

func TestRestrictedCatalogItemsAndEpisodeBound(t *testing.T) {
	for _, restriction := range []string{
		`"locked":true`, `"locked":"1"`, `"vod_points":1`, `"vod_points_play":"1"`, `"vod_pwd":"password"`, `"vod_pwd_play":"password"`,
		`"vod_trysee":2`, `"vod_trysee":" 2 "`, `"vod_trysee":"unknown"`, `"vod_trysee":-1`, `"vod_trysee":{}`,
	} {
		t.Run(restriction, func(t *testing.T) {
			server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				_, _ = fmt.Fprintf(w, `{"code":1,"list":[{"vod_id":"42","vod_name":"海岛","vod_total":1000000,"vod_play_url":"2$https://media.example.test/episode.mp4",%s}]}`, restriction)
			}))
			defer server.Close()
			p := fixtureProvider(t, server.URL, server.Client())
			id := p.idPrefix + "42"
			rows, err := p.Episodes(t.Context(), id)
			if err != nil || len(rows) != MaxEpisodes || rows[1].Available {
				t.Fatalf("limited episode result: %d, %v", len(rows), err)
			}
			if ticket, err := p.ResolvePlayback(t.Context(), id, 2); !errors.Is(err, provider.ErrEpisodeUnavailable) || ticket.Kind != "" {
				t.Fatalf("restricted ticket escaped: %+v, %v", ticket, err)
			}
		})
	}
}

func TestCMSAllowsPlaybackWithoutATrialLimit(t *testing.T) {
	for _, value := range []string{`null`, `""`, `0`, `" 0 "`} {
		t.Run(value, func(t *testing.T) {
			server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
				_, _ = fmt.Fprintf(w, `{"code":1,"list":[{"vod_id":"42","vod_name":"海岛","vod_trysee":%s,"vod_play_url":"1$https://media.example.test/episode.mp4"}]}`, value)
			}))
			defer server.Close()
			p := fixtureProvider(t, server.URL, server.Client())
			ticket, err := p.ResolvePlayback(t.Context(), p.idPrefix+"42", 1)
			if err != nil || len(ticket.Sources) != 1 {
				t.Fatalf("no trial restriction expected: %+v, %v", ticket, err)
			}
		})
	}
}

func TestCatalogShowsOnlyPublishedTitles(t *testing.T) {
	const current = `{"vod_id":42,"vod_name":"海岛来信","type_id":7,"vod_status":1}`
	const legacy = `{"vod_id":43,"vod_name":"旧版目录","type_id":7}`
	const stringStatus = `{"vod_id":44,"vod_name":"旧版状态","type_id":7,"VOD_STATUS":"1"}`
	const unavailable = `{"vod_id":41,"vod_name":"不可见剧目","type_id":8,"vod_status":0,"vod_play_url":"1$https://media.example.test/private.mp4"}`
	const invalid = `{"vod_id":40,"vod_name":"无效状态","type_id":7,"vod_status":null}`
	var recovered atomic.Bool
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		query := r.URL.Query()
		switch {
		case query.Get("ac") == "list":
			_, _ = io.WriteString(w, `{"code":1,"class":[{"type_id":7,"type_name":"剧情"}]}`)
		case query.Get("ids") == "41":
			_, _ = fmt.Fprintf(w, `{"code":1,"list":[%s]}`, unavailable)
		case query.Get("pg") == "2":
			_, _ = fmt.Fprintf(w, `{"code":1,"page":2,"pagecount":3,"list":[%s]}`, unavailable)
		case query.Get("pg") == "3":
			rows := unavailable + "," + invalid
			if recovered.Load() {
				rows = current
			}
			_, _ = fmt.Fprintf(w, `{"code":1,"page":3,"pagecount":3,"list":[%s]}`, rows)
		default:
			_, _ = fmt.Fprintf(w, `{"code":1,"page":1,"pagecount":3,"list":[%s,%s,%s,%s,%s]}`,
				unavailable, current, legacy, invalid, stringStatus)
		}
	}))
	defer server.Close()

	p := fixtureProvider(t, server.URL, server.Client())
	want := []string{"海岛来信", "旧版目录", "旧版状态"}
	check := func(rows []provider.Drama, err error) {
		t.Helper()
		titles := make([]string, 0, len(rows))
		for _, row := range rows {
			titles = append(titles, row.Title)
		}
		if err != nil || !slices.Equal(titles, want) {
			t.Errorf("want published titles %v, got %v, %v", want, titles, err)
		}
	}
	check(p.Home(t.Context()))
	check(p.Search(t.Context(), "海岛"))
	page, err := p.CatalogGenrePage(t.Context(), "7", 1)
	check(page.Entries, err)
	page, err = p.CatalogGenrePage(t.Context(), "7", 2)
	if err != nil || page.Page != 2 || len(page.Entries) != 0 || !page.HasMore {
		t.Errorf("filtered page should still allow the next page: %+v, %v", page, err)
	}
	if corrupt, err := p.CatalogGenrePage(t.Context(), "7", 3); err != errUpstream || len(corrupt.Entries) != 0 || corrupt.HasMore {
		t.Errorf("invalid publication state must make an otherwise empty page retryable: %+v, %v", corrupt, err)
	}
	recovered.Store(true)
	page, err = p.CatalogGenrePage(t.Context(), "7", 3)
	if err != nil || page.Page != 3 || page.HasMore || len(page.Entries) != 1 || page.Entries[0].Title != "海岛来信" {
		t.Errorf("the same category page should recover on retry: %+v, %v", page, err)
	}
	id := p.idPrefix + "41"
	if detail, err := p.CatalogDetail(t.Context(), id); !errors.Is(err, provider.ErrNotFound) || detail.Drama.ID != "" {
		t.Errorf("unpublished detail escaped: %+v, %v", detail, err)
	}
	if ticket, err := p.ResolvePlayback(t.Context(), id, 1); !errors.Is(err, provider.ErrNotFound) || len(ticket.Sources) != 0 {
		t.Errorf("unpublished playback escaped: %+v, %v", ticket, err)
	}
}

func TestUpstreamFailuresHaveFixedErrors(t *testing.T) {
	tests := []struct {
		name   string
		status int
		body   string
		err    error
	}{
		{"non-success", http.StatusServiceUnavailable, "secret upstream error", errUpstream},
		{"invalid JSON", http.StatusOK, "<html>secret upstream error</html>", errUpstream},
		{"trailing document", http.StatusOK, `{"code":1,"list":[]}{"secret":1}`, errUpstream},
		{"error body", http.StatusOK, `{"code":0,"msg":"secret upstream error","list":[]}`, errUpstream},
		{"missing list", http.StatusOK, `{"code":1,"list":null}`, errUpstream},
		{"null detail record", http.StatusOK, `{"code":1,"list":[null]}`, errUpstream},
		{"valid detail mixed with invalid", http.StatusOK, `{"code":1,"list":[{"vod_id":42,"vod_name":"同一剧","vod_play_url":"1$https://media.example.test/one.mp4"},{"vod_id":42,"vod_name":[],"vod_status":0}]}`, errUpstream},
		{"null publication status", http.StatusOK, `{"code":1,"list":[{"vod_id":42,"vod_name":"同一剧","vod_status":null}]}`, errUpstream},
		{"object publication status", http.StatusOK, `{"code":1,"list":[{"vod_id":42,"vod_name":"同一剧","vod_status":{}}]}`, errUpstream},
		{"unknown publication status", http.StatusOK, `{"code":1,"list":[{"vod_id":42,"vod_name":"同一剧","vod_status":2}]}`, errUpstream},
		{"withdrawn string status", http.StatusOK, `{"code":1,"list":[{"vod_id":42,"vod_name":"同一剧","vod_status":" 0 "}]}`, provider.ErrNotFound},
		{"duplicate envelope field", http.StatusOK, `{"code":1,"CoDe":1,"list":[{"vod_id":42,"vod_name":"同一剧"}]}`, errUpstream},
		{"duplicate list field", http.StatusOK, `{"code":1,"list":[],"liſt":[]}`, errUpstream},
		{"duplicate publication field", http.StatusOK, `{"code":1,"list":[{"vod_id":42,"vod_name":"同一剧","vod_status":1,"VOD_STATUS":1}]}`, errUpstream},
		{"duplicate restriction field", http.StatusOK, `{"code":1,"list":[{"vod_id":42,"vod_name":"同一剧","locked":false,"\u006cocked":false}]}`, errUpstream},
		{"empty detail list", http.StatusOK, `{"code":1,"list":[]}`, provider.ErrNotFound},
		{"other title", http.StatusOK, `{"code":1,"list":[{"vod_id":43,"vod_name":"其他剧"}]}`, errUpstream},
		{"multiple titles", http.StatusOK, `{"code":1,"list":[{"vod_id":42,"vod_name":"同一剧"},{"vod_id":43,"vod_name":"其他剧"}]}`, errUpstream},
		{"oversize streamed body", http.StatusOK, strings.Repeat(" ", maxResponseBytes+1), errUpstream},
		{"too many records", http.StatusOK, `{"code":1,"list":[` + strings.Repeat("{},", maxRecords) + "{}]}", errUpstream},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				w.WriteHeader(tt.status)
				w.(http.Flusher).Flush()
				_, _ = io.WriteString(w, tt.body)
			}))
			defer server.Close()
			p := fixtureProvider(t, server.URL+"?token=hidden", server.Client())
			if drama, err := p.Drama(t.Context(), p.idPrefix+"42"); err != tt.err || drama.ID != "" {
				t.Fatalf("unexpected failure result: %+v, %v", drama, err)
			}
			if ticket, err := p.ResolvePlayback(t.Context(), p.idPrefix+"42", 1); err != tt.err || len(ticket.Sources) != 0 {
				t.Fatalf("unexpected playback result: %+v, %v", ticket, err)
			}
		})
	}
}

func TestCatalogPageMetadata(t *testing.T) {
	const valid = `{"vod_id":42,"vod_name":"海岛"}`
	tests := []struct {
		name     string
		page     int
		metadata string
		list     string
		hasMore  bool
		wantErr  error
	}{
		{"numbers", 1, `"page":1,"pagecount":2,`, valid, true, nil},
		{"digit strings", 2, `"page":"002","pagecount":"3",`, valid, true, nil},
		{"last page", 2, `"page":"2","pagecount":2,`, valid, false, nil},
		{"legacy response", 1, "", valid, false, nil},
		{"legacy first page with advertised count", 1, `"pagecount":2,`, valid, false, nil},
		{"legacy first page with null echo", 1, `"page":null,"pagecount":2,`, valid, false, nil},
		{"later page without echo", 2, `"pagecount":2,`, valid, false, errPageMismatch},
		{"later page with null echo", 2, `"page":null,"pagecount":2,`, valid, false, errPageMismatch},
		{"no page count on a later page", 2, `"page":2,`, valid, false, nil},
		{"unusable page count", 1, `"page":1,"pagecount":"2 pages",`, valid, false, nil},
		{"empty page", 2, `"page":2,"pagecount":5,`, "", false, nil},
		{"invalid record ID", 2, `"page":2,"pagecount":5,`, `{"vod_id":"a","vod_name":"无效"}`, false, errUpstream},
		{"title empty after sanitization", 2, `"page":2,"pagecount":5,`, `{"vod_id":41,"vod_name":"<b> </b> https://catalog.example.test/secret"}`, false, errUpstream},
		{"unknown publication state", 1, `"page":1,"pagecount":2,`, `{"vod_id":41,"vod_name":"无效","vod_status":null}`, false, errUpstream},
		{"malformed row with unpublished row", 2, `"page":2,"pagecount":5,`, `{"vod_id":42,"vod_name":[]},{"vod_id":41,"vod_name":"下架","vod_status":"0"}`, false, errUpstream},
		{"valid row with unknown publication state", 2, `"page":2,"pagecount":5,`, `{"vod_id":41,"vod_name":"无效","vod_status":2},` + valid, true, nil},
		{"invalid published row with hidden row", 2, `"page":2,"pagecount":5,`, `{"vod_id":"a","vod_name":"无效"},{"vod_id":41,"vod_name":"下架","vod_status":0}`, false, errUpstream},
		{"valid row with invalid title", 2, `"page":2,"pagecount":5,`, `{"vod_id":41,"vod_name":"<b> </b>"},` + valid, true, nil},
		{"valid and malformed rows", 2, `"page":2,"pagecount":5,`, `null,{"vod_id":41,"vod_name":[]},{"vod_id":43,"vod_name":"重复字段","VOD_NAME":"重复字段"},` + valid + `,7`, true, nil},
		{"all rows malformed", 2, `"page":2,"pagecount":5,`, `null,{"vod_id":41,"vod_name":[]},7`, false, errUpstream},
		{"record cap counts malformed rows", 2, `"page":2,"pagecount":5,`, strings.Repeat("null,", maxRecords) + valid, false, errUpstream},
		{"bounded final page", maxPage, `"page":100000,"pagecount":100001,`, valid, false, nil},
		{"different page", 2, `"page":1,"pagecount":2,`, valid, false, errPageMismatch},
		{"non-digit page", 2, `"page":"2.0","pagecount":2,`, valid, false, errPageMismatch},
		{"non-integer page", 2, `"page":2e0,"pagecount":2,`, valid, false, errPageMismatch},
		{"invalid page value", 2, `"page":{},"pagecount":2,`, valid, false, errPageMismatch},
		{"invalid request", 0, "", "", false, errInvalidPage},
		{"negative request", -1, "", "", false, errInvalidPage},
		{"above maximum request", maxPage + 1, "", "", false, errInvalidPage},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			var calls atomic.Int32
			server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				calls.Add(1)
				q := r.URL.Query()
				if q.Get("pg") != fmt.Sprint(tt.page) || q.Get("wd") != "海岛 & 信" || q.Has("ids") {
					t.Errorf("incorrect pagination query: %v", q)
				}
				_, _ = fmt.Fprintf(w, `{"code":1,%s"list":[%s]}`, tt.metadata, tt.list)
			}))
			defer server.Close()
			p := fixtureProvider(t, server.URL, server.Client())
			got, err := p.CatalogPage(t.Context(), " 海岛 & 信 ", tt.page)
			if err != tt.wantErr {
				t.Fatalf("error = %v, want %v", err, tt.wantErr)
			}
			if tt.wantErr == errInvalidPage {
				if calls.Load() != 0 {
					t.Fatal("invalid page reached upstream")
				}
				return
			}
			if calls.Load() != 1 {
				t.Fatalf("unexpected number of upstream requests: %d", calls.Load())
			}
			if tt.wantErr != nil {
				if len(got.Entries) != 0 {
					t.Fatalf("mismatched records escaped: %+v", got)
				}
				return
			}
			wantEntries := 0
			if strings.Contains(tt.list, valid) {
				wantEntries = 1
			}
			if got.Page != tt.page || got.HasMore != tt.hasMore || got.Entries == nil || len(got.Entries) != wantEntries {
				t.Fatalf("incorrect page: %+v", got)
			}
			if wantEntries == 1 && got.Entries[0].Title != "海岛" {
				t.Fatalf("incorrect remaining title: %+v", got.Entries[0])
			}
		})
	}
}

func TestCatalogGenres(t *testing.T) {
	const maxID = "123456789012345678901234567890"
	const classes = `"class":[
		{"type_id":` + maxID + `,"type_pid":7,"type_name":"<b>悬疑</b> https://catalog.example.test/?secret"},
		{"type_id":"007","type_name":"&lt;b&gt;悬疑&lt;/b&gt; //catalog.example.test/?secret"},
		{"type_id":7,"type_name":"重复"},
		{"type_id":"` + maxID + `","type_name":"重复"},
		{"type_id":0,"type_name":"零"},
		{"type_id":"000","type_name":"零字符串"},
		{"type_id":1.5,"type_name":"小数"},
		{"type_id":1e10,"type_name":"指数"},
		{"type_id":-1,"type_name":"负数"},
		{"type_id":" 8","type_name":"空格"},
		{"type_id":"` + maxID + `1","type_name":"超长"},
		{"type_id":{},"type_name":"对象"},
		{"type_id":8,"type_name":true},
		{"type_id":8,"type_name":"https://catalog.example.test/?secret"},
		{"type_id":8,"TYPE_ID":8,"type_name":"重复字段"},
		null, "非对象", {}
	]`
	wantGenres := []CatalogGenre{{ID: maxID, Name: "悬疑"}, {ID: "7", Name: "悬疑"}}
	bounded := make([]string, maxRecords+1)
	wantBounded := make([]CatalogGenre, maxRecords)
	for i := range bounded {
		bounded[i] = fmt.Sprintf(`{"type_id":%d,"type_name":"正常分类"}`, i+1)
		if i < maxRecords {
			wantBounded[i] = CatalogGenre{ID: fmt.Sprint(i + 1), Name: "正常分类"}
		}
	}
	tests := []struct {
		name string
		body string
		want []CatalogGenre
		err  error
	}{
		{"standard list", `{"code":1,` + classes + `,"list":[{"vod_id":42,"vod_name":"第一页","type_id":9}]}`, wantGenres, nil},
		{"class only", `{"code":"1",` + classes + `}`, wantGenres, nil},
		{"missing class", `{"code":1,"list":[{"type_name":"非分类目录"}]}`, []CatalogGenre{}, nil},
		{"null class", `{"code":1,"class":null}`, []CatalogGenre{}, nil},
		{"all class entries invalid", `{"code":1,"class":[null,{"type_id":7,"type_name":false},{"type_id":2}]}`, nil, errUpstream},
		{"bounded", `{"code":1,"class":[` + strings.Join(bounded, ",") + `]}`, wantBounded, nil},
		{"malformed class", `{"code":1,"class":{"url":"https://catalog.example.test/?secret"}}`, nil, errUpstream},
		{"upstream error", `{"code":0,"msg":"private",` + classes + `}`, nil, errUpstream},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			var calls atomic.Int32
			server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				calls.Add(1)
				const want = "ac=list&at=json&pg=1&token=fixture"
				if r.URL.RawQuery != want {
					t.Errorf("catalog genre query = %s, want %s", r.URL.RawQuery, want)
				}
				_, _ = io.WriteString(w, tt.body)
			}))
			defer server.Close()
			p := fixtureProvider(t, server.URL+"?token=fixture&t=8&pg=4&wd=old&ids=41", server.Client())
			genres, err := p.CatalogGenres(t.Context())
			if err != tt.err || !slices.Equal(genres, tt.want) || (genres == nil) != (tt.want == nil) {
				t.Fatalf("genres = %+v, %v, want %+v, %v", genres, err, tt.want, tt.err)
			}
			if calls.Load() != 1 {
				t.Fatalf("catalog genre requests = %d, want 1", calls.Load())
			}
		})
	}
}

func TestCatalogGenrePageMatchesEveryRecord(t *testing.T) {
	const row = `{"vod_id":42,"vod_name":"分类剧目","type_id":` + wideID + `,"type_name":"&lt;b&gt;剧情 &amp; 奇幻&lt;/b&gt; //catalog.example.test/?secret"}`
	tests := []struct {
		name  string
		genre string
		page  int
		body  string
		count int
		more  bool
		err   error
	}{
		{"first page", wideID, 1, `{"code":1,"page":1,"pagecount":2,"list":[` + row + `]}`, 1, true, nil},
		{"ignores malformed member", wideID, 1, `{"code":1,"page":1,"pagecount":2,"list":[{"vod_id":43,"vod_name":[],"type_id":` + wideID + `},` + row + `]}`, 1, true, nil},
		{"next page", "00" + wideID, 2, `{"code":1,"page":"2","pagecount":2,"list":[{"vod_id":43,"vod_name":"下一部","type_id":"00` + wideID + `"}]}`, 1, false, nil},
		{"empty page", wideID, 2, `{"code":1,"page":2,"pagecount":3,"list":[]}`, 0, false, nil},
		{"invalid title in requested genre", wideID, 2, `{"code":1,"page":2,"pagecount":3,"list":[{"vod_id":43,"vod_name":"<b> </b>","type_id":` + wideID + `}]}`, 0, false, errUpstream},
		{"wrong genre with invalid title", wideID, 2, `{"code":1,"page":2,"pagecount":3,"list":[{"vod_id":43,"vod_name":"<b> </b>","type_id":3}]}`, 0, false, errGenreMismatch},
		{"mixed page", wideID, 1, `{"code":1,"list":[` + row + `,{"vod_id":43,"vod_name":"同类标签","type_name":"分类剧目","type_id":3}]}`, 0, false, errGenreMismatch},
		{"unverifiable type with a valid row", wideID, 1, `{"code":1,"list":[` + row + `,{"vod_id":43,"vod_name":"无效分类","type_id":{}}]}`, 0, false, errGenreMismatch},
		{"missing type", wideID, 1, `{"code":1,"list":[` + row + `,{"vod_id":43,"vod_name":"缺少类型"}]}`, 0, false, errGenreMismatch},
		{"invalid type", wideID, 1, `{"code":1,"list":[{"vod_id":42,"vod_name":"类型错误","type_id":9e19}]}`, 0, false, errGenreMismatch},
		{"ignores class", wideID, 2, `{"code":1,"page":2,"class":"unused","list":[` + row + `]}`, 1, false, nil},
		{"wrong page", wideID, 2, `{"code":1,"page":1,"list":[` + row + `]}`, 0, false, errPageMismatch},
		{"blank genre", "", 1, "", 0, false, errInvalidGenre},
		{"zero genre", "000", 1, "", 0, false, errInvalidGenre},
		{"invalid genre", "1&t=2", 1, "", 0, false, errInvalidGenre},
		{"overlong genre", strings.Repeat("1", 31), 1, "", 0, false, errInvalidGenre},
		{"invalid page", wideID, 0, "", 0, false, errInvalidPage},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			var classCalls, pageCalls atomic.Int32
			server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				if r.URL.RawQuery == "ac=list&at=json&pg=1" {
					classCalls.Add(1)
					_, _ = io.WriteString(w, `{"code":1,"class":[{"type_id":`+wideID+`,"type_name":"剧情"}]}`)
					return
				}
				pageCalls.Add(1)
				want := fmt.Sprintf("ac=detail&at=json&pg=%d&t=%s", tt.page, wideID)
				if r.URL.RawQuery != want {
					t.Errorf("catalog genre page query = %s, want %s", r.URL.RawQuery, want)
				}
				_, _ = io.WriteString(w, tt.body)
			}))
			defer server.Close()
			p := fixtureProvider(t, server.URL, server.Client())
			page, err := p.CatalogGenrePage(t.Context(), tt.genre, tt.page)
			if err != tt.err || len(page.Entries) != tt.count || page.HasMore != tt.more ||
				(err == nil && (page.Page != tt.page || page.Entries == nil)) {
				t.Fatalf("genre page = %+v, %v, want %d records, more=%v, err=%v", page, err, tt.count, tt.more, tt.err)
			}
			if tt.name == "first page" && !slices.Equal(page.Entries[0].Tags, []string{"剧情 & 奇幻"}) {
				t.Fatalf("unexpected filtered page tags: %v", page.Entries[0].Tags)
			}
			wantCalls := int32(1)
			if tt.body == "" {
				wantCalls = 0
			}
			if classCalls.Load() != wantCalls || pageCalls.Load() != wantCalls {
				t.Fatalf("class calls = %d, page calls = %d, want %d each", classCalls.Load(), pageCalls.Load(), wantCalls)
			}
		})
	}
}

func TestCatalogGenrePageUsesLatestClassSnapshot(t *testing.T) {
	var version, classCalls, pageCalls atomic.Int32
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		q := r.URL.Query()
		if q.Get("ac") == "list" {
			classCalls.Add(1)
			_, _ = fmt.Fprintf(w, `{"code":1,"class":[{"type_id":%d,"type_name":"剧情"}]}`, version.Load())
			return
		}
		pageCalls.Add(1)
		if q.Get("t") != fmt.Sprint(version.Load()) {
			t.Errorf("unknown type reached upstream: %v", q)
		}
		_, _ = fmt.Fprintf(w, `{"code":1,"page":%s,"list":[]}`, q.Get("pg"))
	}))
	defer server.Close()
	version.Store(1)
	p := fixtureProvider(t, server.URL, server.Client())
	for _, id := range []string{"9", "2"} {
		if _, err := p.CatalogGenrePage(t.Context(), id, 1); err != errInvalidGenre {
			t.Fatalf("unlisted genre %s: %v", id, err)
		}
	}
	for page := 1; page <= 2; page++ {
		if _, err := p.CatalogGenrePage(t.Context(), "1", page); err != nil {
			t.Fatal(err)
		}
	}
	if classCalls.Load() != 1 || pageCalls.Load() != 2 {
		t.Fatalf("initial requests: class %d, filtered %d", classCalls.Load(), pageCalls.Load())
	}
	version.Store(2)
	genres, err := p.CatalogGenres(t.Context())
	if err != nil || !slices.Equal(genres, []CatalogGenre{{ID: "2", Name: "剧情"}}) {
		t.Fatalf("refresh = %v, %v", genres, err)
	}
	if _, err := p.CatalogGenrePage(t.Context(), "1", 2); err != errInvalidGenre {
		t.Fatalf("deleted genre: %v", err)
	}
	if _, err := p.CatalogGenrePage(t.Context(), "2", 1); err != nil {
		t.Fatal(err)
	}
	if classCalls.Load() != 2 || pageCalls.Load() != 3 {
		t.Fatalf("requests after refresh: class %d, filtered %d", classCalls.Load(), pageCalls.Load())
	}
}

func TestIncompleteCatalogGenreRefreshPreservesVerifiedIDs(t *testing.T) {
	const first = `{"type_id":1,"type_name":"剧情"}`
	const second = `{"type_id":2,"type_name":"悬疑"}`
	var classResponse atomic.Value
	classResponse.Store(`{"code":1,"class":[` + first + "," + second + `]}`)
	var pageCalls atomic.Int32
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		query := r.URL.Query()
		if query.Get("ac") == "list" {
			_, _ = io.WriteString(w, classResponse.Load().(string))
			return
		}
		pageCalls.Add(1)
		if query.Get("t") != "1" || query.Get("pg") != "2" {
			t.Errorf("unexpected filtered request: %v", query)
		}
		_, _ = io.WriteString(w, `{"code":1,"page":2,"list":[]}`)
	}))
	defer server.Close()
	p := fixtureProvider(t, server.URL, server.Client())
	if genres, err := p.CatalogGenres(t.Context()); err != nil || len(genres) != 2 {
		t.Fatalf("initial categories: %+v, %v", genres, err)
	}
	for _, body := range []string{
		`{"code":1}`, `{"code":1,"class":null}`, `{"code":1,"class":[false]}`,
		`{"code":1,"class":[{"type_id":1,"type_name":null},` + second + `]}`,
	} {
		classResponse.Store(body)
		if genres, err := p.CatalogGenres(t.Context()); err != errUpstream || genres != nil {
			t.Fatalf("incomplete refresh removed verified categories: %+v, %v [%s]", genres, err, body)
		}
		if page, err := p.CatalogGenrePage(t.Context(), "1", 2); err != nil || page.Page != 2 {
			t.Fatalf("verified category should remain available: %+v, %v", page, err)
		}
	}
	classResponse.Store(`{"code":1,"class":[` + first + "," + second + `,null]}`)
	if genres, err := p.CatalogGenres(t.Context()); err != nil || len(genres) != 2 {
		t.Fatalf("refresh should recover with both usable categories: %+v, %v", genres, err)
	}

	classResponse.Store(`{"code":1,"class":[]}`)
	if genres, err := p.CatalogGenres(t.Context()); err != nil || genres == nil || len(genres) != 0 {
		t.Fatalf("explicit empty classification list: %+v, %v", genres, err)
	}
	if _, err := p.CatalogGenrePage(t.Context(), "1", 2); err != errInvalidGenre || pageCalls.Load() != 4 {
		t.Fatalf("confirmed deletion must stop the filter: %v, %d earlier page requests", err, pageCalls.Load())
	}
}

func TestCatalogGenreRefreshValidatesBeyondDisplayCap(t *testing.T) {
	var classResponse atomic.Value
	categories := make([]string, maxRecords+2)
	for i := range categories {
		categories[i] = fmt.Sprintf(`{"type_id":%d,"type_name":"剧情"}`, i+1)
	}
	classResponse.Store(`{"code":1,"class":[` + strings.Join(categories[:maxRecords], ",") + `]}`)
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		_, _ = io.WriteString(w, classResponse.Load().(string))
	}))
	defer server.Close()
	p := fixtureProvider(t, server.URL, server.Client())
	if genres, err := p.CatalogGenres(t.Context()); err != nil || len(genres) != maxRecords || genres[0].ID != "1" {
		t.Fatalf("initial capped categories: length %d, error %v", len(genres), err)
	}

	shifted := strings.Join(categories[1:], ",")
	classResponse.Store(`{"code":1,"class":[` + shifted + `,null]}`)
	if genres, err := p.CatalogGenres(t.Context()); err != errUpstream || genres != nil {
		t.Fatalf("malformed row beyond display cap: length %d, error %v", len(genres), err)
	}
	classResponse.Store(`{"code":1,"class":[` + shifted + `]}`)
	if genres, err := p.CatalogGenres(t.Context()); err != nil || len(genres) != maxRecords || genres[0].ID != "2" {
		t.Fatalf("complete capped categories must confirm deletion: length %d, error %v", len(genres), err)
	}
	if _, err := p.CatalogGenrePage(t.Context(), "1", 1); err != errInvalidGenre {
		t.Fatalf("removed category remained available: %v", err)
	}
}

func TestCanceledCatalogGenreCallsDoNotWaitForRefresh(t *testing.T) {
	started := make(chan struct{}, 1)
	release := make(chan struct{})
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Query().Get("ac") == "list" {
			select {
			case started <- struct{}{}:
			default:
			}
			<-release
		}
		_, _ = io.WriteString(w, "{\"code\":1,\"class\":[{\"type_id\":7,\"type_name\":\"剧情\"}]}")
	}))
	defer server.Close()
	p := fixtureProvider(t, server.URL, server.Client())
	refreshed := make(chan error, 1)
	defer func() {
		close(release)
		<-refreshed
	}()
	go func() {
		_, err := p.CatalogGenres(t.Context())
		refreshed <- err
	}()
	select {
	case <-started:
	case <-time.After(time.Second):
		t.Fatal("refresh did not reach CMS")
	}

	ctx, cancel := context.WithCancel(t.Context())
	cancel()
	result := make(chan error, 2)
	go func() {
		_, err := p.CatalogGenres(ctx)
		result <- err
	}()
	go func() {
		_, err := p.CatalogGenrePage(ctx, "7", 1)
		result <- err
	}()
	for range 2 {
		select {
		case err := <-result:
			if !errors.Is(err, context.Canceled) {
				t.Fatalf("canceled request: %v", err)
			}
		case <-time.After(400 * time.Millisecond):
			t.Fatal("canceled category request waited for an unrelated CMS refresh")
		}
	}
}

type genreWaitContext struct {
	context.Context
	waiting chan struct{}
}

func (ctx genreWaitContext) Done() <-chan struct{} {
	select {
	case ctx.waiting <- struct{}{}:
	default:
	}
	return ctx.Context.Done()
}

func receiveGenreResult[T any](t *testing.T, ch <-chan T) T {
	t.Helper()
	select {
	case result := <-ch:
		return result
	case <-time.After(2 * time.Second):
		t.Fatal("catalog genre operation did not finish")
		var zero T
		return zero
	}
}

func TestCatalogGenreCallsShareRefreshAndUseLatestSnapshot(t *testing.T) {
	for _, tc := range []struct {
		name        string
		status      int
		refreshErr  error
		pageErr     error
		wantDetails int32
		otherLimit  bool
	}{
		{"removed genre", http.StatusOK, nil, errInvalidGenre, 0, false},
		{"refresh failure keeps saved genre", http.StatusBadGateway, errUpstream, nil, 1, false},
		{"refresh throttled", http.StatusTooManyRequests, ErrRateLimited, ErrRateLimited, 0, false},
		{"another request starts cooldown during refresh", http.StatusOK, nil, ErrRateLimited, 0, true},
	} {
		t.Run(tc.name, func(t *testing.T) {
			var lists, details atomic.Int32
			began := make(chan struct{}, 1)
			release := make(chan struct{}, 1)
			server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				switch r.URL.Query().Get("ac") {
				case "list":
					if lists.Add(1) == 1 {
						_, _ = io.WriteString(w, "{\"code\":1,\"class\":[{\"type_id\":7,\"type_name\":\"旧分类\"}]}")
						return
					}
					select {
					case began <- struct{}{}:
					default:
					}
					<-release
					w.WriteHeader(tc.status)
					_, _ = io.WriteString(w, "{\"code\":1,\"class\":[{\"type_id\":8,\"type_name\":\"新分类\"}]}")
				case "detail":
					if r.URL.Query().Get("wd") == "rate limit fixture" {
						w.WriteHeader(http.StatusTooManyRequests)
						return
					}
					details.Add(1)
					if r.URL.Query().Get("t") != "7" {
						t.Errorf("unexpected CMS classification: %s", r.URL.Query().Get("t"))
					}
					_, _ = io.WriteString(w, "{\"code\":1,\"page\":1,\"list\":[]}")
				}
			}))
			defer server.Close()
			defer close(release)
			p := fixtureProvider(t, server.URL, server.Client())
			if _, err := p.CatalogGenres(t.Context()); err != nil {
				t.Fatal(err)
			}

			type refreshResult struct {
				genres []CatalogGenre
				err    error
			}
			refresh := func(ctx context.Context, out chan<- refreshResult) {
				genres, err := p.CatalogGenres(ctx)
				out <- refreshResult{genres: genres, err: err}
			}
			first := make(chan refreshResult, 1)
			joined := make(chan refreshResult, 1)
			page := make(chan error, 1)
			go refresh(t.Context(), first)
			receiveGenreResult(t, began)
			ctx, cancel := context.WithCancel(t.Context())
			defer cancel()
			gui := genreWaitContext{ctx, make(chan struct{}, 1)}
			filter := genreWaitContext{ctx, make(chan struct{}, 1)}
			go refresh(gui, joined)
			go func() {
				_, err := p.CatalogGenrePage(filter, "7", 1)
				page <- err
			}()
			receiveGenreResult(t, gui.waiting)
			receiveGenreResult(t, filter.waiting)

			abandoned, cancelAbandoned := context.WithCancel(ctx)
			defer cancelAbandoned()
			leaving := genreWaitContext{abandoned, make(chan struct{}, 1)}
			abandonedResult := make(chan refreshResult, 1)
			go refresh(leaving, abandonedResult)
			receiveGenreResult(t, leaving.waiting)
			cancelAbandoned()
			if got := receiveGenreResult(t, abandonedResult); !errors.Is(got.err, context.Canceled) {
				t.Fatalf("canceled waiting refresh: %v", got.err)
			}
			joinedErr := tc.refreshErr
			if tc.otherLimit {
				if _, err := p.Search(t.Context(), "rate limit fixture"); !errors.Is(err, ErrRateLimited) {
					t.Fatalf("concurrent search did not enter cooldown: %v", err)
				}
				joinedErr = ErrRateLimited
			}
			release <- struct{}{}
			a, b := receiveGenreResult(t, first), receiveGenreResult(t, joined)
			if a.err != tc.refreshErr || b.err != joinedErr {
				t.Fatalf("refresh errors: first=%v joined=%v", a.err, b.err)
			}
			if tc.refreshErr == nil {
				want := []CatalogGenre{{ID: "8", Name: "新分类"}}
				if !slices.Equal(a.genres, want) {
					t.Fatalf("refresh result: %v", a.genres)
				}
				if joinedErr == nil {
					a.genres[0].Name = "changed by caller"
					if !slices.Equal(b.genres, want) {
						t.Fatal("joined caller did not receive an independent result")
					}
				}
			}
			if err := receiveGenreResult(t, page); err != tc.pageErr {
				t.Fatalf("classification check: got %v, want %v", err, tc.pageErr)
			}
			if lists.Load() != 2 || details.Load() != tc.wantDetails {
				t.Fatalf("CMS requests: list=%d detail=%d", lists.Load(), details.Load())
			}
		})
	}
}

func TestCatalogGenreWaiterCanRefreshAfterInitiatorCancellation(t *testing.T) {
	for _, cached := range []bool{false, true} {
		t.Run(fmt.Sprintf("cached=%v", cached), func(t *testing.T) {
			var calls atomic.Int32
			began := make(chan struct{})
			server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				if r.URL.Query().Get("ac") != "list" {
					t.Error("a removed genre reached the page endpoint")
					w.WriteHeader(http.StatusBadGateway)
					return
				}
				n := calls.Add(1)
				if cached && n == 1 {
					_, _ = io.WriteString(w, `{"code":1,"class":[{"type_id":7,"type_name":"旧分类"}]}`)
					return
				}
				if (!cached && n == 1) || (cached && n == 2) {
					close(began)
					<-r.Context().Done()
					return
				}
				_, _ = io.WriteString(w, `{"code":1,"class":[{"type_id":8,"type_name":"新分类"}]}`)
			}))
			defer server.Close()
			p := fixtureProvider(t, server.URL, server.Client())
			if cached {
				if _, err := p.CatalogGenres(t.Context()); err != nil {
					t.Fatal(err)
				}
			}
			leader, cancel := context.WithCancel(t.Context())
			defer cancel()
			leaderErr := make(chan error, 1)
			waiterErr := make(chan error, 1)
			go func() {
				_, err := p.CatalogGenres(leader)
				leaderErr <- err
			}()
			receiveGenreResult(t, began)
			waiter := genreWaitContext{t.Context(), make(chan struct{}, 1)}
			go func() {
				if cached {
					_, err := p.CatalogGenrePage(waiter, "7", 1)
					waiterErr <- err
					return
				}
				genres, err := p.CatalogGenres(waiter)
				if err == nil && !slices.Equal(genres, []CatalogGenre{{ID: "8", Name: "新分类"}}) {
					err = fmt.Errorf("unexpected genres: %v", genres)
				}
				waiterErr <- err
			}()
			receiveGenreResult(t, waiter.waiting)
			cancel()
			if err := receiveGenreResult(t, leaderErr); !errors.Is(err, context.Canceled) {
				t.Fatalf("initiator cancellation: %v", err)
			}
			wantCalls, wantErr := int32(2), error(nil)
			if cached {
				wantCalls, wantErr = 3, errInvalidGenre
			}
			if err := receiveGenreResult(t, waiterErr); err != wantErr || calls.Load() != wantCalls {
				t.Fatalf("waiter recovery: got %v and %d requests, want %v and %d", err, calls.Load(), wantErr, wantCalls)
			}
		})
	}
}

type genreTestTransport func(*http.Request) (*http.Response, error)

func (transport genreTestTransport) RoundTrip(req *http.Request) (*http.Response, error) {
	return transport(req)
}

func TestCatalogGenreRefreshShares429AfterInitiatorCancellation(t *testing.T) {
	var calls atomic.Int32
	began := make(chan struct{})
	client := &http.Client{Transport: genreTestTransport(func(req *http.Request) (*http.Response, error) {
		if calls.Add(1) == 1 {
			close(began)
			<-req.Context().Done()
			return &http.Response{
				StatusCode: http.StatusTooManyRequests,
				Header:     http.Header{"Retry-After": {"0"}},
				Body:       http.NoBody,
			}, nil
		}
		return &http.Response{
			StatusCode: http.StatusOK,
			Body:       io.NopCloser(strings.NewReader(`{"code":1,"class":[]}`)),
		}, nil
	})}
	p := fixtureProvider(t, "https://catalog.example.test", client)
	leader, cancel := context.WithCancel(t.Context())
	defer cancel()
	leaderErr := make(chan error, 1)
	waiterErr := make(chan error, 1)
	go func() {
		_, err := p.CatalogGenres(leader)
		leaderErr <- err
	}()
	receiveGenreResult(t, began)
	waiter := genreWaitContext{t.Context(), make(chan struct{}, 1)}
	go func() {
		_, err := p.CatalogGenres(waiter)
		waiterErr <- err
	}()
	receiveGenreResult(t, waiter.waiting)
	cancel()
	if got := receiveGenreResult(t, leaderErr); !errors.Is(got, ErrRateLimited) {
		t.Fatalf("initiating request lost its 429: %v", got)
	}
	if got := receiveGenreResult(t, waiterErr); !errors.Is(got, ErrRateLimited) || calls.Load() != 1 {
		t.Fatalf("waiting request did not share the 429: %v, CMS calls %d", got, calls.Load())
	}
}

func TestCatalogCoverMetadataIsOptionalAndResolvedAgainstEndpoint(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		_, _ = io.WriteString(w, `{"code":1,"list":[
			{"vod_id":1,"vod_name":"相对路径","vod_pic":"../covers/a.png?sig=cover"},
			{"vod_id":2,"vod_name":"外部地址","vod_pic":"https://cdn.example.test/b.webp?sig=cover"},
			{"vod_id":3,"vod_name":"站点路径","vod_pic":"/covers/c.jpeg"},
			{"vod_id":4,"vod_name":"缺少封面"},
			{"vod_id":5,"vod_name":"无效封面","vod_pic":{"malformed":true}},
			{"vod_id":6,"vod_name":"无效路径","vod_pic":"cover%zz"},
			{"vod_id":7,"vod_name":"查询封面","vod_pic":"?sig=cover"},
			{"vod_id":8,"vod_name":"空查询","vod_pic":"?"},
			{"vod_id":9,"vod_name":"无效片段","vod_pic":"#cover"},
			{"vod_id":10,"vod_name":"空封面","vod_pic":""}
		]}`)
	}))
	defer server.Close()
	p := fixtureProvider(t, server.URL+"/api/v1/vod?sig=catalog", server.Client())
	dramas, err := p.Home(t.Context())
	expected := []string{
		server.URL + "/api/covers/a.png?sig=cover",
		"https://cdn.example.test/b.webp?sig=cover",
		server.URL + "/covers/c.jpeg",
		"", "", "",
		server.URL + "/api/v1/vod?sig=cover",
		"", "", "",
	}
	if err != nil || len(dramas) != len(expected) {
		t.Fatalf("optional picture changes catalog results: got %d records, err=%v", len(dramas), err)
	}
	for i, drama := range dramas {
		if drama.CoverURL != expected[i] || drama.Cover != "" {
			t.Errorf("unexpected cover metadata for record %d", i+1)
		}
	}
}

func TestCatalogRequestsCoolDownAcrossOperations(t *testing.T) {
	var calls atomic.Int32
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, req *http.Request) {
		if calls.Add(1) == 1 {
			w.Header().Set("Retry-After", "30")
			w.WriteHeader(http.StatusTooManyRequests)
			_, _ = io.WriteString(w, "private upstream message")
			return
		}
		_, _ = io.WriteString(w, `{"code":1,"list":[]}`)
	}))
	defer server.Close()

	p := fixtureProvider(t, server.URL, server.Client())
	ctx := t.Context()
	if _, err := p.Search(ctx, "海岛"); !errors.Is(err, ErrRateLimited) {
		t.Fatalf("429 should report a fixed rate limit error: %v", err)
	}
	if _, err := p.Home(ctx); !errors.Is(err, ErrRateLimited) {
		t.Fatal("home bypassed the rate limit")
	}
	if _, err := p.CatalogGenres(ctx); !errors.Is(err, ErrRateLimited) {
		t.Fatal("genres bypassed the rate limit")
	}
	if _, err := p.CatalogDetail(ctx, p.idPrefix+"42"); !errors.Is(err, ErrRateLimited) {
		t.Fatal("detail bypassed the rate limit")
	}
	if _, err := p.ResolvePlayback(ctx, p.idPrefix+"42", 1); !errors.Is(err, ErrRateLimited) {
		t.Fatal("ticket lookup bypassed the rate limit")
	}
	// An in-flight category refresh holds this lock while waiting on HTTP.
	p.genreMu.Lock()
	categoryErrors := make(chan error, 2)
	go func() {
		_, err := p.CatalogGenres(ctx)
		categoryErrors <- err
	}()
	go func() {
		_, err := p.CatalogGenrePage(ctx, "7", 1)
		categoryErrors <- err
	}()
	for range 2 {
		select {
		case err := <-categoryErrors:
			if !errors.Is(err, ErrRateLimited) {
				t.Errorf("category request while throttled: %v", err)
			}
		case <-time.After(time.Second):
			p.genreMu.Unlock()
			t.Fatal("throttled category request waited for the in-flight refresh")
		}
	}
	p.genreMu.Unlock()
	if got := calls.Load(); got != 1 {
		t.Fatalf("blocked operations reached the upstream: %d requests", got)
	}
	other := fixtureProvider(t, server.URL, server.Client())
	if _, err := other.Home(ctx); err != nil || calls.Load() != 2 {
		t.Fatalf("another provider inherited the cooldown: %v", err)
	}
	p.retryMu.Lock()
	firstDeadline := p.retryAt
	p.retryMu.Unlock()
	p.extendCooldown(firstDeadline.Add(-time.Second))
	p.retryMu.Lock()
	if !p.retryAt.Equal(firstDeadline) {
		t.Errorf("a shorter cooldown replaced the existing deadline: %v", p.retryAt)
	}
	p.retryAt = time.Now().Add(-time.Second)
	p.retryMu.Unlock()
	if _, err := p.Home(ctx); err != nil || calls.Load() != 3 {
		t.Fatalf("expired cooldown did not allow a new request: %v", err)
	}
}

func TestRetryWait(t *testing.T) {
	now := time.Date(2026, 11, 27, 0, 0, 0, 0, time.UTC)
	for _, tt := range []struct {
		name  string
		value string
		wait  time.Duration
	}{
		{"seconds", " 120 ", 2 * time.Minute},
		{"date", now.Add(42 * time.Second).Format(http.TimeFormat), 42 * time.Second},
		{"past date", now.Add(-time.Second).Format(http.TimeFormat), 0},
		{"zero", "0", 0},
		{"invalid", "-1", defaultRetryWait},
		{"absent", "", defaultRetryWait},
		{"large", "18446744073709551615", ((1<<63 - 1) / time.Second) * time.Second},
		{"overflowing digits", "18446744073709551616", ((1<<63 - 1) / time.Second) * time.Second},
		{"overflowing invalid", "18446744073709551616x", defaultRetryWait},
	} {
		t.Run(tt.name, func(t *testing.T) {
			if got := retryWait(tt.value, now); got != tt.wait {
				t.Fatalf("retryWait(%q) = %s, want %s", tt.value, got, tt.wait)
			}
		})
	}
}

func TestCatalogCooldownExpiresNaturally(t *testing.T) {
	var calls atomic.Int32
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, req *http.Request) {
		if calls.Add(1) == 1 {
			w.Header().Set("Retry-After", "1")
			w.WriteHeader(http.StatusTooManyRequests)
			return
		}
		_, _ = io.WriteString(w, `{"code":1,"list":[]}`)
	}))
	defer server.Close()

	p := fixtureProvider(t, server.URL, server.Client())
	if _, err := p.Home(t.Context()); !errors.Is(err, ErrRateLimited) {
		t.Fatalf("initial cooldown: %v", err)
	}
	if _, err := p.Home(t.Context()); !errors.Is(err, ErrRateLimited) || calls.Load() != 1 {
		t.Fatalf("request during cooldown: %v, calls: %d", err, calls.Load())
	}
	time.Sleep(1100 * time.Millisecond)
	if _, err := p.Home(t.Context()); err != nil || calls.Load() != 2 {
		t.Fatalf("request after Retry-After: %v, calls: %d", err, calls.Load())
	}
}
