#!/usr/bin/env python3
"""Spielt Bullet auf iPhone, iPad und Apple Watch, die am Kabel hängen oder im selben WLAN sind.
Doppelklick im Finder genügt. (Ist die Uhr gerade nicht zu erreichen, bringt ihr das iPhone die App.)

Mit dem kostenlosen Apple-Konto öffnet iOS eine App nur sieben Tage lang; danach muss sie neu
aufgespielt werden (alles, was in Bullet steht, bleibt dabei).

  --bei-bedarf        nur, wenn auf einem Gerät weniger als vier Tage übrig sind
  --automatisch       ab jetzt sieht der Mac dreimal am Tag selbst nach (mit --bei-bedarf)
  --automatisch-aus   damit wieder aufhören
"""
import datetime
import json
import os
import plistlib
import re
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
BUILD = os.path.join(HERE, 'build', 'geraet')
LOG = os.path.join(BUILD, 'protokoll.txt')
NOTE = os.path.join(BUILD, 'aufgespielt.json')
# what is built for a device, and where it lies then
KINDS = {
    'iPhone': ('Bullet', 'Release-iphoneos/Bullet.app'),
    'iPad': ('Bullet', 'Release-iphoneos/Bullet.app'),
    'Watch': ('BulletWatch', 'Release-watchos/BulletWatch.app'),
}
JOB = 'de.alva-van-wilk.bullet.aufspielen'
JOB_FILE = os.path.expanduser(f'~/Library/LaunchAgents/{JOB}.plist')
PROFILES = [os.path.expanduser(p) for p in (
    '~/Library/Developer/Xcode/UserData/Provisioning Profiles', '~/Library/MobileDevice/Provisioning Profiles')]
NOW = datetime.datetime.now()
UTC_NOW = datetime.datetime.now(datetime.timezone.utc).replace(tzinfo=None)
# (each time a higher one: like that the Watch takes over the app the iPhone brings along)
VERSION = f'{NOW:%y%m%d}.{NOW.hour * 100 + NOW.minute}'
WEEKDAYS = ['Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag', 'Sonntag']

# what Xcode and the devices say, and what to do about it
HINTS = [
    (r'No Account for Team|No Accounts|requires a development team|No signing certificate',
     'Xcode kennt das Apple-Konto nicht: in Xcode unter Einstellungen → Accounts (Apple-Konten) anmelden. '
     'In apple/Eigenes.xcconfig muss das Team stehen (siehe apple/README.md).'),
    (r'[Dd]eveloper [Mm]ode', 'Auf dem Gerät: Einstellungen → Datenschutz & Sicherheit → Entwicklermodus einschalten, dann noch einmal.'),
    (r'maximum number of (apps|installed)|ApplicationVerificationFailed.*max|reached the maximum',
     'Mit dem kostenlosen Konto passen nur drei eigene Apps auf ein Gerät: dort eine andere löschen, dann noch einmal.'),
    (r'MismatchedApplicationIdentifier|does not match installed application',
     'Bullet liegt dort noch von einem anderen Apple-Team: auf dem Gerät löschen, dann noch einmal. '
     'Was in Bullet steht, kommt nach dem Anmelden wieder.'),
    (r'(device|passcode).*locked|[Uu]nlock', 'Das Gerät entsperren, dann noch einmal.'),
    (r'not paired|[Pp]airing|trust this', 'Das Gerät mit dem Kabel anschließen und auf ihm „Vertrauen“ antippen, dann noch einmal.'),
]


def run(*command, **more):
    with open(LOG, 'a') as log:
        log.write(f'\n$ {" ".join(command)}\n')
        log.flush()
        return subprocess.run(command, cwd=HERE, stdout=log, stderr=subprocess.STDOUT, **more).returncode == 0


def why(since):
    """The hint that fits what the log says from there on, or its last errors."""
    with open(LOG) as log:
        said = log.read()[since:]
    for pattern, hint in HINTS:
        if re.search(pattern, said):
            return hint
    errors = [line.strip() for line in said.splitlines() if 'error:' in line.lower()]
    return '\n'.join(dict.fromkeys(errors[-6:])) or f'Mehr dazu in {LOG}'


