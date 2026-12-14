package gravure

import (
	"bufio"
	"bytes"
	"context"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
	"sync"
	"time"
)

// FFmpegPath : chemin de ffmpeg fourni par Platine.
var ffmpegPath string

// HideWindow masque la console de ffmpeg (fourni par Platine sous Windows).
var HideWindow = func(*exec.Cmd) {}

var ErrSkipped = errors.New("ignoré : le fichier existe déjà")

func hiddenCmd(ctx context.Context, args ...string) *exec.Cmd {
	cmd := exec.CommandContext(ctx, ffmpegPath, args...)
	HideWindow(cmd)
	return cmd
}

func ffmpegVersion() string {
	ctx, cancel := context.WithTimeout(context.Background(), 15*time.Second)
	defer cancel()
	out, _ := hiddenCmd(ctx, "-hide_banner", "-version").Output()
	line := strings.SplitN(string(out), "\n", 2)[0]
	line = strings.TrimSpace(strings.SplitN(line, " Copyright", 2)[0])
	if line == "" {
		return "FFmpeg (version inconnue)"
	}
	return line
}

// ---------------------------------------------------------------------------
// Analyse d'un fichier

type ProbeInfo struct {
	Container  string
	Duration   float64
	Bitrate    string // débit global
	AudioIdx   int
	Codec      string
	CodecLong  string
	Rate       int
	Layout     string
	SampleFmt  string
	ABitrate   string
	CoverIdx   int
	CoverCodec string
	HasVideo   bool
	AudioCount int
}

var (
	reDur     = regexp.MustCompile(`Duration: (\d+):(\d+):(\d+(?:\.\d+)?)`)
	reBitrate = regexp.MustCompile(`Duration: [^\n]*bitrate: (\d+) kb/s`)
	reInput   = regexp.MustCompile(`Input #0, ([^,]+(?:,[^ ]+)*), from`)
	reStream  = regexp.MustCompile(`Stream #0:(\d+)[^:]*: (Audio|Video): (.*)`)
)

func probe(ctx context.Context, path string) (*ProbeInfo, error) {
	ctx, cancel := context.WithTimeout(ctx, 60*time.Second)
	defer cancel()
	out, _ := hiddenCmd(ctx, "-hide_banner", "-nostdin", "-i", path).CombinedOutput()
	if ctx.Err() == context.Canceled {
		return nil, ctx.Err()
	}
	s := string(out)
	info := &ProbeInfo{AudioIdx: -1, CoverIdx: -1}
	if !strings.Contains(s, "Input #0") {
		return nil, errors.New(lastMeaningfulLine(s, "Fichier illisible"))
	}
	if m := reInput.FindStringSubmatch(s); m != nil {
		info.Container = m[1]
	}
	if m := reDur.FindStringSubmatch(s); m != nil {
		h, _ := strconv.Atoi(m[1])
		mi, _ := strconv.Atoi(m[2])
		se, _ := strconv.ParseFloat(m[3], 64)
		info.Duration = float64(h*3600+mi*60) + se
	}
	if m := reBitrate.FindStringSubmatch(s); m != nil {
		info.Bitrate = m[1]
	}
	seen := map[int]bool{}
	for _, m := range reStream.FindAllStringSubmatch(s, -1) {
		idx, _ := strconv.Atoi(m[1])
		if seen[idx] {
			continue
		}
		seen[idx] = true
		rest := strings.TrimSpace(m[3])
		if m[2] == "Audio" {
			info.AudioCount++
			if info.AudioIdx >= 0 {
				continue
			}
			info.AudioIdx = idx
			parts := strings.Split(rest, ", ")
			info.CodecLong = parts[0]
			if f := strings.Fields(parts[0]); len(f) > 0 {
				info.Codec = f[0]
			}
			for i, p := range parts {
				if strings.HasSuffix(p, " Hz") {
					info.Rate, _ = strconv.Atoi(strings.TrimSuffix(p, " Hz"))
					if i+1 < len(parts) {
						info.Layout = parts[i+1]
					}
					if i+2 < len(parts) {
						info.SampleFmt = strings.TrimSuffix(parts[i+2], " (default)")
					}
				}
				if strings.Contains(p, "kb/s") {
					info.ABitrate = strings.Fields(p)[0]
				}
			}
		} else if strings.Contains(rest, "(attached pic)") {
			if info.CoverIdx < 0 {
				info.CoverIdx = idx
				if f := strings.Fields(rest); len(f) > 0 {
					info.CoverCodec = strings.TrimSuffix(f[0], ",")
				}
			}
		} else {
			info.HasVideo = true
		}
	}
	return info, nil
}

