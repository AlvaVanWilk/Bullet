# Bullet

Bullet Journal als Web-App fürs iPad (vor allem quer). Optik und Gefühl von echtem
Papier, „nur magisch“: handgeschriebene Druckschrift, Fineliner-Boxen, Textmarker,
dicke Durchstreichungen, kurze Animationen, die den Arbeitsfluss nie bremsen.

Bedienung und Einrichtung: `README.md`.

## Feste Regeln (von der Nutzerin so gewünscht)

- Masterliste ist unstrukturiert, ohne Kästchen. Farbe der Kategorie als Schriftfarbe
  oder als Textmarker (Einstellung). Rotes, handgeschriebenes „!“ vor wichtigen Aufgaben
  (durchgestrichen verblasst es: erledigt ist nichts mehr wichtig).
- Ein „!“ beim Schreiben einer Aufgabe (vorne, hinten oder für sich stehend; nicht mitten im Wort) macht
  sie wichtig und verschwindet aus dem Text (`src/lib/bang.ts`, beim Anlegen und Umbenennen, überall;
  ebenso über Siri). Ein später weggelassenes „!“ nimmt „wichtig“ nicht zurück.
- Ein kleiner schwarzer Punkt vor einer Aufgabe der Masterliste heißt: Sie steht heute
  offen im Tag. Der Punkt verschwindet, wenn der Tag vorbei ist und sie nicht erledigt wurde.
- Ziehen schreibt immer nur hinüber. Das Original bleibt, auch im alten Tag. In die aktuelle
  Woche Gezogenes darf überall auf der Seite losgelassen werden (Kopf, frühere Tage, freies Papier)
  und landet in heute (heute leuchtet auf, `data-drop-glow`); in Tage ziehen geht ohnehin nur nach heute.
- Unter heute liegt eine gestrichelte Linie: Dort Geschriebenes wird eine neue Aufgabe
  der Masterliste und steht im Tag. Beim Tippen werden Aufgaben aus der Liste
  vorgeschlagen, die heute noch nicht offen stehen (antippen = hineinschreiben).
- Im Tag: Kästchen vor der Aufgabe. Wichtig → Kästchen rot getönt, kein „!“. Kein
  Textmarker, die Kategoriefarbe nur als Klecks hinter der Aufgabe.
- Unerledigte Aufgaben vergangener Tage: verblasst, waagerechter Strich durchs
  Kästchen. In einen späteren Tag gezogen → „>“ im Kästchen.
- Deadlines erscheinen von selbst (rot) am Tag und wandern jeden Tag weiter, bis sie
  erledigt sind. Das Datum der Deadline wird nirgends angezeigt. Nachträgliches
  Abhaken in früheren Tagen und Wochen geht immer. Offene Deadlines lassen sich aus der
  Wochenübersicht in den heutigen Tag ziehen (früher erledigen; die Deadline bleibt);
  in anderen Wochen nimmt der Knopf „heute“ sie an. Eine Deadline von heute lässt sich
  im Post-it „auf morgen schieben“ (`task.deferredOn`): heute „>“ im Kästchen, blass,
  kein Punkt; die Deadline ändert sich nicht, morgen steht sie wieder offen da.
- Erledigt → Seitenleiste leuchtet auf. Beim Öffnen der Masterliste werden die seither
  erledigten Aufgaben nacheinander (in Erledigungsreihenfolge) dick durchgestrichen.
  Die Reihenfolge der Liste ändert sich nie (die Projekte stehen fest oben, s. u.). Nach 7 Tagen (einstellbar) verschwinden sie;
  alle bleiben im Archiv: eine Liste wie die Masterliste (nicht durchgestrichen, nicht nach
  Tagen geteilt, Erledigt-Datum klein am Ende), ein kleines Suchfeld mit Lupe für alles,
  sortieren (neueste/älteste zuerst, A–Z) und filtern (Kategorie, Deadline, wichtig, Foto
  oder Überweisung); Eintrag antippen → Post-it. Der
  Besen neben „Masterliste“ räumt Durchgestrichenes sofort weg (`settings.listClearedAt`),
  aus den Listen (Masterliste, Kategorien); die Tage und das Archiv behalten
  alles, auch die Unteraufgaben unter ihrer Aufgabe im Tag.
- Rechts an der Hauptseite stecken Laschen wie Klebe-Fähnchen, mit gezeichneten Symbolen
  statt Schrift: von oben: Kästchen = Planer (Woche; schon offen → aktuelle Woche), Haus = Haushalt,
  Sanduhr = Wartet, Hantel = Training, Kiste = Archiv (eine eigene Seite). Das Archiv bleibt immer die unterste
  Lasche, auch bei neuen (außer die Nutzerin sagt es ausdrücklich anders). Die aktive liegt vorn auf dem Papier.
- Folgeaufgaben (`task.after`): Eine Aufgabe, die noch auf offene „Mütter“ wartet, steht
  nicht in der Masterliste. Ein kleiner, mit Fineliner gezeichneter abbiegender Pfeil
  (erst nach rechts, dann nach unten; ausgeklappt dunkler) neben der Mutter klappt nur
  die nächste Ebene eingerückt aus; jede Folgeaufgabe mit eigenen Folgeaufgaben hat
  ihren eigenen. (Das Dreieck gehört den Unteraufgaben.) Noch ein Tipp
  klappt ein (alles darunter mit). Nie gespeichert, anfangs immer zu. Ist die Mutter durchgestrichen, erscheint die
  Folgeaufgabe vollständig darunter (nach dem Durchstreichen, mit Schreib-Animation).
  Mehrere Mütter: wartet auf alle, hängt unter jeder offenen („auch nach: …“), erscheint
  unter der zuletzt erledigten. Schleifen werden verhindert.
