package gravure

// Option : une entrée de liste déroulante et les arguments FFmpeg associés.
type Option struct {
	Label string
	Args  []string
}

// Format : un format de sortie.
type Format struct {
	Short     string // libellé court (puce)
	Group     string // catégorie
	Desc      string // une ligne d'explication
	Name      string
	Ext       string   // extension de sortie ("" = déduite du codec source, mode copie)
	Codec     []string // arguments de base
	Quality   []Option // nil = pas de réglage de qualité
	DefQ      int
	Depth     []Option // nil = pas de réglage de profondeur
	DefDepth  int
	Rates     []int // fréquences permises (nil = toutes)
	FixedRate int   // fréquence imposée (AMR, GSM…)
	Mono      bool  // mono imposé
	Cover     bool  // le conteneur accepte une pochette
	Copy      bool  // copie sans réencodage
	MaxCh     int   // nombre maximal de canaux (0 = géré par FFmpeg)
	Extra     []string
}

func kbps(vals ...string) []Option {
	o := make([]Option, 0, len(vals))
	for _, v := range vals {
		o = append(o, Option{v + " kb/s", []string{"-b:a", v + "k"}})
	}
	return o
}

var allRates = []int{8000, 11025, 12000, 16000, 22050, 24000, 32000, 44100, 48000, 88200, 96000, 176400, 192000}