func layoutFR(l string) string {
	switch {
	case l == "stereo":
		return "stéréo"
	case l == "mono":
		return "mono"
	case strings.HasSuffix(l, " channels"):
		n := strings.TrimSuffix(l, " channels")
		switch n {
		case "1":
			return "mono"
		case "2":
			return "stéréo"
		}
		return n + " canaux"
	}
	return l
}

func bitsOf(sf string) string {
	if i := strings.Index(sf, "("); i >= 0 && strings.Contains(sf, "bit") {
		return strings.TrimSuffix(strings.Trim(sf[i:], "()"), " bit") + " bits"
	}
	switch {
	case strings.HasPrefix(sf, "s16"):
		return "16 bits"
	case strings.HasPrefix(sf, "s32"):
		return "32 bits"
	case strings.HasPrefix(sf, "flt"):
		return "32 bits flottant"
	case strings.HasPrefix(sf, "dbl"):
		return "64 bits flottant"
	case strings.HasPrefix(sf, "u8"):
		return "8 bits"
	}
	return ""
}

func khz(rate int) string {
	return strings.Replace(strconv.FormatFloat(float64(rate)/1000, 'f', -1, 64), ".", ",", 1) + " kHz"
}

func (p *ProbeInfo) Summary() string {
	if p.AudioIdx < 0 {
		return "Aucune piste audio"
	}
	parts := []string{strings.ToUpper(p.Codec)}
	if p.Rate > 0 {
		parts = append(parts, khz(p.Rate))
	}
	if p.Layout != "" {
		parts = append(parts, layoutFR(p.Layout))
	}
	if br, _ := strconv.Atoi(p.ABitrate); br > 0 && br < 100000 && !isLosslessCodec(p.Codec) {
		parts = append(parts, p.ABitrate+" kb/s")
	} else if b := bitsOf(p.SampleFmt); b != "" && isLosslessCodec(p.Codec) {
		parts = append(parts, b)
	} else if br > 0 && br < 100000 {
		parts = append(parts, p.ABitrate+" kb/s")
	}
	return strings.Join(parts, " · ")
}

func isLosslessCodec(c string) bool {
	return strings.HasPrefix(c, "pcm_") || c == "flac" || c == "alac" || c == "wavpack" || c == "tta" ||
		c == "ape" || c == "truehd" || c == "mlp" || c == "tak" || c == "wmalossless" || strings.HasPrefix(c, "dsd_")
}

// ---------------------------------------------------------------------------
// Métadonnées

// MetaEdits : modifications de tags demandées par l'utilisateur pour un fichier.
type MetaEdits struct {
	Set       map[string]string `json:"set"`
	Del       map[string]bool   `json:"del"`
	ClearAll  bool              `json:"clearAll"`
	Cover     string            `json:"cover"` // "", "replace", "remove"
	CoverPath string            `json:"coverPath"`
}

func (e *MetaEdits) Empty() bool {
	return e == nil || (len(e.Set) == 0 && len(e.Del) == 0 && !e.ClearAll && e.Cover == "")
}

func (e *MetaEdits) Clone() *MetaEdits {
	if e == nil {
		return nil
	}
	c := &MetaEdits{Set: map[string]string{}, Del: map[string]bool{}, ClearAll: e.ClearAll, Cover: e.Cover, CoverPath: e.CoverPath}
	for k, v := range e.Set {
		c.Set[k] = v
	}
	for k, v := range e.Del {
		c.Del[k] = v
	}
	return c
}

