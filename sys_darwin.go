//go:build darwin

package main

// Particularités macOS : fenêtre avec les boutons natifs, Finder, thème et couleur d'accent du système.

import (
	_ "embed"
	"os/exec"
	"strconv"
	"strings"

	"github.com/wailsapp/wails/v2/pkg/menu"
	"github.com/wailsapp/wails/v2/pkg/options"
	"github.com/wailsapp/wails/v2/pkg/options/mac"
)

//go:embed assets/app.png
var appIconPNG []byte

const ffmpegExeName = "ffmpeg"

var quitButtons = []string{"Quitter", "Annuler"}

func hideWindow(cmd *exec.Cmd) {}

func setupKillOnCloseJob() {}

func systemIsLight() bool {
	out, err := exec.Command("defaults", "read", "-g", "AppleInterfaceStyle").Output()
	return err != nil || !strings.Contains(strings.ToLower(string(out)), "dark")
}

// Reveal : sélectionne le fichier dans le Finder (ou ouvre le dossier).
func (p *wailsPlatform) Reveal(path string) {
	_ = exec.Command("open", "-R", path).Start()
}

// Accent : couleur d'accent choisie dans Réglages Système → Apparence.
func (p *wailsPlatform) Accent() string {
	out, err := exec.Command("defaults", "read", "-g", "AppleAccentColor").Output()
	if err != nil {
		return "#0a84ff" // « Multicolore » : bleu système
	}
	n, err := strconv.Atoi(strings.TrimSpace(string(out)))
	if err != nil {
		return "#0a84ff"
	}
	return map[int]string{-1: "#8e8e93", 0: "#ff453a", 1: "#ff9f0a", 2: "#ffd60a", 3: "#30d158", 4: "#0a84ff", 5: "#bf5af2", 6: "#ff375f"}[n]
}

func osOptions(o *options.App, app *App, plat *wailsPlatform) {
	o.Frameless = false // garder les vrais boutons rouge-jaune-vert
	o.Menu = menu.NewMenuFromItems(menu.AppMenu(), menu.EditMenu(), menu.WindowMenu())
	o.Mac = &mac.Options{
		TitleBar:   mac.TitleBarHiddenInset(),
		Appearance: mac.DefaultAppearance,
		About:      &mac.AboutInfo{Title: "Platine " + appVersion, Message: T("Lecteur audio · Studio Manix"), Icon: appIconPNG},
		// « Ouvrir avec Platine » depuis le Finder
		OnFileOpen: func(path string) {
			plat.Emit("open:tracks", app.lib.Resolve([]string{path}))
		},
	}
}
