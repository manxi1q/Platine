package main

// Analyse du son pour les transitions (fondu enchaîné, mix calé sur le tempo) et le volume égal.
// Chaque piste est lue une seule fois par FFmpeg (en lecture seule : la sortie va dans un tuyau,
// jamais dans un fichier) ; le résultat est rangé dans les données de Platine (dossier « analyse »).
// Les fichiers de musique ne sont jamais écrits, déplacés, renommés ni supprimés.

import (
	"bufio"
	"context"
	"crypto/sha1"
	"encoding/base64"
	"encoding/binary"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"math"
	"math/cmplx"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"
)

const (
	anVersion = 2     // 2 : tonalité
	anRate    = 11025 // Hz, mono : assez pour les silences, le niveau et les temps
	anFrame   = 110   // ≈ 10 ms
	anTarget  = -14.0 // LUFS visés par le volume égal (comme Spotify « Normal »)
	waveRate  = 40    // points de forme d'onde par seconde (éditeur de mix)
)

// Analysis : ce que Platine retient d'une piste. Les temps sont en secondes.
type Analysis struct {
	V        int     `json:"v"`
	Dur      float64 `json:"dur"`
	Start    float64 `json:"start"`    // début du son (après le silence)
	End      float64 `json:"end"`      // fin du son (avant le silence)
	FadeIn   float64 `json:"fadeIn"`   // l'intro atteint son niveau normal
	FadeOut  float64 `json:"fadeOut"`  // début du fondu de sortie naturel (= end s'il n'y en a pas)
	LUFS     float64 `json:"lufs"`     // sonie intégrée (EBU R128)
	Peak     float64 `json:"peak"`     // crête d'échantillon (linéaire)
	BPM      float64 `json:"bpm"`      // 0 = tempo non trouvé
	BeatIn   float64 `json:"beatIn"`   // un temps près du début
	BeatOut  float64 `json:"beatOut"`  // un temps près de la fin
	BeatConf float64 `json:"beatConf"` // 0 à 1 : fiabilité de la grille de temps
	Key      int     `json:"key"`      // tonalité : 0-11 majeur (Do…Si), 12-23 mineur ; -1 = inconnue
	KeyConf  float64 `json:"keyConf"`  // 0 à 1 : netteté de la tonalité
}

type Analyzer struct {
	lib   *Library
	ready <-chan struct{}
	dir   string
	emit  func(string, any)
	mu    sync.Mutex
	mem   map[string]*Analysis // clé de cache -> résultat
	queue []string             // identifiants de pistes à analyser
	busy  map[string]bool
	wake  chan struct{}
}

func NewAnalyzer(lib *Library, ready <-chan struct{}, emit func(string, any)) *Analyzer {
	a := &Analyzer{lib: lib, ready: ready, dir: appDataDir("analyse"), emit: emit,
		mem: map[string]*Analysis{}, busy: map[string]bool{}, wake: make(chan struct{}, 1)}
	go a.worker()
	return a
}

func (a *Analyzer) key(t *Track) string {
	h := sha1.Sum([]byte(fmt.Sprintf("an%d|%s|%d|%d", anVersion, strings.ToLower(t.Path), t.Size, t.Mtime)))
	return hex.EncodeToString(h[:10])
}

// cached : résultat déjà connu (mémoire ou disque), sans rien calculer.
func (a *Analyzer) cached(t *Track) *Analysis {
	k := a.key(t)
	a.mu.Lock()
	r := a.mem[k]
	a.mu.Unlock()
	if r != nil {
		return r
	}
	b, err := os.ReadFile(filepath.Join(a.dir, k+".json"))
	if err != nil {
		return nil
	}
	var x Analysis
	if json.Unmarshal(b, &x) != nil || x.V != anVersion {
		return nil
	}
	a.mu.Lock()
	a.mem[k] = &x
	a.mu.Unlock()
	return &x
}

