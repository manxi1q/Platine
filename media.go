package main

import (
	"bytes"
	"context"
	"crypto/rand"
	"crypto/sha1"
	"encoding/hex"
	"fmt"
	"image"
	"image/jpeg"
	"image/png"
	"net"
	"net/http"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"sync"
	"time"

	"golang.org/x/image/draw"
	_ "golang.org/x/image/webp"
)

// Serveur local (127.0.0.1) : fichiers audio avec prise en charge du « Range »
// (pour avancer dans la piste), pochettes redimensionnées, et transcodage en
// FLAC des formats que WebView2 ne sait pas lire.
type MediaServer struct {
	lib      *Library
	token    string
	URL      string
	ready    <-chan struct{}
	tcDir    string
	thumbDir string
	mu       sync.Mutex
	jobs     map[string]*tcJob
}

type tcJob struct {
	done chan struct{}
	err  error
}

func NewMediaServer(lib *Library, ready <-chan struct{}) (*MediaServer, error) {
	b := make([]byte, 16)
	rand.Read(b)
	s := &MediaServer{lib: lib, token: hex.EncodeToString(b), ready: ready, jobs: map[string]*tcJob{},
		tcDir: appDataDir("transcodage"), thumbDir: appDataDir("miniatures")}
	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		return nil, err
	}
	s.URL = fmt.Sprintf("http://127.0.0.1:%d/%s", ln.Addr().(*net.TCPAddr).Port, s.token)
	go http.Serve(ln, s)
	go s.cleanCache()
	return s, nil
}

func (s *MediaServer) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Access-Control-Allow-Origin", "*")
	w.Header().Set("Access-Control-Allow-Headers", "Range")
	w.Header().Set("Access-Control-Expose-Headers", "Content-Range, Content-Length, Accept-Ranges")
	if r.Method == http.MethodOptions {
		return
	}
	parts := strings.Split(strings.Trim(r.URL.Path, "/"), "/")
	if len(parts) < 3 || parts[0] != s.token {
		http.NotFound(w, r)
		return
	}
	switch parts[1] {
	case "media":
		s.serveMedia(w, r, parts[2])
	case "cover":
		s.serveCover(w, r, parts[2])
	default:
		http.NotFound(w, r)
	}
}

var mimeByExt = map[string]string{
	".flac": "audio/flac", ".mp3": "audio/mpeg", ".m4a": "audio/mp4", ".mp4": "audio/mp4", ".aac": "audio/aac",
	".ogg": "audio/ogg", ".oga": "audio/ogg", ".opus": "audio/ogg", ".wav": "audio/wav", ".wave": "audio/wav", ".webm": "audio/webm",
}

// Formats lus directement par WebView2 (Chromium/Edge).
func browserPlayable(t *Track) bool {
	ext := strings.ToLower(filepath.Ext(t.Path))
	switch ext {
	case ".flac", ".mp3", ".ogg", ".oga", ".opus", ".webm":
		return true
	case ".wav", ".wave":
		return t.Codec == "" || strings.HasPrefix(t.Codec, "pcm_s16") || strings.HasPrefix(t.Codec, "pcm_s24") ||
			strings.HasPrefix(t.Codec, "pcm_f32") || t.Codec == "pcm_u8" || strings.HasPrefix(t.Codec, "pcm_s32")
	case ".m4a", ".mp4", ".aac":
		return t.Codec == "" || t.Codec == "aac"
	}
	return false
}

func (s *MediaServer) serveMedia(w http.ResponseWriter, r *http.Request, id string) {
	t := s.lib.Get(id)
	if t == nil {
		http.NotFound(w, r)
		return
	}
	path := t.Path
	if r.URL.Query().Get("t") == "1" || !browserPlayable(t) {
		p, err := s.transcode(t)
		if err != nil {
			http.Error(w, err.Error(), http.StatusInternalServerError)
			return
		}
		path = p
	}
	f, err := os.Open(path)
	if err != nil {
		http.NotFound(w, r)
		return
	}
	defer f.Close()
	fi, _ := f.Stat()
	ct := mimeByExt[strings.ToLower(filepath.Ext(path))]
	if ct == "" {
		ct = "application/octet-stream"
	}
	w.Header().Set("Content-Type", ct)
	w.Header().Set("Cache-Control", "no-store")
	http.ServeContent(w, r, "", fi.ModTime(), f)
}

