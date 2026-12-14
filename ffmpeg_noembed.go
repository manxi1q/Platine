//go:build noembed || (!windows && !darwin)

package main

// Sans FFmpeg intégré (serveur de développement, ou ffmpeg fourni à côté de l'app).
var ffmpegGz []byte

const embeddedFFmpegVersion = "externe"
