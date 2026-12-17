package main

// Section « Playlists » : des listes de pistes choisies par l'utilisateur.
// Tout ce qui concerne une playlist (nom, description, ordre des pistes, pochette choisie)
// est gardé dans les données de Platine (listes.json et le dossier « pochettes-listes »).
// Les fichiers de musique ne sont jamais écrits, déplacés, renommés ni supprimés :
// une playlist ne fait que retenir leur chemin. Une image choisie comme pochette est
// copiée dans les données de Platine ; l'image d'origine n'est pas touchée non plus.

import (
	"bytes"
	"crypto/rand"
	"crypto/sha1"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"image"
	_ "image/jpeg"
	_ "image/png"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"sync"
	"time"
	"unicode/utf8"

	_ "golang.org/x/image/bmp"
	_ "golang.org/x/image/webp"
)

const (
	plNameMax  = 120
	plDescMax  = 2000
	plCoverMax = 40 << 20 // 40 Mo
)

type Playlist struct {
	ID          string   `json:"id"`
	Name        string   `json:"name"`
	Description string   `json:"description"`
	Cover       string   `json:"cover"` // pochette choisie (clé « p… »), "" = mosaïque des albums
	Paths       []string `json:"paths"`
	Created     int64    `json:"created"`
	Updated     int64    `json:"updated"`
	// Transitions réglées à la main : clé « chemin A » + "\n" + « chemin B » (A puis B).
	Mix map[string]*PlTransition `json:"mix,omitempty"`
}

// PlTransition : passage d'une piste à la suivante dans une playlist.
type PlTransition struct {
	Style string  `json:"style"`        // fade (fondu), mix (calé sur le tempo), cut (sans fondu)
	Dur   float64 `json:"dur"`          // secondes de chevauchement (0 à 30)
	At    float64 `json:"at,omitempty"` // placé à la main : moment de la piste « from » où « to » entre (0 = automatique)
	In    float64 `json:"in,omitempty"` // placé à la main : point de départ dans « to » (secondes)
}

func mixKey(a, b string) string {
	return strings.ToLower(filepath.Clean(a)) + "\n" + strings.ToLower(filepath.Clean(b))
}

func copyMix(m map[string]*PlTransition) map[string]*PlTransition {
	if len(m) == 0 {
		return nil
	}
	out := make(map[string]*PlTransition, len(m))
	for k, v := range m {
		c := *v
		out[k] = &c
	}
	return out
}

type plFile struct {
	Version   int               `json:"version"`
	Playlists []*Playlist       `json:"playlists"`
	Covers    map[string]string `json:"covers"` // clé -> nom du fichier dans pochettes-listes
}

type Playlists struct {
	mu       sync.Mutex
	list     []*Playlist
	covers   map[string]string
	path     string
	coverDir string
	onChange func()
}

func NewPlaylists(dir string) *Playlists {
	p := &Playlists{covers: map[string]string{}, path: filepath.Join(dir, "listes.json"), coverDir: filepath.Join(dir, "pochettes-listes")}
	if b, err := os.ReadFile(p.path); err == nil {
		var f plFile
		if json.Unmarshal(b, &f) == nil {
			for _, x := range f.Playlists {
				if x != nil && x.ID != "" {
					p.list = append(p.list, x)
				}
			}
			if f.Covers != nil {
				p.covers = f.Covers
			}
		}
	}
	return p
}

func (p *Playlists) saveLocked() error {
	b, err := json.MarshalIndent(plFile{Version: 1, Playlists: p.list, Covers: p.covers}, "", " ")
	if err != nil {
		return err
	}
	if err := os.MkdirAll(filepath.Dir(p.path), 0o755); err != nil {
		return err
	}
	tmp := p.path + ".tmp"
	if err := os.WriteFile(tmp, b, 0o644); err != nil {
		return err
	}
	return os.Rename(tmp, p.path)
}

func (p *Playlists) changed() {
	if p.onChange != nil {
		p.onChange()
	}
}

func (p *Playlists) findLocked(id string) *Playlist {
	for _, x := range p.list {
		if x.ID == id {
			return x
		}
	}
	return nil
}

// CoverPath : image d'une pochette de playlist (pour le serveur de pochettes).
func (p *Playlists) CoverPath(key string) string {
	p.mu.Lock()
	defer p.mu.Unlock()
	n, ok := p.covers[key]
	if !ok {
		return ""
	}
	return filepath.Join(p.coverDir, n)
}