func (s *MediaServer) transcode(t *Track) (string, error) {
	h := sha1.Sum([]byte(fmt.Sprintf("%s|%d|%d", strings.ToLower(t.Path), t.Size, t.Mtime)))
	out := filepath.Join(s.tcDir, hex.EncodeToString(h[:10])+".flac")
	if fi, err := os.Stat(out); err == nil && fi.Size() > 0 {
		os.Chtimes(out, time.Now(), time.Now())
		return out, nil
	}
	s.mu.Lock()
	j, running := s.jobs[out]
	if !running {
		j = &tcJob{done: make(chan struct{})}
		s.jobs[out] = j
	}
	s.mu.Unlock()
	if running {
		<-j.done
		return out, j.err
	}
	defer func() {
		s.mu.Lock()
		delete(s.jobs, out)
		s.mu.Unlock()
		close(j.done)
	}()
	select {
	case <-s.ready:
	case <-time.After(60 * time.Second):
		j.err = fmt.Errorf("moteur FFmpeg indisponible")
		return "", j.err
	}
	args := []string{"-hide_banner", "-nostdin", "-y", "-i", t.Path, "-map", "0:a:0", "-vn", "-map_metadata", "-1", "-c:a", "flac", "-compression_level", "0"}
	if t.Bits > 16 || t.Bits == 0 && t.Lossless {
		args = append(args, "-sample_fmt", "s32", "-bits_per_raw_sample", "24")
	} else {
		args = append(args, "-sample_fmt", "s16")
	}
	if t.Rate > 192000 || strings.HasPrefix(t.Codec, "dsd") || strings.EqualFold(filepath.Ext(t.Path), ".dsf") || strings.EqualFold(filepath.Ext(t.Path), ".dff") {
		args = append(args, "-ar", "176400")
	}
	tmp := out + ".part.flac"
	args = append(args, tmp)
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Minute)
	defer cancel()
	if b, err := ffCmd(ctx, args...).CombinedOutput(); err != nil {
		os.Remove(tmp)
		lines := strings.Split(strings.TrimSpace(string(b)), "\n")
		j.err = fmt.Errorf("décodage impossible : %s", strings.TrimSpace(lines[len(lines)-1]))
		return "", j.err
	}
	j.err = os.Rename(tmp, out)
	return out, j.err
}

// Vide le cache de transcodage des fichiers non utilisés depuis 14 jours.
func (s *MediaServer) cleanCache() {
	entries, _ := os.ReadDir(s.tcDir)
	for _, e := range entries {
		if fi, err := e.Info(); err == nil && time.Since(fi.ModTime()) > 14*24*time.Hour {
			os.Remove(filepath.Join(s.tcDir, e.Name()))
		}
	}
}

// Tailles de miniatures produites (l'interface n'utilise que celles-ci).
var thumbSizes = []int{900, 600, 360, 160, 96, 64}

func snapSize(n int) int {
	best := thumbSizes[0]
	for _, t := range thumbSizes {
		if t >= n {
			best = t
		}
	}
	return best
}

// Les images de disque ("x…") gardent leur transparence : miniatures en PNG.
func (s *MediaServer) thumbPath(key string, size int) string {
	ext := "jpg"
	if strings.HasPrefix(key, "x") {
		ext = "png"
	}
	return filepath.Join(s.thumbDir, fmt.Sprintf("%s_%d.%s", key, size, ext))
}