def devices():
    """The devices this Mac knows: name, kind, udid, and whether they are within reach."""
    listed = os.path.join(BUILD, 'geraete.json')
    run('xcrun', 'devicectl', 'list', 'devices', '--json-output', listed)
    with open(listed) as f:
        all_devices = json.load(f)['result']['devices']
    found = []
    for d in all_devices:
        hardware, link = d.get('hardwareProperties', {}), d.get('connectionProperties', {})
        kind = hardware.get('deviceType', '')
        if 'watch' in (kind + hardware.get('platform', '')).lower():
            kind = 'Watch'
        if kind not in KINDS or hardware.get('reality') == 'virtual':
            continue
        found.append({
            'name': d.get('deviceProperties', {}).get('name') or hardware.get('marketingName', 'Gerät'),
            'kind': kind,
            'udid': hardware['udid'],
            'near': link.get('pairingState') == 'paired' and link.get('tunnelState') != 'unavailable',
        })
    return found


def profile(path):
    """What stands in a provisioning profile (a plist inside a signature)."""
    with open(path, 'rb') as f:
        data = f.read()
    start, end = data.find(b'<?xml'), data.find(b'</plist>')
    return plistlib.loads(data[start:end + 8]) if start >= 0 else {}


def drop_old_profiles():
    """Xcode keeps using a profile until it ends: without the one of last time it fetches a new week."""
    with open(os.path.join(HERE, 'Bullet.xcconfig')) as f:
        app_id = re.search(r'^KENNUNG = (.+)$', f.read(), re.M).group(1).strip()
    for folder in PROFILES:
        for name in os.listdir(folder) if os.path.isdir(folder) else []:
            if not name.endswith('.mobileprovision'):
                continue
            path = os.path.join(folder, name)
            what = profile(path)
            mine = what.get('Entitlements', {}).get('application-identifier', '').split('.', 1)[-1]
            made = what.get('CreationDate')
            if (mine == app_id or mine.startswith(app_id + '.')) and made and UTC_NOW - made > datetime.timedelta(hours=12):
                os.remove(path)


def app_for(d):
    return os.path.join(BUILD, 'Build', 'Products', KINDS[d['kind']][1])


def ends(d):
    """Until when the app built for it may be opened."""
    until = profile(os.path.join(app_for(d), 'embedded.mobileprovision')).get('ExpirationDate')
    return until and until.replace(tzinfo=datetime.timezone.utc).astimezone().replace(tzinfo=None)


BY_PHONE = ('Bullet kommt auch vom iPhone auf die Uhr: dort in der App „Watch“ ganz unten bei „Bullet“ '
            'auf „Installieren“ tippen.')


def day(when):
    return f'{WEEKDAYS[when.weekday()]}, {when.day}.{when.month}., {when:%H:%M} Uhr'


def load_note():
    try:
        with open(NOTE) as f:
            return json.load(f)
    except (OSError, ValueError):
        return {}


SAID = set()


def failed(d, since):
    reason = why(since)
    print(f'{d["name"]}: hat nicht geklappt' + (', aus demselben Grund.' if reason in SAID else f'.\n{reason}\n'))
    SAID.add(reason)
    return False


def build(d):
    print(f'{d["name"]}: wird gebaut …', flush=True)
    since = os.path.getsize(LOG)
    return run('xcodebuild', '-project', 'Bullet.xcodeproj', '-scheme', KINDS[d['kind']][0], '-configuration', 'Release',
               '-destination', f'id={d["udid"]}', '-derivedDataPath', BUILD, '-quiet',
               '-allowProvisioningUpdates', '-allowProvisioningDeviceRegistration',
               f'CURRENT_PROJECT_VERSION={VERSION}', 'build') or failed(d, since)


def put_on(d, note):
    print(f'{d["name"]}: wird aufgespielt …', flush=True)
    since = os.path.getsize(LOG)
    if not run('xcrun', 'devicectl', 'device', 'install', 'app', '--device', d['udid'], app_for(d)):
        failed(d, since)
        if d['kind'] == 'Watch':
            print(BY_PHONE)
        return False
    until, is_first = ends(d), d['udid'] not in note
    note[d['udid']] = {'name': d['name'], 'bis': until.isoformat() if until else None}
    with open(NOTE, 'w') as f:
        json.dump(note, f, ensure_ascii=False, indent=1)
    print(f'{d["name"]}: fertig.' + (f' Läuft bis {day(until)}.' if until else ''))
    if is_first and d['kind'] != 'Watch':
        print('  Beim allerersten Mal auf dem Gerät: Einstellungen → Allgemein → VPN und Geräteverwaltung → '
              'die eigene Apple-ID antippen → vertrauen.')
    return True