var formats = []*Format{
	{
		Name:  "MP3 (LAME)",
		Ext:   ".mp3",
		Codec: []string{"-c:a", "libmp3lame"},
		Quality: append(kbps("320", "256", "224", "192", "160", "128", "112", "96", "64", "32"),
			Option{"VBR V0 (~245 kb/s)", []string{"-q:a", "0"}},
			Option{"VBR V2 (~190 kb/s)", []string{"-q:a", "2"}},
			Option{"VBR V4 (~165 kb/s)", []string{"-q:a", "4"}},
			Option{"VBR V6 (~115 kb/s)", []string{"-q:a", "6"}}),
		DefQ:  0,
		Rates: []int{8000, 11025, 12000, 16000, 22050, 24000, 32000, 44100, 48000},
		Cover: true,
		MaxCh: 2,
		Extra: []string{"-id3v2_version", "3", "-write_id3v1", "1"},
	},
	{
		Name:    "AAC (.m4a)",
		Ext:     ".m4a",
		Codec:   []string{"-c:a", "aac"},
		Quality: kbps("320", "256", "192", "160", "128", "96", "64"),
		DefQ:    2,
		Rates:   []int{8000, 11025, 12000, 16000, 22050, 24000, 32000, 44100, 48000, 88200, 96000},
		Cover:   true,
		Extra:   []string{"-movflags", "+faststart"},
	},
	{
		Name:  "ALAC – Apple Lossless (.m4a)",
		Ext:   ".m4a",
		Codec: []string{"-c:a", "alac"},
		Depth: []Option{
			{"Originale", nil},
			{"16 bits", []string{"-sample_fmt", "s16p"}},
			{"24 bits", []string{"-sample_fmt", "s32p", "-bits_per_raw_sample", "24"}},
		},
		Cover: true,
		Extra: []string{"-movflags", "+faststart"},
	},
	{
		Name:  "FLAC (sans perte)",
		Ext:   ".flac",
		Codec: []string{"-c:a", "flac"},
		Quality: []Option{
			{"Compression 5 (par défaut)", []string{"-compression_level", "5"}},
			{"Compression 8 (meilleure)", []string{"-compression_level", "8"}},
			{"Compression 12 (maximale, lent)", []string{"-compression_level", "12"}},
			{"Compression 0 (rapide)", []string{"-compression_level", "0"}},
		},
		Depth: []Option{
			{"Originale", nil},
			{"16 bits", []string{"-sample_fmt", "s16"}},
			{"24 bits", []string{"-sample_fmt", "s32", "-bits_per_raw_sample", "24"}},
		},
		Cover: true,
	},
	{
		Name: "WAV (PCM)",
		Ext:  ".wav",
		Depth: []Option{
			{"16 bits", []string{"-c:a", "pcm_s16le"}},
			{"24 bits", []string{"-c:a", "pcm_s24le"}},
			{"32 bits entier", []string{"-c:a", "pcm_s32le"}},
			{"32 bits virgule flottante", []string{"-c:a", "pcm_f32le"}},
			{"8 bits", []string{"-c:a", "pcm_u8"}},
		},
		Extra: []string{"-rf64", "auto"},
	},
	{
		Name: "AIFF (PCM)",
		Ext:  ".aiff",
		Depth: []Option{
			{"16 bits", []string{"-c:a", "pcm_s16be"}},
			{"24 bits", []string{"-c:a", "pcm_s24be"}},
			{"32 bits", []string{"-c:a", "pcm_s32be"}},
		},
	},
	{
		Name:  "OGG Vorbis",
		Ext:   ".ogg",
		Codec: []string{"-c:a", "libvorbis"},
		Quality: []Option{
			{"Qualité 10 (~500 kb/s)", []string{"-q:a", "10"}},
			{"Qualité 8 (~256 kb/s)", []string{"-q:a", "8"}},
			{"Qualité 6 (~192 kb/s)", []string{"-q:a", "6"}},
			{"Qualité 5 (~160 kb/s)", []string{"-q:a", "5"}},
			{"Qualité 4 (~128 kb/s)", []string{"-q:a", "4"}},
			{"Qualité 3 (~112 kb/s)", []string{"-q:a", "3"}},
			{"Qualité 2 (~96 kb/s)", []string{"-q:a", "2"}},
			{"Qualité 0 (~64 kb/s)", []string{"-q:a", "0"}},
		},
		DefQ: 2,
	},
	{
		Name:    "Opus",
		Ext:     ".opus",
		Codec:   []string{"-c:a", "libopus", "-vbr", "on"},
		Quality: kbps("256", "192", "160", "128", "96", "64", "48", "32", "24"),
		DefQ:    3,
		Rates:   []int{8000, 12000, 16000, 24000, 48000},
	},
	{
		Name:    "WMA (Windows Media Audio 2)",
		Ext:     ".wma",
		Codec:   []string{"-c:a", "wmav2"},
		Quality: kbps("192", "160", "128", "96", "64"),
		DefQ:    0,
		MaxCh:   2,
		Rates:   []int{8000, 11025, 16000, 22050, 32000, 44100, 48000},
	},
	{
		Name:    "MP2 (MPEG-1 Layer II, diffusion)",
		Ext:     ".mp2",
		Codec:   []string{"-c:a", "mp2"},
		Quality: kbps("384", "320", "256", "224", "192", "160", "128"),
		DefQ:    2,
		MaxCh:   2,
		Rates:   []int{16000, 22050, 24000, 32000, 44100, 48000},
	},
	{
		Name:    "AC3 (Dolby Digital)",
		Ext:     ".ac3",
		Codec:   []string{"-c:a", "ac3"},
		Quality: kbps("640", "448", "384", "256", "192"),
		DefQ:    1,
		MaxCh:   6,
		Rates:   []int{32000, 44100, 48000},
	},
	{
		Name:    "E-AC3 (Dolby Digital Plus)",
		Ext:     ".eac3",
		Codec:   []string{"-c:a", "eac3"},
		Quality: kbps("1024", "768", "640", "448", "384", "256", "192"),
		DefQ:    3,
		MaxCh:   6,
		Rates:   []int{32000, 44100, 48000},
	},
	{
		Name:  "WavPack (sans perte)",
		Ext:   ".wv",
		Codec: []string{"-c:a", "wavpack"},
		Quality: []Option{
			{"Compression normale", nil},
			{"Compression élevée", []string{"-compression_level", "3"}},
			{"Compression maximale (lent)", []string{"-compression_level", "8"}},
		},
		Depth: []Option{
			{"Originale", nil},
			{"16 bits", []string{"-sample_fmt", "s16p"}},
			{"24 bits", []string{"-sample_fmt", "s32p", "-bits_per_raw_sample", "24"}},
		},
	},
	{
		Name:  "TTA – True Audio (sans perte)",
		Ext:   ".tta",
		Codec: []string{"-c:a", "tta"},
		Depth: []Option{
			{"Originale", nil},
			{"16 bits", []string{"-sample_fmt", "s16"}},
			{"24 bits", []string{"-sample_fmt", "s32", "-bits_per_raw_sample", "24"}},
		},
	},
	{
		Name:  "Speex (.spx, voix)",
		Ext:   ".spx",
		Codec: []string{"-c:a", "libspeex"},
		Quality: []Option{
			{"Qualité 10 (maximale)", []string{"-q:a", "10"}},
			{"Qualité 8", []string{"-q:a", "8"}},
			{"Qualité 6", []string{"-q:a", "6"}},
			{"Qualité 4", []string{"-q:a", "4"}},
		},
		DefQ:  1,
		MaxCh: 2,
		Rates: []int{8000, 16000, 32000},
	},
	{
		Name:  "AMR-NB (.amr, mobile 8 kHz)",
		Ext:   ".amr",
		Codec: []string{"-c:a", "libopencore_amrnb"},
		Quality: []Option{
			{"12,2 kb/s", []string{"-b:a", "12.2k"}},
			{"10,2 kb/s", []string{"-b:a", "10.2k"}},
			{"7,95 kb/s", []string{"-b:a", "7.95k"}},
			{"7,4 kb/s", []string{"-b:a", "7.4k"}},
			{"5,9 kb/s", []string{"-b:a", "5.9k"}},
			{"4,75 kb/s", []string{"-b:a", "4.75k"}},
		},
		FixedRate: 8000,
		Mono:      true,
		Extra:     []string{"-f", "amr"},
	},
	{
		Name:  "AMR-WB (.awb, mobile 16 kHz)",
		Ext:   ".awb",
		Codec: []string{"-c:a", "libvo_amrwbenc"},
		Quality: []Option{
			{"23,85 kb/s", []string{"-b:a", "23.85k"}},
			{"19,85 kb/s", []string{"-b:a", "19.85k"}},
			{"15,85 kb/s", []string{"-b:a", "15.85k"}},
			{"12,65 kb/s", []string{"-b:a", "12.65k"}},
			{"8,85 kb/s", []string{"-b:a", "8.85k"}},
			{"6,6 kb/s", []string{"-b:a", "6.6k"}},
		},
		FixedRate: 16000,
		Mono:      true,
		Extra:     []string{"-f", "amr"},
	},
	{
		Name: "Téléphonie G.711 (.wav 8 kHz)",
		Ext:  ".wav",
		Quality: []Option{
			{"µ-law (Amérique du Nord)", []string{"-c:a", "pcm_mulaw"}},
			{"A-law (Europe)", []string{"-c:a", "pcm_alaw"}},
		},
		FixedRate: 8000,
		Mono:      true,
	},
	{
		Name:      "GSM 06.10 (.gsm)",
		Ext:       ".gsm",
		Codec:     []string{"-c:a", "libgsm"},
		FixedRate: 8000,
		Mono:      true,
	},
	{
		Name:  "Extraire la piste audio sans réencodage",
		Copy:  true,
		Codec: []string{"-c:a", "copy"},
	},
}

