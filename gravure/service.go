package gravure

import (
	"context"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
	"runtime"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"
)

type Item struct {
	ID       string
	Path     string
	Size     int64
	Info     *ProbeInfo
	InfoText string
	Probed   bool
	State    string // pending, running, done, error, cancelled, skipped
	Progress float64
	Out      string
	Err      string
	Detail   string
	Edits    *MetaEdits

	tags      map[string]string
	cover     string
	coverDone bool
	lastEmit  time.Time
}

type ItemDTO struct {
	ID       string  `json:"id"`
	Path     string  `json:"path"`
	Name     string  `json:"name"`
	Ext      string  `json:"ext"`
	Info     string  `json:"info"`
	Dur      float64 `json:"dur"`
	Size     int64   `json:"size"`
	Probed   bool    `json:"probed"`
	State    string  `json:"state"`
	Progress float64 `json:"progress"`
	Out      string  `json:"out"`
	Err      string  `json:"err"`
	Detail   string  `json:"detail"`
	Edited   bool    `json:"edited"`
	HasCover bool    `json:"hasCover"`
	Video    bool    `json:"video"`
}

func (it *Item) dto() ItemDTO {
	d := ItemDTO{ID: it.ID, Path: it.Path, Name: filepath.Base(it.Path),
		Ext:  strings.TrimPrefix(strings.ToLower(filepath.Ext(it.Path)), "."),
		Info: it.InfoText, Size: it.Size, Probed: it.Probed, State: it.State, Progress: it.Progress,
		Out: it.Out, Err: it.Err, Detail: it.Detail, Edited: !it.Edits.Empty()}
	if it.Info != nil {
		d.Dur = it.Info.Duration
		d.HasCover = it.Info.CoverIdx >= 0
		d.Video = it.Info.HasVideo
	}
	if it.Edits != nil && it.Edits.Cover == "replace" {
		d.HasCover = true
	}
	return d
}

// Dialogs : fenêtres de choix fournies par Platine.
type Dialogs interface {
	PickFiles(title string) []string
	PickFolder(title, current string) string
	PickImage(title string) string
	Reveal(path string)
}

// Service : la section Gravure de Platine (copies converties, étiquettes des copies).
// Règle d'or : aucun fichier source n'est jamais modifié, déplacé ni supprimé.
type Service struct {
	mu      sync.Mutex
	items   map[string]*Item
	order   []string
	nextID  int
	cfg     *Config
	ready   chan struct{}
	ffVer   string
	running bool
	cancel  context.CancelFunc
	probeSm chan struct{}
	emitFn  func(string, any)
	dlg     Dialogs
	roots   func() []string // dossiers de la bibliothèque (verrouillés)
	cfgPath string
}

func NewService(cfgDir string, emit func(string, any), dlg Dialogs, roots func() []string) *Service {
	s := &Service{items: map[string]*Item{}, ready: make(chan struct{}), probeSm: make(chan struct{}, 3),
		emitFn: emit, dlg: dlg, roots: roots, cfgPath: filepath.Join(cfgDir, "gravure.json")}
	s.cfg = s.loadConfig()
	return s
}

func (a *Service) ev(name string, data any) { a.emitFn("grav:"+name, data) }

// SetEngine : ffmpeg est prêt (préparé par Platine au démarrage).
func (a *Service) SetEngine(path string) {
	ffmpegPath = path
	a.ffVer = ffmpegVersion()
	encoders = listEncoders()
	close(a.ready)
	a.ev("engine", map[string]any{"ok": true, "version": a.ffVer})
}

// Running : une gravure est-elle en cours ?
func (a *Service) Running() bool {
	a.mu.Lock()
	defer a.mu.Unlock()
	return a.running
}

// Stop annule la gravure en cours (fermeture de l'application).
func (a *Service) Stop() {
	a.mu.Lock()
	defer a.mu.Unlock()
	if a.cancel != nil {
		a.cancel()
	}
}

// ---------------------------------------------------------------------------
// Initialisation

type FormatDTO struct {
	Name      string   `json:"name"`
	Short     string   `json:"short"`
	Group     string   `json:"group"`
	Desc      string   `json:"desc"`
	Ext       string   `json:"ext"`
	Quality   []string `json:"quality"`
	DefQ      int      `json:"defQ"`
	Depth     []string `json:"depth"`
	DefDepth  int      `json:"defDepth"`
	Rates     []int    `json:"rates"`
	FixedRate int      `json:"fixedRate"`
	Mono      bool     `json:"mono"`
	Copy      bool     `json:"copy"`
	Cover     bool     `json:"cover"`
	Missing   bool     `json:"missing"` // encodeur absent du FFmpeg de ce système
}