// ensureThumbs décode la pochette une seule fois et produit toutes les tailles en cascade.
func (s *MediaServer) ensureThumbs(key string) error {
	if _, err := os.Stat(s.thumbPath(key, 64)); err == nil {
		return nil
	}
	s.mu.Lock()
	j, running := s.jobs["thumb:"+key]
	if !running {
		j = &tcJob{done: make(chan struct{})}
		s.jobs["thumb:"+key] = j
	}
	s.mu.Unlock()
	if running {
		<-j.done
		return j.err
	}
	defer func() {
		s.mu.Lock()
		delete(s.jobs, "thumb:"+key)
		s.mu.Unlock()
		close(j.done)
	}()
	src := s.lib.CoverPath(key)
	if src == "" {
		j.err = os.ErrNotExist
		return j.err
	}
	b, err := os.ReadFile(src)
	if err != nil {
		j.err = err
		return err
	}
	img, _, err := image.Decode(bytes.NewReader(b))
	if err != nil {
		j.err = err
		return err
	}
	cur := img
	for _, size := range thumbSizes { // du plus grand au plus petit, chaque taille part de la précédente
		next := scaleTo(cur, size)
		var buf bytes.Buffer
		q := 88
		if size <= 160 {
			q = 84
		}
		var err error
		if strings.HasPrefix(key, "x") {
			err = (&png.Encoder{CompressionLevel: png.BestSpeed}).Encode(&buf, next)
		} else {
			err = jpeg.Encode(&buf, next, &jpeg.Options{Quality: q})
		}
		if err != nil {
			j.err = err
			return err
		}
		tmp := s.thumbPath(key, size) + ".tmp"
		if os.WriteFile(tmp, buf.Bytes(), 0o644) == nil {
			os.Rename(tmp, s.thumbPath(key, size))
		}
		cur = next
	}
	return nil
}

// scaleTo réduit rapidement : divisions par deux successives (bilinéaire), puis Catmull-Rom pour la dernière étape.
func scaleTo(img image.Image, size int) image.Image {
	b := img.Bounds()
	w, h := b.Dx(), b.Dy()
	if w <= size && h <= size {
		return img
	}
	for w >= size*2 && h >= size*2 {
		nw, nh := w/2, h/2
		half := image.NewRGBA(image.Rect(0, 0, nw, nh))
		draw.BiLinear.Scale(half, half.Bounds(), img, img.Bounds(), draw.Src, nil)
		img, w, h = half, nw, nh
	}
	nw, nh := size, size
	if w > h {
		nh = h * size / w
	} else if h > w {
		nw = w * size / h
	}
	out := image.NewRGBA(image.Rect(0, 0, nw, nh))
	draw.CatmullRom.Scale(out, out.Bounds(), img, img.Bounds(), draw.Src, nil)
	return out
}

// Prewarm prépare les miniatures des pochettes en arrière-plan.
func (s *MediaServer) Prewarm(keys []string) {
	ch := make(chan string)
	var wg sync.WaitGroup
	for w := 0; w < 2; w++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			for k := range ch {
				s.ensureThumbs(k)
			}
		}()
	}
	for _, k := range keys {
		if _, err := os.Stat(s.thumbPath(k, 64)); err != nil {
			ch <- k
		}
	}
	close(ch)
	wg.Wait()
}

func (s *MediaServer) serveCover(w http.ResponseWriter, r *http.Request, key string) {
	src := s.lib.CoverPath(key)
	if src == "" {
		http.NotFound(w, r)
		return
	}
	w.Header().Set("Cache-Control", "max-age=31536000, immutable")
	size, _ := strconv.Atoi(r.URL.Query().Get("s"))
	if size <= 0 {
		http.ServeFile(w, r, src)
		return
	}
	size = snapSize(size)
	if err := s.ensureThumbs(key); err != nil {
		http.ServeFile(w, r, src)
		return
	}
	p := s.thumbPath(key, size)
	if _, err := os.Stat(p); err != nil {
		http.ServeFile(w, r, src)
		return
	}
	if strings.HasPrefix(key, "x") {
		w.Header().Set("Content-Type", "image/png")
	} else {
		w.Header().Set("Content-Type", "image/jpeg")
	}
	http.ServeFile(w, r, p)
}
