//go:build !windows && !darwin

package main

// Serveur de développement (Linux) : sert l'interface et expose les mêmes
// méthodes que sous Windows, pour tester dans un navigateur.

import (
	"encoding/json"
	"fmt"
	"net/http"
	"os"
	"os/exec"
	"reflect"
	"strings"
	"sync"
)

func hideWindow(cmd *exec.Cmd) {}

const ffmpegExeName = "ffmpeg"

type devPlatform struct {
	mu   sync.Mutex
	subs []chan []byte
}

func (p *devPlatform) Emit(name string, data any) {
	b, _ := json.Marshal(map[string]any{"name": name, "data": data})
	p.mu.Lock()
	for _, c := range p.subs {
		select {
		case c <- b:
		default:
		}
	}
	p.mu.Unlock()
}
func (p *devPlatform) OpenFiles() []string {
	if v := os.Getenv("PLATINE_PICK_FILES"); v != "" {
		return strings.Split(v, "|")
	}
	return nil
}
func (p *devPlatform) OpenFolder() string { return os.Getenv("PLATINE_PICK_FOLDER") }
func (p *devPlatform) Reveal(string)      {}
func (p *devPlatform) Accent() string     { return "#0078d4" }
func (p *devPlatform) Quit()              {}
func (p *devPlatform) PickFiles(string, string) []string {
	if v := os.Getenv("PLATINE_PICK_FILES"); v != "" {
		return strings.Split(v, "|")
	}
	return nil
}
func (p *devPlatform) PickFolder(string, string) string { return os.Getenv("PLATINE_PICK_FOLDER") }
func (p *devPlatform) PickImage(string) string          { return os.Getenv("PLATINE_PICK_IMAGE") }

func main() {
	plat := &devPlatform{}
	app, err := NewApp(plat, nil)
	if err != nil {
		panic(err)
	}
	dist := "frontend/dist"
	mux := http.NewServeMux()
	mux.HandleFunc("/events", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "text/event-stream")
		c := make(chan []byte, 64)
		plat.mu.Lock()
		plat.subs = append(plat.subs, c)
		plat.mu.Unlock()
		fl := w.(http.Flusher)
		fl.Flush()
		for {
			select {
			case b := <-c:
				fmt.Fprintf(w, "data: %s\n\n", b)
				fl.Flush()
			case <-r.Context().Done():
				return
			}
		}
	})
	mux.HandleFunc("/api/", func(w http.ResponseWriter, r *http.Request) {
		name := strings.TrimPrefix(r.URL.Path, "/api/")
		m := reflect.ValueOf(app).MethodByName(name)
		if !m.IsValid() {
			http.Error(w, "méthode inconnue", 404)
			return
		}
		var raw []json.RawMessage
		json.NewDecoder(r.Body).Decode(&raw)
		var in []reflect.Value
		for i := 0; i < m.Type().NumIn(); i++ {
			v := reflect.New(m.Type().In(i))
			if i < len(raw) {
				json.Unmarshal(raw[i], v.Interface())
			}
			in = append(in, v.Elem())
		}
		out := m.Call(in)
		res := map[string]any{}
		for _, o := range out {
			if e, ok := o.Interface().(error); ok && e != nil {
				res["error"] = e.Error()
			} else if o.Type().String() != "error" {
				res["result"] = o.Interface()
			}
		}
		json.NewEncoder(w).Encode(res)
	})
	mux.HandleFunc("/", func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/" {
			b, _ := os.ReadFile(dist + "/index.html")
			s := strings.Replace(string(b), "<head>", `<head><script src="/dev-shim.js"></script>`, 1)
			w.Header().Set("Content-Type", "text/html; charset=utf-8")
			w.Write([]byte(s))
			return
		}
		if r.URL.Path == "/dev-shim.js" {
			http.ServeFile(w, r, "dev-shim.js")
			return
		}
		http.ServeFile(w, r, dist+r.URL.Path)
	})
	addr := os.Getenv("PLATINE_ADDR")
	if addr == "" {
		addr = "127.0.0.1:8765"
	}
	fmt.Println("Platine (dev) sur http://" + addr)
	http.ListenAndServe(addr, mux)
}