type InitDTO struct {
	Formats     []FormatDTO `json:"formats"`
	Norms       []string    `json:"norms"`
	Config      *Config     `json:"config"`
	EngineReady bool        `json:"engineReady"`
	FFVersion   string      `json:"ffVersion"`
	CPUs        int         `json:"cpus"`
	Items       []ItemDTO   `json:"items"`
	Running     bool        `json:"running"`
}

func labels(o []Option) []string {
	if o == nil {
		return nil
	}
	l := make([]string, len(o))
	for i, x := range o {
		l[i] = x.Label
	}
	return l
}

func (a *Service) Init() InitDTO {
	a.mu.Lock()
	if a.cfg.OutDir == "" || a.checkOutDirLocked(a.cfg.OutDir) != "" {
		a.cfg.OutDir = a.defaultOutDir()
	}
	d := InitDTO{Config: a.cfg, CPUs: runtime.NumCPU(), Running: a.running}
	a.mu.Unlock()
	for _, f := range formats {
		rates := f.Rates
		if rates == nil && f.FixedRate == 0 && !f.Copy {
			rates = allRates
		}
		d.Formats = append(d.Formats, FormatDTO{Name: f.Name, Short: f.Short, Group: f.Group, Desc: f.Desc, Ext: f.Ext,
			Quality: labels(f.Quality), DefQ: f.DefQ, Depth: labels(f.Depth), DefDepth: f.DefDepth, Rates: rates,
			FixedRate: f.FixedRate, Mono: f.Mono, Copy: f.Copy, Cover: f.Cover, Missing: formatMissing(f)})
	}
	for _, n := range normPresets {
		d.Norms = append(d.Norms, n.Label)
	}
	select {
	case <-a.ready:
		d.EngineReady, d.FFVersion = true, a.ffVer
	default:
	}
	a.mu.Lock()
	for _, id := range a.order {
		d.Items = append(d.Items, a.items[id].dto())
	}
	a.mu.Unlock()
	return d
}

func (a *Service) SaveConfig(c Config) {
	a.mu.Lock()
	if c.Exists != "skip" {
		c.Exists = "rename" // jamais « remplacer »
	}
	*a.cfg = c
	a.mu.Unlock()
	a.saveConfig()
}

// ---------------------------------------------------------------------------
// Liste de fichiers

var inputExtSet = func() map[string]bool {
	m := map[string]bool{}
	for _, e := range inputExts {
		m["."+e] = true
	}
	return m
}()

// InputPattern : extensions acceptées, pour le sélecteur de fichiers.
func InputPattern() string { return "*." + strings.Join(inputExts, ";*.") }

func (a *Service) AddFiles() {
	if paths := a.dlg.PickFiles("Ajouter des fichiers à convertir"); len(paths) > 0 {
		a.AddPaths(paths)
	}
}

func (a *Service) AddFolder() {
	if p := a.dlg.PickFolder("Ajouter un dossier à convertir (sous-dossiers inclus)", ""); p != "" {
		a.AddPaths([]string{p})
	}
}

func (a *Service) AddPaths(paths []string) {
	var found []string
	for _, p := range paths {
		fi, err := os.Stat(p)
		if err != nil {
			continue
		}
		if !fi.IsDir() {
			found = append(found, p)
			continue
		}
		_ = filepath.WalkDir(p, func(path string, d fs.DirEntry, err error) error {
			if err == nil && !d.IsDir() && inputExtSet[strings.ToLower(filepath.Ext(path))] {
				found = append(found, path)
			}
			return nil
		})
	}
	sort.SliceStable(found, func(i, j int) bool { return strings.ToLower(found[i]) < strings.ToLower(found[j]) })
	a.mu.Lock()
	known := map[string]bool{}
	for _, it := range a.items {
		known[strings.ToLower(filepath.Clean(it.Path))] = true
	}
	var added []*Item
	for _, p := range found {
		k := strings.ToLower(filepath.Clean(p))
		if known[k] {
			continue
		}
		known[k] = true
		a.nextID++
		it := &Item{ID: strconv.Itoa(a.nextID), Path: p, State: "pending"}
		if fi, err := os.Stat(p); err == nil {
			it.Size = fi.Size()
		}
		a.items[it.ID] = it
		a.order = append(a.order, it.ID)
		added = append(added, it)
	}
	dtos := make([]ItemDTO, len(added))
	for i, it := range added {
		dtos[i] = it.dto()
	}
	a.mu.Unlock()
	a.ev("items:added", map[string]any{"items": dtos, "found": len(found), "requested": len(paths)})
	for _, it := range added {
		go a.probeItem(it)
	}
}

