package main

import (
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"platine/gravure"
	"runtime"
	"sort"
	"strings"
	"sync"
)

const appVersion = "2.6.0.1"

// Platform : fonctions qui dépendent de l'environnement (Wails sous Windows, serveur de dev ailleurs).
type Platform interface {
	Emit(name string, data any)
	OpenFiles() []string
	OpenFolder() string
	Reveal(path string)
	Accent() string
	Quit()
	PickFiles(title, pattern string) []string
	PickFolder(title, current string) string
	PickImage(title string) string
}

type Config struct {
	Theme         string    `json:"theme"`      // system, light, dark
	Accent        string    `json:"accent"`     // cover, windows, #rrggbb
	Layout        string    `json:"layout"`     // sleeve, disc
	Spin          string    `json:"spin"`       // slow, normal, off
	Visualizer    string    `json:"visualizer"` // ring, bars, off
	ReplayGain    string    `json:"replayGain"` // off, track, album, auto
	Preamp        float64   `json:"preamp"`
	Gapless       bool      `json:"gapless"`
	Crossfade     float64   `json:"crossfade"` // fondu enchaîné, en secondes (0 à 12)
	SmartMix      bool      `json:"smartMix"`  // sauter les silences au début et à la fin
	Level         bool      `json:"level"`     // volume égal, d'après l'analyse
	BeatMix       string    `json:"beatMix"`   // off, playlists, all : mix calé sur le tempo
	AlbumKeep     bool      `json:"albumKeep"` // pas de fondu entre deux pistes qui se suivent sur un album
	Resume        bool      `json:"resume"`
	Ambient       bool      `json:"ambient"`
	GlassLite     bool      `json:"glassLite"`
	EQ            *EQConfig `json:"eq"`
	LyricsOnline  bool      `json:"lyricsOnline"`
	LyricsSources []string  `json:"lyricsSources"`
	Lang          string    `json:"lang"` // auto, fr, en, es, zh
	AutoUpdate    bool      `json:"autoUpdate"`
	SkipVersion   string    `json:"skipVersion"`
	Folders       []string  `json:"folders"`
}

type EQConfig struct {
	On      bool      `json:"on"`
	Gains   []float64 `json:"gains"`
	Preamp  float64   `json:"preamp"`
	Protect bool      `json:"protect"`
	Preset  string    `json:"preset"`
}

type State struct {
	Queue    []string `json:"queue"` // chemins
	Order    []int    `json:"order"`
	Index    int      `json:"index"`
	Position float64  `json:"position"`
	Volume   float64  `json:"volume"`
	Muted    bool     `json:"muted"`
	Shuffle  bool     `json:"shuffle"`
	Repeat   string   `json:"repeat"` // off, all, one
	View     string   `json:"view"`
}

type App struct {
	plat  Platform
	lib   *Library
	media *MediaServer
	ready chan struct{}
	ffVer string
	mu    sync.Mutex
	cfg   *Config
	state *State
	args  []string
	grav  *gravure.Service
	pls   *Playlists
	an    *Analyzer
}

func configFile(name string) string {
	d, err := os.UserConfigDir()
	if err != nil {
		d = os.TempDir()
	}
	p := filepath.Join(d, "Platine")
	os.MkdirAll(p, 0o755)
	return filepath.Join(p, name)
}

func loadJSON(name string, v any) {
	if b, err := os.ReadFile(configFile(name)); err == nil {
		json.Unmarshal(b, v)
	}
}

func saveJSON(name string, v any) {
	if b, err := json.MarshalIndent(v, "", "  "); err == nil {
		p := configFile(name)
		if os.WriteFile(p+".tmp", b, 0o644) == nil {
			os.Rename(p+".tmp", p)
		}
	}
}