// Extension de sortie pour le mode « copie », selon le codec source.
func extForCodec(codec string) string {
	switch {
	case codec == "mp3":
		return ".mp3"
	case codec == "aac" || codec == "alac":
		return ".m4a"
	case codec == "flac":
		return ".flac"
	case codec == "opus":
		return ".opus"
	case codec == "vorbis":
		return ".ogg"
	case codec == "ac3":
		return ".ac3"
	case codec == "eac3":
		return ".eac3"
	case codec == "mp2" || codec == "mp1":
		return ".mp2"
	case codec == "dts":
		return ".dts"
	case codec == "truehd":
		return ".thd"
	case codec == "wmav1" || codec == "wmav2" || codec == "wmapro" || codec == "wmalossless" || codec == "wmavoice":
		return ".wma"
	case codec == "wavpack":
		return ".wv"
	case codec == "tta":
		return ".tta"
	case codec == "amr_nb" || codec == "amrnb":
		return ".amr"
	case len(codec) > 4 && codec[:4] == "pcm_":
		return ".wav"
	}
	return ".mka"
}

type NormPreset struct {
	Label      string
	I, TP, LRA float64
}

var normPresets = []NormPreset{
	{"Aucune", 0, 0, 0},
	{"EBU R128 : −23 LUFS (radio, télé)", -23, -1, 20},
	{"−16 LUFS (podcast, Apple)", -16, -1.5, 20},
	{"−14 LUFS (Spotify, YouTube)", -14, -1, 20},
}