func (a *Service) probeItem(it *Item) {
	<-a.ready
	a.probeSm <- struct{}{}
	info, err := probe(context.Background(), it.Path)
	<-a.probeSm
	a.mu.Lock()
	it.Probed = true
	if err != nil {
		it.InfoText = "Fichier illisible"
		it.Err = err.Error()
	} else {
		it.Info = info
		it.InfoText = info.Summary()
		if info.AudioIdx < 0 {
			it.InfoText = "Aucune piste audio"
		}
	}
	d := it.dto()
	a.mu.Unlock()
	a.ev("item", d)
}

func (a *Service) RemoveItems(ids []string) {
	a.mu.Lock()
	defer a.mu.Unlock()
	rm := map[string]bool{}
	for _, id := range ids {
		if it, ok := a.items[id]; ok && it.State != "running" {
			rm[id] = true
			delete(a.items, id)
		}
	}
	var order []string
	for _, id := range a.order {
		if !rm[id] {
			order = append(order, id)
		}
	}
	a.order = order
}

func (a *Service) ClearItems(onlyFinished bool) []string {
	a.mu.Lock()
	var ids []string
	for _, id := range a.order {
		st := a.items[id].State
		if st == "running" {
			continue
		}
		if !onlyFinished || st == "done" || st == "skipped" {
			ids = append(ids, id)
		}
	}
	a.mu.Unlock()
	a.RemoveItems(ids)
	return ids
}

func (a *Service) ReorderItems(ids []string) {
	a.mu.Lock()
	defer a.mu.Unlock()
	if len(ids) == len(a.order) {
		a.order = ids
	}
}

// ChooseFolder : renvoie le dossier choisi et, s'il est refusé, la raison.
type FolderPick struct {
	Path  string `json:"path"`
	Error string `json:"error"`
}

func (a *Service) ChooseFolder(current string) FolderPick {
	if fi, err := os.Stat(current); err != nil || !fi.IsDir() {
		current = ""
	}
	p := a.dlg.PickFolder("Choisir où enregistrer les copies", current)
	if p == "" {
		return FolderPick{}
	}
	return FolderPick{Path: p, Error: a.CheckOutDir(p)}
}

func (a *Service) Reveal(path string) { a.dlg.Reveal(path) }

// ---------------------------------------------------------------------------
// Conversion

type ConvOptions struct {
	Format   int    `json:"format"`
	Quality  int    `json:"quality"`
	Depth    int    `json:"depth"`
	Rate     int    `json:"rate"`
	Channels int    `json:"channels"`
	Norm     int    `json:"norm"`
	KeepMeta bool   `json:"keepMeta"`
	ByAlbum  bool   `json:"byAlbum"`
	OutDir   string `json:"outDir"`
	All      bool   `json:"all"`
}

