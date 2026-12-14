//go:build windows

package main

import (
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"strconv"
	"syscall"
	"time"

	winapi "golang.org/x/sys/windows"
)

const updateAssetName = "Platine-Windows.exe"

func exePath() (string, error) {
	p, err := os.Executable()
	if err != nil {
		return "", err
	}
	if r, err := filepath.EvalSymlinks(p); err == nil {
		p = r
	}
	return p, nil
}

func updateWorkDir() (string, error) {
	p, err := exePath()
	if err != nil {
		return "", err
	}
	return filepath.Dir(p), nil
}

func updateBlocker() string {
	dir, err := updateWorkDir()
	if err != nil {
		return "Emplacement de Platine introuvable."
	}
	f, err := os.CreateTemp(dir, ".platine-test-*")
	if err != nil {
		return "Platine est dans un dossier protégé (comme Program Files). Placez Platine.exe dans un dossier à vous pour les mises à jour automatiques."
	}
	f.Close()
	os.Remove(f.Name())
	return ""
}

// applyUpdate : un .exe en cours d'exécution peut être renommé (pas remplacé) sous Windows.
func applyUpdate(tmp string) error {
	exe, err := exePath()
	if err != nil {
		return err
	}
	dir := filepath.Dir(exe)
	old := filepath.Join(dir, "Platine.ancien.exe")
	if err := os.Remove(old); err != nil && !os.IsNotExist(err) {
		old = filepath.Join(dir, "Platine.ancien-"+strconv.FormatInt(time.Now().Unix(), 10)+".exe")
	}
	if err := os.Rename(exe, old); err != nil {
		return fmt.Errorf("impossible de remplacer Platine : %v", err)
	}
	if err := os.Rename(tmp, exe); err != nil {
		os.Rename(old, exe) // on remet l'ancienne version
		return fmt.Errorf("impossible d'installer la nouvelle version : %v", err)
	}
	exec.Command("attrib", "+h", old).Run() // cachée jusqu'au nettoyage du prochain démarrage
	return nil
}

func relaunch() error {
	exe, err := exePath()
	if err != nil {
		return err
	}
	cmd := exec.Command(exe, "--attendre="+strconv.Itoa(os.Getpid()))
	// hors du « job » qui ferme les processus enfants avec Platine
	cmd.SysProcAttr = &syscall.SysProcAttr{CreationFlags: 0x01000000 | 0x00000200}
	return cmd.Start()
}

func waitPID(pid int, max time.Duration) {
	h, err := winapi.OpenProcess(winapi.SYNCHRONIZE, false, uint32(pid))
	if err != nil {
		return
	}
	defer winapi.CloseHandle(h)
	winapi.WaitForSingleObject(h, uint32(max/time.Millisecond))
}

func cleanupOldUpdate() {
	dir, err := updateWorkDir()
	if err != nil {
		return
	}
	for _, pat := range []string{"Platine.ancien*.exe", ".platine-maj-*.part"} {
		m, _ := filepath.Glob(filepath.Join(dir, pat))
		for _, f := range m {
			os.Remove(f)
		}
	}
}