// Extensions reconnues lors de l'ajout d'un dossier.
var inputExts = []string{
	"mp3", "mp2", "mp1", "mpa", "wav", "wave", "w64", "rf64", "bwf", "aif", "aiff", "aifc",
	"flac", "alac", "m4a", "m4b", "m4r", "m4p", "mp4", "aac", "adts", "ogg", "oga", "opus", "spx",
	"wma", "asf", "wmv", "ac3", "eac3", "ec3", "dts", "dtshd", "thd", "truehd", "mlp", "mka", "mkv",
	"webm", "weba", "ape", "wv", "tta", "tak", "ofr", "ofs", "mpc", "mp+", "ra", "rm", "rmvb",
	"au", "snd", "voc", "amr", "awb", "3gp", "3g2", "caf", "gsm", "qcp", "oma", "aa3", "at3",
	"shn", "dsf", "dff", "avi", "mov", "qt", "mpg", "mpeg", "vob", "ts", "m2ts", "mts", "flv",
	"f4v", "f4a", "wtv", "dv", "mxf", "8svx", "iff", "sln", "adx", "hca", "xa", "xwma", "bik",
	"mod", "xm", "it", "s3m", "mptm", "umx", "669", "mtm", "med", "okt",
	"spc", "nsf", "nsfe", "gbs", "vgm", "vgz", "ay", "hes", "kss", "sap", "gym",
}

func init() {
	meta := map[string][3]string{
		"MP3 (LAME)":                              {"MP3", "Avec perte", "Le plus compatible : lit partout, de la voiture au téléphone."},
		"AAC (.m4a)":                              {"AAC", "Avec perte", "Meilleur que le MP3 à débit égal. Natif sur Apple et Android."},
		"OGG Vorbis":                              {"OGG", "Avec perte", "Format libre, très bonne qualité à débit moyen."},
		"Opus":                                    {"Opus", "Avec perte", "Le plus efficace aujourd'hui, excellent même à bas débit."},
		"WMA (Windows Media Audio 2)":             {"WMA", "Avec perte", "Pour les vieux appareils et logiciels Windows."},
		"MP2 (MPEG-1 Layer II, diffusion)":        {"MP2", "Avec perte", "Standard historique de la diffusion radio et télé."},
		"AC3 (Dolby Digital)":                     {"AC3", "Avec perte", "Son multicanal 5.1 pour DVD et cinéma maison."},
		"E-AC3 (Dolby Digital Plus)":              {"E-AC3", "Avec perte", "Version améliorée de l'AC3, utilisée en streaming."},
		"FLAC (sans perte)":                       {"FLAC", "Sans perte", "Qualité identique à l'original, fichier environ 2 fois plus petit."},
		"ALAC – Apple Lossless (.m4a)":            {"ALAC", "Sans perte", "Le sans-perte d'Apple, idéal pour iTunes et Musique."},
		"WavPack (sans perte)":                    {"WV", "Sans perte", "Sans perte, très bon taux de compression."},
		"TTA – True Audio (sans perte)":           {"TTA", "Sans perte", "Sans perte simple et rapide."},
		"WAV (PCM)":                               {"WAV", "Non compressé", "Non compressé, le standard du montage et de la radio."},
		"AIFF (PCM)":                              {"AIFF", "Non compressé", "Non compressé, l'équivalent Apple du WAV."},
		"Speex (.spx, voix)":                      {"Speex", "Voix et téléphonie", "Optimisé pour la voix parlée."},
		"AMR-NB (.amr, mobile 8 kHz)":             {"AMR", "Voix et téléphonie", "Mémos vocaux et messagerie mobile (8 kHz mono)."},
		"AMR-WB (.awb, mobile 16 kHz)":            {"AMR-WB", "Voix et téléphonie", "Voix HD mobile (16 kHz mono)."},
		"Téléphonie G.711 (.wav 8 kHz)":           {"G.711", "Voix et téléphonie", "Pour les systèmes téléphoniques et boîtes vocales."},
		"GSM 06.10 (.gsm)":                        {"GSM", "Voix et téléphonie", "Ancien format de téléphonie cellulaire."},
		"Extraire la piste audio sans réencodage": {"Copie", "Spécial", "Garde l'audio d'origine intact, sans perte ni réencodage."},
	}
	for _, f := range formats {
		if m, ok := meta[f.Name]; ok {
			f.Short, f.Group, f.Desc = m[0], m[1], m[2]
		}
	}
}