func newID() string {
	b := make([]byte, 6)
	rand.Read(b)
	return hex.EncodeToString(b)
}

func cleanName(s string, max int, multiline bool) string {
	s = strings.ToValidUTF8(s, "")
	if !multiline {
		s = strings.Join(strings.Fields(s), " ")
	} else {
		s = strings.TrimSpace(strings.ReplaceAll(s, "\r\n", "\n"))
	}
	for utf8.RuneCountInString(s) > max {
		r := []rune(s)
		s = string(r[:max])
	}
	return s
}

func cleanPaths(paths []string) []string {
	out := make([]string, 0, len(paths))
	for _, x := range paths {
		if x = strings.TrimSpace(x); x != "" {
			out = append(out, filepath.Clean(x))
		}
	}
	return out
}

func samePath(a, b string) bool { return strings.EqualFold(filepath.Clean(a), filepath.Clean(b)) }

// ---------------------------------------------------------------------------
// Opérations (aucune n'écrit ailleurs que dans les données de Platine)

func (p *Playlists) Create(name, desc string, paths []string) (*Playlist, error) {
	name = cleanName(name, plNameMax, false)
	if name == "" {
		return nil, fmt.Errorf("donnez un nom à la playlist")
	}
	now := time.Now().Unix()
	x := &Playlist{ID: newID(), Name: name, Description: cleanName(desc, plDescMax, true), Paths: dedupe(cleanPaths(paths)), Created: now, Updated: now}
	p.mu.Lock()
	p.list = append(p.list, x)
	err := p.saveLocked()
	c := *x
	p.mu.Unlock()
	p.changed()
	return &c, err
}

func dedupe(paths []string) []string {
	var out []string
	for _, x := range paths {
		dup := false
		for _, y := range out {
			if samePath(x, y) {
				dup = true
				break
			}
		}
		if !dup {
			out = append(out, x)
		}
	}
	return out
}

func (p *Playlists) Get(id string) *Playlist {
	p.mu.Lock()
	defer p.mu.Unlock()
	x := p.findLocked(id)
	if x == nil {
		return nil
	}
	c := *x
	c.Paths = append([]string{}, x.Paths...)
	c.Mix = copyMix(x.Mix)
	return &c
}

func (p *Playlists) All() []Playlist {
	p.mu.Lock()
	defer p.mu.Unlock()
	out := make([]Playlist, 0, len(p.list))
	for _, x := range p.list {
		c := *x
		c.Paths = append([]string{}, x.Paths...)
		c.Mix = copyMix(x.Mix)
		out = append(out, c)
	}
	return out
}

func (p *Playlists) edit(id string, fn func(x *Playlist) error) error {
	p.mu.Lock()
	x := p.findLocked(id)
	if x == nil {
		p.mu.Unlock()
		return fmt.Errorf("playlist introuvable")
	}
	if err := fn(x); err != nil {
		p.mu.Unlock()
		return err
	}
	x.Updated = time.Now().Unix()
	err := p.saveLocked()
	p.mu.Unlock()
	p.changed()
	return err
}

func (p *Playlists) SetInfo(id, name, desc string) error {
	name = cleanName(name, plNameMax, false)
	if name == "" {
		return fmt.Errorf("donnez un nom à la playlist")
	}
	return p.edit(id, func(x *Playlist) error {
		x.Name, x.Description = name, cleanName(desc, plDescMax, true)
		return nil
	})
}

// Add ajoute des pistes à la fin (une piste déjà présente n'est pas ajoutée deux fois).
func (p *Playlists) Add(id string, paths []string) (added int, err error) {
	err = p.edit(id, func(x *Playlist) error {
		for _, np := range dedupe(cleanPaths(paths)) {
			dup := false
			for _, q := range x.Paths {
				if samePath(q, np) {
					dup = true
					break
				}
			}
			if !dup {
				x.Paths = append(x.Paths, np)
				added++
			}
		}
		return nil
	})
	return added, err
}

// Remove retire des positions de la playlist (rien n'est supprimé du disque).
func (p *Playlists) Remove(id string, idx []int) error {
	return p.edit(id, func(x *Playlist) error {
		drop := map[int]bool{}
		for _, i := range idx {
			drop[i] = true
		}
		keep := x.Paths[:0:0]
		for i, q := range x.Paths {
			if !drop[i] {
				keep = append(keep, q)
			}
		}
		x.Paths = keep
		return nil
	})
}