// Request : renvoie les analyses déjà prêtes et met les autres en file (résultat par l'événement « analysis:ready »).
func (a *Analyzer) Request(ids []string) map[string]*Analysis {
	out := map[string]*Analysis{}
	var todo []string
	for _, id := range ids {
		t := a.lib.Get(id)
		if t == nil {
			continue
		}
		if r := a.cached(t); r != nil {
			out[id] = r
		} else {
			todo = append(todo, id)
		}
	}
	if len(todo) > 0 {
		a.mu.Lock()
		// les plus urgentes (dans l'ordre demandé) passent devant
		var rest []string
		for _, q := range a.queue {
			dup := false
			for _, n := range todo {
				if n == q {
					dup = true
					break
				}
			}
			if !dup {
				rest = append(rest, q)
			}
		}
		a.queue = append(append([]string{}, todo...), rest...)
		if len(a.queue) > 400 {
			a.queue = a.queue[:400]
		}
		a.mu.Unlock()
		select {
		case a.wake <- struct{}{}:
		default:
		}
	}
	return out
}

func (a *Analyzer) worker() {
	<-a.ready
	for {
		a.mu.Lock()
		if len(a.queue) == 0 {
			a.mu.Unlock()
			<-a.wake
			continue
		}
		id := a.queue[0]
		a.queue = a.queue[1:]
		a.mu.Unlock()
		t := a.lib.Get(id)
		if t == nil || a.cached(t) != nil {
			if t != nil {
				a.emit("analysis:ready", map[string]any{"id": id, "a": a.cached(t)})
			}
			continue
		}
		r, _, err := a.run(t)
		if err != nil {
			a.emit("analysis:ready", map[string]any{"id": id, "error": err.Error()})
			continue
		}
		a.emit("analysis:ready", map[string]any{"id": id, "a": r})
	}
}

// run : analyse une piste (lecture seule) et range le résultat et la forme d'onde dans les données de Platine.
func (a *Analyzer) run(t *Track) (*Analysis, []byte, error) {
	r, wave, err := analyseFile(t.Path)
	if err != nil {
		return nil, nil, err
	}
	k := a.key(t)
	os.MkdirAll(a.dir, 0o755)
	if b, err := json.Marshal(r); err == nil {
		writeAtomic(filepath.Join(a.dir, k+".json"), b)
	}
	writeAtomic(filepath.Join(a.dir, k+".wave"), wave)
	a.mu.Lock()
	a.mem[k] = r
	a.mu.Unlock()
	return r, wave, nil
}

func writeAtomic(p string, b []byte) {
	if os.WriteFile(p+".tmp", b, 0o644) == nil {
		os.Rename(p+".tmp", p)
	}
}

// Waveform : forme d'onde d'une piste (waveRate points par seconde, 0 à 255), calculée au besoin.
func (a *Analyzer) Waveform(id string) ([]byte, error) {
	t := a.lib.Get(id)
	if t == nil {
		return nil, fmt.Errorf("piste introuvable")
	}
	p := filepath.Join(a.dir, a.key(t)+".wave")
	if b, err := os.ReadFile(p); err == nil && len(b) > 0 {
		return b, nil
	}
	select {
	case <-a.ready:
	case <-time.After(2 * time.Minute):
		return nil, fmt.Errorf("FFmpeg n'est pas prêt")
	}
	r, wave, err := a.run(t)
	if err != nil {
		return nil, err
	}
	a.emit("analysis:ready", map[string]any{"id": id, "a": r})
	return wave, nil
}

var (
	reLUFS = regexp.MustCompile(`I:\s+(-?[\d.]+|-inf) LUFS`)
	rePeak = regexp.MustCompile(`Peak:\s+(-?[\d.]+|-inf) dBFS`)
)