func NewApp(p Platform, args []string) (*App, error) {
	a := &App{plat: p, ready: make(chan struct{}), args: args,
		cfg: &Config{Theme: "system", Accent: "cover", Layout: "sleeve", Spin: "slow", Visualizer: "ring", ReplayGain: "off", Gapless: true, Resume: true, Ambient: true,
			Crossfade: 0, SmartMix: true, BeatMix: "playlists", AlbumKeep: true,
			LyricsOnline: true, AutoUpdate: true, LyricsSources: []string{"lrclib", "lyricsovh"}},
		state: &State{Volume: 0.8, Repeat: "off", View: "now"}}
	loadJSON("config.json", a.cfg)
	loadJSON("etat.json", a.state)
	a.lib = NewLibrary()
	a.pls = NewPlaylists(filepath.Dir(configFile("config.json")))
	a.pls.onChange = func() { a.plat.Emit("playlists:changed", nil) }
	a.lib.extraCover = a.pls.CoverPath
	var warming sync.Mutex
	a.lib.onChange = func() {
		a.plat.Emit("library:changed", nil)
		if a.media != nil && warming.TryLock() {
			go func() { defer warming.Unlock(); a.media.Prewarm(a.lib.CoverKeys()) }()
		}
	}
	a.lib.onScan = func(done, total int, running bool) {
		a.plat.Emit("library:scan", map[string]any{"done": done, "total": total, "running": running})
	}
	m, err := NewMediaServer(a.lib, a.ready)
	if err != nil {
		return nil, err
	}
	a.media = m
	a.an = NewAnalyzer(a.lib, a.ready, a.plat.Emit)
	go m.Prewarm(a.lib.CoverKeys())
	a.grav = gravure.NewService(filepath.Dir(configFile("config.json")), a.plat.Emit, gravDialogs{a.plat}, a.libraryRoots)
	go func() {
		fp, err := prepareFFmpeg()
		if err == nil {
			ffmpegPath = fp
			a.ffVer = "FFmpeg " + embeddedFFmpegVersion
			close(a.ready)
			a.grav.SetEngine(fp)
		}
	}()
	workers := runtime.NumCPU() / 2
	if workers < 1 {
		workers = 1
	}
	if workers > 4 {
		workers = 4
	}
	go a.lib.RunProber(a.ready, workers)
	if len(a.cfg.Folders) > 0 {
		go a.lib.Scan(a.cfg.Folders)
	}
	return a, nil
}

// ---------------------------------------------------------------------------
// Méthodes appelées par l'interface

type InitDTO struct {
	Version  string  `json:"version"`
	Config   *Config `json:"config"`
	State    *State  `json:"state"`
	Queue    []Track `json:"queue"`
	MediaURL string  `json:"mediaUrl"`
	Accent   string  `json:"accent"`
	OpenNow  []Track `json:"openNow"` // fichiers passés en argument
	Platform string  `json:"platform"`
}

func (a *App) Init() InitDTO {
	a.mu.Lock()
	st := *a.state
	a.mu.Unlock()
	d := InitDTO{Version: appVersion, Config: a.cfg, State: &st, MediaURL: a.media.URL, Accent: a.plat.Accent(), Platform: envOr("PLATINE_OS", runtime.GOOS)}
	if len(st.Queue) > 0 {
		d.Queue = a.lib.Resolve(st.Queue)
		if len(d.Queue) != len(st.Queue) { // des fichiers ont disparu
			d.State.Order, d.State.Index, d.State.Position = nil, 0, 0
		}
	}
	if len(a.args) > 0 {
		d.OpenNow = a.lib.Resolve(a.args)
		a.args = nil
	}
	return d
}

type LibraryDTO struct {
	Tracks   []Track  `json:"tracks"`
	Albums   []Album  `json:"albums"`
	Folders  []string `json:"folders"`
	Scanning bool     `json:"scanning"`
}

func (a *App) GetLibrary() LibraryDTO {
	t, al := a.lib.Snapshot()
	a.mu.Lock()
	f := append([]string{}, a.cfg.Folders...)
	a.mu.Unlock()
	return LibraryDTO{Tracks: t, Albums: al, Folders: f, Scanning: a.lib.Scanning()}
}

