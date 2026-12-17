package main

import (
	"context"
	"crypto/sha1"
	"encoding/binary"
	"encoding/hex"
	"encoding/json"
	"io"
	"io/fs"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/dhowden/tag"
)

// Track : une piste de la bibliothèque.
type Track struct {
	ID          string  `json:"id"`
	Path        string  `json:"path"`
	Title       string  `json:"title"`
	Artist      string  `json:"artist"`
	Album       string  `json:"album"`
	AlbumArtist string  `json:"albumArtist"`
	Genre       string  `json:"genre"`
	Composer    string  `json:"composer"`
	Year        int     `json:"year"`
	TrackNo     int     `json:"track"`
	TrackTotal  int     `json:"trackTotal"`
	Disc        int     `json:"disc"`
	DiscTotal   int     `json:"discTotal"`
	Dur         float64 `json:"dur"`
	Format      string  `json:"format"` // FLAC, MP3, AAC, ALAC, WAV…
	Codec       string  `json:"codec"`  // codec FFmpeg (si connu)
	Rate        int     `json:"rate"`
	Bits        int     `json:"bits"`
	Channels    int     `json:"ch"`
	Kbps        int     `json:"kbps"`
	Lossless    bool    `json:"lossless"`
	Size        int64   `json:"size"`
	Mtime       int64   `json:"mtime"`
	Cover       string  `json:"cover"`
	AlbumKey    string  `json:"albumKey"`
	RGTrack     float64 `json:"rgTrack"`
	RGTrackPeak float64 `json:"rgTrackPeak"`
	RGAlbum     float64 `json:"rgAlbum"`
	RGAlbumPeak float64 `json:"rgAlbumPeak"`
	HasRG       bool    `json:"hasRG"`
	HasTags     bool    `json:"hasTags"`
	Probed      bool    `json:"probed"`
	InLib       bool    `json:"inLib"`
}

type Album struct {
	Key      string   `json:"key"`
	Title    string   `json:"title"`
	Artist   string   `json:"artist"`
	Year     int      `json:"year"`
	Cover    string   `json:"cover"`
	Tracks   []string `json:"tracks"`
	Dur      float64  `json:"dur"`
	Rate     int      `json:"rate"`
	Bits     int      `json:"bits"`
	Format   string   `json:"format"`
	Discs    int      `json:"discs"`
	Lossless bool     `json:"lossless"`
	Added    int64    `json:"added"`
}

var audioExts = map[string]bool{
	".flac": true, ".mp3": true, ".m4a": true, ".aac": true, ".ogg": true, ".oga": true, ".opus": true,
	".wav": true, ".wave": true, ".aif": true, ".aiff": true, ".aifc": true, ".wma": true, ".ape": true,
	".wv": true, ".tta": true, ".alac": true, ".dsf": true, ".dff": true, ".mka": true, ".mp2": true,
	".ac3": true, ".dts": true, ".tak": true, ".mpc": true, ".m4b": true, ".caf": true, ".w64": true, ".webm": true,
}

func trackID(path string) string {
	h := sha1.Sum([]byte(strings.ToLower(filepath.Clean(path))))
	return hex.EncodeToString(h[:6])
}

// ---------------------------------------------------------------------------

type Library struct {
	mu       sync.Mutex
	tracks   map[string]*Track
	covers   map[string]string // clé -> chemin de l'image
	dirImg   map[string]string // dossier -> clé de pochette (cache de scan)
	path     string
	coverDir string
	scanning bool
	onChange func()
	onScan   func(done, total int, running bool)
	probeQ   chan string
	// extraCover : pochettes qui ne viennent pas de la musique (playlists), gardées dans les données de Platine
	extraCover func(key string) string
}

func NewLibrary() *Library {
	l := &Library{tracks: map[string]*Track{}, covers: map[string]string{}, dirImg: map[string]string{},
		path: filepath.Join(appDataDir(""), "bibliotheque.json"), coverDir: appDataDir("pochettes"),
		probeQ: make(chan string, 100000)}
	l.load()
	return l
}

type libFile struct {
	Tracks []*Track          `json:"tracks"`
	Covers map[string]string `json:"covers"`
}