var tagAliases = map[string]string{
	"title": "title", "tit2": "title",
	"artist": "artist", "tpe1": "artist",
	"album": "album", "talb": "album",
	"album_artist": "album_artist", "albumartist": "album_artist", "album artist": "album_artist", "tpe2": "album_artist",
	"date": "date", "year": "date", "tdrc": "date", "tyer": "date",
	"genre": "genre", "tcon": "genre",
	"track": "track", "tracknumber": "track", "trck": "track",
	"disc": "disc", "discnumber": "disc", "tpos": "disc",
	"composer": "composer", "tcom": "composer",
	"comment": "comment", "description": "comment",
	"lyrics": "lyrics", "unsyncedlyrics": "lyrics", "uslt": "lyrics",
	"publisher": "publisher", "organization": "publisher", "label": "publisher", "tpub": "publisher",
	"copyright": "copyright", "tcop": "copyright",
	"encoded_by": "encoded_by", "encodedby": "encoded_by", "tenc": "encoded_by",
	"language": "language", "tlan": "language",
	"performer": "performer", "tpe3": "performer",
	"bpm": "bpm", "tbpm": "bpm",
	"isrc": "isrc", "tsrc": "isrc",
	"grouping": "grouping", "tit1": "grouping",
}

var hiddenTags = map[string]bool{
	"encoder": true, "major_brand": true, "minor_version": true, "compatible_brands": true,
	"handler_name": true, "vendor_id": true, "duration": true, "itunsmpb": true, "itunnorm": true,
	"encoder_options": true, "creation_time": true, "language": false,
}

func canonKey(k string) string {
	lk := strings.ToLower(strings.TrimSpace(k))
	if strings.HasPrefix(lk, "lyrics-") || strings.HasPrefix(lk, "lyrics_") {
		return "lyrics"
	}
	if c, ok := tagAliases[lk]; ok {
		return c
	}
	return k
}

func parseFFMetadata(s string) map[string]string {
	m := map[string]string{}
	var key strings.Builder
	var val strings.Builder
	inVal, esc := false, false
	flush := func() {
		k := key.String()
		if k != "" && !strings.HasPrefix(k, ";") && !strings.HasPrefix(k, "[") {
			m[k] = val.String()
		}
		key.Reset()
		val.Reset()
		inVal = false
	}
	for _, r := range s {
		switch {
		case esc:
			if inVal {
				val.WriteRune(r)
			} else {
				key.WriteRune(r)
			}
			esc = false
		case r == '\\':
			esc = true
		case r == '\r':
		case r == '\n':
			flush()
		case r == '=' && !inVal:
			inVal = true
		default:
			if inVal {
				val.WriteRune(r)
			} else {
				key.WriteRune(r)
			}
		}
	}
	flush()
	return m
}

// readTags lit les tags globaux et ceux de la piste audio (OGG/Opus), sous forme normalisée.
func readTags(ctx context.Context, path string) map[string]string {
	ctx, cancel := context.WithTimeout(ctx, 30*time.Second)
	defer cancel()
	g, _ := hiddenCmd(ctx, "-hide_banner", "-nostdin", "-loglevel", "error", "-i", path, "-f", "ffmetadata", "-").Output()
	st, _ := hiddenCmd(ctx, "-hide_banner", "-nostdin", "-loglevel", "error", "-i", path, "-map_metadata", "0:s:a:0", "-f", "ffmetadata", "-").Output()
	out := map[string]string{}
	var trackTotal, discTotal string
	add := func(raw map[string]string) {
		for k, v := range raw {
			lk := strings.ToLower(k)
			if hiddenTags[lk] || strings.TrimSpace(v) == "" || (lk == "language" && (v == "und" || v == "unk")) {
				continue
			}
			switch lk {
			case "tracktotal", "totaltracks":
				trackTotal = v
				continue
			case "disctotal", "totaldiscs":
				discTotal = v
				continue
			}
			ck := canonKey(k)
			if _, exists := out[ck]; !exists {
				out[ck] = v
			}
		}
	}
	add(parseFFMetadata(string(g)))
	add(parseFFMetadata(string(st)))
	if t, ok := out["track"]; ok && trackTotal != "" && !strings.Contains(t, "/") {
		out["track"] = t + "/" + trackTotal
	}
	if d, ok := out["disc"]; ok && discTotal != "" && !strings.Contains(d, "/") {
		out["disc"] = d + "/" + discTotal
	}
	return out
}

