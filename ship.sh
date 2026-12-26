#!/data/data/com.termux/files/usr/bin/bash
set -e
MSG="${1:-chore: update shimmy 3d}"
cd ~/shimmy
npm run build
git add -A
git diff --cached --quiet || git commit -m "$MSG"
git push origin main

RUN_ID=$(gh run list -R gudiyapandeymishra80-art/shimmy -L 1 --json databaseId -q '.[0].databaseId')
echo "Watching CI run: $RUN_ID"
gh run watch "$RUN_ID" -R gudiyapandeymishra80-art/shimmy

rm -rf ~/storage/downloads/shimmy-apk-new
mkdir -p ~/storage/downloads/shimmy-apk-new
gh run download "$RUN_ID" -R gudiyapandeymishra80-art/shimmy -n shimmy-debug-apk -D ~/storage/downloads/shimmy-apk-new
echo "Downloaded APK -> ~/storage/downloads/shimmy-apk-new/app-debug.apk"
termux-open ~/storage/downloads/shimmy-apk-new/app-debug.apk