func (l *Library) load() {
	b, err := os.ReadFile(l.path)
	if err != nil {
		return
	}
	var f libFile
	if json.Unmarshal(b, &f) != nil {
		return
	}
	for _, t := range f.Tracks {
		if t.InLib {
			l.tracks[t.ID] = t
		}
	}
	if f.Covers != nil {
		l.covers = f.Covers
	}
}

func (l *Library) save() {
	l.mu.Lock()
	f := libFile{Covers: l.covers}
	for _, t := range l.tracks {
		if t.InLib {
			f.Tracks = append(f.Tracks, t)
		}
	}
	b, err := json.Marshal(f)
	l.mu.Unlock()
	if err == nil {
		tmp := l.path + ".tmp"
		if os.WriteFile(tmp, b, 0o644) == nil {
			os.Rename(tmp, l.path)
		}
	}
}

func (l *Library) Get(id string) *Track {
	l.mu.Lock()
	defer l.mu.Unlock()
	return l.tracks[id]
}

// CoverKeys : pochettes utilisées par la bibliothèque, pistes récentes d'abord.
func (l *Library) CoverKeys() []string {
	l.mu.Lock()
	defer l.mu.Unlock()
	seen := map[string]bool{}
	var out []string
	for _, t := range l.tracks {
		if t.Cover != "" && !seen[t.Cover] {
			seen[t.Cover] = true
			out = append(out, t.Cover)
		}
	}
	return out
}

func (l *Library) CoverPath(key string) string {
	l.mu.Lock()
	p := l.covers[key]
	l.mu.Unlock()
	if p == "" && l.extraCover != nil {
		p = l.extraCover(key)
	}
	return p
}

// Snapshot renvoie les pistes de la bibliothèque et les albums.
func (l *Library) Snapshot() ([]Track, []Album) {
	l.mu.Lock()
	var ts []Track
	for _, t := range l.tracks {
		if t.InLib {
			ts = append(ts, *t)
		}
	}
	ac := l.albumCoversLocked()
	l.mu.Unlock()
	fillAlbumCovers(ts, ac)
	sort.Slice(ts, func(i, j int) bool { return trackLess(&ts[i], &ts[j]) })
	return ts, buildAlbums(ts)
}

// albumCoversLocked : une pochette par album (celle de sa piste au plus petit numéro qui en a une).
func (l *Library) albumCoversLocked() map[string]string {
	best := map[string]*Track{}
	for _, t := range l.tracks {
		if t.Cover == "" {
			continue
		}
		if b, ok := best[t.AlbumKey]; !ok || t.Disc < b.Disc || (t.Disc == b.Disc && t.TrackNo < b.TrackNo) {
			best[t.AlbumKey] = t
		}
	}
	m := make(map[string]string, len(best))
	for k, t := range best {
		m[k] = t.Cover
	}
	return m
}

// fillAlbumCovers : une piste sans pochette prend celle de son album.
func fillAlbumCovers(ts []Track, ac map[string]string) {
	for i := range ts {
		if ts[i].Cover == "" {
			ts[i].Cover = ac[ts[i].AlbumKey]
		}
	}
}

func trackLess(a, b *Track) bool {
	if a.AlbumKey != b.AlbumKey {
		return strings.ToLower(a.AlbumKey) < strings.ToLower(b.AlbumKey)
	}
	if a.Disc != b.Disc {
		return a.Disc < b.Disc
	}
	if a.TrackNo != b.TrackNo {
		return a.TrackNo < b.TrackNo
	}
	return strings.ToLower(a.Path) < strings.ToLower(b.Path)
}

