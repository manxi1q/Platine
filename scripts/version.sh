#!/bin/bash
# Usage : scripts/version.sh 2.6.0.1 (ou 2.7.0) → met à jour app.go et assets/app.rc
set -e
V="$1"; [ -n "$V" ] || { echo "usage: $0 X.Y.Z[.W]"; exit 1; }
IFS=. read -r A B C D <<< "$V"; D=${D:-0}
cd "$(dirname "$0")/.."
sed -i.bak "s/^const appVersion = \".*\"/const appVersion = \"$V\"/" app.go
sed -i.bak -E "s/[0-9]+,[0-9]+,[0-9]+,[0-9]+/$A,$B,$C,$D/g; s/\"[0-9]+\.[0-9]+\.[0-9]+(\.[0-9]+)?\"/\"$V\"/g" assets/app.rc
rm -f app.go.bak assets/app.rc.bak
grep -n "appVersion = " app.go; grep -n "$V" assets/app.rc
