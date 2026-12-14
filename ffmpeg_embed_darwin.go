//go:build darwin && !noembed

package main

import _ "embed"

// FFmpeg pour Mac à puce Apple (build statique, frameworks système seulement) intégré à l'app.
//
//go:embed assets/ffmpeg-macos-arm64.gz
var ffmpegGz []byte

const embeddedFFmpegVersion = "7.1"
