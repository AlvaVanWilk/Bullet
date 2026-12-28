#!/bin/sh
# What the workflow "Apps prüfen" does on a Mac of GitHub's.
cd "$(dirname "$0")/../.."
mkdir -p apple/build/bilder
ls -d /Applications/Xcode*.app
XCODE=$(ls -d /Applications/Xcode_*.app | grep -v -i beta | sort -V | tail -1)
export DEVELOPER_DIR="$XCODE/Contents/Developer"
xcodebuild -version
xcodebuild -showsdks | grep -i simulator
xcrun simctl list runtimes
xcrun simctl list devices available | grep -E "^--|iPhone 1[67]|iPhone Air|iPad Pro|Series|Ultra" | head -60
df -h / | tail -1
echo "== Kern"
swift test --package-path apple/BulletCore 2>&1 | grep -E "error|✘|↳|Test run" | tail -30
echo "== Bauen"
xcodebuild -project apple/Bullet.xcodeproj -scheme Bullet -configuration Debug \
  -destination "generic/platform=iOS Simulator" -derivedDataPath apple/build ARCHS=arm64 \
  BULLET_ADRESSE=http://localhost:8790/bullet/ build > apple/build/bau.txt 2>&1
echo "xcodebuild: $?"
grep -E "error:|\.swift:[0-9]+:[0-9]+: warning" apple/build/bau.txt | sed "s#$PWD/##" | sort -u | head -120
tail -5 apple/build/bau.txt
exit 0