// SetOrder remplace l'ordre des pistes ; refusé si la liste ne contient pas exactement les mêmes pistes.
func (p *Playlists) SetOrder(id string, paths []string) error {
	return p.edit(id, func(x *Playlist) error {
		if len(paths) != len(x.Paths) {
			return fmt.Errorf("la playlist a changé entre-temps")
		}
		a := append([]string{}, x.Paths...)
		b := append([]string{}, paths...)
		sort.Strings(a)
		sort.Strings(b)
		for i := range a {
			if a[i] != b[i] {
				return fmt.Errorf("la playlist a changé entre-temps")
			}
		}
		x.Paths = append([]string{}, paths...)
		return nil
	})
}

func (p *Playlists) Duplicate(id, name string) (*Playlist, error) {
	src := p.Get(id)
	if src == nil {
		return nil, fmt.Errorf("playlist introuvable")
	}
	x, err := p.Create(name, src.Description, src.Paths)
	if err != nil || (src.Cover == "" && len(src.Mix) == 0) {
		return x, err
	}
	err = p.edit(x.ID, func(y *Playlist) error { y.Cover = src.Cover; y.Mix = copyMix(src.Mix); return nil })
	x.Cover = src.Cover
	x.Mix = copyMix(src.Mix)
	return x, err
}

// SetTransition règle le passage de la piste « from » à la piste « to » (style "" ou "auto" : réglage général).
func (p *Playlists) SetTransition(id, from, to, style string, dur, at, in float64) error {
	switch style {
	case "", "auto", "fade", "mix", "cut":
	default:
		return fmt.Errorf("transition inconnue")
	}
	if dur < 0 || dur != dur {
		dur = 0
	}
	if dur > 30 {
		dur = 30
	}
	if at < 0 || at != at || at > 24*3600 {
		at = 0
	}
	if in < 0 || in != in || at == 0 || in > 24*3600 {
		in = 0
	}
	return p.edit(id, func(x *Playlist) error {
		k := mixKey(from, to)
		if style == "" || style == "auto" {
			delete(x.Mix, k)
		} else {
			if x.Mix == nil {
				x.Mix = map[string]*PlTransition{}
			}
			x.Mix[k] = &PlTransition{Style: style, Dur: dur, At: at, In: in}
		}
		// oublie les réglages de pistes qui ne sont plus dans la playlist
		in := map[string]bool{}
		for _, q := range x.Paths {
			in[strings.ToLower(filepath.Clean(q))] = true
		}
		for k := range x.Mix {
			ab := strings.SplitN(k, "\n", 2)
			if len(ab) != 2 || !in[ab[0]] || !in[ab[1]] {
				delete(x.Mix, k)
			}
		}
		if len(x.Mix) == 0 {
			x.Mix = nil
		}
		return nil
	})
}

// Delete oublie la playlist. Les fichiers de musique ne sont pas touchés.
func (p *Playlists) Delete(id string) error {
	p.mu.Lock()
	var keep []*Playlist
	found := false
	for _, x := range p.list {
		if x.ID == id {
			found = true
			continue
		}
		keep = append(keep, x)
	}
	if !found {
		p.mu.Unlock()
		return fmt.Errorf("playlist introuvable")
	}
	p.list = keep
	p.pruneCoversLocked()
	err := p.saveLocked()
	p.mu.Unlock()
	p.changed()
	return err
}