// analyseFile lit le fichier (sans l'écrire) et calcule silences, sonie et tempo.
func analyseFile(path string) (*Analysis, []byte, error) {
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Minute)
	defer cancel()
	cmd := ffCmd(ctx, "-hide_banner", "-nostdin", "-loglevel", "info", "-i", path, "-map", "0:a:0", "-vn", "-sn", "-dn",
		"-af", fmt.Sprintf("ebur128=framelog=quiet:peak=sample,aresample=%d,aformat=sample_fmts=flt:channel_layouts=mono", anRate),
		"-f", "f32le", "pipe:1")
	var stderr strings.Builder
	cmd.Stderr = &stderr
	out, err := cmd.StdoutPipe()
	if err != nil {
		return nil, nil, err
	}
	if err := cmd.Start(); err != nil {
		return nil, nil, err
	}
	const maxSamples = anRate * 60 * 40 // 40 minutes au plus
	samples := make([]float32, 0, anRate*300)
	br := bufio.NewReaderSize(out, 1<<16)
	buf := make([]byte, 1<<16)
	var carry []byte
	for {
		n, rerr := br.Read(buf)
		data := append(carry, buf[:n]...)
		m := len(data) / 4 * 4
		for i := 0; i < m; i += 4 {
			if len(samples) < maxSamples {
				samples = append(samples, math.Float32frombits(binary.LittleEndian.Uint32(data[i:])))
			}
		}
		carry = append([]byte{}, data[m:]...)
		if rerr == io.EOF {
			break
		}
		if rerr != nil {
			break
		}
	}
	werr := cmd.Wait()
	if len(samples) < anRate/2 {
		if werr != nil {
			return nil, nil, fmt.Errorf("analyse impossible")
		}
		return nil, nil, fmt.Errorf("piste trop courte")
	}
	r := &Analysis{V: anVersion, LUFS: math.NaN(), Peak: 1, Key: -1}
	s := stderr.String()
	if i := strings.LastIndex(s, "Summary:"); i >= 0 {
		s = s[i:]
	}
	if m := reLUFS.FindStringSubmatch(s); m != nil {
		if v, err := strconv.ParseFloat(m[1], 64); err == nil {
			r.LUFS = v
		}
	}
	if m := rePeak.FindStringSubmatch(s); m != nil {
		if v, err := strconv.ParseFloat(m[1], 64); err == nil {
			r.Peak = math.Pow(10, v/20)
		}
	}
	analyseSamples(samples, r)
	if math.IsNaN(r.LUFS) || math.IsInf(r.LUFS, 0) {
		r.LUFS = -70
	}
	return r, waveform(samples), nil
}

// waveform : crête de chaque tranche de 1/waveRate s, sur une échelle douce (racine) de 0 à 255.
func waveform(x []float32) []byte {
	step := float64(anRate) / waveRate
	n := int(float64(len(x)) / step)
	out := make([]byte, n)
	for i := 0; i < n; i++ {
		a, b := int(float64(i)*step), int(float64(i+1)*step)
		if b > len(x) {
			b = len(x)
		}
		var m float32
		for _, v := range x[a:b] {
			if v < 0 {
				v = -v
			}
			if v > m {
				m = v
			}
		}
		out[i] = byte(math.Min(255, math.Sqrt(float64(m))*255))
	}
	return out
}

// analyseSamples : silences, fondus naturels et tempo à partir du son mono à 11 025 Hz.
func analyseSamples(x []float32, r *Analysis) {
	fr := float64(anRate) / anFrame // trames par seconde
	n := len(x) / anFrame
	r.Dur = float64(len(x)) / anRate
	db := make([]float64, n)
	for i := 0; i < n; i++ {
		var e float64
		for _, v := range x[i*anFrame : (i+1)*anFrame] {
			e += float64(v) * float64(v)
		}
		db[i] = 10 * math.Log10(e/anFrame+1e-12)
	}
	// seuil de silence relatif au niveau fort de la piste (95e centile)
	srt := append([]float64{}, db...)
	sort.Float64s(srt)
	loud := srt[int(float64(len(srt)-1)*0.95)]
	thr := math.Max(-70, math.Min(-45, loud-38))
	first, last := 0, n-1
	for first < n && db[first] < thr {
		first++
	}
	for last > first && db[last] < thr {
		last--
	}
	if first >= n {
		first, last = 0, n-1
	}
	r.Start = math.Max(0, float64(first)/fr-0.02)
	r.End = math.Min(r.Dur, float64(last+1)/fr+0.05)

	// niveau sur 1 s pour repérer l'intro douce et le fondu de sortie
	w := int(fr)
	st := make([]float64, n)
	var acc float64
	pw := make([]float64, n)
	for i := range db {
		pw[i] = math.Pow(10, db[i]/10)
	}
	for i := 0; i < n; i++ {
		acc += pw[i]
		if i >= w {
			acc -= pw[i-w]
		}
		cnt := math.Min(float64(i+1), float64(w))
		st[i] = 10 * math.Log10(acc/cnt+1e-12)
	}
	var body []float64
	for i := first; i <= last; i++ {
		body = append(body, st[i])
	}
	sort.Float64s(body)
	ref := body[len(body)/2]
	r.FadeOut = r.End
	limit := int(math.Max(float64(first), float64(last)-30*fr)) // fondu de sortie : 30 s au plus
	for i := last; i > limit; i-- {
		if st[i] >= ref-9 {
			r.FadeOut = math.Min(r.End, float64(i+1)/fr)
			break
		}
	}
	r.FadeIn = r.Start
	lim := int(math.Min(float64(last), float64(first)+20*fr))
	for i := first; i < lim; i++ {
		if st[i] >= ref-9 {
			r.FadeIn = math.Max(r.Start, float64(i-w+1)/fr)
			break
		}
	}
	beats(x, r)
	musicalKey(x, r)
}

