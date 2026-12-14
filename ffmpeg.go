package main

import (
	"bytes"
	"compress/gzip"
	"context"
	"encoding/binary"
	"errors"
	"io"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"runtime"
	"strconv"
	"strings"
	"time"
)

var ffmpegPath string

func appDataDir(sub string) string {
	base, err := os.UserCacheDir()
	if runtime.GOOS == "darwin" { // ~/Library/Application Support : les « Caches » de macOS peuvent être vidés
		base, err = os.UserConfigDir()
	}
	if err != nil {
		base = os.TempDir()
	}
	d := filepath.Join(base, "Platine", sub)
	os.MkdirAll(d, 0o755)
	return d
}

// prepareFFmpeg : ffmpeg à côté de l'app, sinon la copie intégrée extraite dans les données de Platine.
func prepareFFmpeg() (string, error) {
	if p := os.Getenv("PLATINE_FFMPEG"); p != "" {
		return p, nil
	}
	if exe, err := os.Executable(); err == nil {
		side := filepath.Join(filepath.Dir(exe), ffmpegExeName)
		if fi, err := os.Stat(side); err == nil && !fi.IsDir() {
			return side, nil
		}
	}
	if len(ffmpegGz) < 4 {
		return "", errors.New("FFmpeg introuvable — réinstallez l'application")
	}
	target := filepath.Join(appDataDir(""), "ffmpeg-"+embeddedFFmpegVersion+filepath.Ext(ffmpegExeName))
	want := int64(binary.LittleEndian.Uint32(ffmpegGz[len(ffmpegGz)-4:]))
	if fi, err := os.Stat(target); err == nil && fi.Size() == want {
		return target, nil
	}
	zr, err := gzip.NewReader(bytes.NewReader(ffmpegGz))
	if err != nil {
		return "", err
	}
	tmp := target + ".tmp"
	f, err := os.Create(tmp)
	if err != nil {
		return "", err
	}
	if _, err := io.Copy(f, zr); err != nil {
		f.Close()
		os.Remove(tmp)
		return "", err
	}
	f.Close()
	os.Chmod(tmp, 0o755)
	os.Remove(target)
	if err := os.Rename(tmp, target); err != nil {
		return "", err
	}
	ensureRunnable(target)
	return target, nil
}

func ffCmd(ctx context.Context, args ...string) *exec.Cmd {
	cmd := exec.CommandContext(ctx, ffmpegPath, args...)
	hideWindow(cmd)
	return cmd
}

type ProbeInfo struct {
	Duration  float64
	Bitrate   int
	Codec     string
	Rate      int
	Channels  int
	SampleFmt string
	Bits      int
	HasAudio  bool
}

var (
	reDur    = regexp.MustCompile(`Duration: (\d+):(\d+):(\d+(?:\.\d+)?)`)
	reBR     = regexp.MustCompile(`Duration: [^\n]*bitrate: (\d+) kb/s`)
	reStream = regexp.MustCompile(`Stream #0:\d+[^:]*: Audio: (.*)`)
	reBits   = regexp.MustCompile(`\((\d+) bit\)`)
)