- Projekte (`project`, `task.projectId`): dritte Lasche „Projekte“ in der Seitenleiste.
  In der Masterliste steht nur eine Zeile pro Projekt, alle ganz oben (untereinander nach
  Anlegezeit, ohne Abstand zur Überschrift oder zu den Aufgaben darunter: oben ja, aber
  kein Thron), mit seinem Bild davor – aber nur, solange ein nächster Schritt festgelegt ist (ohne
  ihn keine Zeile; abgeschlossene stehen noch durchgestrichen da); ein offenes Projekt ohne offene
  Aufgaben in der Lasche „Projekte“ mit einem leisen „abschließen“; „!“ und „•“ liegen darüber. Antippen → ein Zettel, ganz
  leicht in der Projektfarbe getönt, mit einer Falz längs und quer (Kreuz in der
  Mitte, kein Knittern), klappt sich lang und schmal über der Seitenleiste direkt
  unter der Projektzeile auf (offene Aufgaben, daraus in heute ziehen; daneben tippen
  schließt ihn). Im Tag steht das Bild vor dem Kästchen im Rand.
  Bilder: eine Farbe, höchstens ein Punktekästchen groß, wie dünner Marker; selbst
  gezeichnet (Pencil/Finger, `project.drawing`), abstrakte Kritzeleien
  (`scripts/doodles.mjs`) oder Dinge (Lucide), erzeugt mit `scripts/project-icons.mjs`.
  Farbe frei aus dem Farbkreis (Ton, Grauanteil) mit Helligkeitsregler (`#rrggbb`).
  In der Bildauswahl eine Gruppe „Besonderes“ (vor „Dinge“; Tannenbaum „Weihnachten“, Zuckerstange,
  Glocke; `group: 'besonderes'`, `festiveIcon`): gewählt nimmt das Projekt ein gedecktes Weihnachtsrot an
  (`FESTIVE_RED`, nur beim Wechsel von einem anderen Bild; danach frei änderbar), und die Projektseite wird
  weihnachtlich: Nachbartöne Tannengrün und Altgold statt aus dem Farbkreis, von Anfang an ein goldener
  Stern mit funkelnden Glanzpunkten am Klecks, und statt der Kritzeleien wachsen Weihnachtsmotive
  (Kugelgirlande, rot-weißes Tape, Tannenzweig mit Kugel, Stechpalme, Schneeflocken, Goldglitzer,
  Goldstern, Zuckerstange) nach denselben Stufen.
  Projektseite: Titel in Kapitälchen; Bild groß und schräg auf einem Klecks (Klecksform
  mit Spritzern, ohne Umrandung) in seiner Farbe, Fortschritt,
  Notizen, Aufgaben (eine Schreibzeile „+ Aufgabe …“ oben, in der Projektfarbe getönt),
  „Projekt abschließen“ (mit offenen Aufgaben fragt es einmal nach). Auf der Projektseite steht nur Offenes: Erledigtes wird kurz
  durchgestrichen und gleitet hinaus (`PAGE_LEAVE_MS`; das Archiv behält es). Dafür wird
  die Seite bunter, je mehr erledigt ist (`ProjectDecor.tsx`, eine Überraschung: die
  Nutzerin will die Stufen nicht vorher kennen): Der Klecks wächst nach links und
  unten (nie unter den Namen), mit mehr Spritzern und ab 8 bzw. 20 zwei Nachbartönen der
  Projektfarbe; die Bereichsboxen nehmen die Töne abwechselnd an. Dazu füllen sich nach
  und nach (bei 5, 10, 15, 25, 35, 45, 60 erledigten) sieben Plätze: oberer Rand, rechts im
  Kopf, klein daneben, hinter dem Namen, unter dem Namen, Seitenende links und rechts. Welcher
  Platz wann kommt und welches Motiv er bekommt (Tape in drei Mustern, Wimpel, Zweig, Sonne,
  Mond, Blüte, Spirale, Herz, Sterne, Punkte, Wolke; Unterstrich als Marker, Welle oder
  doppelt), ist pro Projekt anders (aus seiner id, fest), damit nicht alle Seiten gleich
  wachsen. Gedeckt, keine Zahlen, nichts zu sammeln. Gelöscht → Aufgaben zurück in die
  Masterliste. Kategorien, Vorschläge und Archiv zeigen Projektaufgaben einzeln.
  Ein Projekt kann zu einer Kategorie gehören (`project.categoryId`, im Projekt-Zettel
  wählbar, oder „+ Projekt“ auf der Kategorienseite): Es steht dort oben mit seinem Bild
  (antippen → Projektseite), seine Aufgaben stehen dort nicht einzeln. Neue Aufgaben im
  Projekt (und solche ohne Kategorie, die hineinkommen) übernehmen die Kategorie; wechselt
  sie, gehen die mit, die die alte hatten. Die Projektzeile der Masterliste steht in der
  Farbe der Kategorie.
- Ideenblatt (`thought`, `thread`, `src/ui/Ideas.tsx`): die zweite Seite eines Projekts, erreicht
  über ein Eselsohr unten rechts (groß, mit Fähnchen „💡 Ideen n ↗“ in der Projektfarbe, n = Zahl der
  Gedanken; hebt sich beim Öffnen einmal kurz an; zurück „Aufgaben ↗“; Papiergeräusch, die Seite legt
  sich über). Endloses gepunktetes Blatt (wächst mit: um das Äußerste bleibt immer viel freies Papier,
  nach jeder Seite; wächst es nach links/oben, rückt die Ansicht mit), in der Mitte der Projektname auf einem Klecks in der
  Projektfarbe. Freies Papier antippen → dort schreiben (Enter legt den Gedanken ab, Esc
  verwirft; ein Tipp daneben legt Geschriebenes ab bzw. schließt die leere Zeile und tut sonst nichts); den Namen antippen → ein Zweig (neuer Gedanke daneben, mit Faden verbunden).
  Gedanken sitzen auf den Punktreihen (Lage in Kästchen ab der Mitte), lassen sich mit dem Finger
  tragen (rasten ein) und antippen → Zettel: Text; Notiz (`thought.note`, wie bei Aufgaben: Enter beendet, Shift+Enter neue
  Zeile; kleines „i“ am Gedanken, mit der Maus Notiz-Zettel beim Darüberfahren); Rahmen (ohne, Kasten, Wolke – echte Wolkenbögen,
  gleichmäßig über den Umfang verteilt –, eingekreist – von Hand gezogen, über den Anfang hinaus –,
  zackig); Füllung (nur mit Rahmen: mit Marker ausgemalt, breite
  Striche unter der Schrift; Projektfarbe und 17 gedeckte Marker rund um den Farbkreis, gelb bis grau, `thought.fill`); Strich (Marker, unterstrichen, doppelt, Welle);
  GROSS; Farbe des Stifts (Tinte, rot, blau, grün, ocker, pflaume – gedeckt; färbt Schrift,
  Rahmen, Strich, Kritzel; Marker dann in dieser Farbe, sonst in Projektfarbe); Kritzel an der
  Ecke (Stern, ! (kräftig), ?, Haken, Herz, Glühbirne, Blitz, Blüte, Ziel, Können (Hantel), Geld,
  Musik, Zeit, Sprechen, Person, Ort, Meilenstein, Lernen); „＋ Zweig“, „⌒ verbinden“ (dann
  antippen, womit; so verbunden mit Pfeil hin), „→ als Aufgabe“ (wird Aufgabe des Projekts; der Gedanke bleibt und trägt ihr Kästchen,
  erledigt → dünn durchgestrichen), „wegradieren“ (Fäden gehen mit, die Aufgabe bleibt). Fäden
  von Hand gezeichnet mit leichtem Bogen von Rand zu Rand, beim Entstehen gezogen; Pfeilspitzen
  (`thread.arrow`: hin, zurück, beide, keine); Faden antippen → vier Knöpfe: Pfeil (keiner → hin →
  zurück → beide), ⑂ (abzweigen: Y), ✎ (Faden-Zettel) und ✂ (schneidet). Die Knöpfe liegen über allem
  (kein Gedanke deckt sie zu), immer gleich groß; ist an der Mitte kein Platz, rücken sie neben die Linie. Faden-Zettel: Beschriftung
  (`thread.label`, klein entlang des Fadens, immer von links lesbar, etwas darüber, mit Papier um die
  Buchstaben; biegt sich mit), Linie (`thread.line`: durchgezogen, gestrichelt, gepunktet, dick,
  doppelt), Pfeil, Farbe des Fadens (`thread.color`, Stiftfarben der Gedanken) und der Schrift
  (`thread.labelColor`, „wie der Faden“ oder eigene), ⑂ abzweigen, ↺ wieder sanft (wenn gebogen),
  ✂ durchschneiden (zweimal tippen). Zweige vom Namen bzw. „＋ Zweig“ ohne Pfeil.
  Y-Verbindungen: Ein Faden kann an der Mitte eines anderen Fadens beginnen oder enden (Ende = Faden-id;
  kleiner Knoten an der Stelle). ⑂ → Gedanken antippen = teilt sich; beim „⌒ verbinden“ einen Faden
  antippen = laufen zusammen. Wird ein Faden geschnitten (oder sein Gedanke wegradiert), gehen die
  Zweige an ihm mit.
  Biegen (`thread.bend`: Mitte quer in px, längs als Anteil): Faden gedrückt halten (Maus: gleich ziehen)
  und ziehen, die gegriffene Stelle folgt dem Finger; ↺ im Faden-Zettel macht ihn wieder sanft.
  Mehrere auswählen: aufs freie Papier drücken, kurz halten, Rahmen ziehen (Maus: gleich ziehen; oder
  der Knopf mit dem gestrichelten Rahmen oben rechts); Ausgewählte gestrichelt umrandet, einen davon
  ziehen trägt alle (`moveThoughts`), antippen nimmt einen dazu oder heraus, Papier antippen / „fertig“ /
  Esc lässt los, „wegradieren“ (zweimal tippen) radiert alle. Schnelles Wischen scrollt wie immer.
  Teilen (Knopf mit dem Teilen-Zeichen oben rechts, `src/ui/ideaExport.ts`): das Blatt so, wie es
  dasteht, von Hand auf ein Canvas gezeichnet (kein Foto des DOM, damit es auf dem iPad geht),
  zugeschnitten auf das Beschriebene; „mit Punkten“ wählbar; „als Bild“ (PNG) oder „als PDF“ (eine
  A4-Seite, quer wenn breiter, Projektname oben, „Ideen · aus Bullet · Datum“ unten).
  Ein Faden hat eine feste id aus seinen beiden Enden (kein doppelter von zwei Geräten). Das
  Schreibfeld liegt bereit und bekommt den Fokus im Tippen selbst (sonst keine iPad-Tastatur).
  Projekt gelöscht → sein Ideenblatt geht mit.
  Zoomen: zwei Finger (Trackpad: Pinch – Safari schickt dafür gesture-Ereignisse, andere Strg + Rad) machen nur das Geschriebene größer oder kleiner
  (35–250 %, nie kleiner als die Seite), das gepunktete Papier bleibt, wie es ist; der Punkt unter den
  Fingern bleibt dort. Pro Projekt auf dem Gerät gemerkt (localStorage); oben rechts dann „80 %“ →
  wieder 100 %. Ein Pinch zieht, rahmt und tippt nichts.