// ---------------------------------------------------------------------------
// Tonalité : chromagramme (classes de hauteur) comparé aux profils de Krumhansl-Kessler.

var (
	kkMajor = [12]float64{6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88}
	kkMinor = [12]float64{6.33, 2.68, 3.52, 5.38, 2.60, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17}
)

func musicalKey(x []float32, r *Analysis) {
	r.Key, r.KeyConf = -1, 0
	const N = 4096
	a0, a1 := int(r.Start*anRate), int(r.End*anRate)-N
	if a1-a0 < anRate*5 {
		return
	}
	// classe de hauteur de chaque raie (110 Hz à 1 760 Hz)
	pcOf := make([]int, N/2)
	for k := range pcOf {
		pcOf[k] = -1
		f := float64(k) * anRate / N
		if f < 110 || f > 1760 {
			continue
		}
		m := int(math.Round(69 + 12*math.Log2(f/440)))
		pcOf[k] = ((m % 12) + 12) % 12
	}
	win := make([]float64, N)
	for i := range win {
		win[i] = 0.5 - 0.5*math.Cos(2*math.Pi*float64(i)/float64(N-1))
	}
	frames := 240
	step := (a1 - a0) / frames
	if step < N/2 {
		step = N / 2
	}
	var chroma [12]float64
	buf := make([]complex128, N)
	for p := a0; p <= a1; p += step {
		for i := 0; i < N; i++ {
			buf[i] = complex(float64(x[p+i])*win[i], 0)
		}
		fft(buf)
		var fc [12]float64
		var tot float64
		for k := 1; k < N/2; k++ {
			if pcOf[k] < 0 {
				continue
			}
			m := cmplx.Abs(buf[k])
			fc[pcOf[k]] += m
			tot += m
		}
		if tot < 1e-6 {
			continue
		}
		for i := range fc {
			chroma[i] += fc[i] / tot
		}
	}
	corr := func(prof [12]float64, rot int) float64 {
		var mx, my float64
		for i := 0; i < 12; i++ {
			mx += chroma[(i+rot)%12]
			my += prof[i]
		}
		mx, my = mx/12, my/12
		var sxy, sxx, syy float64
		for i := 0; i < 12; i++ {
			dx, dy := chroma[(i+rot)%12]-mx, prof[i]-my
			sxy += dx * dy
			sxx += dx * dx
			syy += dy * dy
		}
		if sxx == 0 || syy == 0 {
			return 0
		}
		return sxy / math.Sqrt(sxx*syy)
	}
	best, second, bk := -2.0, -2.0, -1
	for k := 0; k < 24; k++ {
		var c float64
		if k < 12 {
			c = corr(kkMajor, k)
		} else {
			c = corr(kkMinor, k-12)
		}
		if c > best {
			second, best, bk = best, c, k
		} else if c > second {
			second = c
		}
	}
	if best < 0.3 {
		return
	}
	r.Key = bk
	r.KeyConf = math.Max(0, math.Min(1, (best-second)*5+(best-0.3)))
}

// ---------------------------------------------------------------------------
// Tempo : force des attaques (flux spectral), autocorrélation, puis phase de la grille.