func buildAlbums(ts []Track) []Album {
	m := map[string]*Album{}
	var order []string
	for i := range ts {
		t := &ts[i]
		a, ok := m[t.AlbumKey]
		if !ok {
			artist := t.AlbumArtist
			if artist == "" {
				artist = t.Artist
			}
			a = &Album{Key: t.AlbumKey, Title: t.Album, Artist: artist, Lossless: true}
			m[t.AlbumKey] = a
			order = append(order, t.AlbumKey)
		}
		a.Tracks = append(a.Tracks, t.ID)
		a.Dur += t.Dur
		if a.Cover == "" {
			a.Cover = t.Cover
		}
		if t.Year > a.Year {
			a.Year = t.Year
		}
		if t.Rate > a.Rate {
			a.Rate = t.Rate
		}
		if t.Bits > a.Bits {
			a.Bits = t.Bits
		}
		if a.Format == "" {
			a.Format = t.Format
		} else if a.Format != t.Format {
			a.Format = "Mixte"
		}
		if !t.Lossless {
			a.Lossless = false
		}
		if t.Disc > a.Discs {
			a.Discs = t.Disc
		}
		if t.Mtime > a.Added {
			a.Added = t.Mtime
		}
		if a.Artist != "" && t.AlbumArtist == "" && t.Artist != "" && !strings.EqualFold(t.Artist, a.Artist) {
			a.Artist = "Artistes variés"
		}
	}
	out := make([]Album, 0, len(order))
	for _, k := range order {
		out = append(out, *m[k])
	}
	sort.SliceStable(out, func(i, j int) bool {
		ai, aj := strings.ToLower(out[i].Artist), strings.ToLower(out[j].Artist)
		if ai != aj {
			return ai < aj
		}
		if out[i].Year != out[j].Year {
			return out[i].Year < out[j].Year
		}
		return strings.ToLower(out[i].Title) < strings.ToLower(out[j].Title)
	})
	return out
}

// Scan parcourt les dossiers ; les pistes inchangées sont gardées telles quelles.
func (l *Library) Scan(folders []string) {
	l.mu.Lock()
	if l.scanning {
		l.mu.Unlock()
		return
	}
	l.scanning = true
	l.dirImg = map[string]string{}
	l.mu.Unlock()

	var files []string
	for _, f := range folders {
		filepath.WalkDir(f, func(p string, d fs.DirEntry, err error) error {
			if err == nil && !d.IsDir() && audioExts[strings.ToLower(filepath.Ext(p))] {
				files = append(files, p)
			}
			return nil
		})
	}
	seen := map[string]bool{}
	last := time.Now()
	for i, p := range files {
		id := trackID(p)
		seen[id] = true
		fi, err := os.Stat(p)
		if err != nil {
			continue
		}
		l.mu.Lock()
		old := l.tracks[id]
		l.mu.Unlock()
		if old != nil && old.Size == fi.Size() && old.Mtime == fi.ModTime().Unix() {
			if !old.InLib {
				l.mu.Lock()
				old.InLib = true
				l.mu.Unlock()
			}
			if !old.Probed {
				l.enqueueProbe(id)
			}
		} else {
			t := l.readTrack(p, fi)
			t.InLib = true
			l.mu.Lock()
			l.tracks[id] = t
			l.mu.Unlock()
			if !t.Probed {
				l.enqueueProbe(id)
			}
		}
		if time.Since(last) > 250*time.Millisecond && l.onScan != nil {
			last = time.Now()
			l.onScan(i+1, len(files), true)
		}
	}
	l.mu.Lock()
	for id, t := range l.tracks {
		if t.InLib && !seen[id] {
			delete(l.tracks, id)
		}
	}
	l.scanning = false
	l.mu.Unlock()
	l.save()
	if l.onScan != nil {
		l.onScan(len(files), len(files), false)
	}
	if l.onChange != nil {
		l.onChange()
	}
}

func (l *Library) Scanning() bool {
	l.mu.Lock()
	defer l.mu.Unlock()
	return l.scanning
}

// Resolve transforme des chemins (fichiers ou dossiers) en pistes, hors bibliothèque au besoin.
func (l *Library) Resolve(paths []string) []Track {
	var files []string
	for _, p := range paths {
		fi, err := os.Stat(p)
		if err != nil {
			continue
		}
		if fi.IsDir() {
			var sub []string
			filepath.WalkDir(p, func(q string, d fs.DirEntry, err error) error {
				if err == nil && !d.IsDir() && audioExts[strings.ToLower(filepath.Ext(q))] {
					sub = append(sub, q)
				}
				return nil
			})
			sort.Strings(sub)
			files = append(files, sub...)
		} else {
			files = append(files, p)
		}
	}
	var out []Track
	for _, p := range files {
		id := trackID(p)
		l.mu.Lock()
		t := l.tracks[id]
		l.mu.Unlock()
		fi, err := os.Stat(p)
		if err != nil {
			continue
		}
		if t == nil || t.Size != fi.Size() || t.Mtime != fi.ModTime().Unix() {
			nt := l.readTrack(p, fi)
			if t != nil {
				nt.InLib = t.InLib
			}
			t = nt
			l.mu.Lock()
			l.tracks[id] = t
			l.mu.Unlock()
		}
		if !t.Probed {
			l.enqueueProbe(id)
		}
		l.mu.Lock()
		out = append(out, *t)
		l.mu.Unlock()
	}
	l.mu.Lock()
	ac := l.albumCoversLocked()
	l.mu.Unlock()
	fillAlbumCovers(out, ac)
	// tri naturel par album/disque/piste quand on dépose un dossier complet
	return out
}