- Bereiche (`area`, `task.areaId`): Ein Projekt lässt sich in Bereiche teilen. Auf der
  Projektseite ist jeder Bereich eine Box, mit Marker in der Projektfarbe gezeichnet,
  Name in Kapitälchen oben im Rahmen (daneben klein die Zahl der offenen). Die Boxen
  füllen die Seite zeilenweise (iPad zwei bis drei Spalten, Handy eine; die Boxen einer Reihe
  gleich hoch, keine Lücken). Die Boxen kommen
  zuerst; Aufgaben ohne Bereich stehen darunter als Liste „Ohne Bereich“ (nur wenn dort
  etwas steht, beim Ziehen als Ablage; ohne Bereiche sieht die Seite aus wie vorher). Jede
  Box hat unten ihre eigene Schreibzeile „+ Aufgabe …“ (getönt): dort Geschriebenes kommt
  gleich in diesen Bereich; die Zeile oben schreibt Aufgaben ohne Bereich.
  Reihenfolge wählbar (`area.order`): Namen gedrückt halten und die Box an einen
  anderen Platz ziehen (rastet ein), oder Namen antippen → Zettel mit „ganz nach vorn“,
  ‹ ›, umbenennen, löschen (Aufgaben bleiben, dann unter den Boxen). Aufgaben zwischen
  Boxen ziehen oder im Post-it „Bereich“ wählen; Folgeaufgaben bleiben im Bereich der
  Mutter. Auf dem Projekt-Zettel: Bereiche als kleine Zwischenüberschriften.
- Unteraufgaben (`task.parentId`, eine Ebene; im selben Projekt oder beide in keinem): auf
  der Projektseite oder der Kategorienseite eine Aufgabe auf eine andere ziehen (nur dort,
  damit sich das Ziehen sonst nicht verheddert; auf der Kategorienseite auf die freie Seite
  gezogen → wieder eigenständig), oder im Post-it unter „Unteraufgaben“ schreiben. Sie
  übernehmen Bereich und Kategorie ihrer Aufgabe. In der Masterliste stehen sie nicht auf
  eigener Zeile, solange ihre Aufgabe offen ist (das Dreieck mit Zahl klappt sie aus); eingerückt darunter, auch auf dem Projekt-Zettel (ist die Aufgabe
  erledigt, steht eine noch offene Unteraufgabe auf der Projektseite für sich). In eine Box oder
  in „Ohne Bereich“ gezogen bzw. „Teil von: … ×“ im Post-it → wieder eigenständig. Sie
  gehören zum Bereich ihrer Aufgabe und wandern mit. Überall sichtbar: im Tag stehen
  unter der Aufgabe ihre offenen (und dort erledigten) Unteraufgaben mit eigenem
  Kästchen; steht eine schon allein im Tag und die Aufgabe kommt dazu, rutscht sie
  darunter an ihren Platz; das Dreieck mit Zahl hinter der Aufgabe klappt sie ein und
  aus (anfangs offen, nicht gespeichert; eine neu hineingezogene klappt wieder auf);
  in der Masterliste (nächster Schritt) klappt ein Dreieck mit Zahl sie aus
  (einzeln in heute ziehbar); im Post-it der Aufgabe „Unteraufgaben“ mit Kästchen und
  Zeile für neue. Wird eine Aufgabe erledigt, unter der noch etwas offen ist, fragt ein
  Zettel für jede einzeln (und „alle“): ✓ erledigt (ohne sie in den Tag zu schreiben),
  ⧗ wartet auf … (Name aus dem Text vorgeschlagen, z. B. „an Claude“) oder offen; schon
  wartende stehen mit ⧗ und ihrem Namen vorausgewählt („offen“ nimmt das Warten
  zurück). „fertig“ oder „abbrechen“ (= doch nicht erledigt). Wird die Aufgabe wieder
  geöffnet („wieder offen“ im Post-it), nimmt sie das zurück (`task.byParent`), außer es
  wurde inzwischen von Hand geändert. Wie das im Alltag passt, probiert die Nutzerin
  noch aus.
- „Wartet auf …“ (`task.pending`: wer, seit wann): Eine Aufgabe liegt bei jemand anderem
  (abgegeben, Antwort steht aus). Im Post-it setzen (Namen von früher als Chips, die letzten zwölf,
  `task.waitedOn`, auch wenn nichts mehr bei ihnen liegt) und mit „×“ zurücknehmen. Sanduhr im Kästchen (auch an vergangenen Tagen statt des Strichs), in
  den Listen blass mit Sanduhr statt Punkt und „· wer“ dahinter; Deadlines wandern weiter.
  Seite „Wartet“ (Lasche mit Sanduhr): eine Fineliner-Box pro Person, „seit …“. Erledigt
  → wartet nicht mehr. Nachhaken (`waitsTooLong`): nach 10 Tagen (nach dem letzten Nachfragen: 7,
  `pending.nudgedAt`) trägt die Lasche einen kleinen roten Punkt und ruckt einmal, „seit …“ wird rot,
  und der Zettel „für heute“ fragt.
