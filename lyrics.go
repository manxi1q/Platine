package main

// Paroles en ligne : plusieurs sources ouvertes, essayées dans l'ordre.
// Une source qui a des paroles synchronisées gagne ; sinon, la première qui a du texte.
// Les résultats sont gardés en cache dans %LOCALAPPDATA%\Platine\paroles (aucun fichier de musique n'est touché).

import (
	"crypto/sha1"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"math"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
	"time"
	"unicode"
)

type OnlineLyrics struct {
	Found        bool     `json:"found"`
	Text         string   `json:"text"`
	Synced       bool     `json:"synced"`
	Instrumental bool     `json:"instrumental"`
	Source       string   `json:"source"`
	Tried        []string `json:"tried"`
	When         int64    `json:"when"`
}

// Sources connues (identifiant → nom affiché).
var lyricSources = []struct{ ID, Name string }{
	{"lrclib", "LRCLIB"},
	{"lyricsovh", "Lyrics.ovh"},
}

func lyricSourceName(id string) string {
	for _, s := range lyricSources {
		if s.ID == id {
			return s.Name
		}
	}
	return id
}

var lyricsHTTP = &http.Client{Timeout: 9 * time.Second}

func envOr(k, def string) string {
	if v := os.Getenv(k); v != "" {
		return v
	}
	return def
}

func lyricsGet(u string, v any) (int, error) {
	req, _ := http.NewRequest("GET", u, nil)
	req.Header.Set("User-Agent", "Platine "+appVersion+" (lecteur audio pour Windows; https://studiomanix.ca)")
	req.Header.Set("Accept", "application/json")
	resp, err := lyricsHTTP.Do(req)
	if err != nil {
		return 0, err
	}
	defer resp.Body.Close()
	if resp.StatusCode != 200 {
		return resp.StatusCode, nil
	}
	return 200, json.NewDecoder(resp.Body).Decode(v)
}

// ---------------------------------------------------------------- nettoyage des titres
var (
	reParen    = regexp.MustCompile(`\s*[\(\[][^\)\]]*(remaster|remix|live|version|edit|mono|stereo|feat|ft\.|bonus|deluxe|explicit|radio|mix|acoustique|acoustic|demo|instrumental)[^\)\]]*[\)\]]`)
	reDashTail = regexp.MustCompile(`(?i)\s+-\s+(\d{4}\s+)?(remaster(ed)?|live|radio edit|single version|mono|stereo|remix|version).*$`)
	reFeat     = regexp.MustCompile(`(?i)\s+(feat\.?|ft\.?|featuring)\s+.*$`)
)

func cleanTitle(s string) string {
	t := reParen.ReplaceAllString(strings.ToLower(s), "")
	t = reDashTail.ReplaceAllString(t, "")
	t = reFeat.ReplaceAllString(t, "")
	t = strings.TrimSpace(t)
	if t == "" {
		return strings.TrimSpace(s)
	}
	// garder la casse d'origine quand rien n'a été retiré
	if len(t) == len(strings.TrimSpace(s)) {
		return strings.TrimSpace(s)
	}
	return t
}

func mainArtist(s string) string {
	for _, sep := range []string{" feat. ", " feat ", " ft. ", " featuring ", " & ", ", ", " x ", "; ", "/"} {
		if i := strings.Index(strings.ToLower(s), sep); i > 0 {
			return strings.TrimSpace(s[:i])
		}
	}
	return strings.TrimSpace(s)
}

func norm(s string) string {
	var b strings.Builder
	for _, r := range strings.ToLower(s) {
		if unicode.IsLetter(r) || unicode.IsDigit(r) {
			b.WriteRune(r)
		}
	}
	return b.String()
}

// ---------------------------------------------------------------- LRCLIB (lrclib.net)
type lrclibRec struct {
	TrackName    string  `json:"trackName"`
	ArtistName   string  `json:"artistName"`
	AlbumName    string  `json:"albumName"`
	Duration     float64 `json:"duration"`
	Instrumental bool    `json:"instrumental"`
	PlainLyrics  string  `json:"plainLyrics"`
	SyncedLyrics string  `json:"syncedLyrics"`
}

func fromLrclib(r *lrclibRec) *OnlineLyrics {
	switch {
	case strings.TrimSpace(r.SyncedLyrics) != "":
		return &OnlineLyrics{Found: true, Text: r.SyncedLyrics, Synced: true}
	case strings.TrimSpace(r.PlainLyrics) != "":
		return &OnlineLyrics{Found: true, Text: r.PlainLyrics}
	case r.Instrumental:
		return &OnlineLyrics{Found: true, Instrumental: true}
	}
	return nil
}