// SetCover copie l'image choisie dans les données de Platine et en fait la pochette.
// L'image d'origine est seulement lue.
func (p *Playlists) SetCover(id, src string) (string, error) {
	fi, err := os.Stat(src)
	if err != nil || fi.IsDir() {
		return "", fmt.Errorf("image introuvable")
	}
	if fi.Size() > plCoverMax {
		return "", fmt.Errorf("image trop lourde (40 Mo au plus)")
	}
	b, err := os.ReadFile(src)
	if err != nil {
		return "", err
	}
	_, format, err := image.DecodeConfig(bytes.NewReader(b))
	if err != nil {
		return "", fmt.Errorf("format d'image non pris en charge")
	}
	ext := map[string]string{"jpeg": "jpg", "png": "png", "webp": "webp", "bmp": "bmp"}[format]
	if ext == "" {
		return "", fmt.Errorf("format d'image non pris en charge")
	}
	h := sha1.Sum(b)
	key := "p" + hex.EncodeToString(h[:8])
	name := key + "." + ext
	if err := os.MkdirAll(p.coverDir, 0o755); err != nil {
		return "", err
	}
	dst := filepath.Join(p.coverDir, name)
	if _, err := os.Stat(dst); err != nil {
		tmp := dst + ".tmp"
		if err := os.WriteFile(tmp, b, 0o644); err != nil {
			return "", err
		}
		if err := os.Rename(tmp, dst); err != nil {
			return "", err
		}
	}
	p.mu.Lock()
	p.covers[key] = name
	p.mu.Unlock()
	err = p.edit(id, func(x *Playlist) error { x.Cover = key; return nil })
	if err != nil {
		return "", err
	}
	p.mu.Lock()
	p.pruneCoversLocked()
	p.saveLocked()
	p.mu.Unlock()
	return key, nil
}

func (p *Playlists) ClearCover(id string) error {
	err := p.edit(id, func(x *Playlist) error { x.Cover = ""; return nil })
	p.mu.Lock()
	p.pruneCoversLocked()
	p.saveLocked()
	p.mu.Unlock()
	return err
}

// pruneCoversLocked efface les copies de pochettes que plus aucune playlist n'utilise.
// Seuls des fichiers du dossier « pochettes-listes » de Platine sont concernés.
func (p *Playlists) pruneCoversLocked() {
	used := map[string]bool{}
	for _, x := range p.list {
		if x.Cover != "" {
			used[x.Cover] = true
		}
	}
	for key, name := range p.covers {
		if used[key] {
			continue
		}
		delete(p.covers, key)
		f := filepath.Join(p.coverDir, filepath.Base(name))
		if filepath.Dir(f) == filepath.Clean(p.coverDir) && strings.HasPrefix(filepath.Base(f), "p") {
			os.Remove(f)
		}
	}
}

// ---------------------------------------------------------------------------
// Méthodes appelées par l'interface

type PlaylistSummary struct {
	ID          string   `json:"id"`
	Name        string   `json:"name"`
	Description string   `json:"description"`
	Cover       string   `json:"cover"`
	Mosaic      []string `json:"mosaic"` // jusqu'à 4 pochettes d'albums (si aucune pochette choisie)
	Count       int      `json:"count"`
	Dur         float64  `json:"dur"`
	Updated     int64    `json:"updated"`
}

type PlaylistDTO struct {
	PlaylistSummary
	Tracks  []Track                  `json:"tracks"`  // dans l'ordre de la playlist
	Paths   []string                 `json:"paths"`   // chemin de chaque position (même longueur que Tracks)
	Missing []bool                   `json:"missing"` // fichier introuvable à cette position
	Mix     map[string]*PlTransition `json:"mix"`     // transitions réglées à la main (voir mixKey)
}

func (a *App) summary(x *Playlist, ts []Track) PlaylistSummary {
	s := PlaylistSummary{ID: x.ID, Name: x.Name, Description: x.Description, Cover: x.Cover, Count: len(x.Paths), Updated: x.Updated, Mosaic: []string{}}
	seen := map[string]bool{}
	for _, t := range ts {
		s.Dur += t.Dur
		if t.Cover != "" && !seen[t.Cover] && len(s.Mosaic) < 4 {
			seen[t.Cover] = true
			s.Mosaic = append(s.Mosaic, t.Cover)
		}
	}
	return s
}

// lookup : pistes connues pour ces chemins, sans lire les fichiers (bibliothèque en mémoire).
func (a *App) lookup(paths []string) ([]Track, []bool) {
	ts := make([]Track, len(paths))
	miss := make([]bool, len(paths))
	var unknown []string
	var unknownIdx []int
	for i, p := range paths {
		if _, err := os.Stat(p); err != nil {
			miss[i] = true
			ts[i] = Track{ID: "", Path: p, Title: strings.TrimSuffix(filepath.Base(p), filepath.Ext(p))}
			continue
		}
		if t := a.lib.Get(trackID(p)); t != nil {
			ts[i] = *t
		} else {
			unknown = append(unknown, p)
			unknownIdx = append(unknownIdx, i)
		}
	}
	// pistes hors bibliothèque : lues (sans écrire) si le fichier existe encore
	for k, p := range unknown {
		i := unknownIdx[k]
		r := a.lib.Resolve([]string{p})
		if len(r) == 1 {
			ts[i] = r[0]
		} else {
			miss[i] = true
			ts[i] = Track{ID: "", Path: p, Title: strings.TrimSuffix(filepath.Base(p), filepath.Ext(p))}
		}
	}
	a.lib.mu.Lock()
	ac := a.lib.albumCoversLocked()
	a.lib.mu.Unlock()
	fillAlbumCovers(ts, ac)
	return ts, miss
}