- Zettel „für heute“ (`src/ui/TodayNote.tsx`, `morningSuggestions`): ein Post-it mit Klebestreifen auf
  heute (Handy: unter dem Tagesnamen). „vielleicht heute?“: genau eine Aufgabe, die, die am längsten
  herumliegt oder schon am häufigsten mitgenommen wurde (Tage in der Liste + 7 × mitgenommen); keine
  bald fällige Deadline als Grund, nichts selbst Festgelegtes; nie was schon in heute steht, wartet,
  abgegeben ist oder im Strandkorb liegt. Kleiner Grund darunter, nur sachlich, nie wertend (kein „schon“ o. Ä.):
  „seit 5 Wochen in der Liste“, „an 4 Tagen im Tag“. Antippen schreibt sie in heute, danach kommt an dem Tag keine weitere (`todayIdeaTaken`,
  auf dem Gerät). „⛱ in den Strandkorb“ schickt sie dorthin und legt den Zettel weg (wichtig ist, dass
  Aufgaben wegkommen). Mehr wäre demotivierend. „nachhaken?“: was zu lange bei jemandem liegt – „heute nachhaken“
  (in heute, fragt eine Woche nicht mehr), „noch warten“, „ist zurück“ (wartet nicht mehr). × legt den
  Zettel bis morgen weg (auf diesem Gerät). Nichts kommt von selbst in den Tag.
- Überraschungspäckchen (`gift`, `src/lib/gifts.ts`, `src/ui/Gift.tsx`, `src/ui/Specials.tsx`,
  `src/styles/specials.css`): Ab und zu (gewürfelt aus dem Tag, etwa einmal pro Woche, nie an zwei Tagen
  kurz hintereinander, ab einer eigenen Stunde des Tages bis 21 Uhr, keine festen Abstände – die Nutzerin will
  es nicht wissen) rappelt auf heute ein gezeichnetes Päckchen. Antippen → Zettel: „auspacken“ oder „heute
  nicht“. Darin steckt eine Aufgabe, die lange herumliegt (ohne offene Unteraufgaben); ausgepackt steht sie in
  heute (mit kleiner Schleife), daneben „noch 1:42 Std.“. Zwei Stunden lang lässt sie sich nicht in den
  Strandkorb schicken und nicht löschen (`giftLocked`, auch im Store). In der Zeit erledigt → für einen Tag
  (24 h) ein großes Special: das Journal verwandelt sich (mindestens fünf verschiedene, der Reihe nach erst
  die noch nicht erlebten; im Winter zuerst das winterliche). Einmal pro Gerät ein Auftritt
  (`specialIntro`), ein kleines ✦ unten rechts schaltet es auf diesem Gerät aus und wieder an
  (`specialOff`). Verpasst → still vorbei. NICHT VERRATEN: Was die Specials sind und wie sie aussehen, steht
  nur im Code; der Nutzerin nichts davon erzählen oder zeigen (keine Bilder, keine Beschreibung, auch im
  README nicht). Weitere Specials gern dazu, gleich groß und überraschend.
- Teilen (im Post-it das Teilen-Zeichen rechts neben „löschen“, ohne Text; dasselbe Zeichen im Zettel
  eines Bereichs, eines Projekts, einer Kategorie, rechts im Kopf jeder „Wartet“-Box, und am Tag: den
  Tagesnamen antippen → kleiner Zettel „teilen“): ganze Listen (`ShareWhat`: Aufgabe, Bereich, Projekt mit
  Bereichen als Zwischenüberschriften und „Ohne Bereich“, Tag so wie er dasteht – erledigt, liegen
  geblieben, weitergeschoben, mit allen Teilen unter ihrer Aufgabe und dem Haushalt des Tages –,
  Kategorie, wartet auf …). Fensterchen
  mit Auswahl (mit Unteraufgaben, erledigte auch, mit Notizen, mit Bildern klein/groß),
  Vorschau wie es aussieht, unten „als Bild“ (PNG, sehr lang → mehrere) oder „als PDF“
  (A4-Seiten als Bilder, `src/lib/pdf.ts`), dann das Teilen-Menü des Geräts (Claude, Mail,
  Dateien, Drucken; ohne Menü: Download).
- Mehrere Aufgaben auswählen (`src/ui/Select.tsx`): Knopf mit gestricheltem Rahmen und Haken im Kopf
  der Masterliste (neben dem Besen), der Projektseite und der Kategorienseite, oder im Post-it einer
  Aufgabe (wählt sie gleich mit). Dann markiert ein Tipp auf eine Aufgabenzeile sie (wie mit Textmarker),
  überall wo Aufgaben stehen (Liste, Projekt, Kategorie, Unteraufgaben, Folgeaufgaben, Archiv, Wartet);
  nichts lässt sich dabei ziehen. Unten ein Zettel: „n ausgewählt“, ✓ erledigt, in heute, verschieben …
  (Projekt – mit Bereichen dann Bereich wählen –, ohne Projekt, Kategorie, ohne Kategorie), löschen
  (zweimal tippen), fertig (auch Esc). Die smarte Haushaltsaufgabe ist nicht wählbar.
- Oft mitgenommen (`carriedCount`, `carryHintDue` in logic.ts): Stand eine offene Aufgabe an 5 vergangenen
  Tagen im Tag, ohne dort erledigt zu werden (Deadlines, die von selbst wandern, zählen nicht), fragt ihr
  Post-it oben leise: „n× mitgenommen. Vielleicht kleiner machen, abgeben – oder ist sie gar nicht
  mehr nötig?“ mit „in Teile zerlegen“ (öffnet die Zeile für Unteraufgaben), „abgeben“ (wartet auf …),
  „nicht mehr nötig“ (zweimal: löschen) und „passt so“ (`task.carryOk`; fragt erst 5 Tage später wieder).
  Nicht bei wartenden und nicht bei der Haushaltsaufgabe.
- Endspurt (`project.rush`: bis wann, seit wann; `task.rank`; `src/lib/rush.ts`, `src/ui/Rush.tsx`): für kleine
  Projekte, die plötzlich kurz viel Arbeit brauchen (vor Weihnachten). Nicht alles in heute ziehen (überfordert,
  dort gibt es keine Reihenfolge), sondern: auf der Projektseite (und im Projekt-Zettel) „⚡ Endspurt“ → 3 Tage,
  1 Woche, 2 Wochen oder „bis“ Datum; dort auch „ändern“/„beenden“; in der Lasche „Projekte“ ein ⚡ am Namen.
  Unter heute (unter der gestrichelten Linie) eine Fineliner-Box pro Endspurt, leicht in der Projektfarbe getönt,
  Titel „Endspurt · Name“ mit Bild (antippen → Projektseite): „jetzt“ genau eine Aufgabe (etwas größer), „danach“
  zwei, dann nur „und n weitere“ (antippen zeigt alle, „nur die nächsten“). Kästchen → erledigt und abgehakt in
  heute geschrieben (`doneOn`), kurz durchgestrichen, die nächste rückt nach. Reihenfolge: von Hand (↑ einen Platz
  vor, ⤒ ganz nach vorn, nur in der langen Ansicht), sonst wichtig zuerst (auch vor die von Hand geordneten,
  wo auch immer mit „!“ geschrieben), dann Deadline, dann wie geschrieben;
  Unteraufgaben stehen direkt vor ihrer Aufgabe. „noch etwas dazu …“ in der Box: ans Ende, mit „!“ nach vorn.
  Wartende stehen unten („wartet: …“), Strandkorb und wartende Folgeaufgaben nicht. Unten „bis Mi 23.12. · noch
  n Tage“; ist die Zeit um und noch etwas offen: „3 Tage mehr“ oder „Endspurt beenden“; alles erledigt: „Alles
  erledigt.“ und „Endspurt beenden“. Nichts kommt von selbst in den Tag.
  Im Endspurt Abgehaktes steht im Tag zusammengefasst (`foldRushDone`, `entry.rush`): ab zwei eine Zeile
  „Weihnachten · 7 erledigt“ mit Projektbild und Dreieck (anfangs zu, antippen klappt sie eingerückt aus),
  unter den übrigen Aufgaben; auch in früheren Tagen und nach dem Ende des Endspurts. Ebenso alles aus einem
  Projekt, das nur als erledigt in den Tag kam (`entry.retro`). Von Hand in den Tag Geschriebenes bleibt eine
  eigene Zeile, außer am Tag, an dem das Projekt abgeschlossen wurde: dann kommt alles in die eine Zeile.