func probe(ctx context.Context, path string) (*ProbeInfo, error) {
	ctx, cancel := context.WithTimeout(ctx, 40*time.Second)
	defer cancel()
	out, _ := ffCmd(ctx, "-hide_banner", "-nostdin", "-i", path).CombinedOutput()
	s := string(out)
	if !strings.Contains(s, "Input #0") {
		return nil, errors.New("fichier illisible")
	}
	p := &ProbeInfo{}
	if m := reDur.FindStringSubmatch(s); m != nil {
		h, _ := strconv.Atoi(m[1])
		mi, _ := strconv.Atoi(m[2])
		se, _ := strconv.ParseFloat(m[3], 64)
		p.Duration = float64(h*3600+mi*60) + se
	}
	if m := reBR.FindStringSubmatch(s); m != nil {
		p.Bitrate, _ = strconv.Atoi(m[1])
	}
	if m := reStream.FindStringSubmatch(s); m != nil {
		p.HasAudio = true
		parts := strings.Split(m[1], ", ")
		if f := strings.Fields(parts[0]); len(f) > 0 {
			p.Codec = f[0]
		}
		for i, x := range parts {
			if strings.HasSuffix(x, " Hz") {
				p.Rate, _ = strconv.Atoi(strings.TrimSuffix(x, " Hz"))
				if i+1 < len(parts) {
					p.Channels = channelCount(parts[i+1])
				}
				if i+2 < len(parts) {
					p.SampleFmt = parts[i+2]
				}
			}
			if strings.Contains(x, "kb/s") {
				if v, err := strconv.Atoi(strings.Fields(x)[0]); err == nil && v > 0 {
					p.Bitrate = v
				}
			}
		}
		if b := reBits.FindStringSubmatch(p.SampleFmt); b != nil {
			p.Bits, _ = strconv.Atoi(b[1])
		} else if lossless(p.Codec) {
			switch {
			case strings.HasPrefix(p.SampleFmt, "s16"):
				p.Bits = 16
			case strings.HasPrefix(p.SampleFmt, "s32"):
				p.Bits = 32
			case strings.HasPrefix(p.SampleFmt, "u8"):
				p.Bits = 8
			case strings.HasPrefix(p.SampleFmt, "flt"):
				p.Bits = 32
			}
			switch p.Codec {
			case "pcm_s24le", "pcm_s24be":
				p.Bits = 24
			case "pcm_s16le", "pcm_s16be":
				p.Bits = 16
			}
		}
	}
	return p, nil
}

func lossless(c string) bool {
	return strings.HasPrefix(c, "pcm_") || c == "flac" || c == "alac" || c == "wavpack" || c == "tta" ||
		c == "ape" || c == "truehd" || c == "mlp" || c == "tak" || c == "wmalossless" || strings.HasPrefix(c, "dsd_")
}

func channelCount(layout string) int {
	switch {
	case layout == "mono":
		return 1
	case layout == "stereo":
		return 2
	case strings.HasSuffix(layout, " channels"):
		n, _ := strconv.Atoi(strings.Fields(layout)[0])
		return n
	case strings.HasPrefix(layout, "5.1"):
		return 6
	case strings.HasPrefix(layout, "7.1"):
		return 8
	case strings.HasPrefix(layout, "quad") || strings.HasPrefix(layout, "4.0"):
		return 4
	}
	return 2
}

// Tags lus par FFmpeg (pour WAV, AIFF, APE, WMA… que la lib native ne lit pas).
func ffTags(ctx context.Context, path string) map[string]string {
	ctx, cancel := context.WithTimeout(ctx, 20*time.Second)
	defer cancel()
	out := map[string]string{}
	for _, extra := range [][]string{nil, {"-map_metadata", "0:s:a:0"}} {
		args := append([]string{"-hide_banner", "-nostdin", "-loglevel", "error", "-i", path}, extra...)
		args = append(args, "-f", "ffmetadata", "-")
		b, _ := ffCmd(ctx, args...).Output()
		for _, line := range strings.Split(string(b), "\n") {
			line = strings.TrimRight(line, "\r")
			if line == "" || line[0] == ';' || line[0] == '[' {
				continue
			}
			if i := strings.Index(line, "="); i > 0 {
				k := strings.ToLower(line[:i])
				if _, ok := out[k]; !ok {
					out[k] = strings.ReplaceAll(line[i+1:], `\`, "")
				}
			}
		}
	}
	return out
}

// ensureRunnable : sur Mac à puce Apple, un exécutable doit être signé ; on le resigne (signature locale) au besoin.
func ensureRunnable(p string) {
	if runtime.GOOS != "darwin" {
		return
	}
	if exec.Command(p, "-version").Run() == nil {
		return
	}
	exec.Command("codesign", "--force", "--sign", "-", p).Run()
}