func (l *Library) enqueueProbe(id string) {
	select {
	case l.probeQ <- id:
	default:
	}
}

// RunProber complète les infos techniques (durée, résolution) avec FFmpeg, en arrière-plan.
func (l *Library) RunProber(ready <-chan struct{}, workers int) {
	<-ready
	var mu sync.Mutex
	pending := 0
	notify := time.NewTicker(1500 * time.Millisecond)
	go func() {
		for range notify.C {
			mu.Lock()
			n := pending
			pending = 0
			mu.Unlock()
			if n > 0 {
				l.save()
				if l.onChange != nil {
					l.onChange()
				}
			}
		}
	}()
	for w := 0; w < workers; w++ {
		go func() {
			for id := range l.probeQ {
				l.mu.Lock()
				t := l.tracks[id]
				var path string
				if t != nil && !t.Probed {
					path = t.Path
				}
				l.mu.Unlock()
				if path == "" {
					continue
				}
				p, err := probe(context.Background(), path)
				var tags map[string]string
				l.mu.Lock()
				hasTags := t.HasTags
				l.mu.Unlock()
				if !hasTags {
					tags = ffTags(context.Background(), path)
				}
				l.mu.Lock()
				t.Probed = true
				if err == nil && p.HasAudio {
					if p.Duration > 0 {
						t.Dur = p.Duration
					}
					t.Codec = p.Codec
					t.Rate, t.Channels = p.Rate, p.Channels
					if p.Bits > 0 {
						t.Bits = p.Bits
					}
					t.Lossless = lossless(p.Codec)
					if !t.Lossless {
						t.Bits = 0
					}
					if p.Bitrate > 0 {
						t.Kbps = p.Bitrate
					}
					if p.Codec == "alac" {
						t.Format = "ALAC"
					} else if p.Codec == "aac" && t.Format == "M4A" {
						t.Format = "AAC"
					}
				}
				if len(tags) > 0 {
					applyFFTags(t, tags)
				}
				l.mu.Unlock()
				mu.Lock()
				pending++
				mu.Unlock()
			}
		}()
	}
}

// ---------------------------------------------------------------------------
// Lecture d'un fichier

var reLeadNum = regexp.MustCompile(`^\s*(\d{1,3})(?:\s*[-._)]\s*|\s+)(.+)$`)