- Strandkorb (`task.parked`, `src/ui/Parked.tsx`): ein Parkplatz ohne Scham für Aufgaben, die schon lange
  in der Liste stehen und drücken. „⛱ in den Strandkorb“ im Post-it (auch im Hinweis „oft mitgenommen“ und
  in der Mehrfachauswahl) → raus aus Masterliste, Kategorien, Projektseiten, Vorschlägen und Zettel „für
  heute“; die Deadline gilt weiter. Unter der Masterliste leise „⛱ n im Strandkorb“ → eigene Seite „Im
  Strandkorb“ (Hinweistext, Liste mit „seit …“ und „↩ zurück“, antippen → Post-it mit „zurück in die
  Liste“). Montags fragt der Zettel „für heute“ nach der, die am längsten ruht (≥ 14 Tage, `rested`):
  „⛱ ausgeruht?“ – „zurück in die Liste“ oder „darf bleiben“ (`parkSeen`, fragt 14 Tage nicht mehr).
- Post-it einer Aufgabe: „→ in heute“ schreibt sie in den heutigen Tag wie Hineinziehen (steht sie schon
  da: „• steht heute“). Kategorie, Projekt und Bereich je als Auswahlmenü (mit „ohne“).
  In der Notiz beendet Enter die Eingabe, Shift+Enter macht eine neue Zeile. Erledigte
  Aufgaben haben „wieder offen“ (außer im Tag, dort ist das Kästchen).
- Nächster Schritt (`task.next`): höchstens einer offen pro Projekt (sonst plant man,
  statt zu handeln), gesetzt mit dem kleinen Pfeil vor einer Aufgabe auf Zettel oder
  Projektseite. Dann steht in der Masterliste statt der Projektzeile dieser Schritt mit
  dem Projektbild davor, als normale Zeile (eigenes „!“/„•“, ziehen, Post-it); das Bild
  öffnet den Zettel. Kein Projektname dabei. Auf dem Zettel steht er oben, darunter
  abgesetzt die übrigen (scrollbar). Erledigt → durchgestrichen; seine nächste
  Folgeaufgabe im Projekt wird von selbst der nächste Schritt und schreibt sich darunter;
  dann wandert der durchgestrichene eins runter, direkt unter die Projekte (in
  Erledigungsreihenfolge), und geht wie alles Erledigte. Wartet die Folgeaufgabe noch auf
  eine andere Mutter, wird sie nächster Schritt, sobald sie frei ist (wenn das Projekt
  dann keinen hat).
  Ohne nächsten Schritt hat das Projekt keine Zeile in der Masterliste (in der Lasche „Projekte“ steht es weiter).
- Die Lasche „Master“ bringt im Hauptfenster auch die Planungsseite (Woche) nach vorn.
- Hauptseite: Kopf (Kalenderwoche, Boxen Termine/Deadlines/Besonderes) scrollt nicht.
  Tage von Montag bis heute; heute nie unterhalb der Fenstermitte. Vergangene Termine
  blass. Deadlines im Kopf in normaler Schrift; nur überfällige rot und leuchtend.
  Erledigte verschwinden aus dem Kopf (beim Abhaken kurz dünn durchgestrichen, dann
  ausgeblendet; auch in früheren Wochen), Folgeaufgaben rücken nach.
- Kleine, befriedigende Rückmeldungen (kurz, nie bremsend, bei „weniger Bewegung“ aus):
  Abhaken lässt das Kästchen kurz unter dem Stift nachgeben, mit leisem Kratzen (Geräusche
  abschaltbar); ist alles, was heute offen stand, erledigt (auch die Teile unter den Aufgaben,
  `dayFinished`), steht unter „heute“ in grüner Tinte „geschafft ✓“ (geht wieder, wenn Neues
  dazukommt; ein leerer Haushaltsplan hält es nicht auf, und solange ein Endspurt noch etwas zu tun
  hat, reicht das dort Abgehakte allein nicht); ein Seitenwechsel legt die neue
  Seite kurz von der Seite auf; was in heute gezogen wird, lässt den Tag kurz warm
  aufleuchten; Knöpfe geben unter dem Finger nach.
- Wochenrückschau (`review`, `src/ui/Review.tsx`, `weekLook`): ab Sonntag (und in jeder vergangenen Woche)
  unter dem letzten Tag eine Fineliner-Box „Rückschau · KW n“: geschafft (bis 10, „und noch n mehr“),
  vorangekommene Projekte mit Bild, mitgewandert (offen an ≥ 2 Tagen der Woche), die Frage der Woche
  (wechselt reihum, `REVIEW_QUESTIONS`, mal zum Nachdenken, mal zum Planen; die gestellte bleibt mit
  der Antwort gespeichert) mit Schreiblinien und „Was sonst noch zur Woche?“. Ein
  Datensatz pro Woche (id aus dem Montag). Keine Zahlen zum Hochzählen.
- Tage als „6 DIENSTAG“ (oder „DIENSTAG 6“) in Kapitälchen; Hervorhebung wählbar
  (grauer Marker, Marker in Wochenfarbe, gerader Strich, Striche links/rechts, Rahmen).
- Besonderes in Grau, ohne Sternchen.
- Die Schrift sitzt auf den Punktreihen bzw. Linien: Zeilen sind Vielfache von 28 px,
  die Grundlinie der gewählten Schrift wird gemessen (`src/ui/baseline.ts`). In den
  Listen stehen die Zeilen einer umgebrochenen Aufgabe enger; jede Aufgabe beginnt
  trotzdem auf einer Punktreihe, so ist zwischen Aufgaben mehr Abstand (`gridRows.ts`).
- Farben gedeckt und „erwachsen“, nicht knallig.
- Überschriften grundsätzlich in Kapitälchen (nicht in Großbuchstaben geschrieben).
- Einband: Die Fläche unter den Seiten ist ein Buchleinen in wählbarer Farbe (Einstellungen
  → Aussehen; zehn gedeckte Farben oder eine eigene, Standard Nachtblau, `settings.cover`).
- Handy (`src/styles/screens.css`): dieselbe Ansicht, nur kleiner. Liste schmaler und
  anfangs eingeklappt; liegt sie offen über der Seite, klappt ein Tipp auf die Seite sie
  ein (der Tipp löst sonst nichts aus, Ziehen in den Tag geht weiter). Wochenübersicht
  als schmaler Streifen mit kleiner Schrift, Pfeile und Zahnrad in der Zeile der
  Kalenderwoche. Das iPad bleibt, wie es ist.
- Einstellungen: ein Blatt neben der Seite, nicht davor (kein Abdunkeln), am Kopf
  verschiebbar, Reiter Aussehen / Tage und Liste / Kalender / Konto. Jede Änderung
  ist sofort auf der Seite zu sehen.
- Leise Geräusche: Papier über Papier beim Laschenwechsel, Stift beim Durchstreichen
  (abschaltbar). Post-it: „speichern“, Notizfeld.
