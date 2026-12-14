package main

import (
	"crypto/sha1"
	"encoding/hex"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
)

// Image du disque (« CD art » / « disc art », comme sur fanart.tv et dans Kodi) :
// un PNG détouré placé dans le dossier de l'album, nommé discart.png (ou cdart.png, disc.png, cd.png).
// Pour un album multi-disques : discart2.png pour le CD 2, ou un discart.png dans le sous-dossier « CD2 ».

var reDiscDir = regexp.MustCompile(`(?i)^\s*(cd|dis[ck]|disque)\s*\d+\b`)
var discArtStems = []string{"discart", "cdart", "disc", "cd", "disque"}
var imgExts = []string{".png", ".webp", ".jpg", ".jpeg"}

// isDiscArtStem : ce nom de fichier (sans extension, normalisé) désigne-t-il une image de disque ?
func isDiscArtStem(stem string) bool {
	s := strings.TrimRight(stem, "0123456789")
	for _, n := range discArtStems {
		if s == n {
			return true
		}
	}
	return strings.HasSuffix(s, "discart") || strings.HasSuffix(s, "cdart")
}

// albumDir : le dossier de l'album (le parent si la piste est dans un sous-dossier CD1, Disc 2…).
func albumDir(trackPath string) string {
	dir := filepath.Dir(trackPath)
	if reDiscDir.MatchString(filepath.Base(dir)) {
		return filepath.Dir(dir)
	}
	return dir
}

func discStore() string { return appDataDir("disques") }

func discStoreName(album string, disc int) string {
	h := sha1.Sum([]byte(strings.ToLower(album)))
	n := hex.EncodeToString(h[:8])
	if disc > 1 {
		n += "_" + strconv.Itoa(disc)
	}
	return n
}

func findImage(dir string, stems []string) string {
	entries, err := os.ReadDir(dir)
	if err != nil {
		return ""
	}
	byStem := map[string]string{}
	for _, e := range entries {
		if e.IsDir() {
			continue
		}
		ext := strings.ToLower(filepath.Ext(e.Name()))
		ok := false
		for _, x := range imgExts {
			if ext == x {
				ok = true
			}
		}
		if !ok {
			continue
		}
		st := strings.ToLower(strings.TrimSuffix(e.Name(), filepath.Ext(e.Name())))
		st = strings.NewReplacer(" ", "", "_", "", "-", "", ".", "").Replace(st)
		if _, dup := byStem[st]; !dup || ext == ".png" {
			byStem[st] = filepath.Join(dir, e.Name())
		}
	}
	for _, s := range stems {
		if p, ok := byStem[s]; ok {
			return p
		}
	}
	// noms du genre « artiste-album-cdart.png »
	for st, p := range byStem {
		if strings.HasSuffix(st, "discart") || strings.HasSuffix(st, "cdart") {
			return p
		}
	}
	return ""
}

// DiscArt cherche l'image du disque d'une piste ; renvoie une clé servie par /cover/ ("" si aucune).
func (l *Library) DiscArt(t *Track) string {
	dir := filepath.Dir(t.Path)
	alb := albumDir(t.Path)
	n := t.Disc
	var stems []string
	if n > 0 {
		for _, s := range discArtStems {
			stems = append(stems, s+strconv.Itoa(n))
		}
	}
	generic := discArtStems
	path := ""
	if dir != alb {
		path = findImage(dir, append(append([]string{}, generic...), stems...))
	}
	if path == "" {
		path = findImage(alb, append(stems, generic...))
	}
	if path == "" { // image déposée dans un dossier en lecture seule : gardée dans les données de Platine
		for _, nm := range []string{discStoreName(alb, n), discStoreName(alb, 0)} {
			for _, x := range imgExts {
				p := filepath.Join(discStore(), nm+x)
				if _, err := os.Stat(p); err == nil {
					path = p
					break
				}
			}
			if path != "" {
				break
			}
		}
	}
	if path == "" {
		return ""
	}
	fi, err := os.Stat(path)
	if err != nil {
		return ""
	}
	h := sha1.Sum([]byte(strings.ToLower(path) + strconv.FormatInt(fi.ModTime().UnixNano(), 10) + strconv.FormatInt(fi.Size(), 10)))
	key := "x" + hex.EncodeToString(h[:8])
	l.mu.Lock()
	l.covers[key] = path
	l.mu.Unlock()
	return key
}

// SetDiscArt copie une image comme image du disque de l'album de la piste.
// Renvoie la clé et l'endroit où l'image a été enregistrée.
func (l *Library) SetDiscArt(t *Track, src string) (string, string, error) {
	ext := strings.ToLower(filepath.Ext(src))
	if ext == ".jpeg" {
		ext = ".jpg"
	}
	valid := false
	for _, x := range imgExts {
		if ext == x {
			valid = true
		}
	}
	if !valid {
		return "", "", fmt.Errorf("format d'image non pris en charge")
	}
	alb := albumDir(t.Path)
	name := "discart"
	// album multi-disques dans un seul dossier : une image par disque
	if t.DiscTotal > 1 && filepath.Dir(t.Path) == alb && t.Disc > 0 {
		name += strconv.Itoa(t.Disc)
	}
	dst := filepath.Join(alb, name+ext)
	if filepath.Dir(t.Path) != alb { // sous-dossier CD1, CD2… : l'image va dans le sous-dossier
		dst = filepath.Join(filepath.Dir(t.Path), "discart"+ext)
	}
	if strings.EqualFold(filepath.Clean(src), filepath.Clean(dst)) {
		return l.DiscArt(t), dst, nil
	}
	// retirer une ancienne image du même nom avec une autre extension (elle aurait priorité)
	for _, x := range imgExts {
		old := strings.TrimSuffix(dst, filepath.Ext(dst)) + x
		if x != ext {
			os.Remove(old)
		}
	}
	if err := copyFile(src, dst); err != nil {
		dst = filepath.Join(discStore(), discStoreName(alb, map[bool]int{true: t.Disc, false: 0}[t.DiscTotal > 1])+ext)
		if err2 := copyFile(src, dst); err2 != nil {
			return "", "", err
		}
	}
	return l.DiscArt(t), dst, nil
}

func copyFile(src, dst string) error {
	in, err := os.Open(src)
	if err != nil {
		return err
	}
	defer in.Close()
	tmp := dst + ".tmp"
	out, err := os.Create(tmp)
	if err != nil {
		return err
	}
	if _, err := io.Copy(out, in); err != nil {
		out.Close()
		os.Remove(tmp)
		return err
	}
	if err := out.Close(); err != nil {
		os.Remove(tmp)
		return err
	}
	return os.Rename(tmp, dst)
}
