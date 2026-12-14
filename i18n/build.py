import json, sys
import os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from data1 import T as T1
from data2 import T as T2
T=T1+T2
d={'en':{},'es':{},'zh':{}}
for row in T:
    fr,en,es,zh=row
    for k,v in (('en',en),('es',es),('zh',zh)):
        if fr in d[k] and d[k][fr]!=v: print('doublon différent:',fr,'|',d[k][fr],'|',v)
        d[k][fr]=v
pat=open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'patterns.js')).read()
js='''"use strict";
/* Platine — tables de traduction (générées par i18n/build.py ; source : français). */
window.I18N_DATA = (() => {
const dict = %s;
%s
const pats = { en: P.map((x) => [x[0], x[1]]), es: P.map((x) => [x[0], x[2]]), zh: P.map((x) => [x[0], x[3]]) };
return { dict, pats, nouns: N };
})();
''' % (json.dumps(d, ensure_ascii=False, indent=0), pat)
open(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'frontend', 'dist', 'i18n-data.js'), 'w').write(js)
print(len(T), 'entrées')