func ApplyEdits(base map[string]string, e *MetaEdits) map[string]string {
	out := map[string]string{}
	if e == nil || !e.ClearAll {
		for k, v := range base {
			out[k] = v
		}
	}
	if e != nil {
		for k := range e.Del {
			delete(out, k)
		}
		for k, v := range e.Set {
			if strings.TrimSpace(v) == "" {
				delete(out, k)
			} else {
				out[k] = v
			}
		}
	}
	return out
}

// Nom du tag tel qu'il doit être écrit selon le conteneur de sortie.
func outKey(ext, k string) string {
	switch ext {
	case ".mp3", ".mp2":
		switch k {
		case "bpm":
			return "TBPM"
		case "isrc":
			return "TSRC"
		case "grouping":
			return "TIT1"
		}
	case ".flac", ".ogg", ".opus", ".spx", ".wv":
		switch k {
		case "bpm", "isrc":
			return strings.ToUpper(k)
		}
	}
	return k
}

func metadataArgs(ext string, tags map[string]string) []string {
	a := []string{"-map_metadata", "-1"}
	for k, v := range tags {
		a = append(a, "-metadata", outKey(ext, k)+"="+v)
	}
	return a
}

// coverThumb renvoie la pochette d'un fichier (ou d'une image) en data-URL JPEG réduite.
func coverThumb(ctx context.Context, path string, streamIdx int) string {
	ctx, cancel := context.WithTimeout(ctx, 20*time.Second)
	defer cancel()
	args := []string{"-hide_banner", "-nostdin", "-loglevel", "error", "-i", path}
	if streamIdx >= 0 {
		args = append(args, "-map", fmt.Sprintf("0:%d", streamIdx))
	}
	args = append(args, "-frames:v", "1", "-vf", "scale='min(480,iw)':-2", "-c:v", "mjpeg", "-q:v", "3", "-f", "image2pipe", "pipe:1")
	out, err := hiddenCmd(ctx, args...).Output()
	if err != nil || len(out) < 100 {
		return ""
	}
	return "data:image/jpeg;base64," + base64.StdEncoding.EncodeToString(out)
}

type Loudness struct {
	I, TP, LRA string
}

func measureLoudness(ctx context.Context, path string, audioIdx int) (*Loudness, error) {
	args := []string{"-hide_banner", "-nostdin", "-i", path, "-map", fmt.Sprintf("0:%d", audioIdx), "-vn",
		"-af", "loudnorm=print_format=json", "-f", "null", "-"}
	cmd := hiddenCmd(ctx, args...)
	var stderr bytes.Buffer
	cmd.Stderr = &stderr
	if err := cmd.Run(); err != nil {
		return nil, errors.New(lastMeaningfulLine(stderr.String(), err.Error()))
	}
	m := parseLoudnorm(stderr.String())
	if m == nil {
		return nil, errors.New("mesure impossible")
	}
	return &Loudness{I: m["input_i"], TP: m["input_tp"], LRA: m["input_lra"]}, nil
}

// ---------------------------------------------------------------------------
// Conversion

type Settings struct {
	Fmt       *Format
	QArgs     []string
	DepthArgs []string
	Rate      int
	Channels  int
	Norm      NormPreset
	KeepMeta  bool
	OutDir    string
	Exists    string // "rename" ou "skip" — jamais de remplacement
	ByAlbum   bool   // ranger les copies dans « Artiste - Album »
	Guard     func(dir string) error
}