- „erledigt“ im Post-it (nicht im Tag, dort ist das Kästchen): Steht die Aufgabe heute
  offen, ist sie heute erledigt. Sonst fragt es, an welchem Tag (heute, die sechs Tage
  davor, „früher“ mit Datum), und schreibt sie dort abgehakt hinein (`entry.retro`;
  dort wieder angetippt, verschwindet sie aus dem Tag). In Tage ziehen geht weiterhin
  nur nach heute.
- Erledigt-Tag nachträglich ändern (`changeDoneDay`): im Post-it jeder erledigten Aufgabe (auch im Tag und im
  Archiv) „✓ erledigt heute · anderer Tag …“ → dieselbe Tagesauswahl. Sie steht dann dort abgehakt; stand sie
  im alten Tag nur als erledigt (`entry.retro`), geht sie dort weg, von Hand Hineingeschriebenes bleibt (blass).
  Mit ihr zusammen erledigte Unteraufgaben gehen mit; `doneAt` (Abhak-Zeitpunkt) bleibt.
- Deko (`deco`, `award`; Regeln in `src/lib/milestones.ts`, Motive in `src/ui/decoPieces.tsx`):
  Besondere Momente schenken je einmal einen Stempel, Sticker, eine Kritzelei oder
  Washi-Tape. Belohnung als kleines Extra, kein Fokus: keine Liste, kein Fortschritt,
  man weiß vorher nicht, wofür es was gibt (nichts zum Hinarbeiten oder Sammeln).
  Gleich angekündigt mit einem Zettel: Art als Überschrift, Bild, was passiert ist, ein
  passender Spruch; antippen legt ihn weg (auf allen Geräten). Kein Konfetti, kein „Du
  hast eine Belohnung erhalten!“. Aufkleben: freie Stelle der Woche gedrückt halten →
  Fächer mit den Arten → darauf gleiten → Motiv → loslassen (klebt am Druckpunkt);
  ohne Gleiten loslassen = antippen. In einer Ecke rückt der ganze Fächer herein, nichts ist abgeschnitten. Hängt an einem Tag oder am Kopf der Woche und
  scrollt mit, ohne Funktion, über der Schrift, ohne Tippen zu blockieren. Größe und
  Drehung frei (Griff oder zwei Finger), „×“ zieht ab. Abschaltbar (Aussehen → Deko).
- Termine aus Google lassen sich in Bullet ausblenden, ohne sie in Google zu ändern.
- Termin oder Besonderes antippen → „Vorbereiten“: Die Aufgaben dort sind normale
  Aufgaben der Masterliste mit dem Tag des Termins als Deadline (änderbar) und merken
  sich den Termin (`task.link`). Neben dem Termin steht die Zahl der offenen. Für
  vergangene Termine gibt es keine neuen. Beim Tippen werden vorhandene offene Aufgaben
  vorgeschlagen; dazugenommen bekommt eine Aufgabe den Tag des Termins als Deadline,
  außer ihre Deadline ist früher. Folgeaufgaben gehören zum Termin ihrer Mutter (nur
  bei kommenden Terminen): im Termin-Post-it eingerückt darunter, blass solange sie
  warten, zählen mit. Eine wartende Aufgabe zeigt ihre Deadline nirgends (Tag, Kopf,
  Google), erst wenn sie dran ist. × an „für: …“ löst eine Aufgabe vom Termin.
- Fotos zu Aufgaben (Post-it „+ Foto“): verkleinert (JPEG, 2000 px), auf dem Gerät
  (IndexedDB) und in `bullet-daten/users/<uid>.photos/`, nur für angemeldete Geräte der
  Person. Aufgaben mit Foto oder Überweisung tragen eine Büroklammer.
- Überweisung an einer Aufgabe (`task.pay`): Empfänger, IBAN (Prüfziffer), Betrag, Zweck
  → GiroCode (EPC-QR) zum Scannen mit der Banking-App. „aus dem Foto lesen“ füllt leere
  Felder per Texterkennung im Gerät (tesseract.js, Dateien in `ocr/` auf dem eigenen
  Webspace, nie von fremden Servern). Bullet überweist nie selbst.
- Esc verlässt jede Schreibzeile (der angefangene Text verfällt) und schließt immer nur das Oberste
  (`useEsc`). Sonst geht Getipptes nie verloren (`src/ui/fields.tsx`): Felder schreiben beim Verlassen, beim
  Schließen und wenn die App in den Hintergrund geht zurück; eine Schreibzeile, die mit Geschriebenem
  verschwindet (Seite verlassen, Zettel zu), schreibt es wie mit Enter – nur die Zeile unter heute behält es,
  bis man wiederkommt (nichts kommt von selbst in den Tag). Ein im Kalenderblatt gewählter Tag (`DatePick`)
  gilt mit „ok“ und auch, wenn der Zettel zugeht. Abmelden mit angefangenem Text fragt nach.
- Aufgaben mit Notiz tragen ein kleines handgeschriebenes „i“. Mit Maus oder Trackpad: Ruht der Zeiger kurz auf einer Aufgabe mit Notiz, steht die Notiz
  auf einem kleinen Zettel daneben (`NoteHover.tsx`, Zeilen mit `data-note`).
- Kategorien: Farbklecks und ein selbst gewähltes Symbol (`category.icon`, die Dinge der
  Projektbilder, fein und schwarz auf dem Klecks), nur in der Lasche „Kategorien“ und auf
  der Kategorienseite; der Name steht in der Lasche schwarz.
- Siri: „Hey Siri, Bullet“ ist ein Kurzbefehl auf dem iPhone, der den diktierten Text an
  `briefkasten.php` schickt (POST, `schluessel` + `text`); jede Zeile wird eine Aufgabe
  am Ende der Masterliste, „wichtig“ vorne → „!“. Jede Person hat einen eigenen Schlüssel
  (Einstellungen → Konto), erneuerbar und abschaltbar; wer nicht mehr zur Familie gehört,
  kommt auch mit dem Schlüssel nicht mehr hinein. Feldnamen tolerant („Schlüssel“,
  „Text“). Ohne Neustart: Solange Bullet vorn ist, gleicht es alle 20 s ab (alle 5 s,
  solange es in Gebrauch ist), außerdem beim ersten Tippen nach einer Pause; neue Aufgaben von woanders schreiben sich dann
  sichtbar in die Liste. Erinnerungen von Apple liest eine Web-App nicht.
