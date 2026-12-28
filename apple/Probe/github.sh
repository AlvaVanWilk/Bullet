#!/bin/bash
# What the workflow "Apps prüfen" does on a Mac of GitHub's: builds the apps and tries them
# in the simulators against the stand-in server. Pictures land in apple/build/bilder.
#   bash apple/Probe/github.sh [ipad] [iphone] [uhr]
cd "$(dirname "$0")/../.."
ROOT=$PWD
BUILD=$ROOT/apple/build
PICTURES=$BUILD/bilder
ID=de.alva-van-wilk.bullet
mkdir -p "$PICTURES"
WHAT="${*:-ipad iphone uhr}"
XCODE=$(ls -d /Applications/Xcode_*.app | grep -v -i beta | sort -V | tail -1)
export DEVELOPER_DIR="$XCODE/Contents/Developer"
xcodebuild -version | sed -n 1p
failed=0

say() { echo; echo "== $* ($(date +%H:%M:%S))"; }
problems() { grep -E "error:|\.swift:[0-9]+:[0-9]+: warning" "$1" | sed "s#$ROOT/##" | sort -u | head -80; }

if [[ " $WHAT " == *" ipad "* ]]; then
  say Kern
  swift test --package-path apple/BulletCore 2>&1 | grep -E "error|✘|↳ .*:|Test run" | tail -30
fi

say Seite
npm ci --no-audit --no-fund --silent && npm run build --silent | tail -2
node apple/Probe/server.mjs 8790 > "$BUILD/server.txt" 2>&1 &

say Bauen
xcodebuild -project apple/Bullet.xcodeproj -scheme Bullet -configuration Debug -destination "generic/platform=iOS Simulator" \
  -derivedDataPath "$BUILD" ARCHS=arm64 BULLET_ADRESSE=http://localhost:8790/bullet/ build > "$BUILD/bau.txt" 2>&1 || { echo "nicht gebaut"; failed=1; }
problems "$BUILD/bau.txt"
[ $failed = 1 ] && { tail -40 "$BUILD/bau.txt"; exit 1; }
APP=$BUILD/Build/Products/Debug-iphonesimulator/Bullet.app
WATCHAPP=$BUILD/Build/Products/Debug-watchsimulator/BulletWatch.app
for t in ProbePhone:iOS ProbeWatch:watchOS; do
  xcodebuild -project apple/Probe/Probe.xcodeproj -scheme ${t%:*} -destination "generic/platform=${t#*:} Simulator" \
    -derivedDataPath "$BUILD/probe" ARCHS=arm64 build-for-testing > "$BUILD/probe-${t%:*}.txt" 2>&1 || { echo "${t%:*} nicht gebaut"; problems "$BUILD/probe-${t%:*}.txt"; tail -15 "$BUILD/probe-${t%:*}.txt"; failed=1; }
done