type Reserver struct {
	mu   sync.Mutex
	used map[string]bool
}

func NewReserver() *Reserver { return &Reserver{used: map[string]bool{}} }

// Reserve réserve un nom de fichier libre en créant un fichier vide de façon exclusive (O_EXCL) :
// un fichier existant ne peut donc jamais être écrasé, même par une autre application en même temps.
func (r *Reserver) Reserve(dir, base, ext, input, policy string) (string, bool, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	cand := filepath.Join(dir, base+ext)
	for i := 1; i < 10000; i++ {
		key := strings.ToLower(filepath.Clean(cand))
		same := strings.EqualFold(filepath.Clean(cand), filepath.Clean(input))
		if !r.used[key] && !same {
			f, err := os.OpenFile(cand, os.O_WRONLY|os.O_CREATE|os.O_EXCL, 0o644)
			if err == nil {
				f.Close()
				r.used[key] = true
				return cand, false, nil
			}
			if !os.IsExist(err) {
				return "", false, err
			}
			if policy == "skip" {
				return cand, true, nil
			}
		}
		cand = filepath.Join(dir, fmt.Sprintf("%s (%d)%s", base, i, ext))
	}
	return "", false, errors.New("aucun nom de fichier libre")
}

// removeIfEmpty supprime le fichier réservé seulement s'il est encore vide (donc à nous).
func removeIfEmpty(p string) {
	if fi, err := os.Stat(p); err == nil && fi.Size() == 0 {
		os.Remove(p)
	}
}

var badName = strings.NewReplacer("<", "", ">", "", ":", " -", "\"", "", "/", "-", "\\", "-", "|", "-", "?", "", "*", "")

func safeName(s string) string {
	s = strings.TrimSpace(badName.Replace(s))
	s = strings.TrimRight(s, ". ")
	if len([]rune(s)) > 120 {
		s = string([]rune(s)[:120])
	}
	return s
}

// albumFolder : « Artiste - Album » d'après les tags (sinon le nom du dossier d'origine).
func albumFolder(in string, tags map[string]string) string {
	get := func(k string) string {
		for kk, v := range tags {
			if strings.EqualFold(kk, k) && strings.TrimSpace(v) != "" {
				return v
			}
		}
		return ""
	}
	artist := get("album_artist")
	if artist == "" {
		artist = get("artist")
	}
	album := get("album")
	switch {
	case artist != "" && album != "":
		return safeName(artist + " - " + album)
	case album != "":
		return safeName(album)
	}
	return safeName(filepath.Base(filepath.Dir(in)))
}

type ConvError struct {
	Msg    string
	Detail string
}

func (e *ConvError) Error() string { return e.Msg }

func channelCount(layout string) int {
	switch {
	case layout == "mono":
		return 1
	case layout == "stereo" || layout == "downmix":
		return 2
	case strings.HasSuffix(layout, " channels"):
		n, _ := strconv.Atoi(strings.Fields(layout)[0])
		return n
	case strings.HasPrefix(layout, "2.1") || strings.HasPrefix(layout, "3.0"):
		return 3
	case strings.HasPrefix(layout, "quad") || strings.HasPrefix(layout, "4.0") || strings.HasPrefix(layout, "3.1"):
		return 4
	case strings.HasPrefix(layout, "5.0") || strings.HasPrefix(layout, "4.1"):
		return 5
	case strings.HasPrefix(layout, "5.1") || strings.HasPrefix(layout, "6.0") || strings.HasPrefix(layout, "hexagonal"):
		return 6
	case strings.HasPrefix(layout, "6.1") || strings.HasPrefix(layout, "7.0"):
		return 7
	case strings.HasPrefix(layout, "7.1") || strings.HasPrefix(layout, "octagonal"):
		return 8
	}
	return 2
}

