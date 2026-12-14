package main

// Mises à jour : Platine regarde la dernière version publiée sur GitHub, la télécharge,
// vérifie son empreinte SHA-256, remplace l'application et redémarre.

import (
	"bufio"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"sync"
	"time"
)

const updateRepo = "manxi1q/Platine"

type UpdateInfo struct {
	Available  bool   `json:"available"`
	Current    string `json:"current"`
	Version    string `json:"version"`
	Notes      string `json:"notes"`
	Published  string `json:"published"`
	Page       string `json:"page"`
	Size       int64  `json:"size"`
	CanInstall bool   `json:"canInstall"`
	Reason     string `json:"reason"`
	assetURL   string
	sumsURL    string
}

var (
	updMu     sync.Mutex
	updLast   *UpdateInfo
	updBusy   bool
	updHTTP   = &http.Client{Timeout: 20 * time.Second}
	updDLHTTP = &http.Client{Timeout: 15 * time.Minute}
)

func updateAPI() string {
	return envOr("PLATINE_UPDATE_API", "https://api.github.com") + "/repos/" + updateRepo + "/releases/latest"
}

func updGet(c *http.Client, u string) (*http.Response, error) {
	req, _ := http.NewRequest("GET", u, nil)
	req.Header.Set("User-Agent", "Platine/"+appVersion)
	req.Header.Set("Accept", "application/vnd.github+json")
	return c.Do(req)
}

// versionNewer : a > b ? (versions du genre 2.1.0, avec ou sans « v »)
func versionNewer(a, b string) bool {
	pa, pb := vparts(a), vparts(b)
	for i := 0; i < 4; i++ {
		if pa[i] != pb[i] {
			return pa[i] > pb[i]
		}
	}
	return false
}

func vparts(v string) [4]int {
	var out [4]int
	v = strings.TrimPrefix(strings.TrimSpace(v), "v")
	if i := strings.IndexAny(v, "-+ "); i >= 0 {
		v = v[:i]
	}
	for i, p := range strings.SplitN(v, ".", 4) {
		out[i], _ = strconv.Atoi(p)
	}
	return out
}

