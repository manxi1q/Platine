# Traductions

L'interface est écrite en français. `frontend/dist/i18n.js` la traduit à l'affichage avec les tables de `frontend/dist/i18n-data.js`, générées par :

    python3 i18n/build.py

- `data1.py`, `data2.py` : textes fixes (français, anglais, espagnol, chinois simplifié)
- `patterns.js` : phrases avec des nombres ou des noms, et pluriels

Langues : français, anglais (par défaut si la langue du système n'est pas offerte), espagnol, chinois simplifié.