func (l *Library) readTrack(path string, fi os.FileInfo) *Track {
	t := &Track{ID: trackID(path), Path: path, Size: fi.Size(), Mtime: fi.ModTime().Unix()}
	ext := strings.ToLower(filepath.Ext(path))
	t.Format = strings.ToUpper(strings.TrimPrefix(ext, "."))
	switch ext {
	case ".m4a", ".m4b", ".mp4":
		t.Format = "M4A"
	case ".oga", ".ogg":
		t.Format = "OGG"
	case ".aif", ".aifc":
		t.Format = "AIFF"
	case ".wave":
		t.Format = "WAV"
	}
	var pic *tag.Picture
	if f, err := os.Open(path); err == nil {
		if m, err := tag.ReadFrom(f); err == nil {
			t.HasTags = true
			t.Title = strings.TrimSpace(m.Title())
			t.Artist = strings.TrimSpace(m.Artist())
			t.Album = strings.TrimSpace(m.Album())
			t.AlbumArtist = strings.TrimSpace(m.AlbumArtist())
			t.Genre = strings.TrimSpace(m.Genre())
			t.Composer = strings.TrimSpace(m.Composer())
			t.Year = m.Year()
			t.TrackNo, t.TrackTotal = m.Track()
			t.Disc, t.DiscTotal = m.Disc()
			pic = m.Picture()
			raw := m.Raw()
			readRG(t, raw)
			num := func(keys ...string) (int, int) {
				for _, k := range keys {
					if v, ok := raw[k]; ok {
						if sv, ok := v.(string); ok && sv != "" {
							p := strings.SplitN(sv, "/", 2)
							a, _ := strconv.Atoi(strings.TrimSpace(p[0]))
							b := 0
							if len(p) > 1 {
								b, _ = strconv.Atoi(strings.TrimSpace(p[1]))
							}
							return a, b
						}
					}
				}
				return 0, 0
			}
			if t.TrackNo == 0 {
				t.TrackNo, t.TrackTotal = num("tracknumber", "track", "TRCK")
			}
			if t.TrackTotal == 0 {
				t.TrackTotal, _ = num("tracktotal", "totaltracks")
			}
			if t.Disc == 0 {
				t.Disc, t.DiscTotal = num("discnumber", "disc", "TPOS")
			}
			if t.Title == "" && t.Artist == "" && t.Album == "" {
				t.HasTags = false
			}
		}
		if ext == ".flac" {
			f.Seek(0, io.SeekStart)
			if si, ok := flacStreamInfo(f); ok {
				t.Rate, t.Bits, t.Channels = si.rate, si.bits, si.ch
				if si.rate > 0 && si.samples > 0 {
					t.Dur = float64(si.samples) / float64(si.rate)
					t.Kbps = int(float64(t.Size*8) / t.Dur / 1000)
				}
				t.Codec, t.Lossless, t.Probed = "flac", true, t.Dur > 0
			}
		}
		f.Close()
	}
	// Pochette : intégrée, sinon image du dossier
	if pic != nil && len(pic.Data) > 200 {
		t.Cover = l.storeCover(pic.Data, pic.Ext)
	}
	if t.Cover == "" {
		t.Cover = l.folderCover(filepath.Dir(path))
	}
	fillFromPath(t)
	return t
}

func fillFromPath(t *Track) {
	dir := filepath.Dir(t.Path)
	stem := strings.TrimSuffix(filepath.Base(t.Path), filepath.Ext(t.Path))
	if t.Title == "" {
		t.Title = stem
		if m := reLeadNum.FindStringSubmatch(stem); m != nil {
			if t.TrackNo == 0 {
				t.TrackNo, _ = strconv.Atoi(m[1])
			}
			t.Title = strings.TrimSpace(m[2])
		}
		// « Artiste - Titre »
		if parts := strings.SplitN(t.Title, " - ", 2); len(parts) == 2 && t.Artist == "" {
			t.Artist, t.Title = strings.TrimSpace(parts[0]), strings.TrimSpace(parts[1])
		}
	}
	if t.Album == "" {
		t.Album = filepath.Base(dir)
		if strings.HasPrefix(strings.ToLower(t.Album), "cd") || strings.HasPrefix(strings.ToLower(t.Album), "disc") {
			if n, err := strconv.Atoi(strings.TrimLeft(strings.ToLower(t.Album), "cdisc ")); err == nil && t.Disc == 0 {
				t.Disc = n
			}
			t.Album = filepath.Base(filepath.Dir(dir))
		}
	}
	artist := t.AlbumArtist
	if artist == "" {
		artist = t.Artist
	}
	if t.Album != "" {
		t.AlbumKey = strings.ToLower(artist) + "\x1f" + strings.ToLower(t.Album)
	} else {
		t.AlbumKey = "dir\x1f" + strings.ToLower(dir)
	}
	if t.Disc == 0 {
		t.Disc = 1
	}
}

func applyFFTags(t *Track, tags map[string]string) {
	get := func(keys ...string) string {
		for _, k := range keys {
			if v := strings.TrimSpace(tags[k]); v != "" {
				return v
			}
		}
		return ""
	}
	title, artist, album := get("title"), get("artist"), get("album")
	if title == "" && artist == "" && album == "" {
		return
	}
	t.HasTags = true
	if title != "" {
		t.Title = title
	}
	if artist != "" {
		t.Artist = artist
	}
	if album != "" {
		t.Album = album
	}
	if v := get("album_artist", "albumartist"); v != "" {
		t.AlbumArtist = v
	}
	if v := get("genre"); v != "" {
		t.Genre = v
	}
	if v := get("date", "year"); len(v) >= 4 {
		t.Year, _ = strconv.Atoi(v[:4])
	}
	if v := get("track", "tracknumber"); v != "" {
		n := strings.SplitN(v, "/", 2)
		t.TrackNo, _ = strconv.Atoi(n[0])
		if len(n) > 1 {
			t.TrackTotal, _ = strconv.Atoi(n[1])
		}
	}
	if v := get("disc", "discnumber"); v != "" {
		n := strings.SplitN(v, "/", 2)
		t.Disc, _ = strconv.Atoi(n[0])
	}
	t.Path = filepath.Clean(t.Path)
	t.AlbumKey = ""
	fillFromPath(t)
}

