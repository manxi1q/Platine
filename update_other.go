//go:build !windows && !darwin

package main

// Serveur de développement : la mise à jour est simulée (rien n'est remplacé ni relancé).

import (
	"fmt"
	"os"
	"path/filepath"
	"time"
)

const updateAssetName = "Platine-dev.bin"

func updateWorkDir() (string, error) {
	d := filepath.Join(os.TempDir(), "platine-dev-maj")
	return d, os.MkdirAll(d, 0o755)
}
func updateBlocker() string { return os.Getenv("PLATINE_UPDATE_BLOCK") }
func applyUpdate(tmp string) error {
	d, _ := updateWorkDir()
	return os.Rename(tmp, filepath.Join(d, "installe.bin"))
}
func relaunch() error                    { return fmt.Errorf("simulation : pas de redémarrage") }
func waitPID(pid int, max time.Duration) {}
func cleanupOldUpdate()                  {}