func nearestRate(rate int, allowed []int) int {
	if len(allowed) == 0 || rate <= 0 {
		return rate
	}
	best := allowed[0]
	for _, a := range allowed {
		if math.Abs(float64(a-rate)) < math.Abs(float64(best-rate)) {
			best = a
		}
	}
	return best
}

func isJpegOrPng(p string) bool {
	e := strings.ToLower(filepath.Ext(p))
	return e == ".jpg" || e == ".jpeg" || e == ".png"
}

var coverContainers = map[string]bool{".mp3": true, ".m4a": true, ".flac": true, ".ogg": true, ".opus": true}

// coverArgs : entrées supplémentaires et mappage de la pochette.
func coverArgs(e *MetaEdits, keep bool, info *ProbeInfo, ext string) (inputs, maps []string, used bool) {
	if !coverContainers[ext] {
		return nil, nil, false
	}
	switch {
	case e != nil && e.Cover == "replace" && e.CoverPath != "":
		inputs = []string{"-i", e.CoverPath}
		maps = []string{"-map", "1:0"}
		if isJpegOrPng(e.CoverPath) {
			maps = append(maps, "-c:v", "copy")
		} else {
			maps = append(maps, "-c:v", "mjpeg")
		}
	case e != nil && e.Cover == "remove":
		return nil, nil, false
	case keep && info.CoverIdx >= 0:
		maps = []string{"-map", fmt.Sprintf("0:%d", info.CoverIdx), "-c:v", "copy"}
	default:
		return nil, nil, false
	}
	maps = append(maps, "-disposition:v:0", "attached_pic", "-metadata:s:v:0", "comment=Cover (front)", "-metadata:s:v:0", "title=Album cover")
	return inputs, maps, true
}

