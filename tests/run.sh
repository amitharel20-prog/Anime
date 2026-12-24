#!/usr/bin/env bash
# כל הבדיקות של האפליקציה. עובר רק אם הכל תקין.
set -euo pipefail
cd "$(dirname "$0")/.."
echo "== בדיקת תחביר =="
python3 - <<'PY'
import re
s=open('index.html',encoding='utf-8').read()
scripts=re.findall(r'<script>(.*?)</script>',s,re.S)
open('/tmp/app.js','w',encoding='utf-8').write(max(scripts,key=len))
PY
node --check /tmp/app.js
for f in sw.js i18n-en.js he-names.js; do node --check "$f"; done
echo "== בדיקת גרסה =="
v=$(grep -oP 'APP_VERSION = \K[0-9]+' index.html)
grep -q "\"v\":$v" version.json || { echo "version.json לא תואם ל-APP_VERSION $v"; exit 1; }
grep -q "anime-tracker-v$v" sw.js || { echo "sw.js לא תואם לגרסה $v"; exit 1; }
echo "== בדיקות מסכים (עברית/אנגלית, יום/לילה) =="
python3 tests/qa2.py
echo "== בדיקות עוזר AI =="
python3 tests/qa_ai.py
echo "== בדיקת פרקים TMDB =="
python3 tests/qa_tmdb.py
echo "ALL TESTS PASSED"