func (a *Service) StartConversion(o ConvOptions) (int, error) {
	if o.Format >= 0 && o.Format < len(formats) && formatMissing(formats[o.Format]) {
		return 0, fmt.Errorf("ce format n'est pas disponible sur ce système")
	}
	select {
	case <-a.ready:
	default:
		return 0, fmt.Errorf("le moteur FFmpeg est encore en préparation")
	}
	if o.Format < 0 || o.Format >= len(formats) {
		return 0, fmt.Errorf("format invalide")
	}
	f := formats[o.Format]
	s := Settings{Fmt: f, KeepMeta: o.KeepMeta, Exists: a.cfg.Exists}
	if f.Quality != nil && o.Quality >= 0 && o.Quality < len(f.Quality) {
		s.QArgs = f.Quality[o.Quality].Args
	} else if f.Quality != nil {
		s.QArgs = f.Quality[f.DefQ].Args
	}
	if f.Depth != nil && o.Depth >= 0 && o.Depth < len(f.Depth) {
		s.DepthArgs = f.Depth[o.Depth].Args
	} else if f.Depth != nil {
		s.DepthArgs = f.Depth[f.DefDepth].Args
	}
	if !f.Copy && f.FixedRate == 0 {
		s.Rate = o.Rate
	}
	if !f.Copy && !f.Mono && o.Channels >= 0 && o.Channels <= 2 {
		s.Channels = o.Channels
	}
	if !f.Copy && o.Norm >= 0 && o.Norm < len(normPresets) {
		s.Norm = normPresets[o.Norm]
	}
	if strings.TrimSpace(o.OutDir) == "" {
		return 0, fmt.Errorf("choisissez un dossier de destination")
	}
	if msg := a.CheckOutDir(o.OutDir); msg != "" {
		return 0, fmt.Errorf("%s", msg)
	}
	if err := os.MkdirAll(o.OutDir, 0o755); err != nil {
		return 0, fmt.Errorf("dossier de destination invalide : %v", err)
	}
	s.OutDir, s.ByAlbum = o.OutDir, o.ByAlbum

	a.mu.Lock()
	if a.running {
		a.mu.Unlock()
		return 0, fmt.Errorf("une conversion est déjà en cours")
	}
	var batch []*Item
	for _, id := range a.order {
		it := a.items[id]
		if o.All || it.State != "done" {
			batch = append(batch, it)
		}
	}
	if len(batch) == 0 {
		a.mu.Unlock()
		return 0, nil
	}
	type job struct {
		it    *Item
		path  string
		edits *MetaEdits
	}
	jobsList := make([]job, len(batch))
	for i, it := range batch {
		it.State, it.Progress, it.Out, it.Err, it.Detail = "pending", 0, "", "", ""
		jobsList[i] = job{it, it.Path, it.Edits.Clone()}
	}
	srcDirs := map[string]bool{}
	for _, it := range batch {
		srcDirs[pathKey(filepath.Dir(it.Path))] = true
		if pathKey(o.OutDir) == pathKey(filepath.Dir(it.Path)) {
			a.mu.Unlock()
			return 0, fmt.Errorf("la destination est le dossier d'origine de « %s » : choisis un autre dossier", filepath.Base(it.Path))
		}
	}
	roots := a.roots()
	s.Guard = func(dir string) error { // revérifié pour chaque copie, juste avant d'écrire
		if srcDirs[pathKey(dir)] {
			return fmt.Errorf("copie refusée : ce serait dans le dossier de l'original")
		}
		for _, r := range roots {
			if isWithin(dir, r) {
				return fmt.Errorf("copie refusée : ce dossier fait partie de votre bibliothèque")
			}
		}
		return nil
	}
	ctx, cancel := context.WithCancel(context.Background())
	a.cancel = cancel
	a.running = true
	workers := a.cfg.Jobs
	if workers < 1 {
		workers = 1
	}
	a.mu.Unlock()
	for _, it := range batch {
		a.emit(it, true)
	}
	a.ev("batch:start", map[string]any{"count": len(batch)})

	res := NewReserver()
	go func() {
		ch := make(chan job)
		var wg sync.WaitGroup
		for w := 0; w < workers; w++ {
			wg.Add(1)
			go func() {
				defer wg.Done()
				for j := range ch {
					a.runJob(ctx, j.it, j.path, j.edits, s, res)
				}
			}()
		}
	feed:
		for _, j := range jobsList {
			select {
			case ch <- j:
			case <-ctx.Done():
				break feed
			}
		}
		close(ch)
		wg.Wait()

		a.mu.Lock()
		ok, bad, skip, canc := 0, 0, 0, 0
		lastOut := ""
		for _, it := range batch {
			switch it.State {
			case "done":
				ok++
				lastOut = it.Out
			case "error":
				bad++
			case "skipped":
				skip++
			default:
				it.State, it.Progress = "cancelled", 0
				canc++
			}
		}
		a.running = false
		a.cancel = nil
		cfg := *a.cfg
		a.mu.Unlock()
		for _, it := range batch {
			a.emit(it, true)
		}
		a.ev("batch:done", map[string]any{"ok": ok, "errors": bad, "skipped": skip, "cancelled": canc, "lastOut": lastOut})
		if cfg.OpenFolder && lastOut != "" {
			a.dlg.Reveal(lastOut)
		}
	}()
	return len(batch), nil
}

