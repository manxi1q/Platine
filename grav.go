package main

// Section « Gravure » : copies converties de la musique, et étiquettes de ces copies.
// Les fichiers d'origine sont verrouillés : Platine les lit, mais ne les modifie,
// ne les déplace et ne les supprime jamais.

import (
	"path/filepath"

	"platine/gravure"
)

type gravDialogs struct{ p Platform }

func (d gravDialogs) PickFiles(title string) []string {
	return d.p.PickFiles(title, gravure.InputPattern())
}
func (d gravDialogs) PickFolder(title, cur string) string {
	return d.p.PickFolder(title, cur)
}
func (d gravDialogs) PickImage(title string) string { return d.p.PickImage(title) }
func (d gravDialogs) Reveal(p string)               { d.p.Reveal(p) }

// libraryRoots : les dossiers de la bibliothèque, où aucune copie ne peut être écrite.
func (a *App) libraryRoots() []string {
	a.mu.Lock()
	defer a.mu.Unlock()
	out := make([]string, 0, len(a.cfg.Folders))
	for _, f := range a.cfg.Folders {
		out = append(out, filepath.Clean(f))
	}
	return out
}

func (a *App) GravInit() gravure.InitDTO        { return a.grav.Init() }
func (a *App) GravSaveConfig(c gravure.Config)  { a.grav.SaveConfig(c) }
func (a *App) GravAddFiles()                    { a.grav.AddFiles() }
func (a *App) GravAddFolder()                   { a.grav.AddFolder() }
func (a *App) GravAddPaths(paths []string)      { go a.grav.AddPaths(paths) }
func (a *App) GravRemove(ids []string)          { a.grav.RemoveItems(ids) }
func (a *App) GravClear(onlyDone bool) []string { return a.grav.ClearItems(onlyDone) }
func (a *App) GravReorder(ids []string)         { a.grav.ReorderItems(ids) }
func (a *App) GravChooseFolder(cur string) gravure.FolderPick {
	return a.grav.ChooseFolder(cur)
}
func (a *App) GravCheckOutDir(dir string) string { return a.grav.CheckOutDir(dir) }
func (a *App) GravStart(o gravure.ConvOptions) (int, error) {
	return a.grav.StartConversion(o)
}
func (a *App) GravCancel() { a.grav.CancelConversion() }
func (a *App) GravGetMetadata(id string) (gravure.MetaDTO, error) {
	return a.grav.GetMetadata(id)
}
func (a *App) GravUpdateMetadata(u gravure.MetaUpdate) { a.grav.UpdateMetadata(u) }
func (a *App) GravResetMetadata(ids []string)          { a.grav.ResetMetadata(ids) }
func (a *App) GravChooseCover() (gravure.CoverPick, error) {
	return a.grav.ChooseCoverImage()
}
func (a *App) GravMeasureLoudness(id string) (*gravure.Loudness, error) {
	return a.grav.MeasureLoudness(id)
}
func (a *App) GravReveal(p string) { a.grav.Reveal(p) }
func (a *App) GravRunning() bool   { return a.grav.Running() }

// GravAddTracks : envoie des pistes de la bibliothèque à la Gravure (sans rien lancer).
func (a *App) GravAddTracks(ids []string) int {
	var paths []string
	for _, id := range ids {
		if t := a.lib.Get(id); t != nil {
			paths = append(paths, t.Path)
		}
	}
	if len(paths) > 0 {
		go a.grav.AddPaths(paths)
	}
	return len(paths)
}
