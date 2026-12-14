//go:build windows || darwin

package main

// Application de bureau (Windows et macOS) : fenêtre Wails et fonctions communes.

import (
	"context"
	"embed"
	"os"

	"platine/gravure"

	"github.com/wailsapp/wails/v2"
	"github.com/wailsapp/wails/v2/pkg/options"
	"github.com/wailsapp/wails/v2/pkg/options/assetserver"
	wr "github.com/wailsapp/wails/v2/pkg/runtime"
)

//go:embed all:frontend/dist
var assets embed.FS

func main() {
	waitForPreviousInstance() // après une mise à jour : attendre que l'ancienne version soit fermée
	setupKillOnCloseJob()
	gravure.HideWindow = hideWindow
	plat := &wailsPlatform{}
	app, err := NewApp(plat, filterArgs(os.Args[1:]))
	if err != nil {
		println(err.Error())
		return
	}
	light := systemIsLight()
	switch app.cfg.Theme {
	case "light":
		light = true
	case "dark":
		light = false
	}
	bg := &options.RGBA{R: 10, G: 10, B: 12, A: 255}
	if light {
		bg = &options.RGBA{R: 242, G: 244, B: 247, A: 255}
	}
	opts := &options.App{
		Title:            "Platine",
		Width:            1280,
		Height:           820,
		MinWidth:         960,
		MinHeight:        640,
		BackgroundColour: bg,
		AssetServer:      &assetserver.Options{Assets: assets},
		OnStartup:        func(ctx context.Context) { plat.ctx = ctx },
		OnBeforeClose: func(ctx context.Context) bool {
			if !app.grav.Running() {
				return false
			}
			btns := quitButtons
			if btns[0] == "Quitter" {
				btns = []string{T("Quitter"), T("Annuler")}
			}
			r, _ := wr.MessageDialog(ctx, wr.MessageDialogOptions{Type: wr.QuestionDialog, Title: "Platine",
				Message: T("Une conversion est en cours. Quitter quand même ? Les copies inachevées seront effacées (vos originaux ne sont pas touchés)."),
				Buttons: btns, DefaultButton: btns[len(btns)-1]})
			if r == btns[0] || r == "Yes" || r == "Oui" {
				app.grav.Stop()
				return false
			}
			return true
		},
		Bind:        []interface{}{app},
		DragAndDrop: &options.DragAndDrop{EnableFileDrop: true, DisableWebViewDrop: true},
		SingleInstanceLock: &options.SingleInstanceLock{
			UniqueId: "9b2f6c41-platine-lecteur-studiomanix",
			OnSecondInstanceLaunch: func(d options.SecondInstanceData) {
				if plat.ctx != nil {
					wr.WindowUnminimise(plat.ctx)
					wr.WindowShow(plat.ctx)
					if args := filterArgs(d.Args); len(args) > 0 {
						plat.Emit("open:tracks", app.lib.Resolve(args))
					}
				}
			},
		},
	}
	osOptions(opts, app, plat)
	if err := wails.Run(opts); err != nil {
		println(err.Error())
	}
}

// filterArgs retire les options internes (comme --attendre=PID) de la ligne de commande.
func filterArgs(a []string) []string {
	var out []string
	for _, s := range a {
		if len(s) > 2 && s[:2] == "--" || len(s) > 4 && s[:4] == "-psn" {
			continue
		}
		out = append(out, s)
	}
	return out
}

type wailsPlatform struct{ ctx context.Context }

func (p *wailsPlatform) Emit(name string, data any) {
	if p.ctx != nil {
		wr.EventsEmit(p.ctx, name, data)
	}
}

var audioPattern = "*.flac;*.mp3;*.m4a;*.aac;*.ogg;*.oga;*.opus;*.wav;*.aif;*.aiff;*.wma;*.ape;*.wv;*.tta;*.dsf;*.dff;*.mka;*.mp2;*.ac3;*.m4b;*.caf;*.webm"

func (p *wailsPlatform) OpenFiles() []string {
	r, err := wr.OpenMultipleFilesDialog(p.ctx, wr.OpenDialogOptions{Title: T("Ouvrir des fichiers audio"),
		Filters: []wr.FileFilter{{DisplayName: T("Fichiers audio"), Pattern: audioPattern}, {DisplayName: T("Tous les fichiers"), Pattern: "*.*"}}})
	if err != nil {
		return nil
	}
	return r
}

func (p *wailsPlatform) OpenFolder() string {
	r, _ := wr.OpenDirectoryDialog(p.ctx, wr.OpenDialogOptions{Title: T("Choisir un dossier de musique")})
	return r
}

func (p *wailsPlatform) Quit() { wr.Quit(p.ctx) }

func (p *wailsPlatform) PickFiles(title, pattern string) []string {
	r, err := wr.OpenMultipleFilesDialog(p.ctx, wr.OpenDialogOptions{Title: T(title),
		Filters: []wr.FileFilter{{DisplayName: T("Fichiers audio et vidéo"), Pattern: pattern}, {DisplayName: T("Tous les fichiers"), Pattern: "*.*"}}})
	if err != nil {
		return nil
	}
	return r
}

func (p *wailsPlatform) PickFolder(title, current string) string {
	r, _ := wr.OpenDirectoryDialog(p.ctx, wr.OpenDialogOptions{Title: T(title), DefaultDirectory: current, CanCreateDirectories: true})
	return r
}

func (p *wailsPlatform) PickImage(title string) string {
	r, _ := wr.OpenFileDialog(p.ctx, wr.OpenDialogOptions{Title: T(title),
		Filters: []wr.FileFilter{{DisplayName: T("Images (JPG, PNG, WebP, BMP)"), Pattern: "*.jpg;*.jpeg;*.png;*.webp;*.bmp"}}})
	return r
}