func (a *Service) runJob(ctx context.Context, it *Item, path string, e *MetaEdits, s Settings, res *Reserver) {
	if ctx.Err() != nil {
		return
	}
	a.mu.Lock()
	it.State, it.Progress = "running", 0
	a.mu.Unlock()
	a.emit(it, true)
	out, err := Convert(ctx, path, e, s, res, func(p float64) {
		a.mu.Lock()
		it.Progress = p
		a.mu.Unlock()
		a.emit(it, false)
	})
	a.mu.Lock()
	switch {
	case err == nil:
		it.State, it.Progress, it.Out = "done", 1, out
	case err == ErrSkipped:
		it.State, it.Progress, it.Out, it.Err = "skipped", 1, out, "Une copie du même nom existe déjà (laissée intacte)"
	case ctx.Err() != nil:
		it.State, it.Progress = "cancelled", 0
	default:
		it.State, it.Err = "error", err.Error()
		if ce, ok := err.(*ConvError); ok {
			it.Detail = ce.Detail
		}
	}
	a.mu.Unlock()
	a.emit(it, true)
}

func (a *Service) emit(it *Item, force bool) {
	a.mu.Lock()
	if !force && time.Since(it.lastEmit) < 120*time.Millisecond {
		a.mu.Unlock()
		return
	}
	it.lastEmit = time.Now()
	d := it.dto()
	a.mu.Unlock()
	a.ev("item", d)
}

func (a *Service) CancelConversion() {
	a.mu.Lock()
	defer a.mu.Unlock()
	if a.cancel != nil {
		a.cancel()
	}
}

// ---------------------------------------------------------------------------
// Métadonnées

type TechDTO struct {
	Container string  `json:"container"`
	Codec     string  `json:"codec"`
	Bitrate   string  `json:"bitrate"`
	Rate      string  `json:"rate"`
	Channels  string  `json:"channels"`
	Bits      string  `json:"bits"`
	Duration  float64 `json:"duration"`
	Size      int64   `json:"size"`
	Path      string  `json:"path"`
	Lossless  bool    `json:"lossless"`
}

type MetaDTO struct {
	ID         string            `json:"id"`
	Tags       map[string]string `json:"tags"`   // valeurs effectives (avec modifications)
	Source     map[string]string `json:"source"` // valeurs d'origine
	Edited     bool              `json:"edited"`
	ClearAll   bool              `json:"clearAll"`
	Cover      string            `json:"cover"`      // data-URL effective
	CoverState string            `json:"coverState"` // source, replaced, removed, none
	Tech       TechDTO           `json:"tech"`
}

func (a *Service) GetMetadata(id string) (MetaDTO, error) {
	<-a.ready
	a.mu.Lock()
	it, ok := a.items[id]
	if !ok {
		a.mu.Unlock()
		return MetaDTO{}, fmt.Errorf("fichier introuvable")
	}
	path, info, tags, cover, coverDone := it.Path, it.Info, it.tags, it.cover, it.coverDone
	a.mu.Unlock()

	if info == nil {
		pi, err := probe(context.Background(), path)
		if err != nil {
			return MetaDTO{}, fmt.Errorf("fichier illisible : %v", err)
		}
		info = pi
	}
	if tags == nil {
		tags = readTags(context.Background(), path)
	}
	if !coverDone && info.CoverIdx >= 0 {
		cover = coverThumb(context.Background(), path, info.CoverIdx)
	}
	a.mu.Lock()
	it.Info, it.tags, it.cover, it.coverDone = info, tags, cover, true
	e := it.Edits.Clone()
	a.mu.Unlock()

	d := MetaDTO{ID: id, Source: tags, Tags: ApplyEdits(tags, e), Edited: !e.Empty()}
	if e != nil {
		d.ClearAll = e.ClearAll
	}
	switch {
	case e != nil && e.Cover == "replace":
		d.CoverState = "replaced"
		d.Cover = imageDataURL(e.CoverPath)
	case e != nil && e.Cover == "remove":
		d.CoverState = "removed"
	case cover != "":
		d.CoverState, d.Cover = "source", cover
	default:
		d.CoverState = "none"
	}
	br := info.ABitrate
	if br == "" {
		br = info.Bitrate
	}
	if br != "" {
		br += " kb/s"
	}
	d.Tech = TechDTO{Container: info.Container, Codec: info.CodecLong, Bitrate: br, Channels: layoutFR(info.Layout),
		Bits: bitsOf(info.SampleFmt), Duration: info.Duration, Size: it.Size, Path: path, Lossless: isLosslessCodec(info.Codec)}
	if info.Rate > 0 {
		d.Tech.Rate = khz(info.Rate)
	}
	return d, nil
}