func parseDB(s string) (float64, bool) {
	s = strings.TrimSpace(strings.TrimSuffix(strings.TrimSpace(strings.ToLower(s)), "db"))
	v, err := strconv.ParseFloat(strings.TrimSpace(s), 64)
	return v, err == nil
}

func readRG(t *Track, raw map[string]interface{}) {
	set := func(k, v string) {
		k = strings.ToLower(k)
		switch {
		case strings.HasSuffix(k, "replaygain_track_gain"):
			if x, ok := parseDB(v); ok {
				t.RGTrack, t.HasRG = x, true
			}
		case strings.HasSuffix(k, "replaygain_track_peak"):
			t.RGTrackPeak, _ = parseDB(v)
		case strings.HasSuffix(k, "replaygain_album_gain"):
			if x, ok := parseDB(v); ok {
				t.RGAlbum, t.HasRG = x, true
			}
		case strings.HasSuffix(k, "replaygain_album_peak"):
			t.RGAlbumPeak, _ = parseDB(v)
		}
	}
	for k, v := range raw {
		switch x := v.(type) {
		case string:
			set(k, x)
		case *tag.Comm:
			set(x.Description, x.Text)
		}
	}
}

type streamInfo struct {
	rate, bits, ch int
	samples        int64
}

func flacStreamInfo(r io.ReadSeeker) (streamInfo, bool) {
	var si streamInfo
	hdr := make([]byte, 10)
	if _, err := io.ReadFull(r, hdr[:4]); err != nil {
		return si, false
	}
	if string(hdr[:3]) == "ID3" { // ID3v2 avant le flux FLAC
		if _, err := io.ReadFull(r, hdr[4:10]); err != nil {
			return si, false
		}
		size := int64(hdr[6]&0x7f)<<21 | int64(hdr[7]&0x7f)<<14 | int64(hdr[8]&0x7f)<<7 | int64(hdr[9]&0x7f)
		r.Seek(10+size, io.SeekStart)
		if _, err := io.ReadFull(r, hdr[:4]); err != nil {
			return si, false
		}
	}
	if string(hdr[:4]) != "fLaC" {
		return si, false
	}
	blk := make([]byte, 4)
	if _, err := io.ReadFull(r, blk); err != nil || blk[0]&0x7f != 0 {
		return si, false
	}
	b := make([]byte, 34)
	if _, err := io.ReadFull(r, b); err != nil {
		return si, false
	}
	x := binary.BigEndian.Uint64(b[10:18])
	si.rate = int(x >> 44)
	si.ch = int((x>>41)&0x7) + 1
	si.bits = int((x>>36)&0x1f) + 1
	si.samples = int64(x & 0xFFFFFFFFF)
	return si, si.rate > 0
}

func (l *Library) storeCover(data []byte, ext string) string {
	h := sha1.Sum(data)
	key := hex.EncodeToString(h[:8])
	ext = strings.ToLower(strings.TrimPrefix(ext, "."))
	if ext == "" || ext == "jpeg" {
		ext = "jpg"
	}
	if len(data) > 8 && string(data[1:4]) == "PNG" {
		ext = "png"
	}
	p := filepath.Join(l.coverDir, key+"."+ext)
	l.mu.Lock()
	_, known := l.covers[key]
	l.mu.Unlock()
	if !known {
		if _, err := os.Stat(p); err != nil {
			os.WriteFile(p, data, 0o644)
		}
		l.mu.Lock()
		l.covers[key] = p
		l.mu.Unlock()
	}
	return key
}

var coverNames = []string{"cover", "folder", "front", "album", "albumart", "albumartlarge", "albumartsmall", "jacket", "artwork"}