func (a *App) AddLibraryFolder() []string {
	p := a.plat.OpenFolder()
	if p == "" {
		return a.cfg.Folders
	}
	return a.AddLibraryPath(p)
}

func (a *App) AddLibraryPath(p string) []string {
	a.mu.Lock()
	for _, f := range a.cfg.Folders {
		if strings.EqualFold(filepath.Clean(f), filepath.Clean(p)) {
			a.mu.Unlock()
			return a.cfg.Folders
		}
	}
	a.cfg.Folders = append(a.cfg.Folders, p)
	sort.Strings(a.cfg.Folders)
	folders := append([]string{}, a.cfg.Folders...)
	a.mu.Unlock()
	saveJSON("config.json", a.cfg)
	go a.lib.Scan(folders)
	return folders
}

func (a *App) RemoveLibraryFolder(p string) []string {
	a.mu.Lock()
	var keep []string
	for _, f := range a.cfg.Folders {
		if f != p {
			keep = append(keep, f)
		}
	}
	a.cfg.Folders = keep
	folders := append([]string{}, keep...)
	a.mu.Unlock()
	saveJSON("config.json", a.cfg)
	go a.lib.Scan(folders)
	return folders
}

func (a *App) Rescan() {
	a.mu.Lock()
	folders := append([]string{}, a.cfg.Folders...)
	a.mu.Unlock()
	go a.lib.Scan(folders)
}

func (a *App) OpenFiles() []Track {
	return a.lib.Resolve(a.plat.OpenFiles())
}

func (a *App) OpenFolderTracks() []Track {
	p := a.plat.OpenFolder()
	if p == "" {
		return nil
	}
	return a.lib.Resolve([]string{p})
}

func (a *App) ResolvePaths(paths []string) []Track { return a.lib.Resolve(paths) }

func (a *App) GetTrack(id string) *Track {
	t := a.lib.Get(id)
	if t == nil {
		return nil
	}
	c := *t
	return &c
}

func (a *App) GetTrackDetail(id string) (*TrackDetail, error) { return a.lib.Detail(id) }

func (a *App) SaveConfig(c Config) {
	a.mu.Lock()
	c.Folders = a.cfg.Folders
	*a.cfg = c
	a.mu.Unlock()
	saveJSON("config.json", a.cfg)
}

func (a *App) SaveState(s State) {
	a.mu.Lock()
	*a.state = s
	a.mu.Unlock()
	saveJSON("etat.json", s)
}

func (a *App) Reveal(path string) { a.plat.Reveal(path) }
func (a *App) Accent() string     { return a.plat.Accent() }
func (a *App) Quit()              { a.plat.Quit() }
func (a *App) EngineInfo() map[string]string {
	return map[string]string{"version": a.ffVer, "path": ffmpegPath, "cache": appDataDir("")}
}

// GetDiscArt : clé de l'image du disque pour cette piste ("" si aucune). Relu à chaque fois : une image
// ajoutée dans le dossier pendant que Platine est ouvert apparaît au prochain changement de piste.
func (a *App) GetDiscArt(id string) string {
	t := a.lib.Get(id)
	if t == nil {
		return ""
	}
	return a.lib.DiscArt(t)
}

type DiscArtResult struct {
	Key   string `json:"key"`
	Saved string `json:"saved"`
}

// SetDiscArt enregistre une image (glissée dans la fenêtre) comme image du disque de l'album de la piste.
func (a *App) SetDiscArt(id, path string) (*DiscArtResult, error) {
	t := a.lib.Get(id)
	if t == nil {
		return nil, fmt.Errorf("piste introuvable")
	}
	key, saved, err := a.lib.SetDiscArt(t, path)
	if err != nil {
		return nil, err
	}
	return &DiscArtResult{Key: key, Saved: saved}, nil
}
