module platine

go 1.24.7

replace golang.org/x/net => github.com/golang/net v0.35.0

replace golang.org/x/sys => github.com/golang/sys v0.30.0

replace golang.org/x/crypto => github.com/golang/crypto v0.33.0

replace golang.org/x/text => github.com/golang/text v0.22.0

replace golang.org/x/exp => github.com/golang/exp v0.0.0-20230522175609-2e198f4a06a1

replace golang.org/x/mod => github.com/golang/mod v0.17.0

replace golang.org/x/tools => github.com/golang/tools v0.21.0

replace golang.org/x/sync => github.com/golang/sync v0.10.0

replace golang.org/x/term => github.com/golang/term v0.29.0

replace golang.org/x/image => github.com/golang/image v0.24.0

require (
	github.com/dhowden/tag v0.0.0-20240417053706-3d75831295e8
	github.com/wailsapp/wails/v2 v2.10.1
	golang.org/x/image v0.24.0
	golang.org/x/sys v0.30.0
)

require (
	github.com/bep/debounce v1.2.1 // indirect
	github.com/go-ole/go-ole v1.3.0 // indirect
	github.com/google/uuid v1.6.0 // indirect
	github.com/leaanthony/go-ansi-parser v1.6.1 // indirect
	github.com/leaanthony/slicer v1.6.0 // indirect
	github.com/leaanthony/u v1.1.1 // indirect
	github.com/pkg/browser v0.0.0-20240102092130-5ac0b6a4141c // indirect
	github.com/pkg/errors v0.9.1 // indirect
	github.com/rivo/uniseg v0.4.7 // indirect
	github.com/samber/lo v1.49.1 // indirect
	github.com/tkrajina/go-reflector v0.5.8 // indirect
	github.com/wailsapp/go-webview2 v1.0.19 // indirect
	github.com/wailsapp/mimetype v1.4.1 // indirect
	golang.org/x/net v0.35.0 // indirect
	golang.org/x/text v0.22.0 // indirect
)

replace gopkg.in/check.v1 => github.com/go-check/check v1.0.0-20201130134442-10cb98267c6c

replace gopkg.in/yaml.v3 => github.com/go-yaml/yaml v0.0.0-20220527083530-f6f7691b1fde

replace golang.org/x/telemetry => github.com/golang/telemetry v0.0.0-20240228155512-f48c80bd79b2