// CheckUpdate : y a-t-il une version plus récente ?
func (a *App) CheckUpdate() (*UpdateInfo, error) {
	resp, err := updGet(updHTTP, updateAPI())
	if err != nil {
		return nil, fmt.Errorf("impossible de joindre GitHub")
	}
	defer resp.Body.Close()
	if resp.StatusCode == 404 {
		return &UpdateInfo{Current: appVersion}, nil // aucune version publiée pour l'instant
	}
	if resp.StatusCode != 200 {
		return nil, fmt.Errorf("GitHub a répondu %d", resp.StatusCode)
	}
	var rel struct {
		Tag       string `json:"tag_name"`
		Body      string `json:"body"`
		Page      string `json:"html_url"`
		Published string `json:"published_at"`
		Draft     bool   `json:"draft"`
		Pre       bool   `json:"prerelease"`
		Assets    []struct {
			Name string `json:"name"`
			URL  string `json:"browser_download_url"`
			Size int64  `json:"size"`
		} `json:"assets"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&rel); err != nil {
		return nil, err
	}
	info := &UpdateInfo{Current: appVersion, Version: strings.TrimPrefix(rel.Tag, "v"), Notes: rel.Body, Page: rel.Page, Published: rel.Published}
	for _, as := range rel.Assets {
		switch as.Name {
		case updateAssetName:
			info.assetURL, info.Size = as.URL, as.Size
		case "SHA256SUMS.txt":
			info.sumsURL = as.URL
		}
	}
	info.Available = !rel.Draft && !rel.Pre && versionNewer(info.Version, appVersion)
	if info.Available {
		switch {
		case info.assetURL == "" || info.sumsURL == "":
			info.Reason = "Cette version n'a pas encore de fichier pour votre système."
		default:
			if r := updateBlocker(); r != "" {
				info.Reason = r
			} else {
				info.CanInstall = true
			}
		}
	}
	updMu.Lock()
	updLast = info
	updMu.Unlock()
	return info, nil
}

// InstallUpdate télécharge, vérifie, remplace l'application et la relance.
func (a *App) InstallUpdate() error {
	updMu.Lock()
	info := updLast
	if updBusy {
		updMu.Unlock()
		return fmt.Errorf("mise à jour déjà en cours")
	}
	updBusy = true
	updMu.Unlock()
	defer func() { updMu.Lock(); updBusy = false; updMu.Unlock() }()
	if info == nil || !info.Available {
		return fmt.Errorf("aucune mise à jour à installer")
	}
	if !info.CanInstall {
		return fmt.Errorf("%s", info.Reason)
	}
	if a.grav != nil && a.grav.Running() {
		return fmt.Errorf("une conversion est en cours : la mise à jour attendra qu'elle soit finie")
	}
	want, err := expectedSum(info.sumsURL, updateAssetName)
	if err != nil {
		return err
	}
	dir, err := updateWorkDir()
	if err != nil {
		return err
	}
	tmp := filepath.Join(dir, ".platine-maj-"+strconv.FormatInt(time.Now().UnixNano(), 36)+".part")
	if err := a.download(info.assetURL, tmp, info.Size); err != nil {
		os.Remove(tmp)
		return err
	}
	got, err := fileSum(tmp)
	if err != nil || got != want {
		os.Remove(tmp)
		return fmt.Errorf("le fichier téléchargé est corrompu (empreinte SHA-256 différente) : rien n'a été changé")
	}
	a.plat.Emit("update:stage", "install")
	if err := applyUpdate(tmp); err != nil {
		os.Remove(tmp)
		return err
	}
	a.plat.Emit("update:stage", "restart")
	saveStateBeforeRestart(a)
	go func() {
		time.Sleep(400 * time.Millisecond)
		if err := relaunch(); err == nil {
			a.plat.Quit()
		}
	}()
	return nil
}

func saveStateBeforeRestart(a *App) {
	a.mu.Lock()
	st := *a.state
	a.mu.Unlock()
	a.SaveState(st)
}

func (a *App) download(u, dst string, size int64) error {
	resp, err := updGet(updDLHTTP, u)
	if err != nil {
		return fmt.Errorf("téléchargement impossible : %v", err)
	}
	defer resp.Body.Close()
	if resp.StatusCode != 200 {
		return fmt.Errorf("téléchargement impossible (code %d)", resp.StatusCode)
	}
	if size <= 0 {
		size = resp.ContentLength
	}
	f, err := os.Create(dst)
	if err != nil {
		return err
	}
	var done int64
	last := time.Time{}
	buf := make([]byte, 256*1024)
	for {
		n, rerr := resp.Body.Read(buf)
		if n > 0 {
			if _, err := f.Write(buf[:n]); err != nil {
				f.Close()
				return err
			}
			done += int64(n)
			if time.Since(last) > 150*time.Millisecond {
				last = time.Now()
				a.plat.Emit("update:progress", map[string]int64{"done": done, "total": size})
			}
		}
		if rerr == io.EOF {
			break
		}
		if rerr != nil {
			f.Close()
			return fmt.Errorf("téléchargement interrompu : %v", rerr)
		}
	}
	a.plat.Emit("update:progress", map[string]int64{"done": done, "total": size})
	return f.Close()
}

func expectedSum(u, name string) (string, error) {
	resp, err := updGet(updHTTP, u)
	if err != nil {
		return "", fmt.Errorf("impossible de lire les empreintes : %v", err)
	}
	defer resp.Body.Close()
	sc := bufio.NewScanner(resp.Body)
	for sc.Scan() {
		f := strings.Fields(sc.Text())
		if len(f) == 2 && strings.TrimPrefix(f[1], "*") == name && len(f[0]) == 64 {
			return strings.ToLower(f[0]), nil
		}
	}
	return "", fmt.Errorf("empreinte introuvable pour %s", name)
}

func fileSum(p string) (string, error) {
	f, err := os.Open(p)
	if err != nil {
		return "", err
	}
	defer f.Close()
	h := sha256.New()
	if _, err := io.Copy(h, f); err != nil {
		return "", err
	}
	return hex.EncodeToString(h.Sum(nil)), nil
}

// waitArg : PID de l'ancienne version passé par --attendre=PID.
func waitArg() int {
	for _, s := range os.Args[1:] {
		if strings.HasPrefix(s, "--attendre=") {
			n, _ := strconv.Atoi(strings.TrimPrefix(s, "--attendre="))
			return n
		}
	}
	return 0
}

func waitForPreviousInstance() {
	if pid := waitArg(); pid > 0 {
		waitPID(pid, 15*time.Second)
	}
	cleanupOldUpdate()
}