const (
	bWin = 1024
	bHop = 128
)

func fft(a []complex128) {
	n := len(a)
	for i, j := 1, 0; i < n; i++ {
		bit := n >> 1
		for ; j&bit != 0; bit >>= 1 {
			j ^= bit
		}
		j ^= bit
		if i < j {
			a[i], a[j] = a[j], a[i]
		}
	}
	for l := 2; l <= n; l <<= 1 {
		w := cmplx.Exp(complex(0, -2*math.Pi/float64(l)))
		for i := 0; i < n; i += l {
			wn := complex(1, 0)
			for k := 0; k < l/2; k++ {
				u, v := a[i+k], a[i+k+l/2]*wn
				a[i+k], a[i+k+l/2] = u+v, u-v
				wn *= w
			}
		}
	}
}

// onsets : enveloppes d'attaques (tout le spectre, et graves seuls, sous ≈ 200 Hz),
// une valeur par pas de bHop échantillons.
func onsets(x []float32) (full, low []float64) {
	n := (len(x) - bWin) / bHop
	if n < 64 {
		return nil, nil
	}
	win := make([]float64, bWin)
	for i := range win {
		win[i] = 0.5 - 0.5*math.Cos(2*math.Pi*float64(i)/bWin)
	}
	nb := bWin / 2
	prev := make([]float64, nb)
	cur := make([]float64, nb)
	buf := make([]complex128, bWin)
	env := make([]float64, n)
	envLow := make([]float64, n)
	lowK := 200 * bWin / anRate
	for f := 0; f < n; f++ {
		o := f * bHop
		for i := 0; i < bWin; i++ {
			buf[i] = complex(float64(x[o+i])*win[i], 0)
		}
		fft(buf)
		var flux, lf float64
		for k := 1; k < nb; k++ {
			cur[k] = math.Log1p(100 * cmplx.Abs(buf[k]))
			if d := cur[k] - prev[k]; d > 0 {
				flux += d
				if k <= lowK {
					lf += d
				}
			}
		}
		env[f] = flux
		envLow[f] = lf
		prev, cur = cur, prev
	}
	return detrend(env), detrend(envLow)
}

// detrend retire la moyenne locale (≈ 0,4 s) et garde la partie positive.
func detrend(env []float64) []float64 {
	n := len(env)
	h := 17
	out := make([]float64, n)
	var s float64
	for i := 0; i < n+h; i++ {
		if i < n {
			s += env[i]
		}
		if i-2*h-1 >= 0 {
			s -= env[i-2*h-1]
		}
		c := i - h
		if c >= 0 && c < n {
			lo, hi := c-h, c+h
			if lo < 0 {
				lo = 0
			}
			if hi > n-1 {
				hi = n - 1
			}
			m := s / float64(hi-lo+1)
			if v := env[c] - m; v > 0 {
				out[c] = v
			}
		}
	}
	return out
}

