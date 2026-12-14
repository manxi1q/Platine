//go:build windows

package main

import (
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"syscall"
	"unsafe"

	"github.com/wailsapp/wails/v2/pkg/options"
	"github.com/wailsapp/wails/v2/pkg/options/windows"
	winapi "golang.org/x/sys/windows"
	"golang.org/x/sys/windows/registry"
)

func hideWindow(cmd *exec.Cmd) {
	cmd.SysProcAttr = &syscall.SysProcAttr{HideWindow: true, CreationFlags: 0x08000000}
}

func setupKillOnCloseJob() {
	job, err := winapi.CreateJobObject(nil, nil)
	if err != nil {
		return
	}
	info := winapi.JOBOBJECT_EXTENDED_LIMIT_INFORMATION{}
	// BREAKAWAY_OK : la nouvelle version lancée par une mise à jour doit survivre à la fermeture de l'ancienne
	info.BasicLimitInformation.LimitFlags = winapi.JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE | winapi.JOB_OBJECT_LIMIT_BREAKAWAY_OK
	if _, err := winapi.SetInformationJobObject(job, winapi.JobObjectExtendedLimitInformation,
		uintptr(unsafe.Pointer(&info)), uint32(unsafe.Sizeof(info))); err != nil {
		winapi.CloseHandle(job)
		return
	}
	if err := winapi.AssignProcessToJobObject(job, winapi.CurrentProcess()); err != nil {
		winapi.CloseHandle(job)
	}
}

func systemIsLight() bool {
	k, err := registry.OpenKey(registry.CURRENT_USER, `Software\Microsoft\Windows\CurrentVersion\Themes\Personalize`, registry.QUERY_VALUE)
	if err != nil {
		return true
	}
	defer k.Close()
	v, _, err := k.GetIntegerValue("AppsUseLightTheme")
	return err != nil || v != 0
}

func (p *wailsPlatform) Reveal(path string) {
	cmd := exec.Command("explorer.exe")
	if fi, err := os.Stat(path); err == nil && fi.IsDir() {
		cmd.SysProcAttr = &syscall.SysProcAttr{CmdLine: `explorer.exe "` + path + `"`}
	} else {
		cmd.SysProcAttr = &syscall.SysProcAttr{CmdLine: `explorer.exe /select,"` + path + `"`}
	}
	_ = cmd.Start()
}

func (p *wailsPlatform) Accent() string {
	k, err := registry.OpenKey(registry.CURRENT_USER, `Software\Microsoft\Windows\DWM`, registry.QUERY_VALUE)
	if err != nil {
		return ""
	}
	defer k.Close()
	v, _, err := k.GetIntegerValue("AccentColor")
	if err != nil {
		return ""
	}
	return fmt.Sprintf("#%02x%02x%02x", v&0xff, (v>>8)&0xff, (v>>16)&0xff)
}

const ffmpegExeName = "ffmpeg.exe"

var quitButtons = []string{"Yes", "No"}

func osOptions(o *options.App, app *App, plat *wailsPlatform) {
	cache, _ := os.UserCacheDir()
	o.Frameless = true
	o.Windows = &windows.Options{
		Theme:                windows.SystemDefault,
		WebviewUserDataPath:  filepath.Join(cache, "Platine", "WebView2"),
		DisablePinchZoom:     true,
		IsZoomControlEnabled: false,
	}
}
