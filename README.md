# Platine

Lecteur audio pour Windows et macOS, pensé pour les collections FLAC et les rips de CD.

- CD qui tourne avec la pochette (ou l'image du disque, `discart.png`), fond animé tiré des couleurs de la pochette
- Lecture FLAC jusqu'en hi-res, lecture enchaînée, ReplayGain, égaliseur 10 bandes
- Paroles synchronisées (fichier `.lrc`, étiquettes, ou en ligne via LRCLIB et Lyrics.ovh)
- **Convertisseur** : copies converties dans d'autres formats (MP3, AAC, FLAC, Opus…) avec éditeur d'étiquettes.
  Les fichiers d'origine sont verrouillés : jamais modifiés, déplacés ni supprimés.
- **Playlists** : listes de lecture avec nom, description et pochette au choix (sinon une mosaïque des albums).
  Elles sont rangées dans les données de Platine ; les fichiers de musique ne sont jamais touchés.
- **Transitions** : fondu enchaîné de 0 à 12 s, transitions intelligentes (silences sautés), volume égal,
  et mix calé sur le tempo comme un DJ, réglable pour chaque transition d'une playlist. Chaque piste est analysée
  une seule fois et le résultat est gardé dans les données de Platine ; les fichiers de musique ne sont jamais touchés.
- **Éditeur de mix** : dans une playlist, chaque transition s'ouvre avec les formes d'onde des deux chansons ;
  glissez la suivante et tirez les poignées pour choisir où elle entre et combien de temps les deux se chevauchent.
- Mises à jour intégrées

## Installer

Télécharge la dernière version dans [Releases](../../releases/latest) :

- **Windows** : `Platine-Windows.exe` (portable, aucune installation). Au premier lancement, Windows peut afficher un avertissement SmartScreen : « Informations complémentaires » → « Exécuter quand même ».
- **macOS (puce Apple)** : `Platine-macOS.zip`, puis glisse **Platine** dans **Applications**. L'app n'est pas notariée par Apple : au premier lancement, va dans **Réglages Système → Confidentialité et sécurité** et clique **Ouvrir quand même**.

Ensuite, Platine se met à jour tout seul (Paramètres → Mises à jour).

## Compiler

Les versions sont compilées par GitHub Actions (`.github/workflows/release.yml`).
Pour publier : `scripts/version.sh X.Y.Z`, ajouter `notes/X.Y.Z.md` (notes affichées dans l'app), pousser,
puis lancer le workflow « Compiler et publier » avec « publier » coché (ou pousser une étiquette `vX.Y.Z`).

Pile : Go 1.24, [Wails v2](https://wails.io), interface HTML/CSS/JS sans framework (`frontend/dist`).

## FFmpeg

Platine intègre FFmpeg (licence GPL) pour le Convertisseur et les formats que le moteur web ne lit pas :

- Windows : build « essentials » de [gyan.dev](https://www.gyan.dev/ffmpeg/builds/) ([sources](https://github.com/GyanD/codexffmpeg))
- macOS : build statique distribuée par [imageio-ffmpeg](https://github.com/imageio/imageio-binaries)

Code source de FFmpeg : https://ffmpeg.org/download.html
