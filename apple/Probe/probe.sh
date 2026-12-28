#!/bin/sh
# Bullet in den Simulatoren des Macs ausprobieren, mit einer Probe-Seite statt des Webspace
# (server.mjs) und einem erfundenen Journal. Alles bleibt still. Aufruf im Projektordner:
#   sh apple/Probe/probe.sh seite        die Seite bauen (npm)
#   sh apple/Probe/probe.sh bauen        App, Widgets und Uhr für die Simulatoren bauen
#   sh apple/Probe/probe.sh server       die Probe-Seite starten (läuft, bis „ende“ kommt)
#   sh apple/Probe/probe.sh an ipad      Simulator starten und Bullet hineinlegen (ipad, iphone, uhr)
#   sh apple/Probe/probe.sh auf ipad     Bullet öffnen (mit einer Adresse dahinter: diese)
#   sh apple/Probe/probe.sh bild ipad x  Bildschirmfoto nach apple/build/x.png
#   sh apple/Probe/probe.sh aus ipad     Simulator ausschalten
#   sh apple/Probe/probe.sh ende         alles ausschalten und wegräumen
set -e
cd "$(dirname "$0")/../.."
BAU=apple/build
KENNUNG=$(sed -n 's/^KENNUNG = //p' apple/Bullet.xcconfig)
ADRESSE=http://localhost:8790/bullet/

# (die Kennung des neuesten Simulators mit diesem Namen)
geraet() {
  case "$1" in
    ipad) NAME="iPad Pro 13-inch" ;;
    iphone) NAME="iPhone Air" ;;
    uhr) NAME="Apple Watch Series" ;;
    *) echo "Welches Gerät? ipad, iphone oder uhr" >&2; exit 1 ;;
  esac
  xcrun simctl list devices available -j | node -e '
    const all = JSON.parse(require("fs").readFileSync(0)).devices;
    const number = (k) => k.replace(/^.*?(\d+)-(\d+).*$/, "$1.$2");
    const found = Object.keys(all).sort((a, b) => number(b) - number(a)).flatMap((k) => all[k]).find((d) => d.name.startsWith(process.argv[1]));
    if (!found) { console.error(`Kein Simulator „${process.argv[1]}“ da`); process.exit(1); }
    console.log(found.udid);' "$NAME"
}

case "$1" in
  seite)
    npm ci --no-audit --no-fund --silent
    npm run build --silent | tail -3
    ;;
  bauen)
    mkdir -p "$BAU"
    # (die Uhr und ihre Widgets stecken in der App des iPhones und werden mitgebaut)
    if xcodebuild -project apple/Bullet.xcodeproj -scheme Bullet -configuration Debug \
      -destination "platform=iOS Simulator,id=$(geraet iphone)" -derivedDataPath "$BAU" \
      BULLET_ADRESSE=$ADRESSE build > "$BAU/bau.txt" 2>&1; then echo "gebaut"; else echo "FEHLER"; fi
    grep -E "error:|warning:.*\.swift|\.swift:[0-9]+:[0-9]+: (error|warning)" "$BAU/bau.txt" | sed "s#$PWD/##" | sort -u | head -${2:-60}
    ;;
  server)
    mkdir -p "$BAU"
    exec node apple/Probe/server.mjs 8790 > "$BAU/server.txt" 2>&1
    ;;
  an)
    UDID=$(geraet "$2")
    xcrun simctl boot "$UDID" 2>/dev/null || true
    xcrun simctl bootstatus "$UDID" -b > /dev/null
    if [ "$2" = uhr ]; then
      xcrun simctl install "$UDID" "$BAU/Build/Products/Debug-watchsimulator/BulletWatch.app"
    else
      xcrun simctl install "$UDID" "$BAU/Build/Products/Debug-iphonesimulator/Bullet.app"
    fi
    echo "Bullet liegt auf $2"
    ;;
  auf)
    UDID=$(geraet "$2")
    if [ -n "$3" ]; then xcrun simctl openurl "$UDID" "$3"
    elif [ "$2" = uhr ]; then xcrun simctl launch --terminate-running-process "$UDID" "$KENNUNG.watchkitapp"
    else xcrun simctl launch --terminate-running-process "$UDID" "$KENNUNG"; fi
    ;;
  bild)
    xcrun simctl io "$(geraet "$2")" screenshot "$BAU/$3.png" 2>/dev/null
    echo "$BAU/$3.png"
    ;;
  aus)
    xcrun simctl shutdown "$(geraet "$2")" 2>/dev/null || true
    ;;
  ende)
    for g in ipad iphone uhr; do
      xcrun simctl uninstall "$(geraet $g)" "$KENNUNG" 2>/dev/null || true
      xcrun simctl shutdown "$(geraet $g)" 2>/dev/null || true
    done
    pkill -f "apple/Probe/server.mjs" 2>/dev/null || true
    rm -rf "$BAU"
    ;;
  *) sed -n '2,13p' "$0" ;;
esac