func imageDataURL(p string) string {
	b, err := os.ReadFile(p)
	if err != nil || len(b) > 15<<20 {
		return ""
	}
	mime := "image/jpeg"
	if strings.EqualFold(filepath.Ext(p), ".png") {
		mime = "image/png"
	} else if strings.EqualFold(filepath.Ext(p), ".webp") {
		mime = "image/webp"
	} else if strings.EqualFold(filepath.Ext(p), ".bmp") {
		mime = "image/bmp"
	}
	return "data:" + mime + ";base64," + base64.StdEncoding.EncodeToString(b)
}

type MetaUpdate struct {
	IDs       []string          `json:"ids"`
	Set       map[string]string `json:"set"`
	Del       []string          `json:"del"`
	ClearAll  *bool             `json:"clearAll"`
	Cover     string            `json:"cover"` // "", "replace", "remove", "keep"
	CoverPath string            `json:"coverPath"`
}

func (a *Service) UpdateMetadata(u MetaUpdate) {
	a.mu.Lock()
	var changed []*Item
	for _, id := range u.IDs {
		it, ok := a.items[id]
		if !ok {
			continue
		}
		if it.Edits == nil {
			it.Edits = &MetaEdits{Set: map[string]string{}, Del: map[string]bool{}}
		}
		e := it.Edits
		for k, v := range u.Set {
			e.Set[k] = v
			delete(e.Del, k)
		}
		for _, k := range u.Del {
			delete(e.Set, k)
			e.Del[k] = true
		}
		if u.ClearAll != nil {
			e.ClearAll = *u.ClearAll
		}
		switch u.Cover {
		case "replace":
			e.Cover, e.CoverPath = "replace", u.CoverPath
		case "remove":
			e.Cover, e.CoverPath = "remove", ""
		case "keep":
			e.Cover, e.CoverPath = "", ""
		}
		// on retire les modifications qui reviennent à la valeur d'origine
		if it.tags != nil {
			for k, v := range e.Set {
				if !e.ClearAll && it.tags[k] == v {
					delete(e.Set, k)
				}
			}
			for k := range e.Del {
				if _, has := it.tags[k]; !has {
					delete(e.Del, k)
				}
			}
		}
		if e.Empty() {
			it.Edits = nil
		}
		changed = append(changed, it)
	}
	a.mu.Unlock()
	for _, it := range changed {
		a.emit(it, true)
	}
}

func (a *Service) ResetMetadata(ids []string) {
	a.mu.Lock()
	var changed []*Item
	for _, id := range ids {
		if it, ok := a.items[id]; ok {
			it.Edits = nil
			changed = append(changed, it)
		}
	}
	a.mu.Unlock()
	for _, it := range changed {
		a.emit(it, true)
	}
}

type CoverPick struct {
	Path    string `json:"path"`
	DataURL string `json:"dataUrl"`
}

func (a *Service) ChooseCoverImage() (CoverPick, error) {
	p := a.dlg.PickImage("Choisir la pochette des copies")
	if p == "" {
		return CoverPick{}, nil
	}
	return CoverPick{Path: p, DataURL: imageDataURL(p)}, nil
}

func (a *Service) MeasureLoudness(id string) (*Loudness, error) {
	<-a.ready
	a.mu.Lock()
	it, ok := a.items[id]
	if !ok {
		a.mu.Unlock()
		return nil, fmt.Errorf("fichier introuvable")
	}
	path, info := it.Path, it.Info
	a.mu.Unlock()
	if info == nil || info.AudioIdx < 0 {
		return nil, fmt.Errorf("aucune piste audio")
	}
	return measureLoudness(context.Background(), path, info.AudioIdx)
}

// ---------------------------------------------------------------------------
// Verrou des originaux

func pathKey(p string) string {
	p, _ = filepath.Abs(p)
	if r, err := filepath.EvalSymlinks(p); err == nil {
		p = r
	}
	return strings.ToLower(filepath.Clean(p))
}

