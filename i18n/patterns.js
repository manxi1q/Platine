/* Modèles : phrases avec des nombres ou des noms. [expression sur le texte français, en, es, zh]
   Chaque traduction est une fonction (m = correspondance, p = traduire un morceau). */
const FM = (x) => /Finder/.test(x);
const P = [
  [/^Afficher dans (le Finder|l'Explorateur)$/, (m) => `Show in ${FM(m[1]) ? "Finder" : "File Explorer"}`, (m) => `Mostrar en ${FM(m[1]) ? "el Finder" : "el Explorador de archivos"}`, (m) => `在${FM(m[1]) ? "访达" : "文件资源管理器"}中显示`],
  [/^Lecture impossible : (.+)$/s, (m) => `Can't play: ${m[1]}`, (m) => `No se puede reproducir: ${m[1]}`, (m) => `无法播放：${m[1]}`],
  [/^Paroles introuvables dans (.+?) et (.+)\.$/, (m) => `Lyrics not found in ${m[1]} and ${m[2]}.`, (m) => `Letra no encontrada en ${m[1]} ni en ${m[2]}.`, (m) => `在 ${m[1]} 和 ${m[2]} 中都找不到歌词。`],
  [/^Paroles introuvables dans (.+)\.$/, (m) => `Lyrics not found in ${m[1]}.`, (m) => `Letra no encontrada en ${m[1]}.`, (m) => `在 ${m[1]} 中找不到歌词。`],
  [/^Paroles : (.+)$/, (m) => `Lyrics: ${m[1]}`, (m) => `Letra: ${m[1]}`, (m) => `歌词来源：${m[1]}`],
  [/^(\d+) canaux$/, (m) => `${m[1]} channels`, (m) => `${m[1]} canales`, (m) => `${m[1]} 声道`],
  [/^ReplayGain (\S+) dB$/, (m, p) => `ReplayGain ${p(m[1])} dB`, (m, p) => `ReplayGain ${m[1]} dB`, (m, p) => `ReplayGain ${p(m[1])} dB`],
  [/^piste (\S+) dB$/, (m, p) => `track ${p(m[1])} dB`, (m) => `pista ${m[1]} dB`, (m, p) => `曲目 ${p(m[1])} dB`],
  [/^album (\S+) dB$/, (m, p) => `album ${p(m[1])} dB`, (m) => `álbum ${m[1]} dB`, (m, p) => `专辑 ${p(m[1])} dB`],
  [/^Anti-saturation (.+) dB$/, (m, p) => `Anti-clipping ${p(m[1])} dB`, (m) => `Antisaturación ${m[1]} dB`, (m, p) => `防削波 ${p(m[1])} dB`],
  [/^(\d+) en Hi-Res$/, (m) => `${m[1]} in Hi-Res`, (m) => `${m[1]} en Hi-Res`, (m) => `${m[1]} 首 Hi-Res`],
  [/^recherche : « (.*) »$/, (m) => `search: “${m[1]}”`, (m) => `búsqueda: «${m[1]}»`, (m) => `搜索：“${m[1]}”`],
  [/^aléatoire$/, () => "shuffle", () => "aleatorio", () => "随机"],
  [/^(\d+) pistes? à suivre$/, (m) => `${m[1]} up next`, (m) => `${m[1]} a continuación`, (m) => `接下来 ${m[1]} 首`],
  [/^(\d+) pistes? jouées? ensuite$/, (m) => `${m[1]} track${m[1] == 1 ? "" : "s"} will play next`, (m) => `${m[1]} pista${m[1] == 1 ? "" : "s"} a continuación`, (m) => `接下来播放 ${m[1]} 首`],
  [/^(\d+) pistes? ajoutées? à la file$/, (m) => `${m[1]} track${m[1] == 1 ? "" : "s"} added to the queue`, (m) => `${m[1]} pista${m[1] == 1 ? " añadida" : "s añadidas"} a la cola`, (m) => `已将 ${m[1]} 首添加到队列`],
  [/^(\d+) pistes? en lecture$/, (m) => `Playing ${m[1]} track${m[1] == 1 ? "" : "s"}`, (m) => `Reproduciendo ${m[1]} pista${m[1] == 1 ? "" : "s"}`, (m) => `正在播放 ${m[1]} 首`],
  [/^Image du disque de « (.*) », enregistrée dans son dossier$/, (m) => `Disc image for “${m[1]}”, saved in its folder`, (m) => `Imagen del disco de «${m[1]}», guardada en su carpeta`, (m) => `“${m[1]}”的唱片图像，将保存在其文件夹中`],
  [/^Image du disque ajoutée à « (.*) »$/, (m) => `Disc image added to “${m[1]}”`, (m) => `Imagen del disco añadida a «${m[1]}»`, (m) => `已为“${m[1]}”添加唱片图像`],
  [/^Impossible d'enregistrer l'image : (.*)$/s, (m, p) => `Couldn't save the image: ${p(m[1])}`, (m, p) => `No se pudo guardar la imagen: ${p(m[1])}`, (m, p) => `无法保存图像：${p(m[1])}`],
  [/^Platine (\S+) est disponible$/, (m) => `Platine ${m[1]} is available`, (m) => `Platine ${m[1]} está disponible`, (m) => `Platine ${m[1]} 现已推出`],
  [/^Version (\S*)\.$/, (m) => `Version ${m[1]}.`, (m) => `Versión ${m[1]}.`, (m) => `版本 ${m[1]}。`],
  [/^Platine (\S+) · vous avez la (\S+)$/, (m) => `Platine ${m[1]} · you have ${m[2]}`, (m) => `Platine ${m[1]} · tienes la ${m[2]}`, (m) => `Platine ${m[1]} · 当前版本 ${m[2]}`],
  [/^La mise à jour a échoué : (.*)\. Rien n'a été changé\.$/s, (m, p) => `The update failed: ${p(m[1])}. Nothing was changed.`, (m, p) => `La actualización falló: ${p(m[1])}. No se cambió nada.`, (m, p) => `更新失败：${p(m[1])}。未做任何更改。`],
  [/^Téléchargement… (\d+) %$/, (m) => `Downloading… ${m[1]}%`, (m) => `Descargando… ${m[1]} %`, (m) => `正在下载… ${m[1]}%`],
  [/^Analyse ([\d\s ]+) \/ ([\d\s ]+)$/, (m) => `Scanning ${m[1].replace(/\s/g, ",")} / ${m[2].replace(/\s/g, ",")}`, (m) => `Analizando ${m[1]} / ${m[2]}`, (m) => `正在扫描 ${m[1].replace(/\s/g, "")} / ${m[2].replace(/\s/g, "")}`],
  // Gravure
  [/^Ce format impose (.+) en mono\.$/, (m, p) => `This format requires ${p(m[1])} mono.`, (m) => `Este formato impone ${m[1]} en mono.`, (m, p) => `此格式要求 ${p(m[1])} 单声道。`],
  [/^Étiquettes des (\d+) copies$/, (m) => `Tags of the ${m[1]} copies`, (m) => `Etiquetas de las ${m[1]} copias`, (m) => `${m[1]} 个副本的标签`],
  [/^Retirer (\d+) fichiers de la liste$/, (m) => `Remove ${m[1]} files from the list`, (m) => `Quitar ${m[1]} archivos de la lista`, (m) => `从列表中移除 ${m[1]} 个文件`],
  [/^Les (\d+) fichiers? sont seulement retirés de la liste de conversion\. Rien n'est effacé de votre ordinateur\.$/, (m) => `The ${m[1]} file${m[1] == 1 ? " is" : "s are"} only removed from the conversion list. Nothing is deleted from your computer.`, (m) => `${m[1] == 1 ? "El archivo solo se quita" : `Los ${m[1]} archivos solo se quitan`} de la lista de conversión. No se borra nada de tu equipo.`, (m) => `这 ${m[1]} 个文件只会从转换列表中移除，不会从你的电脑上删除任何内容。`],
  [/^Les changements d'étiquettes préparés pour (\d+) fichiers? seront perdus\.$/, (m) => `The tag changes prepared for ${m[1]} file${m[1] == 1 ? "" : "s"} will be lost.`, (m) => `Se perderán los cambios de etiquetas preparados para ${m[1]} archivo${m[1] == 1 ? "" : "s"}.`, (m) => `为 ${m[1]} 个文件准备的标签更改将会丢失。`],
  [/^(\d+) sur (\d+)$/, (m) => `${m[1]} of ${m[2]}`, (m) => `${m[1]} de ${m[2]}`, (m) => `${m[1]} / ${m[2]}`],
  [/^vers (.+)$/, (m) => `to ${m[1]}`, (m) => `a ${m[1]}`, (m) => `到 ${m[1]}`],
  [/^Convertir (\d+) copies$/, (m) => `Convert ${m[1]} copies`, (m) => `Convertir ${m[1]} copias`, (m) => `转换 ${m[1]} 个副本`],
  [/^Convertir (\d+) copies \?$/, (m) => `Convert ${m[1]} copies?`, (m) => `¿Convertir ${m[1]} copias?`, (m) => `转换 ${m[1]} 个副本？`],
  [/^changements sur (\d+) fichiers?$/, (m) => `changes on ${m[1]} file${m[1] == 1 ? "" : "s"}`, (m) => `cambios en ${m[1]} archivo${m[1] == 1 ? "" : "s"}`, (m) => `${m[1]} 个文件有更改`],
  [/^(\d+) sélectionnés? sur (\d+)$/, (m) => `${m[1]} selected of ${m[2]}`, (m) => `${m[1]} seleccionado${m[1] == 1 ? "" : "s"} de ${m[2]}`, (m) => `已选 ${m[1]} / ${m[2]}`],
  [/^(\d+) fichiers sélectionnés$/, (m) => `${m[1]} files selected`, (m) => `${m[1]} archivos seleccionados`, (m) => `已选择 ${m[1]} 个文件`],
  [/^Titre repris du nom de (\d+) fichiers?\.$/, (m) => `Title taken from the name of ${m[1]} file${m[1] == 1 ? "" : "s"}.`, (m) => `Título tomado del nombre de ${m[1]} archivo${m[1] == 1 ? "" : "s"}.`, (m) => `已从 ${m[1]} 个文件名获取标题。`],
  [/^(\d+) pistes? numérotées? dans l'ordre de la liste\.$/, (m) => `${m[1]} track${m[1] == 1 ? "" : "s"} numbered in list order.`, (m) => `${m[1]} pista${m[1] == 1 ? " numerada" : "s numeradas"} en el orden de la lista.`, (m) => `已按列表顺序为 ${m[1]} 首曲目编号。`],
  [/^(\d+) fichiers? ajoutés? au Convertisseur\. Rien n'est converti avant votre confirmation\.$/, (m) => `${m[1]} file${m[1] == 1 ? "" : "s"} added to the Converter. Nothing is converted until you confirm.`, (m) => `${m[1]} archivo${m[1] == 1 ? " añadido" : "s añadidos"} al Convertidor. No se convierte nada hasta que confirmes.`, (m) => `已将 ${m[1]} 个文件添加到转换器。在你确认之前不会转换任何内容。`],
  [/^Les (\d+) fichiers d'origine restent verrouillés : ni modifiés, ni déplacés, ni supprimés\. Aucun fichier existant ne sera remplacé\.$/, (m) => `The ${m[1]} original files stay locked: not modified, moved or deleted. No existing file will be replaced.`, (m) => `Los ${m[1]} archivos originales siguen bloqueados: ni modificados, ni movidos, ni eliminados. No se reemplazará ningún archivo existente.`, (m) => `这 ${m[1]} 个原始文件保持锁定：不会被修改、移动或删除。不会覆盖任何现有文件。`],
  [/^Le fichier d'origine reste verrouillé : ni modifiés, ni déplacés, ni supprimés\. Aucun fichier existant ne sera remplacé\.$/, () => "The original file stays locked: not modified, moved or deleted. No existing file will be replaced.", () => "El archivo original sigue bloqueado: ni modificado, ni movido, ni eliminado. No se reemplazará ningún archivo existente.", () => "原始文件保持锁定：不会被修改、移动或删除。不会覆盖任何现有文件。"],
  [/^Copie : (.+)$/, (m) => `Copy: ${m[1]}`, (m) => `Copia: ${m[1]}`, (m) => `副本：${m[1]}`],
  [/^Mesure impossible : (.*)$/s, (m, p) => `Couldn't measure: ${p(m[1])}`, (m, p) => `No se pudo medir: ${p(m[1])}`, (m, p) => `无法测量：${p(m[1])}`],
  [/^Qualité (\d+) \((.+)\)$/, (m, p) => `Quality ${m[1]} (${p(m[2])})`, (m, p) => `Calidad ${m[1]} (${p(m[2])})`, (m, p) => `质量 ${m[1]}（${p(m[2])}）`],
  [/^Qualité (\d+)$/, (m) => `Quality ${m[1]}`, (m) => `Calidad ${m[1]}`, (m) => `质量 ${m[1]}`],
  [/^la destination est le dossier d'origine de « (.+) » : choisis un autre dossier$/, (m) => `the destination is the original folder of “${m[1]}”: choose another folder`, (m) => `el destino es la carpeta original de «${m[1]}»: elige otra carpeta`, (m) => `目标位置是“${m[1]}”的原始文件夹：请选择其他文件夹`],
  [/^C'est le dossier d'origine de « (.+) »\. Choisissez un autre dossier\.$/, (m) => `It's the original folder of “${m[1]}”. Choose another folder.`, (m) => `Es la carpeta original de «${m[1]}». Elige otra carpeta.`, (m) => `这是“${m[1]}”的原始文件夹。请选择其他文件夹。`],
  [/^Ce dossier fait partie de votre bibliothèque \((.+)\)\. Les copies vont ailleurs, pour ne jamais se mêler à vos originaux\.$/s, (m) => `This folder is part of your library (${m[1]}). Copies go elsewhere, so they never mix with your originals.`, (m) => `Esta carpeta forma parte de tu biblioteca (${m[1]}). Las copias van a otro lugar, para no mezclarse nunca con tus originales.`, (m) => `此文件夹属于你的音乐库（${m[1]}）。副本会放到其他位置，绝不与原始文件混在一起。`],
  [/^téléchargement impossible(.*)$/s, (m) => `download failed${m[1]}`, (m) => `no se pudo descargar${m[1]}`, (m) => `下载失败${m[1]}`],
  [/^téléchargement interrompu(.*)$/s, (m) => `download interrupted${m[1]}`, (m) => `descarga interrumpida${m[1]}`, (m) => `下载中断${m[1]}`],
  [/^GitHub a répondu (\d+)$/, (m) => `GitHub responded ${m[1]}`, (m) => `GitHub respondió ${m[1]}`, (m) => `GitHub 返回 ${m[1]}`],
  [/^Erreur : (.*)$/s, (m, p) => `Error: ${p(m[1])}`, (m, p) => `Error: ${p(m[1])}`, (m, p) => `错误：${p(m[1])}`],
  // bilans « 3 copies converties, 1 erreur. »
  [/^(\d+ [^,]+(?:, \d+ [^,]+)*)\.$/, (m, p) => m[1].split(", ").map(p).join(", ") + ".", (m, p) => m[1].split(", ").map(p).join(", ") + ".", (m, p) => m[1].split(", ").map(p).join("，") + "。"],
];

/* Pluriels : mot français après le nombre → [singulier, pluriel] (ou fonction pour le chinois). */
const N = {
  en: { disque: ["disc", "discs"], disques: ["disc", "discs"], piste: ["track", "tracks"], pistes: ["track", "tracks"], album: ["album", "albums"], albums: ["album", "albums"], fichier: ["file", "files"], fichiers: ["file", "files"], "résultat": ["result", "results"], "résultats": ["result", "results"], copie: ["copy", "copies"], copies: ["copy", "copies"], erreur: ["error", "errors"], erreurs: ["error", "errors"], "pas convertie": ["not converted", "not converted"], "pas converties": ["not converted", "not converted"], "annulée": ["cancelled", "cancelled"], "annulées": ["cancelled", "cancelled"], "copie convertie": ["copy converted", "copies converted"], "copies converties": ["copy converted", "copies converted"], "sélectionné": ["selected", "selected"], "sélectionnés": ["selected", "selected"] },
  es: { disque: ["disco", "discos"], disques: ["disco", "discos"], piste: ["pista", "pistas"], pistes: ["pista", "pistas"], album: ["álbum", "álbumes"], albums: ["álbum", "álbumes"], fichier: ["archivo", "archivos"], fichiers: ["archivo", "archivos"], "résultat": ["resultado", "resultados"], "résultats": ["resultado", "resultados"], copie: ["copia", "copias"], copies: ["copia", "copias"], erreur: ["error", "errores"], erreurs: ["error", "errores"], "pas convertie": ["no convertida", "no convertidas"], "pas converties": ["no convertida", "no convertidas"], "annulée": ["cancelada", "canceladas"], "annulées": ["cancelada", "canceladas"], "copie convertie": ["copia convertida", "copias convertidas"], "copies converties": ["copia convertida", "copias convertidas"], "sélectionné": ["seleccionado", "seleccionados"], "sélectionnés": ["seleccionado", "seleccionados"] },
  zh: (() => {
    const z = (fmt) => [fmt, fmt];
    return { disque: z("张碟"), disques: z("张碟"), piste: z("首曲目"), pistes: z("首曲目"), album: z("张专辑"), albums: z("张专辑"), fichier: z("个文件"), fichiers: z("个文件"), "résultat": z("个结果"), "résultats": z("个结果"), copie: z("个副本"), copies: z("个副本"), erreur: z("个错误"), erreurs: z("个错误"), "pas convertie": z("个未转换"), "pas converties": z("个未转换"), "annulée": z("个已取消"), "annulées": z("个已取消"), "copie convertie": z("个副本已转换"), "copies converties": z("个副本已转换"), "sélectionné": z("个已选"), "sélectionnés": z("个已选") };
  })(),
};
