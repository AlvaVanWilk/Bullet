# Bullet als App: iPhone, iPad und Apple Watch

Vier Teile, alle mit demselben Journal wie die Web-App (sie gleichen sich über den eigenen
Webspace ab, iPhone und Uhr zusätzlich direkt miteinander):

- **iPhone und iPad:** Bullet wie gewohnt, nur als richtige App. Dazu kommt, was eine
  Webseite nicht kann: Widgets, Erinnerungen an Deadlines direkt vom Gerät, Siri ohne
  Kurzbefehl, die Uhr.
- **Widgets:** „Heute“ (klein bis sehr groß, zum Abhaken; auch für den Sperrbildschirm) und
  „Masterliste“.
- **Apple Watch:** drei Seiten nebeneinander: heute, Masterliste, Training. Abhaken,
  hineinschreiben (sprechen, kritzeln oder tippen), Sätze mit der Krone eintragen.
- **Zifferblatt:** was heute offen ist.

## Aufspielen

Einmal vorbereiten:

1. In Xcode unter **Einstellungen → Accounts** (Apple-Konten) mit der eigenen Apple-ID
   anmelden. Das kostenlose Konto reicht.
2. Neben dieser Datei eine Datei `Eigenes.xcconfig` anlegen, mit einer Zeile:
   `DEVELOPMENT_TEAM = …` (die zehn Zeichen der eigenen Team-ID; sie steht in Xcode beim
   Konto). Die Datei bleibt auf dem Mac, sie kommt nicht ins Repository.
3. iPhone bzw. iPad mit dem Kabel anschließen, entsperren, „Vertrauen“ antippen und unter
   **Einstellungen → Datenschutz & Sicherheit → Entwicklermodus** diesen einschalten (das
   Gerät startet dabei neu). Der Schalter erscheint erst, wenn Xcode das Gerät einmal gesehen
   hat (Xcode → Window → **Devices and Simulators**). Die Uhr steht dort unter ihrem iPhone;
   auch auf ihr den Entwicklermodus einschalten.

Dann im Finder **`aufspielen.command`** doppelt anklicken. Beim allerersten Mal fragt das
Gerät nach: **Einstellungen → Allgemein → VPN und Geräteverwaltung** → die eigene Apple-ID
antippen → vertrauen. Später geht es ohne Kabel, wenn das Gerät im selben WLAN ist.

Ist die Uhr in der Nähe, spielt der Mac sie gleich mit auf. Sonst bringt das iPhone ihr die App
mit: dort in der App **Watch** ganz unten bei „Bullet“ auf **Installieren**. Beim allerersten Mal
sollte die Uhr dabei sein, damit Apple sie als eigenes Gerät kennt.

## Jede Woche neu

Mit dem kostenlosen Apple-Konto öffnet iOS eine selbst gebaute App nur **sieben Tage** lang.
Danach muss sie neu aufgespielt werden: `aufspielen.command` noch einmal doppelt anklicken.
Was in Bullet steht, bleibt dabei. Der Mac kann das auch allein:

    apple/aufspielen.command --automatisch

Dann sieht er dreimal am Tag nach und spielt Bullet neu auf, wenn auf einem Gerät weniger als
vier Tage übrig sind (Mac an, Gerät im selben WLAN). Ist es zwei Tage vorher noch nicht
gelungen, erscheint am Mac eine Mitteilung. `--automatisch-aus` beendet das.

Außerdem gelten mit dem kostenlosen Konto Grenzen: höchstens drei Geräte (iPhone, iPad und Uhr
sind drei) und höchstens drei eigene Apps auf einem Gerät. Mit dem
bezahlten Entwicklerkonto (99 € im Jahr) läuft eine App ein Jahr, und sie kann über TestFlight
oder den App Store kommen.

## Erinnerungen an Deadlines

In der App: Zahnrad → **Kalender → Erinnerung an Deadlines, auf diesem Gerät**: am Vortag, am
Tag selbst oder beides, jeweils mit eigener Uhrzeit. Sie kommen auch ohne Netz; unter der
Mitteilung stehen „erledigt“ und „auf morgen“. Damit nicht auch Google Kalender klingelt,
gleich darunter „keine“ wählen.

## Siri

„Neue Aufgabe in Bullet“ – Siri fragt, was in die Liste soll. „Wichtig“ am Anfang macht sie
wichtig. „Was steht heute in Bullet?“ liest den Tag vor. Beides gibt es auch in der App
Kurzbefehle, für die Aktionstaste und auf der Uhr.

## Aufbau

| Ort | Inhalt |
| --- | --- |
| `BulletCore/` | die Regeln der Web-App noch einmal in Swift, dazu Speicher und Abgleich. Damit beide nie auseinanderlaufen, schreibt `tests/unit/apple.test.ts` hunderte erfundene Journale samt Ergebnis auf, und `swift test` rechnet sie nach. |
| `App/` | iPhone und iPad: die Seite in einem Rahmen (`PageController`), was Seite und App einander sagen (`PageTalk`, auf der anderen Seite `src/native.ts`), Anmeldung mit Google (`SignIn`) |
| `Widgets/`, `SharedWidgets/` | Widgets für iPhone und iPad; die kleinen Formen teilen sie mit der Uhr |
| `Watch/`, `WatchWidgets/` | die Uhr und ihr Zifferblatt |
| `Shared/`, `SharedApps/`, `SharedPhone/` | was mehrere Teile brauchen: Journal und Abgleich (`Hub`), Papier und Stift, Siri, Verbindung zur Uhr, Erinnerungen |
| `Probe/` | alles in den Simulatoren ausprobieren, gegen eine Probe-Seite mit erfundenem Journal. GitHub macht das bei jeder Änderung von selbst (Ablauf „Apps prüfen“), am eigenen Mac geht es mit `probe.sh`. |

Schriften, Icons und Zeichnungen kommen aus der Web-App: `scripts/apple-fonts.py`,
`scripts/icons.cjs`, und
`APPLE_FIXTURES=write npx vitest run tests/unit/apple.test.ts` schreibt Regeln und
Zeichnungen neu auf, wenn sich dort etwas geändert hat.
