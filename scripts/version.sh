#!/bin/bash
# Usage : scripts/version.sh 2.1.1  → met à jour app.go et assets/app.rc
set -e
V="$1"; [ -n "$V" ] || { echo "usage: $0 X.Y.Z"; exit 1; }
IFS=. read -r A B C <<< "$V"
cd "$(dirname "$0")/.."
sed -i.bak "s/^const appVersion = \".*\"/const appVersion = \"$V\"/" app.go
sed -i.bak -E "s/[0-9]+,[0-9]+,[0-9]+,0/$A,$B,$C,0/g; s/\"[0-9]+\.[0-9]+\.[0-9]+\"/\"$V\"/g" assets/app.rc
rm -f app.go.bak assets/app.rc.bak
grep -n "appVersion = " app.go; grep -n "$V" assets/app.rc