newest() { xcrun simctl list devices available -j | node -e '
  const all = JSON.parse(require("fs").readFileSync(0)).devices;
  const [os, name] = process.argv.slice(1);
  const keys = Object.keys(all).filter((k) => k.includes(os)).sort((a, b) => a.localeCompare(b, "en", { numeric: true })).reverse();
  for (const k of keys) { const d = all[k].find((x) => x.name.startsWith(name)); if (d) { console.log(d.udid); break; } }' "$1" "$2"; }

start() { # UDID: started in German
  xcrun simctl boot "$1"; xcrun simctl bootstatus "$1" -b > /dev/null
  xcrun simctl spawn "$1" defaults write -g AppleLanguages -array de-DE
  xcrun simctl spawn "$1" defaults write -g AppleLocale -string de_DE
  xcrun simctl shutdown "$1"; xcrun simctl boot "$1"; xcrun simctl bootstatus "$1" -b > /dev/null
}

probe() { # scheme, UDID, name, and which of its probes
  TEST_RUNNER_BILDER="$PICTURES" xcodebuild -project apple/Probe/Probe.xcodeproj -scheme "$1" -destination "id=$2" -derivedDataPath "$BUILD/probe" \
    "${@:4}" test-without-building > "$BUILD/$3.txt" 2>&1 || failed=1
  grep -E "Test Case.*(passed|failed)|error:|\*\* |^on the screen: " "$BUILD/$3.txt" | cut -c1-420
}

said() { # UDID, process: what went wrong in it, as the system noted it
  xcrun simctl spawn "$1" log show --last 25m --style compact --predicate "process BEGINSWITH \"$2\" AND (messageType == error OR messageType == fault)" 2>/dev/null \
    | cut -c1-330 | sed -E 's/^[0-9-]+ [0-9:.]+ //' | sort | uniq -c | sort -rn | head -"${3:-25}"
}

noted() { # UDID: how far a tick in a widget came, and what the system says of it
  xcrun simctl spawn "$1" log show --last 25m --style compact --predicate 'subsystem == "bullet.probe" OR eventMessage CONTAINS "TickIntent"' 2>/dev/null | cut -c1-300 | tail -25
  ls -t ~/Library/Logs/DiagnosticReports 2>/dev/null | grep -i bullet | head -5
}

# The daemons with which an iPhone and a Watch talk do not all start by themselves in simulators.
befriend() { # iPhone, Watch
  local at of
  at="$(xcrun simctl getenv "$1" IPHONE_SIMULATOR_ROOT)/System/Library/NanoLaunchDaemons"
  of="$(xcrun simctl getenv "$2" IPHONE_SIMULATOR_ROOT)/System/Library/NanoLaunchDaemonsAltAccount"
  for d in nanoappregistryd appconduitd companionappd pairedsyncd; do xcrun simctl spawn "$1" launchctl load -F "$at/com.apple.$d.plist"; done
  xcrun simctl spawn "$2" launchctl load -F "$of/com.apple.appconduitd.plist"
  sleep 20
}

anew() { curl -s "http://localhost:8790/bullet/api.php?action=begin" > /dev/null; }
# (the keyboard of the device, not the one of the Mac)
defaults write com.apple.iphonesimulator ConnectHardwareKeyboard -bool false

if [[ " $WHAT " == *" ipad "* ]]; then
  say iPad
  PAD=$(newest iOS "iPad Pro 13-inch")
  start "$PAD"; xcrun simctl install "$PAD" "$APP"
  probe ProbePhone "$PAD" ipad -skip-testing:ProbePhone/PhoneProbe/test9FromWatch
  said "$PAD" Bullet
  noted "$PAD"
  xcrun simctl shutdown "$PAD"
fi
if [[ " $WHAT " == *" iphone "* || " $WHAT " == *" uhr "* ]]; then
  say iPhone
  PHONE=$(newest iOS "iPhone Air"); WATCH=$(newest watchOS "Apple Watch Series 11 (42mm)")
  xcrun simctl pair "$WATCH" "$PHONE"
  xcrun simctl list pairs
  anew
  start "$PHONE"; xcrun simctl install "$PHONE" "$APP"
  # (for the Watch alone the iPhone only signs in)
  WHICH=-skip-testing:ProbePhone/PhoneProbe/test9FromWatch
  [[ " $WHAT " == *" iphone "* ]] || WHICH=-only-testing:ProbePhone/PhoneProbe/test1SignIn
  probe ProbePhone "$PHONE" iphone "$WHICH"
  said "$PHONE" Bullet
  noted "$PHONE"
fi
if [[ " $WHAT " == *" uhr "* ]]; then
  say Uhr
  start "$WATCH"
  # (the iPhone notices its Watch when it starts beside it)
  xcrun simctl shutdown "$PHONE"; xcrun simctl boot "$PHONE"; xcrun simctl bootstatus "$PHONE" -b > /dev/null
  befriend "$PHONE" "$WATCH"
  xcrun simctl install "$WATCH" "$WATCHAPP"; xcrun simctl install "$PHONE" "$APP"
  sleep 5; xcrun simctl spawn "$PHONE" launchctl kickstart -k user/501/com.apple.wcd; sleep 2
  xcrun simctl list pairs | grep -A2 "active, connected"
  xcrun simctl launch --terminate-running-process "$PHONE" $ID
  probe ProbeWatch "$WATCH" uhr
  said "$WATCH" Bullet
  said "$PHONE" Bullet 12
  probe ProbePhone "$PHONE" iphone-uhr -only-testing:ProbePhone/PhoneProbe/test9FromWatch
fi

say Server
tail -60 "$BUILD/server.txt"
for f in "$PICTURES"/*.png; do sips -Z 1500 -s format jpeg -s formatOptions 70 "$f" --out "${f%.png}.jpg" > /dev/null && rm "$f"; done
ls -la "$PICTURES"
for f in ipad iphone uhr iphone-uhr; do [ -f "$BUILD/$f.txt" ] && cp "$BUILD/$f.txt" "$PICTURES/$f.txt"; done
xcrun simctl shutdown all
exit $failed