// Convert convertit un fichier ; progress reçoit une valeur entre 0 et 1.
func Convert(ctx context.Context, in string, e *MetaEdits, s Settings, res *Reserver, progress func(float64)) (string, error) {
	info, err := probe(ctx, in)
	if err != nil {
		if ctx.Err() != nil {
			return "", ctx.Err()
		}
		return "", &ConvError{Msg: "Format non reconnu ou fichier endommagé", Detail: err.Error()}
	}
	if info.AudioIdx < 0 {
		return "", &ConvError{Msg: "Aucune piste audio dans ce fichier"}
	}
	f := s.Fmt
	ext := f.Ext
	if f.Copy {
		ext = extForCodec(info.Codec)
	}
	if s.OutDir == "" {
		return "", &ConvError{Msg: "Aucun dossier de destination"}
	}
	// Tags finaux
	var tags map[string]string
	if s.KeepMeta && (e == nil || !e.ClearAll) {
		tags = ApplyEdits(readTags(ctx, in), e)
	} else {
		tags = ApplyEdits(nil, e)
	}
	dir := s.OutDir
	if s.ByAlbum {
		dir = filepath.Join(dir, albumFolder(in, tags))
	}
	if s.Guard != nil {
		if err := s.Guard(dir); err != nil {
			return "", &ConvError{Msg: err.Error()}
		}
	}
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return "", &ConvError{Msg: "Impossible de créer le dossier de sortie", Detail: err.Error()}
	}
	base := strings.TrimSuffix(filepath.Base(in), filepath.Ext(in))
	out, skip, rerr := res.Reserve(dir, base, ext, in, s.Exists)
	if rerr != nil {
		return "", &ConvError{Msg: "Impossible d'écrire dans le dossier de destination", Detail: rerr.Error()}
	}
	if skip {
		return out, ErrSkipped
	}
	if strings.EqualFold(filepath.Clean(out), filepath.Clean(in)) { // ceinture et bretelles
		return "", &ConvError{Msg: "La copie ne peut pas remplacer l'original"}
	}
	// fichier de travail, lui aussi créé de façon exclusive (ffmpeg -y n'écrase donc que ce fichier vide à nous)
	tmp := ""
	for i := 0; i < 50 && tmp == ""; i++ {
		c := strings.TrimSuffix(out, ext) + ".conversion-en-cours" + ext
		if i > 0 {
			c = strings.TrimSuffix(out, ext) + fmt.Sprintf(".conversion-en-cours-%d", i) + ext
		}
		if f, err := os.OpenFile(c, os.O_WRONLY|os.O_CREATE|os.O_EXCL, 0o644); err == nil {
			f.Close()
			tmp = c
		}
	}
	if tmp == "" {
		removeIfEmpty(out)
		return "", &ConvError{Msg: "Impossible de créer le fichier de travail"}
	}
	ok := false
	defer func() {
		if !ok {
			os.Remove(tmp) // fichier de travail créé par nous
			removeIfEmpty(out)
		}
	}()

	outCh := 0
	switch {
	case f.Copy:
	case f.Mono:
		outCh = 1
	case s.Channels > 0:
		outCh = s.Channels
	case f.MaxCh > 0 && channelCount(info.Layout) > f.MaxCh:
		outCh = f.MaxCh
	}
	pre := ""
	switch outCh {
	case 1:
		pre = "aformat=channel_layouts=mono,"
	case 2:
		pre = "aformat=channel_layouts=stereo,"
	case 6:
		pre = "aformat=channel_layouts=5.1,"
	}

	filter := ""
	weight1 := 0.0
	normalizing := s.Norm.I != 0 && !f.Copy
	if normalizing {
		weight1 = 0.35
		args := []string{"-hide_banner", "-nostdin", "-i", in, "-map", fmt.Sprintf("0:%d", info.AudioIdx), "-vn",
			"-af", pre + fmt.Sprintf("loudnorm=I=%g:TP=%g:LRA=%g:print_format=json", s.Norm.I, s.Norm.TP, s.Norm.LRA),
			"-f", "null", "-progress", "pipe:1", "-nostats", "-"}
		stderr, err := runFFmpeg(ctx, args, info.Duration, func(p float64) { progress(p * weight1) })
		if err != nil {
			if ctx.Err() != nil {
				return "", ctx.Err()
			}
			return "", &ConvError{Msg: "Mesure de sonie échouée : " + lastMeaningfulLine(stderr, err.Error()), Detail: tail(stderr, 20)}
		}
		m := parseLoudnorm(stderr)
		if m != nil && m["input_i"] != "-inf" && m["input_i"] != "" {
			filter = pre + fmt.Sprintf("loudnorm=I=%g:TP=%g:LRA=%g:measured_I=%s:measured_TP=%s:measured_LRA=%s:measured_thresh=%s:offset=%s:linear=true:print_format=none",
				s.Norm.I, s.Norm.TP, s.Norm.LRA, m["input_i"], m["input_tp"], m["input_lra"], m["input_thresh"], m["target_offset"])
		}
	}

	if normalizing {
		for k := range tags {
			if strings.HasPrefix(strings.ToLower(k), "replaygain") || strings.HasPrefix(strings.ToLower(k), "r128_") {
				delete(tags, k)
			}
		}
	}

	build := func(withCover bool) []string {
		a := []string{"-hide_banner", "-nostdin", "-y", "-i", in}
		var cIn, cMap []string
		if withCover {
			cIn, cMap, _ = coverArgs(e, s.KeepMeta, info, ext)
		}
		a = append(a, cIn...)
		a = append(a, "-map", fmt.Sprintf("0:%d", info.AudioIdx))
		a = append(a, cMap...)
		a = append(a, metadataArgs(ext, tags)...)
		if s.KeepMeta {
			a = append(a, "-map_chapters", "0")
		} else {
			a = append(a, "-map_chapters", "-1")
		}
		a = append(a, f.Codec...)
		a = append(a, s.QArgs...)
		a = append(a, s.DepthArgs...)
		if !f.Copy {
			if filter != "" {
				a = append(a, "-af", filter)
			} else if pre != "" {
				a = append(a, "-af", strings.TrimSuffix(pre, ","))
			}
			rate := s.Rate
			if f.FixedRate > 0 {
				rate = f.FixedRate
			} else if rate == 0 && filter != "" {
				rate = info.Rate
			}
			if rate == 0 && f.Rates != nil && info.Rate > 0 && nearestRate(info.Rate, f.Rates) != info.Rate {
				rate = info.Rate
			}
			if rate > 0 {
				a = append(a, "-ar", strconv.Itoa(nearestRate(rate, f.Rates)))
			}
			if outCh > 0 {
				a = append(a, "-ac", strconv.Itoa(outCh))
			}
		}
		a = append(a, f.Extra...)
		a = append(a, "-progress", "pipe:1", "-nostats", tmp)
		return a
	}

	_, _, hasCover := coverArgs(e, s.KeepMeta, info, ext)
	prog := func(p float64) { progress(weight1 + p*(1-weight1)) }
	stderr, err := runFFmpeg(ctx, build(hasCover), info.Duration, prog)
	if err != nil && hasCover && ctx.Err() == nil {
		stderr, err = runFFmpeg(ctx, build(false), info.Duration, prog)
	}
	if err != nil {
		if ctx.Err() != nil {
			return "", ctx.Err()
		}
		return "", &ConvError{Msg: lastMeaningfulLine(stderr, err.Error()), Detail: tail(stderr, 25)}
	}
	if err := os.Rename(tmp, out); err != nil { // remplace seulement notre fichier réservé
		return "", &ConvError{Msg: "Impossible de finaliser la copie", Detail: err.Error()}
	}
	ok = true
	progress(1)
	return out, nil
}