- Haushalt (`chore`, `choreday`, `src/lib/chores.ts`, `src/ui/Household.tsx`): Lasche mit einem
  gezeichneten Haus (kein Eimer). Die Seite ist eine Journal-Doppelseite aus Fineliner-Boxen mit
  Titel im Rahmen: „Aufgaben“ (Tabelle: was, wie oft, wie lang, fällig, heute abhaken; die
  Schreibzeile in der Box), „Zeit pro Tag“ (Wochentage wie ein Inhaltsverzeichnis mit gepunkteter
  Linie zu den Minuten, heute markiert, `settings.choreMinutes`) und „Heute“ (der Plan des Tages).
  Breit: Aufgaben links, die beiden kleinen rechts; schmaler (nach Seitenbreite) darunter
  nebeneinander. Nichts sieht nach Formular aus: Jedes Feld der Tabelle antippen → Zettel nur
  für dieses Feld (Name + löschen, Turnus, Dauer fest 5–60 oder „von – bis“, zuletzt gemacht).
  Eine smarte Aufgabe „Haushaltsaufgaben“ (`task.smart`, id `haushalt`, wird selbst nie
  erledigt, Haus statt Bild) steht in der Masterliste ganz oben (noch über den Projekten);
  im Tag steht statt des Kästchens das Haus (schwarz, liegen geblieben grau; sind alle
  darunter erledigt, wird er grün mit etwas Glitzern); in heute gezogen plant sie den Tag
  (`ChoreDay`, gespeichert, damit nichts umspringt): die dringendsten fälligen (Dringlichkeit =
  Tage seit zuletzt / Turnus × Anteil; mit „!“ (`chore.important`, im Namens-Zettel) zählt eine
  fällige doppelt, ändert aber nicht, wann sie fällig ist: Wichtiges kommt eher dran, aber
  nichts wartet ewig), die passen. Passt alles Fällige in voller Länge, kommt alles voll (nichts zu
  entscheiden). Sonst (`planChores`): erst dringendste zuerst alle, die noch passen, mit ihrer
  kürzesten Dauer (passt die dringendste nicht einmal so, füllen weniger dringende auf); dann
  die übrige Zeit in 5-Minuten-Schritten an die, die sie am meisten braucht (Dringlichkeit ×
  „!“ × wie weit noch von der vollen Länge): Was lange liegt, bekommt mehr Zeit. Kürzer gemacht → anteilig früher wieder fällig (`lastShare`), beim nächsten Mal
  also dringender und länger. Sie antippen → Zettel: Zeit nur für heute,
  ⟳ austauschen und × weglassen (nicht hinter jeder Aufgabe im Tag), „außerdem gemacht“.
  Unerledigtes bleibt fällig und wird dringender. Auf der Seite spontan abgehakt → steht
  erledigt im Tag (`extra`), zählt nicht von selbst mit; auf „Haushaltsaufgaben“ gezogen (oder
  „dazuzählen“) zählt es mit und der Rest wird neu geplant. Antippen → Zettel auch mit „aus dem Tag nehmen“. Ist etwas fällig, passt aber nichts in
  die Zeit (freier Tag), steht dort leise „Heute passt nichts in die Zeit“ (nicht sauber,
  nicht grün; `choreday.due`); ist alles weggelassen: „Für heute ist nichts eingeplant.“ (`emptyPlan`). Nichts fällig → kein Unterpunkt,
  ein grünes Glitzern daneben, Tipp/Zeiger: „alles sauber!“, und das Haus ist gleich grün (wie
  erledigt). „Zuletzt gemacht“ über das Feld „fällig“ (heute = abhaken, gestern, vor 3
  Tagen … noch nie, Datum). Länger als die Zeit jedes Wochentags → leise „passt an keinem Tag“
  (Tabelle und Zettel). Jeder Haken ist ein eigener Datensatz (`choretick`, id aus Tag und
  Aufgabe), damit zwei Geräte sich nicht überschreiben; der Tagesplan (`choreday`) hält nur, was
  geplant ist. Wird nie von selbst in den Tag geschrieben (keine Deadline, kein Druck). Deko-
  Überraschungen auch aus dem Haushalt (`reachedOnChore`). Keine Räume, keine Familie (vorerst).
- Training (`exercise`, `lift`, `src/lib/training.ts`, `src/ui/Training.tsx`, Bilder `src/ui/machineIcons.tsx`):
  eigene Lasche mit gezeichneter Hantel (über dem Archiv). Die Seite: eine Fineliner-Box „Geräte“ als
  Tabelle (Bild, Gerät mit Level und Zustand darunter, zuletzt, wann, „+“), darunter „+ Gerät oder Übung …“
  (das Bild wird aus dem Namen geraten) und leise „Level gerechnet für eine Frau, 42, mit etwa 68 kg
  Körpergewicht“ (antippen → eigenes Gewicht, `settings.bodyWeight`). Keine weitere Box.
  „+“ öffnet ein Post-it zum Eintragen, Satz für Satz (`SetsNote`, `store.addSet`): oben die Empfehlung
  für heute („Heute gut: 3 × 10 bei 70 kg“ und warum); jede Zeile „Satz n: ± __ kg × __ Wdh“ ist grau
  vorbelegt (Satz 1 mit der Empfehlung, weitere mit dem Gewicht des Satzes davor und den empfohlenen
  Wdh); ein leeres Feld nimmt das Graue. „✓ Satz speichern“ legt ihn gleich ab (der Eintrag steht
  sofort in der Tabelle), dann kommt die nächste Zeile; sind die empfohlenen Sätze geschafft, steht
  grün „… geschafft – mehr braucht es heute nicht.“ und „abschließen“ ist der Hauptknopf. Gespeicherte
  Sätze lassen sich mit × streichen; berichtigen Satz für Satz über den Eintrag auf der Geräteseite
  (`changeSet`). Noch einmal „+“ am selben Tag schreibt am Eintrag von heute weiter; ein Satz mit getippten
  Wiederholungen wird auch beim Schließen behalten. Ein Eintrag (`lift`) hält die Sätze (`rows`) und fasst sie
  zusammen (schwerstes Gewicht, die meisten Wdh daran, Zahl der Sätze).
  Empfehlung (`suggest`, doppelte Progression nach ACSM, 8–12 Wdh): Haben alle Sätze am schwersten
  Gewicht 12 geschafft → etwa 5 % mehr (Stufen 2,5 kg, Beine 5 kg; Gegengewicht: weniger Hilfe, höchstens
  bis 0) und wieder 8 Wdh; sonst gleiches Gewicht und: weniger als 3 Sätze → ein Satz mehr (Wdh wie zuletzt),
  sonst eine Wdh mehr (mindestens 8). Ziel 3 Sätze (`SET_GOAL`; erstes Mal 2), nie mehr als 3 vorgeschlagen;
  immer nur eine Änderung auf einmal. Ausdauer/Stufen: wie zuletzt. Ruht der Muskel noch: Hinweis.
  Geschafft: „Die 3 Sätze sind geschafft – mehr braucht es heute nicht.“
  Level (`levelOf`): 1-Wdh-Kraft (Epley) als Anteil des Körpergewichts gegen übliche Kraftstandards für
  Frauen (Anfängerin / Fortgeschrittene / Profi), für 42 Jahre um 7 % gesenkt; je Gerät (`STANDARDS`, nach
  Bild), Klimmzug als Anteil des gehobenen Körpers; keine Level für Ausdauer, Stufen, Matte. Auf der
  Geräteseite: „Fortgeschrittene · bis Profi noch etwa 30 kg mehr (bei 10 Wiederholungen)“.
  Zustand (`restOfExercise`, Muskelgruppen `MUSCLES` mit Ruhetagen 1–3, Gruppen teilen sich die Ruhe,
  Ganzkörper teilt mit allen außer Ausdauer): ruht → Zeile blass, roter Punkt, „ruht noch n Tage“;
  wieder dran (ausgeruht und 2 Tage mehr vergangen) → grüner Marker unter dem Namen; sonst frei.
  Jedes Gerät hat eine eigene Seite (nur von hier, `view.kind 'exercise'`; „‹ Training“ zurück): großes
  Bild schräg auf einem Klecks (lila, ruhend rosé, dran grün), Name in Kapitälchen, Einstellung,
  Muskeln, Zustand; „＋ jetzt eintragen“ (dasselbe Post-it), Level-Zeile, Verlauf des Gewichts als von
  Hand gezogene Kurve (grüne Punkte, wo es stieg) und alle Einträge als Tabelle (Wdh mit den Sätzen
  klein dahinter). Jeder Eintrag ist ein eigener Datensatz, nichts wird überschrieben. Besser als beim
  Mal davor → diese Zahl grün und fett (Gewicht höher; Wdh mehr bei nicht weniger Gewicht; Sätze mehr bei
  nicht weniger von beidem); schwerer als je zuvor → gezeichneter Stern (Kritzel-Stern, golden).
  Schlechteres wird nie markiert. Bild/Name antippen → Zettel: Name, Einstellung, Muskeln, kg oder Stufe,
  Bild (21 gezeichnete Geräte), löschen. Eintrag antippen → berichtigen oder löschen.
  Deko-Überraschungen (`reachedOnLift`): erstes Training, erstmals stärker, neue Bestmarke, Level
  Fortgeschrittene bzw. Profi, erstmals ohne Unterstützung, drei Trainingstage in einer Woche, zehn
  Trainingstage (Turnschuh, Hantel-Kritzel, Pokal, Medaille, Krone, Feder, Stempel „drangeblieben“,
  Washi in Flieder).