def install(chosen, note):
    drop_old_profiles()
    # Built for the Watch first: only then the app the iPhone brings along may run on it as well.
    # Put on it last: its app belongs to the one on the iPhone.
    watches = [d for d in chosen if d['kind'] == 'Watch']
    built = [d for d in watches if build(d)]
    done = [d for d in chosen if d['kind'] != 'Watch' and build(d) and put_on(d, note)]
    done += [d for d in built if put_on(d, note)]
    return len(done) == len(chosen)


def left(udid, note):
    until = note.get(udid, {}).get('bis')
    return datetime.datetime.fromisoformat(until) - NOW if until else datetime.timedelta(0)


def when_needed():
    """Called by the Mac itself: says something only if there is something to do for a person."""
    note = load_note()
    known = [d for d in devices() if d['udid'] in note]
    due = [d for d in known if left(d['udid'], note) < datetime.timedelta(days=4)]
    near = [d for d in due if d['near']]
    if near:
        install(near, note)
    for d in due:
        rest = left(d['udid'], note)
        if rest < datetime.timedelta(days=2):
            until = NOW + rest
            words = f'Läuft auf „{d["name"]}“ bis {day(until)}. Das Gerät bitte entsperrt in die Nähe des Macs legen.'
            subprocess.run(['osascript', '-e', f'display notification {json.dumps(words, ensure_ascii=False)} with title "Bullet"'])


def automatic(on):
    subprocess.run(['launchctl', 'bootout', f'gui/{os.getuid()}/{JOB}'], stderr=subprocess.DEVNULL)
    if not on:
        if os.path.exists(JOB_FILE):
            os.remove(JOB_FILE)
        return print('Der Mac spielt Bullet nicht mehr von selbst auf.')
    os.makedirs(os.path.dirname(JOB_FILE), exist_ok=True)
    with open(JOB_FILE, 'wb') as f:
        plistlib.dump({
            'Label': JOB,
            'ProgramArguments': ['/usr/bin/python3', os.path.abspath(__file__), '--bei-bedarf'],
            'StartCalendarInterval': [{'Hour': h, 'Minute': 20} for h in (9, 14, 20)],
            'StandardOutPath': os.path.join(BUILD, 'automatisch.txt'),
            'StandardErrorPath': os.path.join(BUILD, 'automatisch.txt'),
            'ProcessType': 'Background',
        }, f)
    subprocess.run(['launchctl', 'bootstrap', f'gui/{os.getuid()}', JOB_FILE], check=True)
    print('Der Mac sieht ab jetzt dreimal am Tag nach und spielt Bullet rechtzeitig neu auf,\n'
          'wenn die Geräte im selben WLAN sind.')


def main():
    os.makedirs(BUILD, exist_ok=True)
    wish = sys.argv[1] if len(sys.argv) > 1 else ''
    if wish in ('--automatisch', '--automatisch-aus'):
        return automatic(wish == '--automatisch')
    open(LOG, 'w').close()
    if wish == '--bei-bedarf':
        return when_needed()
    if wish:
        return print(__doc__)
    if not os.path.exists(os.path.join(HERE, 'Eigenes.xcconfig')):
        sys.exit('Es fehlt noch apple/Eigenes.xcconfig mit dem eigenen Team (siehe apple/README.md).')
    known = devices()
    chosen = [d for d in known if d['near']]
    if not any(d['kind'] != 'Watch' for d in chosen):
        sys.exit('Kein iPhone oder iPad gefunden: mit dem Kabel anschließen, entsperren und „Vertrauen“ antippen.')
    is_done = install(chosen, load_note())
    for d in known:
        if d['kind'] == 'Watch' and not d['near']:
            print(f'{d["name"]}: gerade nicht zu erreichen. {BY_PHONE}')
    if not is_done:
        sys.exit(1)


main()