func runFFmpeg(ctx context.Context, args []string, dur float64, progress func(float64)) (string, error) {
	cmd := hiddenCmd(ctx, args...)
	var stderr bytes.Buffer
	cmd.Stderr = &stderr
	stdout, err := cmd.StdoutPipe()
	if err != nil {
		return "", err
	}
	if err := cmd.Start(); err != nil {
		return "", err
	}
	sc := bufio.NewScanner(stdout)
	for sc.Scan() {
		line := sc.Text()
		var v string
		if strings.HasPrefix(line, "out_time_us=") {
			v = line[len("out_time_us="):]
		} else if strings.HasPrefix(line, "out_time_ms=") {
			v = line[len("out_time_ms="):]
		}
		if v != "" && dur > 0 {
			if us, err := strconv.ParseInt(v, 10, 64); err == nil && us > 0 {
				p := float64(us) / 1e6 / dur
				if p > 1 {
					p = 1
				}
				progress(p)
			}
		}
	}
	err = cmd.Wait()
	return stderr.String(), err
}

func parseLoudnorm(s string) map[string]string {
	i := strings.LastIndex(s, "[Parsed_loudnorm")
	if i < 0 {
		return nil
	}
	s = s[i:]
	a := strings.Index(s, "{")
	b := strings.LastIndex(s, "}")
	if a < 0 || b < a {
		return nil
	}
	m := map[string]string{}
	if json.Unmarshal([]byte(s[a:b+1]), &m) != nil {
		return nil
	}
	return m
}

func lastMeaningfulLine(s, def string) string {
	lines := strings.Split(strings.ReplaceAll(s, "\r", ""), "\n")
	var last string
	for i := len(lines) - 1; i >= 0; i-- {
		l := strings.TrimSpace(lines[i])
		if l == "" || strings.HasPrefix(l, "At least one output file") || strings.HasPrefix(l, "Conversion failed") {
			continue
		}
		if last == "" {
			last = l
		}
		if strings.Contains(strings.ToLower(l), "error") || strings.Contains(l, "Invalid") || strings.Contains(l, "No such file") {
			return l
		}
	}
	if last == "" {
		return def
	}
	return last
}

func tail(s string, n int) string {
	lines := strings.Split(strings.TrimRight(strings.ReplaceAll(s, "\r", ""), "\n"), "\n")
	if len(lines) > n {
		lines = lines[len(lines)-n:]
	}
	return strings.Join(lines, "\n")
}
