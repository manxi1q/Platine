//go:build darwin

package main

import (
	"archive/zip"
	"fmt"
	"io"
	"os"
	"os/exec"
	"path/filepath"
	"strconv"
	"strings"
	"syscall"
	"time"
)

const updateAssetName = "Platine-macOS.zip"

// bundlePath : …/Platine.app (l'exécutable est dans Platine.app/Contents/MacOS).
func bundlePath() (string, error) {
	p, err := os.Executable()
	if err != nil {
		return "", err
	}
	if r, err := filepath.EvalSymlinks(p); err == nil {
		p = r
	}
	b := filepath.Dir(filepath.Dir(filepath.Dir(p)))
	if !strings.HasSuffix(b, ".app") {
		return "", fmt.Errorf("Platine ne roule pas depuis une app (.app)")
	}
	return b, nil
}

func updateWorkDir() (string, error) {
	b, err := bundlePath()
	if err != nil {
		return "", err
	}
	return filepath.Dir(b), nil
}

func updateBlocker() string {
	b, err := bundlePath()
	if err != nil {
		return err.Error()
	}
	if strings.Contains(b, "/AppTranslocation/") {
		return "Glissez Platine dans le dossier Applications : macOS le fait rouler depuis un emplacement temporaire en lecture seule."
	}
	f, err := os.CreateTemp(filepath.Dir(b), ".platine-test-*")
	if err != nil {
		return "Le dossier de Platine est en lecture seule. Glissez Platine dans le dossier Applications."
	}
	f.Close()
	os.Remove(f.Name())
	return ""
}

func applyUpdate(zipPath string) error {
	defer os.Remove(zipPath)
	b, err := bundlePath()
	if err != nil {
		return err
	}
	stage := filepath.Join(filepath.Dir(b), ".platine-maj-"+strconv.FormatInt(time.Now().UnixNano(), 36))
	if err := unzip(zipPath, stage); err != nil {
		os.RemoveAll(stage)
		return fmt.Errorf("archive de mise à jour illisible : %v", err)
	}
	newApp := filepath.Join(stage, "Platine.app")
	if fi, err := os.Stat(filepath.Join(newApp, "Contents", "MacOS")); err != nil || !fi.IsDir() {
		os.RemoveAll(stage)
		return fmt.Errorf("l'archive ne contient pas Platine.app")
	}
	old := filepath.Join(stage, "ancien.app")
	if err := os.Rename(b, old); err != nil {
		os.RemoveAll(stage)
		return fmt.Errorf("impossible de remplacer Platine : %v", err)
	}
	if err := os.Rename(newApp, b); err != nil {
		os.Rename(old, b)
		return fmt.Errorf("impossible d'installer la nouvelle version : %v", err)
	}
	exec.Command("xattr", "-dr", "com.apple.quarantine", b).Run()
	return nil
}

func unzip(src, dst string) error {
	r, err := zip.OpenReader(src)
	if err != nil {
		return err
	}
	defer r.Close()
	for _, f := range r.File {
		p := filepath.Join(dst, f.Name)
		if !strings.HasPrefix(p, filepath.Clean(dst)+string(os.PathSeparator)) {
			return fmt.Errorf("chemin invalide dans l'archive : %s", f.Name)
		}
		mode := f.Mode()
		switch {
		case f.FileInfo().IsDir():
			if err := os.MkdirAll(p, 0o755); err != nil {
				return err
			}
		case mode&os.ModeSymlink != 0:
			rc, err := f.Open()
			if err != nil {
				return err
			}
			t, _ := io.ReadAll(rc)
			rc.Close()
			os.MkdirAll(filepath.Dir(p), 0o755)
			if err := os.Symlink(string(t), p); err != nil {
				return err
			}
		default:
			os.MkdirAll(filepath.Dir(p), 0o755)
			rc, err := f.Open()
			if err != nil {
				return err
			}
			perm := mode.Perm()
			if perm == 0 {
				perm = 0o644
			}
			out, err := os.OpenFile(p, os.O_CREATE|os.O_WRONLY|os.O_TRUNC, perm)
			if err != nil {
				rc.Close()
				return err
			}
			_, err = io.Copy(out, rc)
			rc.Close()
			out.Close()
			if err != nil {
				return err
			}
		}
	}
	return nil
}

func relaunch() error {
	b, err := bundlePath()
	if err != nil {
		return err
	}
	return exec.Command("open", "-n", b, "--args", "--attendre="+strconv.Itoa(os.Getpid())).Start()
}

func waitPID(pid int, max time.Duration) {
	end := time.Now().Add(max)
	for time.Now().Before(end) {
		if syscall.Kill(pid, 0) != nil {
			return
		}
		time.Sleep(100 * time.Millisecond)
	}
}

func cleanupOldUpdate() {
	dir, err := updateWorkDir()
	if err != nil {
		return
	}
	m, _ := filepath.Glob(filepath.Join(dir, ".platine-maj-*"))
	for _, f := range m {
		os.RemoveAll(f)
	}
}