func beats(x []float32, r *Analysis) {
	fps := float64(anRate) / bHop
	// on étudie au plus 4 minutes du corps de la piste (rapide, et suffisant pour le tempo)
	a0 := int(r.Start * anRate)
	a1 := int(r.End * anRate)
	if a1 > len(x) {
		a1 = len(x)
	}
	if a1-a0 < anRate*8 {
		return
	}
	full, low := onsets(x[a0:a1])
	if full == nil {
		return
	}
	// l'attaque est repérée ≈ 85 ms avant le moment où la fenêtre d'analyse commence
	off := float64(a0)/anRate + 0.085
	env := full
	body := env
	if max := int(240 * fps); len(body) > max {
		c := (len(body) - max) / 2
		body = body[c : c+max]
	}
	// autocorrélation sur les périodes de 60 à 190 BPM
	minLag := int(60 * fps / 190)
	maxLag := int(60 * fps / 60)
	ac := make([]float64, maxLag+2)
	for lag := minLag - 1; lag <= maxLag+1 && lag < len(body); lag++ {
		var s float64
		for i := lag; i < len(body); i++ {
			s += body[i] * body[i-lag]
		}
		ac[lag] = s / float64(len(body)-lag)
	}
	best, bestScore := 0, 0.0
	for lag := minLag; lag <= maxLag && lag < len(body)-1; lag++ {
		bpm := 60 * fps / float64(lag)
		// préférence douce autour de 120 BPM, et appui des multiples (2 et 4 temps)
		wgt := math.Exp(-0.5 * math.Pow(math.Log2(bpm/120)/1.1, 2))
		sc := ac[lag]
		if 2*lag < len(ac) {
			sc += 0.5 * ac[2*lag]
		}
		if 4*lag < len(ac) {
			sc += 0.25 * ac[4*lag]
		}
		sc *= wgt
		if sc > bestScore {
			best, bestScore = lag, sc
		}
	}
	if best == 0 {
		return
	}
	// raffinement parabolique
	period := float64(best)
	if best > 0 && best+1 < len(ac) {
		y0, y1, y2 := ac[best-1], ac[best], ac[best+1]
		if d := y0 - 2*y1 + y2; d < 0 {
			period += 0.5 * (y0 - y2) / d
		}
	}
	// tempo mesuré plus finement sur toute la durée : pente des positions de temps
	bpm := 60 * fps / period
	if bpm < 70 {
		bpm *= 2
		period /= 2
	} else if bpm > 180 {
		bpm /= 2
		period *= 2
	}
	// la grille de temps suit surtout les graves (grosse caisse), avec un peu du reste
	mean := func(v []float64) float64 {
		var s float64
		for _, x := range v {
			s += x
		}
		return s/float64(len(v)) + 1e-9
	}
	mf, ml := mean(full), mean(low)
	ph := make([]float64, len(full))
	for i := range ph {
		ph[i] = 0.4*full[i]/mf + low[i]/ml
	}
	env = ph
	phase := func(lo, hi int) (float64, float64) {
		if lo < 0 {
			lo = 0
		}
		if hi > len(env) {
			hi = len(env)
		}
		if hi-lo < int(period*4) {
			return 0, 0
		}
		steps := 96
		bestP, bestS, sum := 0.0, -1.0, 0.0
		for k := 0; k < steps; k++ {
			p := period * float64(k) / float64(steps)
			var s float64
			cnt := 0
			for t := float64(lo) + p; t < float64(hi-1); t += period {
				i := int(t)
				f := t - float64(i)
				s += env[i]*(1-f) + env[i+1]*f
				cnt++
			}
			if cnt > 0 {
				s /= float64(cnt)
			}
			sum += s
			if s > bestS {
				bestS, bestP = s, p
			}
		}
		mean := sum / float64(steps)
		conf := 0.0
		if bestS > 0 {
			conf = (bestS - mean) / bestS
		}
		return float64(lo) + bestP, conf
	}
	span := int(30 * fps)
	pIn, cIn := phase(0, span)
	pOut, cOut := phase(len(env)-span, len(env))
	_, cAll := phase(0, len(env))
	// la pente entre les deux grilles corrige un tempo légèrement faux
	if cIn > 0 && cOut > 0 {
		nb := math.Round((pOut - pIn) / period)
		if nb > 8 {
			p2 := (pOut - pIn) / nb
			if math.Abs(p2/period-1) < 0.02 {
				period = p2
				bpm = 60 * fps / period
			}
		}
	}
	r.BPM = math.Round(bpm*100) / 100
	r.BeatIn = off + pIn/fps
	r.BeatOut = off + pOut/fps
	r.BeatConf = math.Round(math.Min(1, math.Min(cAll, math.Min(cIn, cOut))*1.6)*100) / 100
}

// AnalyzeTracks : analyses déjà prêtes ; les autres sont calculées en arrière-plan
// (événement « analysis:ready »). Les fichiers sont seulement lus.
func (a *App) AnalyzeTracks(ids []string) map[string]*Analysis { return a.an.Request(ids) }

// TrackWaveform : forme d'onde d'une piste pour l'éditeur de mix (base64, waveRate points par seconde).
func (a *App) TrackWaveform(id string) (string, error) {
	b, err := a.an.Waveform(id)
	if err != nil {
		return "", err
	}
	return base64.StdEncoding.EncodeToString(b), nil
}