func (a *App) GetPlaylists() []PlaylistSummary {
	all := a.pls.All()
	out := make([]PlaylistSummary, 0, len(all))
	for i := range all {
		var ts []Track
		for _, p := range all[i].Paths {
			if t := a.lib.Get(trackID(p)); t != nil {
				ts = append(ts, *t)
			}
		}
		a.lib.mu.Lock()
		ac := a.lib.albumCoversLocked()
		a.lib.mu.Unlock()
		fillAlbumCovers(ts, ac)
		out = append(out, a.summary(&all[i], ts))
	}
	return out
}

func (a *App) GetPlaylist(id string) (*PlaylistDTO, error) {
	x := a.pls.Get(id)
	if x == nil {
		return nil, fmt.Errorf("playlist introuvable")
	}
	ts, miss := a.lookup(x.Paths)
	var ok []Track
	for i, t := range ts {
		if !miss[i] {
			ok = append(ok, t)
		}
	}
	mix := x.Mix
	if mix == nil {
		mix = map[string]*PlTransition{}
	}
	return &PlaylistDTO{PlaylistSummary: a.summary(x, ok), Tracks: ts, Paths: x.Paths, Missing: miss, Mix: mix}, nil
}

func (a *App) pathsOf(ids []string) []string {
	var out []string
	for _, id := range ids {
		if t := a.lib.Get(id); t != nil {
			out = append(out, t.Path)
		}
	}
	return out
}

// CreatePlaylist crée une playlist, avec des pistes (identifiants) ou vide.
func (a *App) CreatePlaylist(name, desc string, ids []string) (*Playlist, error) {
	return a.pls.Create(name, desc, a.pathsOf(ids))
}

func (a *App) UpdatePlaylistInfo(id, name, desc string) error { return a.pls.SetInfo(id, name, desc) }

func (a *App) AddToPlaylist(id string, ids []string) (int, error) {
	return a.pls.Add(id, a.pathsOf(ids))
}

// AddPathsToPlaylist : fichiers ou dossiers glissés dans la fenêtre (seulement l'audio est retenu).
func (a *App) AddPathsToPlaylist(id string, paths []string) (int, error) {
	ts := a.lib.Resolve(paths)
	var ps []string
	for _, t := range ts {
		if audioExts[strings.ToLower(filepath.Ext(t.Path))] {
			ps = append(ps, t.Path)
		}
	}
	return a.pls.Add(id, ps)
}

func (a *App) RemoveFromPlaylist(id string, positions []int) error {
	return a.pls.Remove(id, positions)
}
func (a *App) ReorderPlaylist(id string, paths []string) error { return a.pls.SetOrder(id, paths) }
func (a *App) DeletePlaylist(id string) error                  { return a.pls.Delete(id) }
func (a *App) DuplicatePlaylist(id, name string) (*Playlist, error) {
	return a.pls.Duplicate(id, name)
}

// ChoosePlaylistCover ouvre le choix d'image ; "" si annulé.
func (a *App) ChoosePlaylistCover(id string) (string, error) {
	src := a.plat.PickImage("Choisir la pochette de la playlist")
	if src == "" {
		return "", nil
	}
	return a.pls.SetCover(id, src)
}

func (a *App) SetPlaylistCoverPath(id, src string) (string, error) { return a.pls.SetCover(id, src) }
func (a *App) ClearPlaylistCover(id string) error                  { return a.pls.ClearCover(id) }

// SetPlaylistTransition règle le passage d'une piste à la suivante (style "auto" : réglage général).
func (a *App) SetPlaylistTransition(id, from, to, style string, dur, at, in float64) error {
	return a.pls.SetTransition(id, from, to, style, dur, at, in)
}