// isWithin : p est-il root ou un sous-dossier de root ?
func isWithin(p, root string) bool {
	pk, rk := pathKey(p), pathKey(root)
	if pk == rk {
		return true
	}
	sep := string(filepath.Separator)
	return strings.HasPrefix(pk, strings.TrimSuffix(rk, sep)+sep)
}

// CheckOutDir : "" si le dossier convient, sinon la raison du refus.
func (a *Service) CheckOutDir(dir string) string {
	a.mu.Lock()
	defer a.mu.Unlock()
	return a.checkOutDirLocked(dir)
}

func (a *Service) checkOutDirLocked(dir string) string {
	if strings.TrimSpace(dir) == "" {
		return "Choisissez un dossier de destination."
	}
	if !filepath.IsAbs(dir) {
		return "Chemin de destination invalide."
	}
	for _, r := range a.roots() {
		if isWithin(dir, r) {
			return "Ce dossier fait partie de votre bibliothèque (" + r + "). Les copies vont ailleurs, pour ne jamais se mêler à vos originaux."
		}
	}
	for _, id := range a.order {
		if pathKey(filepath.Dir(a.items[id].Path)) == pathKey(dir) {
			return "C'est le dossier d'origine de « " + filepath.Base(a.items[id].Path) + " ». Choisissez un autre dossier."
		}
	}
	return ""
}

func (a *Service) defaultOutDir() string {
	home, _ := os.UserHomeDir()
	for _, c := range []string{filepath.Join(home, "Music", "Conversions Platine"), filepath.Join(home, "Documents", "Conversions Platine"),
		filepath.Join(home, "Desktop", "Conversions Platine"), filepath.Join(home, "Conversions Platine")} {
		ok := true
		for _, r := range a.roots() {
			if isWithin(c, r) {
				ok = false
			}
		}
		if ok {
			return c
		}
	}
	return ""
}

// ---------------------------------------------------------------------------
// Réglages (gravure.json)

type Config struct {
	Jobs       int    `json:"jobs"`
	Exists     string `json:"exists"` // rename, skip
	Sound      bool   `json:"sound"`
	OpenFolder bool   `json:"openFolder"`
	Format     string `json:"format"`
	Quality    int    `json:"quality"`
	Depth      int    `json:"depth"`
	Rate       int    `json:"rate"`
	Channels   int    `json:"channels"`
	Norm       int    `json:"norm"`
	KeepMeta   bool   `json:"keepMeta"`
	ByAlbum    bool   `json:"byAlbum"`
	OutDir     string `json:"outDir"`
}

func (a *Service) loadConfig() *Config {
	n := runtime.NumCPU() / 2
	if n < 1 {
		n = 1
	}
	if n > 4 {
		n = 4
	}
	c := &Config{Jobs: n, Exists: "rename", Sound: true, KeepMeta: true, ByAlbum: true, Quality: -1, Depth: -1}
	if b, err := os.ReadFile(a.cfgPath); err == nil {
		json.Unmarshal(b, c)
	}
	if c.Exists != "skip" {
		c.Exists = "rename"
	}
	return c
}

func (a *Service) saveConfig() {
	a.mu.Lock()
	b, _ := json.MarshalIndent(a.cfg, "", "  ")
	a.mu.Unlock()
	os.MkdirAll(filepath.Dir(a.cfgPath), 0o755)
	os.WriteFile(a.cfgPath, b, 0o644)
}

// ---------------------------------------------------------------------------
// Encodeurs disponibles (le FFmpeg pour Mac n'a pas AMR, Speex ni GSM)

var encoders map[string]bool

func listEncoders() map[string]bool {
	ctx, cancel := context.WithTimeout(context.Background(), 15*time.Second)
	defer cancel()
	out, err := hiddenCmd(ctx, "-hide_banner", "-encoders").Output()
	if err != nil {
		return nil
	}
	m := map[string]bool{}
	for _, l := range strings.Split(string(out), "\n") {
		f := strings.Fields(l)
		if len(f) >= 2 && len(f[0]) == 6 && f[0][0] == 'A' {
			m[f[1]] = true
		}
	}
	return m
}

func formatMissing(f *Format) bool {
	if encoders == nil {
		return false
	}
	for i := 0; i+1 < len(f.Codec); i++ {
		if f.Codec[i] == "-c:a" && f.Codec[i+1] != "copy" && !encoders[f.Codec[i+1]] {
			return true
		}
	}
	return false
}
