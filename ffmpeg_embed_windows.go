//go:build windows && !noembed

package main

import _ "embed"

// FFmpeg (build « essentials » de gyan.dev) intégré à l'exécutable.
//
//go:embed assets/ffmpeg.exe.gz
var ffmpegGz []byte

const embeddedFFmpegVersion = "9.0.2"
