package main

// Langue des fenêtres natives (choix de fichiers, dialogue de fermeture, À propos).
// L'interface elle-même est traduite dans frontend/dist/i18n*.js.

import "sync"

var (
	langMu sync.RWMutex
	uiLang = "fr"
)

var nativeText = map[string][3]string{ // en, es, zh
	"Ouvrir des fichiers audio":                             {"Open audio files", "Abrir archivos de audio", "打开音频文件"},
	"Choisir un dossier de musique":                         {"Choose a music folder", "Elegir una carpeta de música", "选择音乐文件夹"},
	"Fichiers audio":                                        {"Audio files", "Archivos de audio", "音频文件"},
	"Fichiers audio et vidéo":                               {"Audio and video files", "Archivos de audio y vídeo", "音频和视频文件"},
	"Tous les fichiers":                                     {"All files", "Todos los archivos", "所有文件"},
	"Images (JPG, PNG, WebP, BMP)":                          {"Images (JPG, PNG, WebP, BMP)", "Imágenes (JPG, PNG, WebP, BMP)", "图片（JPG、PNG、WebP、BMP）"},
	"Ajouter des fichiers à convertir":                      {"Add files to convert", "Añadir archivos para convertir", "添加要转换的文件"},
	"Ajouter un dossier à convertir (sous-dossiers inclus)": {"Add a folder to convert (subfolders included)", "Añadir una carpeta para convertir (con subcarpetas)", "添加要转换的文件夹（含子文件夹）"},
	"Choisir où enregistrer les copies":                     {"Choose where to save the copies", "Elegir dónde guardar las copias", "选择副本的保存位置"},
	"Choisir la pochette des copies":                        {"Choose the cover for the copies", "Elegir la portada de las copias", "选择副本的封面"},
	"Choisir la pochette de la playlist":                    {"Choose the playlist cover", "Elegir la portada de la lista", "选择播放列表封面"},
	"Quitter":                                               {"Quit", "Salir", "退出"},
	"Annuler":                                               {"Cancel", "Cancelar", "取消"},
	"Lecteur audio · Studio Manix":                          {"Audio player · Studio Manix", "Reproductor de audio · Studio Manix", "音频播放器 · Studio Manix"},
	"Une conversion est en cours. Quitter quand même ? Les copies inachevées seront effacées (vos originaux ne sont pas touchés).": {
		"A conversion is in progress. Quit anyway? Unfinished copies will be deleted (your originals aren't touched).",
		"Hay una conversión en curso. ¿Salir de todos modos? Las copias incompletas se borrarán (tus originales no se modifican).",
		"正在转换。仍要退出吗？未完成的副本将被删除（原始文件不会被改动）。"},
}

// T traduit un texte des fenêtres natives dans la langue de l'interface.
func T(s string) string {
	langMu.RLock()
	l := uiLang
	langMu.RUnlock()
	i := map[string]int{"en": 0, "es": 1, "zh": 2}
	if k, ok := i[l]; ok {
		if v, ok := nativeText[s]; ok {
			return v[k]
		}
	}
	return s
}

// SetLang : langue choisie par l'interface (déjà résolue : fr, en, es ou zh).
func (a *App) SetLang(l string) {
	langMu.Lock()
	uiLang = l
	langMu.Unlock()
}