func (l *Library) folderCover(dir string) string {
	l.mu.Lock()
	if k, ok := l.dirImg[dir]; ok {
		l.mu.Unlock()
		return k
	}
	l.mu.Unlock()
	entries, _ := os.ReadDir(dir)
	best, bestRank := "", 1000
	for _, e := range entries {
		if e.IsDir() {
			continue
		}
		ext := strings.ToLower(filepath.Ext(e.Name()))
		if ext != ".jpg" && ext != ".jpeg" && ext != ".png" && ext != ".webp" {
			continue
		}
		stem := strings.ToLower(strings.TrimSuffix(e.Name(), filepath.Ext(e.Name())))
		stem = strings.NewReplacer(" ", "", "_", "", "-", "", "{", "", "}", "").Replace(stem)
		if isDiscArtStem(stem) { // image du disque : jamais utilisée comme pochette
			continue
		}
		rank := 100
		for i, n := range coverNames {
			if stem == n || strings.HasPrefix(stem, n) {
				rank = i
				break
			}
		}
		if strings.Contains(stem, "back") || strings.Contains(stem, "cd") || strings.Contains(stem, "disc") || strings.Contains(stem, "inlay") {
			rank += 50
		}
		if rank < bestRank {
			best, bestRank = filepath.Join(dir, e.Name()), rank
		}
	}
	key := ""
	if best != "" {
		fi, _ := os.Stat(best)
		h := sha1.Sum([]byte(strings.ToLower(best) + strconv.FormatInt(fi.ModTime().Unix(), 10)))
		key = "d" + hex.EncodeToString(h[:8])
		l.mu.Lock()
		l.covers[key] = best
		l.mu.Unlock()
	}
	l.mu.Lock()
	l.dirImg[dir] = key
	l.mu.Unlock()
	return key
}

// Détail complet d'une piste (tags bruts, paroles, fichier .lrc).
type TrackDetail struct {
	Track  Track             `json:"track"`
	Tags   map[string]string `json:"tags"`
	Lyrics string            `json:"lyrics"`
	LRC    string            `json:"lrc"`
}

func (l *Library) Detail(id string) (*TrackDetail, error) {
	t := l.Get(id)
	if t == nil {
		return nil, os.ErrNotExist
	}
	l.mu.Lock()
	d := &TrackDetail{Track: *t, Tags: map[string]string{}}
	l.mu.Unlock()
	if f, err := os.Open(t.Path); err == nil {
		if m, err := tag.ReadFrom(f); err == nil {
			d.Lyrics = m.Lyrics()
			for k, v := range m.Raw() {
				switch x := v.(type) {
				case string:
					d.Tags[k] = x
				case int:
					d.Tags[k] = strconv.Itoa(x)
				case *tag.Comm:
					if strings.EqualFold(k, "USLT") || strings.HasPrefix(k, "USLT") {
						if d.Lyrics == "" {
							d.Lyrics = x.Text
						}
						continue
					}
					name := k
					if x.Description != "" {
						name = x.Description
					}
					d.Tags[name] = x.Text
				}
			}
			if d.Lyrics == "" {
				for _, k := range []string{"lyrics", "unsyncedlyrics", "unsynced lyrics", "©lyr"} {
					if v, ok := d.Tags[k]; ok && v != "" {
						d.Lyrics = v
						break
					}
				}
			}
		}
		f.Close()
	}
	if len(d.Tags) == 0 && ffmpegPath != "" {
		d.Tags = ffTags(context.Background(), t.Path)
		if d.Lyrics == "" {
			d.Lyrics = d.Tags["lyrics"]
		}
	}
	lrc := strings.TrimSuffix(t.Path, filepath.Ext(t.Path)) + ".lrc"
	if b, err := os.ReadFile(lrc); err == nil && len(b) < 1<<20 {
		d.LRC = string(b)
	} else if isLRC(d.Lyrics) {
		d.LRC = d.Lyrics
	}
	return d, nil
}

var reLRC = regexp.MustCompile(`(?m)^\s*\[\d{1,2}:\d{2}(?:[.:]\d{1,3})?\]`)

func isLRC(s string) bool { return len(reLRC.FindAllString(s, 3)) >= 3 }