- Schriftgrößen neuer Teile richten sich nach der gewählten Handschrift (`var(--hand-size)`), nie feste px.
- Vorplanen künftiger Tage ist (vorerst) nicht vorgesehen. Vorausblättern in kommende
  Wochen geht, aber dort steht nur der Kopf (Wochenübersicht mit Terminen, Deadlines,
  Besonderem), keine Tage – Tage gibt es immer nur bis heute.
- Familie: Wer Bullet verwaltet (Adressen im Secret BULLET_EMAILS, sonst das erste Konto),
  gibt weitere Google-Adressen in den Einstellungen frei („Familie“, liegt in
  bullet-daten/familie.json). Jede Person hat eigene, getrennte Daten; wer entfernt wird,
  ist auf allen Geräten abgemeldet.

## Apps für iPhone, iPad und Apple Watch (`apple/`, Beschreibung in `apple/README.md`)

- iPhone und iPad zeigen genau diese Seite in einem Rahmen (WKWebView), dazu Widgets („Heute“ zum
  Abhaken, „Masterliste“; bei wenig Platz klappen Teile unter ihre Aufgabe, Dreieck mit Zahl), Erinnerungen an Deadlines vom Gerät selbst (pro Gerät gewählt, Einstellungen →
  Kalender, nur in der App zu sehen; „erledigt“ und „auf morgen“ in der Mitteilung), Siri („Neue Aufgabe in
  Bullet“, „Was steht heute in Bullet“). Die Uhr ist eine eigene kleine App: heute, Masterliste, Training
  (Sätze mit der Krone), auf dem Zifferblatt was offen ist. Gezeichnet wie das Journal: Papier, Handschrift
  der Einstellung, Fineliner-Kästchen. Für sie gelten dieselben Regeln wie oben (nichts Wertendes, nichts
  kommt von selbst in den Tag, keine Specials und keine Deko: die gibt es nur auf der Seite).
- Alle gleichen sich über `api.php` ab, jede mit eigenem Journal auf dem Gerät (geht auch ohne Netz); Seite und
  App sagen sich Änderungen sofort (`src/native.ts`, `apple/App/PageTalk.swift`), iPhone und Uhr einander direkt
  (WatchConnectivity). Angemeldet wird nur auf iPhone und iPad (im Safari-Fenster, Google zeigt sich nicht in
  Apps; zurück kommt ein einmaliges Ticket); die Uhr bekommt den Zugang vom iPhone.
- Die Regeln stehen für die Apps noch einmal in Swift (`apple/BulletCore`). Wer in `src/lib` oder `src/store`
  etwas ändert, was Tag, Liste, Haushalt, Endspurt, Training, Farben oder Zeichnungen betrifft, ändert es dort mit:
  `npm test` vergleicht mit den aufgeschriebenen Journalen (`tests/apple`), neu aufschreiben mit
  `APPLE_FIXTURES=write npx vitest run tests/unit/apple.test.ts`, nachrechnen mit
  `swift test --package-path apple/BulletCore`; mit dem echten Server: `node tests/apple/contract.mjs`.
- „Apps prüfen“ (GitHub, bei Änderungen in `apple/`) baut alles auf einem Mac und probiert es in den
  Simulatoren aus (`apple/Probe`). Dort und beim Ausprobieren am Mac bleibt alles still (`Config.isQuiet`).
- Aufs Gerät: `apple/aufspielen.command`. Kostenloses Apple-Konto: läuft sieben Tage, dann neu aufspielen (geht
  automatisch), höchstens drei eigene Apps pro Gerät, keine Push-Nachrichten (Widgets holen Neues etwa alle
  halbe Stunde). Die Team-ID steht nur in `apple/Eigenes.xcconfig` auf dem Mac, nie im Repository (es ist öffentlich).

## Technik

- Preact + TypeScript + Vite. `src/lib` enthält die Regeln ohne Oberfläche und ist
  getestet (`npm test`). Der PHP-Server in `public/` ist es auch (`npm run test:php`).
- Läuft auf dem IONOS-Webspace der Nutzerin unter `alva-van-wilk.de/bullet`.
  Anmeldung mit Google (der Server hält das Refresh-Token), Abgleich per `api.php`.
  Zusammenführen: pro Datensatz gewinnt der neuere.
- Öffnen ohne Netz (`public/sw.js`): Nach jedem Start wird die Seite mit allem gespeichert, was sie braucht
  (Skript, Stile, Schriften; `keepPage`), die Seite selbst zuletzt, damit sie ihre Dateien immer findet. Was nur
  frühere Fassungen brauchten, geht dabei. Neues vom Server hat Vorrang, solange er in 3,5 s antwortet.
- Veröffentlichung wie bei Envoy: Arbeitszweig → Testordner `bullet-test` („Bullet
  Test“, oranges Icon, Schild „Test“, eigene Daten). `main` → echter Ordner. Auf
  `main` kommt nur, was die Nutzerin freigegeben hat. Sie hat erlaubt, immer sofort freizugeben:
  nach den Prüfungen erst Testordner, dann gleich `main`.
- UI-Texte auf Deutsch, Bezeichner und Kommentare im Code auf Englisch. Nichts Wertendes in den Texten
  (kein „schon“, „endlich“, „immerhin“ o. Ä.): sachlich sagen, was ist.
- Robustheit: Einträge im Tag haben eine feste id aus Aufgabe und Tag (`entryId`), damit
  zwei Geräte nicht zwei Zeilen erzeugen. Die Daten auf dem Gerät gehören dem zuletzt
  Angemeldeten (`owner`); meldet sich jemand anderes an, beginnt das Gerät leer. Ein zu großer
  Datensatz (über 20 000 Bytes, Umlaute einfach gezählt) wird vom Server einzeln abgelehnt
  (`rejected`), der Rest geht durch; Notizen sind auf 6000 Zeichen begrenzt. Abmelden mit
  nicht abgeglichenen Änderungen fragt nach. Das Post-it schreibt beim Schließen nur zurück,
  was in ihm geändert wurde (auch beim Verlassen eines Felds und wenn die App in den
  Hintergrund geht), schließt beim Loslassen daneben (der Tipp löst darunter nichts aus) und
  mit Esc (im Feld: erst das Feld verlassen).
- Vor dem Pushen: `npm test`, `npm run test:php`, `npm run build`, danach
  `node scripts/e2e.cjs` (zwei Geräte, Abgleich, Stile von Post-it und Einstellungen).