func lrclib(artist, title, album string, dur float64) (*OnlineLyrics, error) {
	base := envOr("PLATINE_LRCLIB_URL", "https://lrclib.net")
	// 1) correspondance exacte (titre, artiste, album, durée à ±2 s)
	q := url.Values{"artist_name": {artist}, "track_name": {title}}
	if album != "" {
		q.Set("album_name", album)
	}
	if dur > 0 {
		q.Set("duration", strconv.Itoa(int(math.Round(dur))))
	}
	var rec lrclibRec
	code, err := lyricsGet(base+"/api/get?"+q.Encode(), &rec)
	if err != nil {
		return nil, err
	}
	if code == 200 {
		if r := fromLrclib(&rec); r != nil {
			return r, nil
		}
	}
	// 2) recherche, puis meilleur candidat (titre identique, durée proche, synchronisé de préférence)
	var best *OnlineLyrics
	bestScore := -1.0
	for _, tt := range uniq(title, cleanTitle(title)) {
		for _, aa := range uniq(artist, mainArtist(artist)) {
			var list []lrclibRec
			code, err := lyricsGet(base+"/api/search?"+url.Values{"track_name": {tt}, "artist_name": {aa}}.Encode(), &list)
			if err != nil {
				return best, err
			}
			if code != 200 {
				continue
			}
			for i := range list {
				c := &list[i]
				if norm(cleanTitle(c.TrackName)) != norm(cleanTitle(title)) {
					continue
				}
				if !strings.Contains(norm(c.ArtistName), norm(mainArtist(artist))) && !strings.Contains(norm(artist), norm(c.ArtistName)) {
					continue
				}
				diff := math.Abs(c.Duration - dur)
				if dur > 0 && diff > 6 {
					continue
				}
				r := fromLrclib(c)
				if r == nil {
					continue
				}
				score := 10 - diff
				if r.Synced {
					score += 20
				}
				if album != "" && norm(c.AlbumName) == norm(album) {
					score += 3
				}
				if score > bestScore {
					best, bestScore = r, score
				}
			}
			if best != nil && best.Synced {
				return best, nil
			}
		}
	}
	return best, nil
}

func uniq(a, b string) []string {
	if strings.EqualFold(strings.TrimSpace(a), strings.TrimSpace(b)) || strings.TrimSpace(b) == "" {
		return []string{a}
	}
	return []string{a, b}
}

// ---------------------------------------------------------------- Lyrics.ovh
var reOvhHead = regexp.MustCompile(`(?i)^\s*paroles de la chanson [^\n]*\n`)

func lyricsOvh(artist, title string) (*OnlineLyrics, error) {
	base := envOr("PLATINE_LYRICSOVH_URL", "https://api.lyrics.ovh")
	for _, tt := range uniq(title, cleanTitle(title)) {
		for _, aa := range uniq(artist, mainArtist(artist)) {
			var r struct {
				Lyrics string `json:"lyrics"`
			}
			code, err := lyricsGet(base+"/v1/"+url.PathEscape(aa)+"/"+url.PathEscape(tt), &r)
			if err != nil {
				return nil, err
			}
			if code == 200 {
				txt := strings.ReplaceAll(r.Lyrics, "\r\n", "\n")
				txt = strings.TrimSpace(reOvhHead.ReplaceAllString(txt, ""))
				if txt != "" {
					return &OnlineLyrics{Found: true, Text: txt}, nil
				}
			}
		}
	}
	return nil, nil
}

// ---------------------------------------------------------------- Recherche avec cache
func lyricsCachePath(t *Track) string {
	h := sha1.Sum([]byte(strings.ToLower(t.Artist + "\x1f" + t.Title + "\x1f" + t.Album + "\x1f" + strconv.Itoa(int(t.Dur)))))
	return filepath.Join(appDataDir("paroles"), hex.EncodeToString(h[:10])+".json")
}

// FetchLyrics cherche les paroles en ligne d'une piste. force = ignorer le cache « introuvable ».
func (a *App) FetchLyrics(id string, force bool) (*OnlineLyrics, error) {
	t := a.lib.Get(id)
	if t == nil {
		return nil, fmt.Errorf("piste introuvable")
	}
	if strings.TrimSpace(t.Title) == "" || strings.TrimSpace(t.Artist+t.AlbumArtist) == "" {
		return &OnlineLyrics{}, nil // sans titre ni artiste, inutile de chercher
	}
	cp := lyricsCachePath(t)
	if b, err := os.ReadFile(cp); err == nil {
		var c OnlineLyrics
		if json.Unmarshal(b, &c) == nil {
			fresh := c.Found || time.Since(time.Unix(c.When, 0)) < 3*24*time.Hour
			if fresh && !(force && !c.Found) {
				return &c, nil
			}
		}
	}
	a.mu.Lock()
	srcs := append([]string(nil), a.cfg.LyricsSources...)
	a.mu.Unlock()
	if len(srcs) == 0 {
		return &OnlineLyrics{}, nil
	}
	artist := t.Artist
	if artist == "" {
		artist = t.AlbumArtist
	}
	res := &OnlineLyrics{}
	var fallback *OnlineLyrics
	netErrs := 0
	for _, s := range srcs {
		var r *OnlineLyrics
		var err error
		switch s {
		case "lrclib":
			r, err = lrclib(artist, t.Title, t.Album, t.Dur)
		case "lyricsovh":
			r, err = lyricsOvh(artist, t.Title)
		default:
			continue
		}
		res.Tried = append(res.Tried, lyricSourceName(s))
		if err != nil {
			netErrs++
			continue
		}
		if r == nil || !r.Found {
			continue
		}
		r.Source = lyricSourceName(s)
		if r.Synced {
			fallback = r
			break
		}
		if fallback == nil {
			fallback = r
		}
	}
	if fallback != nil {
		fallback.Tried = res.Tried
		res = fallback
	}
	if netErrs > 0 && netErrs == len(res.Tried) && !res.Found {
		return nil, fmt.Errorf("pas de connexion aux sources de paroles")
	}
	res.When = time.Now().Unix()
	if b, err := json.Marshal(res); err == nil {
		os.WriteFile(cp, b, 0o644)
	}
	return res, nil
}

// LyricSources : liste des sources pour les Paramètres.
func (a *App) LyricSources() []map[string]string {
	out := []map[string]string{}
	for _, s := range lyricSources {
		out = append(out, map[string]string{"id": s.ID, "name": s.Name})
	}
	return out
}
