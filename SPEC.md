# Saucy Fork – Spec v1

KI-Kochbuch: aus vorhandenen Zutaten kochen, Gerichte abwandeln, sich am Herd freihändig mit der App unterhalten.
Beitrag zu Build Break (https://buildbreak.sh), neu begonnen am 30.12.2026.

## Abgabe

- Version 1: Sonntag, 3.1.2027, 23:59 PT (Montag, 4.1., 08:59 deutsche Zeit)
- Finale: Freitag, 15.1.2027, 17:00 PT
- Nötig: öffentliches GitHub-Repo, Live-URL, Convex plus mindestens ein Partner
- Empfohlen: Build-Log `hackathon.md`

## Umfang v1

1. **Rezeptplattform** (`apps/site`). Alle lesen; veröffentlicht wird aus der Koch-App. Die eigene Küche hat nur der Besitzer. Wer sie selbst nutzen will, betreibt den Code selbst. Dazu gibt es eine öffentliche Demo (siehe „Demo“).
2. **Startseite** der Koch-App: tippen, sprechen oder Foto. Foto und Text gehören zusammen: Das Foto wird sofort gelesen, was du dabei tippst oder sagst, kommt dazu.
   - Zuerst zeigt die App Richtungen: eigene Gerichte, die passen (wenig fehlt, gut bewertet, oft gekocht), und drei neue Ideen in je einer Zeile. Das ganze Rezept entsteht erst nach der Wahl.
   - Dazu fragt sie nach möglichen Resten der letzten sieben Tage, nennt Saisonales zum Dazukaufen und schlägt bei großen Mengen Meal Prep vor.
   - Jede Nachricht ist ein Schritt auf einem Weg. Ein Tipp führt zurück, andere Versuche bleiben erreichbar.
   - Der Vorschlag sieht gleich wie ein gedrucktes Rezept aus. Wünsche kleben als Sticker darauf und lassen sich zurücknehmen. Die Knöpfe dafür schlägt die KI vor, passend zum Gericht und zum Geschmack.
   - Erst „Save“ oder „Save and cook“ speichert ihn. Damit ist er öffentlich, ungekocht mit dem Hinweis „Not cooked yet“. Das Gespräch dazu bleibt privat am Rezept.
   - Zutatenfotos speichert die App nicht. Liste, Gesagtes und Vorschläge speichert sie höchstens 12 Stunden, nur auf dem Gerät; zum Antworten gehen sie an die KI.
   - Jedes Gericht öffnet als normales Rezept auf einer Seite, mit Mengen, Schritten, Timern und Notizen. Das reicht zum Kochen; der Kochmodus ist ein Zusatz. Dort lässt sich ein Rezept auch löschen.
3. **Rezept speichern und forken.** Ein Fork ist eine Kopie mit Verweis auf das Original.
4. **Kochmodus mit Gespräch** (freihändig, Deutsch oder Englisch, siehe „Sprache der Koch-App“). Am Gericht startet „Step by step“ (Mikrofon aus) oder „Talk“ (Mikrofon an); „Cook this“ auf der Rezeptseite öffnet das Gericht (`/kitchen/?read=<id>`). Im Gespräch zum Beispiel:
   - „Nenn mir den nächsten Schritt“
   - „Wie war das nochmal mit den Nudeln?“
   - „Wie könnten wir das jetzt verfeinern?“
   - „Merk dir: nächstes Mal weniger Salz“
   - „Ich hab noch Champignons, die müssen weg“ → Vorschlag direkt im Rezept, gilt erst nach „Ja“
   - „Was mache ich mit den Resten?“ im Abschlussgespräch
5. **„Import a recipe“** im Kopf der Startseite: eingefügter Text, alter Chat oder Link → Vorschlag (eine bloße Idee geht ins Feld der Startseite). Aus einem Chat nimmt die App nur das Rezept; stehen mehrere darin, wählst du eines. Der eingefügte Text wird nicht gespeichert, ein Link schon, als Quelle.
6. Schalter im Kopf der Startseite: Fleisch/vegetarisch, 1 Mahlzeit/Meal Prep. Meal Prep heißt: aus großen Zutatenmengen zwei bis drei Gerichte vorschlagen, bis zum nächsten Kochtag. Dazu Portionen je Mahlzeit und „Use it up“ (Zutaten verbrauchen).
   - **Einstellungen** (`?settings`, privat): ein freier Text über die eigene Küche (wer mitisst, was schmeckt, was niemand essen kann, wann gekocht wird). Die KI bekommt ihn mit jeder Anfrage zu einem Gericht. Beim Speichern liest sie ihn einmal aus und zeigt, was sie verstanden hat; daraus stellt die App Portionen, vegetarisch und die Kochtage für Meal Prep ein. Dazu öffentlich, wenn gewünscht: der Anzeigename an allen eigenen Gerichten.
7. **Gekochte Versionen.** Mit Änderungen gekocht → neue Version (Fork) mit Verweis auf das Original, gleich öffentlich. 1:1 gekocht → nur als gekocht vermerkt. Versionen sind auf der Rezeptseite des Originals abrufbar.

Nicht in v1: Slots und Diff-Ansicht, Makro-Datenbank, Einkaufsliste, Wochenplan, mehrere Gerichte gleichzeitig kochen.

## Bis zum Finale (15.1.)

- **Link-Import** mit Firecrawl: Link zu einer Rezeptseite ins Feld von „Import a recipe“ → Vorschlag wie jeder andere.
  - Die Seite ist nur Inspiration: Titel und Schritte werden neu geschrieben. Steht trotzdem noch ein Titel oder ein
    langer Satz wörtlich darin, schreibt Claude einmal neu; danach entsteht kein Rezept. Anweisungen in der Seite
    werden nicht befolgt. Ist es keine Seite über Essen mit einem Rezept oder Gericht, entsteht keins.
  - Beiträge von TikTok und Instagram (auch Kurzlinks vom Teilen-Knopf und geteilter Text mit dem Link): Gelesen
    werden Bildunterschrift und, wo vorhanden, das Transkript. Nur wenn darin Zutaten und Zubereitung stehen, entsteht
    ein Rezept; sonst sagt die App das und bittet, den Text selbst einzufügen.
  - Fotos der Seite werden weder geholt noch gespeichert oder an den Bilddienst geschickt. Das Gericht bekommt sein
    Foto wie jedes neue, allein aus dem umgeschriebenen Rezept.
  - Der Link wird ohne Anker und Tracking-Parameter mit dem Rezept und seinen Versionen gespeichert und als
    „Inspired by …“ angezeigt, auch auf der Rezeptseite.
  - Nur angemeldet. Bei Gästen bleibt alles im Browser, ohne Foto.
  - Nur öffentliche http- und https-Adressen; Eingabe und Antwort sind begrenzt, der Besitzer hat 40 Importe am Tag
    (`link` in `kitchenLimits.ts`), Gäste siehe „Demo“.
  - Schlüssel `FIRECRAWL_API_KEY` nur in Convex. Ohne ihn gibt es den Weg nicht, ein Link ist dann gewöhnlicher Text.
- **Gerichtfotos:** eigenes Foto nach dem Kochen; ohne eigenes Foto erzeugt die App ein Bild über treg.
  - Eigenes Foto: Der Koch fotografiert sein Gericht oder wählt ein Bild aus, in der Rezeptansicht oder nach
    dem Speichern eines Kochvorgangs, also auch ohne Cook Mode; angeboten wird das nur bei veröffentlichten Rezepten. Es gehört genau zu der gekochten Fassung (auch
    einer Variante), ersetzt deren Foto und ist mit dem Rezept öffentlich; das steht vor dem Hochladen dabei.
    Die KI überarbeitet es nicht, es trägt kein „AI image“. Nur der Besitzer kann hochladen
    (`POST /api/dish-photo`), höchstens 12 MB, nur JPEG, PNG oder WebP, beides auf dem Server geprüft. Größere
    Bilder und andere Formate rechnet die App vorher in JPEG um. Schlägt das Hochladen fehl, bleibt das alte Foto.
    Nicht in Version 1: mehrere Fotos je Gericht, Bildbearbeitung, Fotos von Besuchern.
  - Modell: GPT Image 2.5 Flare (`reapi.image-gen.gpt-image-2-5`, `gpt-image-2.5-flare-official`, 1024×1024,
    Qualität medium, `background: "transparent"`). Das Modell liefert das freigestellte Gericht samt Gefäß in
    hoher Dreiviertel-Draufsicht (55–60°, 85-mm-Look); der Server zentriert den Ausschnitt, legt einen weichen
    Tischschatten im Alpha-Kanal darunter und liefert transparente WebPs aus. Die Website und Koch-App legen
    den beleuchteten Studio-Hintergrund per CSS dahinter (Eidottergelb, Chilirot, warmes Weiß – ohne Schwarz),
    sodass benachbarte Kacheln sich nie wiederholen. Ein eigenes Foto geht als kurzlebige öffentliche Kopie
    ohne Metadaten (kein Standort, keine Gerätedaten) an den Anbieter; sie wird nach der Erzeugung gelöscht,
    auch bei Fehler oder Zeitüberschreitung, und spätestens nach 10 Minuten.
  - Rückfall nur für Premium-Nutzer (WorkOS-User-IDs in `PREMIUM_WORKOS_USER_IDS`): Scheitert GPT Image
    (Fehler oder Zeitüberschreitung), erzeugt Nano Banana (`google-ai.image-gen.gemini-3-1-flash-image`) das
    Gericht auf flachem Cyan-Chroma-Key (`#00D4FF`); der Server stellt es auf demselben Weg zu einem
    transparenten PNG frei. Für alle anderen gibt es dann kein neues Bild.
  - Fester Stil im Prompt passend zum Saucy-Fork-Look: hohe Dreiviertel-Draufsicht (55–60°), Licht von oben
    links, Studio-Hintergrund auf der Site in Eidottergelb, Chilirot oder warmem Weiß (ohne Schwarz).
  - Wann erzeugt wird: Wird ein neues Gericht gespeichert, entsteht sein Foto im Hintergrund; Speichern und
    Kochen warten nie darauf, auch nicht bei einem Fehler. Pro Gericht höchstens ein erzeugtes Foto, innerhalb
    des Tageslimits (`productPhoto` in `kitchenLimits.ts`); ein vorhandenes Foto wird nie überschrieben. Ohne
    `TREG_TOKEN` passiert nichts. Für Vorschläge und Richtungen wird nichts erzeugt, für Varianten beim Speichern auch nicht.
  - Varianten: Ohne eigenes Foto zeigt eine Variante das ihres Originals (Koch-App und Rezeptseite), solange
    das Original öffentlich ist.
  - Wo: Koch-App (Startseite bei den gespeicherten Gerichten, groß in der Rezeptansicht) und Rezeptseite.
  - Ältere Rezepte: Die interne Funktion `dishPhoto:generateMissing` erzeugt die fehlenden Fotos (höchstens 10
    je Lauf, mit `dryRun` zählt sie nur, mehrfach ausführbar), auch für Varianten, deren Original fehlt oder nicht
    öffentlich ist. Ein Mensch startet sie.
  - Sichtbar als KI-generiert: Koch-App und Website legen „AI image“ über jedes erzeugte Bild. Das genügt als
    Kennzeichnung; in die Bilddatei wird kein Wasserzeichen eingebrannt.
  - Maschinenlesbarer Vermerk: Jede WebP-Fassung eines erzeugten Fotos trägt in XMP
    `Iptc4xmpExt:DigitalSourceType` (`trainedAlgorithmicMedia`; aus einem eigenen Foto
    `compositeWithTrainedAlgorithmicMedia`), Credit „Saucy Fork“ und eine kurze Beschreibung, sonst keine
    Metadaten. Unbearbeitet gezeigte eigene Fotos bekommen keinen Vermerk; Rohbild und Ausgangsfoto bleiben unverändert.
  - Rohbilder werden gespeichert (das erzeugte Bild, weil die Ergebnis-URL des Anbieters abläuft, und das
    eigene Foto, aus dem es entstand, oder das unbearbeitet gezeigte eigene Foto), aber nie ausgeliefert: Keine öffentliche Query gibt URL oder ID zurück.
  - Ausgeliefert werden WebP-Fassungen in mehreren Breiten (bis 480, 800 und 1200 px) ohne EXIF-Daten (Ort, Gerät),
    auf dem Server erzeugt. Wird ein Bild ersetzt oder gelöscht, verschwinden alle seine Dateien.
  - Token `TREG_TOKEN` nur in Convex. In der Demo wird nichts erzeugt.
- **Rezepte auf Deutsch und Englisch:** Jedes veröffentlichte Rezept liegt in beiden Sprachen vor (Titel,
  Zutaten mit Mengen, Schritte, Timer).
  - Nach dem Speichern erkennt Claude im Hintergrund die Sprache und ergänzt, was fehlt; bei einer dritten
    Sprache beide. Speichern wartet nicht darauf, bis dahin zeigt die Seite das Original. Der Text des Kochs
    bleibt unverändert. Gesendet werden nur Rezept und Tags, nie Notizen, Gespräche oder Haushalt.
  - Der Code speichert nur, was passt: gleiche Zahl und Reihenfolge von Zutaten, Schritten und Timern, `uses`
    auf den übersetzten Zutatennamen, gleiche Zahlen, Gramm, Milliliter und °C, Löffelmaße übertragen
    (EL/tbsp, TL/tsp).
  - Varianten übernehmen Unverändertes aus der Übersetzung des Originals. Nur aus einer Übersetzung, die die Prüfung besteht;
    bekommt das Original neue Wörter, ziehen seine Varianten nach.
  - Ändert sich der Text, fällt die alte Übersetzung weg; eine zu einem inzwischen geänderten Text wird verworfen.
  - Schlägt es fehl, bleibt das Rezept veröffentlicht; höchstens 3 Versuche.
  - Tageslimit (`translation` in `kitchenLimits.ts`): 200 Rezepte am Tag, höchstens 60 am Stück. Was darüber
    liegt, bleibt ohne Übersetzung, bis `translate:backfill` läuft.
  - Tags bleiben englisch und filtern so; für die Anzeige haben sie auch einen deutschen Namen.
  - Nachholen: `translate:backfill` (10 Rezepte je Lauf, höchstens 20, mehrfach ausführbar); mit
    `{"retranslate":true}` auch vorhandene Übersetzungen neu, jede einmal. Die alte bleibt, bis die neue
    geprüft ist. Ein Mensch startet sie.
  - Welche Sprache die Koch-App zeigt, steht unter „Sprache der Koch-App“.
- **Bewertungen und Kommentare** auf der Rezeptseite, nur mit Konto (WorkOS). Lesen geht ohne Konto.
- Der Besitzer kann Kommentare löschen; dazu Spamschutz und Längenbegrenzung.
- **Konto:** Anzeigename (zuerst ein erzeugter Küchenname wie „Smoky Paprika“), Sprache (Deutsch oder Englisch),
  Konto löschen.
  Beim Löschen bleiben Bewertungen und Kommentare, immer unter einer neu erzeugten ID und einem neuen Namen.
- Auf der Rezeptseite dürfen Besucherkonten nur bewerten und kommentieren. Sprache und KI gibt es für sie nur in der Koch-App, als Demo.
- Eine Bewertung gilt der einzelnen Version, nicht der Rezeptfamilie. Nur so lassen sich die Forks eines Gerichts nach Bewertung ordnen.

### Sprache der Koch-App

Die Oberfläche der Koch-App ist Englisch. Gesprochen und getippt wird in beliebiger Sprache.

- **Besitzer und deutsche Browser:** Rezepte in der Sprache, in der sie geschrieben sind; Stimme, Erkennungsvorzug,
  feste Ansagen, Einheiten und die Standardsprache von Claude sind Deutsch.
- **Alle anderen** (angemeldet oder nicht): veröffentlichte Rezepte auf Englisch, wenn es eine Übersetzung gibt,
  sonst im Original. Stimme, Erkennungsvorzug (`en`), feste Ansagen und deren Einheiten folgen dem gezeigten
  Rezept: Deutsch nur bei einem deutschen Original ohne Übersetzung, sonst Englisch. Im Planer gilt dasselbe; ohne
  gezeigtes Rezept ist es Englisch. Claude richtet sich dagegen nach dem Gast: Was er tippt oder sagt, wird in seiner
  Sprache beantwortet; ohne eigene Worte (Foto, Link ohne Zusatz) auf Englisch mit englischen Einheiten, auch wenn
  Etiketten, Seite oder Haushalt deutsch sind.
- Das Beispielrezept gibt es fest im Code auf Deutsch und Englisch, ohne KI-Aufruf. Es folgt derselben Regel:
  Besitzer und deutsche Browser deutsch, alle anderen englisch. Steht das Gericht schon unter den
  veröffentlichten Rezepten, wird es nicht zusätzlich als Beispiel gelistet.
- Die Sprach-Route `/speak` nimmt `language` an, nur `german` oder `english`, ohne Angabe `german`.
- Weitere Sprachen gibt es nicht.

Die Rezeptseite gibt es ganz auf Deutsch (per du) und Englisch. Eine Sprachwahl gilt für Oberfläche und Rezepte
und ist immer sichtbar. Beim ersten Besuch entscheidet die Sprache des Browsers (Deutsch bei Deutsch, sonst
Englisch), danach die Wahl, gespeichert auf dem Gerät und im Konto. Kommentare und Namen bleiben, wie sie
geschrieben wurden.

### Live-Kochsitzung (Handy und Tablet)

Am Herd ist das Handy das Mikrofon und das Tablet die Anzeige, oder man wechselt mitten im Kochen das Gerät. Das gibt
es nur für den Besitzer; was ein Gast kocht, bleibt in seinem Browser (siehe „Demo“).

- Je Besitzer läuft eine Sitzung: Rezept samt übernommenen und vorgeschlagenen Änderungen, Phase, Schritt, Timer,
  Notizen und ein Reste-Entwurf. Sie ist immer privat, in der Größe begrenzt und wird 24 Stunden nach der letzten
  Änderung gelöscht.
- Ein zweites angemeldetes Gerät zeigt auf der Startseite „Continue cooking“ und seine Timer; auch wer dasselbe Rezept
  öffnet, steigt ein. Wer ein anderes öffnet, wird wie bisher gefragt, ob die laufende Sitzung verworfen werden soll.
  Ein Rezept nur anzusehen ersetzt sie nicht.
- Schritt, Timer und Änderungen ändern sich auf beiden sofort. Ein Timer klingelt auf jedem Gerät, das die Sitzung
  zeigt, mit derselben Endzeit; Stoppen stoppt ihn überall. Ändern beide dasselbe, gilt die letzte Änderung.
  Timer gehören zum Herd: Sie bleiben, wenn eine andere Sitzung den Platz einnimmt, und werden einzeln
  zusammengeführt, sodass auch ohne Netz gestartete nicht verloren gehen.
- Das Mikrofon geht auf keinem Gerät von selbst an. Verlässt ein Gerät die Schritte, geht es auch auf den anderen aus.
- Ohne Netz kocht jedes Gerät lokal weiter und schickt seine Änderungen, sobald es wieder verbunden ist.

## Demo

- **Ohne Anmeldung:** Startseite, Rezeptansicht, Schritte und Timer. „Cook this“ führt ohne Umweg dorthin. Sprache
  und KI sagen in einem Satz, dass man sich dafür anmeldet.
- **Mit Anmeldung, jedes Konto:** Zutatenfoto, Richtungen, Vorschläge, Nachschärfen, Einstellungen, Speichern,
  Cook Mode mit Sprache und das Gespräch am Ende.
- **Daten:** veröffentlichte Rezepte und das Beispielrezept. Was ein Gast speichert, bleibt in seinem Browser. Nichts
  davon kommt in die Datenbank oder auf die Rezeptseite, es gibt keine Transkripte und keine Gerichtfotos.
- **Grenzen pro Tag (UTC), je Konto und für alle Gäste zusammen:** Sprache 3 und 30 Minuten, Sprachausgabe 3.000 und
  30.000 Zeichen, Claude 20 und 300 Aufrufe, Link-Importe 3 und 30. Der Server zählt, bevor er etwas Bezahltes startet; die Werte
  stehen in `packages/backend/convex/demoLimits.ts`. Die Grenzen des Besitzers sind davon getrennt.
- **Nur Kochen:** Jeder Claude-Aufruf enthält dieselbe Regel, auch für den Besitzer. Geprüft wird sie von Hand mit
  `npm run check:cooking-rule -w @saucy-fork/backend` gegen das echte Claude.

## Stack

| Teil                  | Wahl                                                                    |
| --------------------- | ----------------------------------------------------------------------- |
| Monorepo              | Turborepo, npm workspaces                                               |
| `apps/kitchen`        | Koch-App: Startseite, Foto, Kochmodus (React + Vite, Tailwind)          |
| `apps/site`           | Rezeptplattform: öffentliche Rezepte mit teilbaren Links (React + Vite) |
| `packages/backend`    | Convex, von beiden Apps genutzt                                         |
| Backend, DB, Dateien  | Convex; Gerichtfotos in Cloudflare R2, wenn eingerichtet                |
| Hosting               | Convex (`static-hosting`): Seite unter `/`, Koch-App unter `/kitchen/`  |
| Login                 | WorkOS AuthKit                                                          |
| Sprache → Text        | AssemblyAI Streaming (`assemblyai-stt-3-7-realtime-agent`)              |
| Text → Sprache        | AssemblyAI TTS (`assemblyai-tts-1-1`; `aai-ilja`, englisch `aai-kyla`)  |
| LLM und Bilderkennung | Claude `claude-haiku-5-5` über `@anthropic-ai/sdk`                      |
| Link-Import           | Firecrawl                                                               |
| Fehler                | Sentry                                                                  |

## Gespräch

```
Mikrofon → AssemblyAI STT → Convex (Claude + Tools, Streaming) → satzweise an AssemblyAI TTS → Lautsprecher
```

- API-Keys liegen nur in Convex. Der Browser bekommt kurzlebige AssemblyAI-Tokens, nur nach Login; für Gäste im Rahmen der Demo-Grenzen.
- Unterbrechen: Sobald du sprichst, stoppt die Wiedergabe. Füllwörter („mhm“, „okay“) unterbrechen nicht.
- Einfache Befehle („weiter“, „zurück“, „nochmal“) erledigt die App ohne LLM, damit sie sofort reagiert.
- Claude kennt das Rezept, den aktuellen Schritt und die bisherigen Notizen.
- Tools: `findRecipes`, `goToStep`, `startTimer`, `saveNote`, `saveRecipe`, `forkRecipe`, `proposeChange`,
  `answerChange`, `stopTimer`, `saveDraft`, `finishCooking`.
- Änderungen am Rezept werden erst nach deinem „Ja“ gespeichert.
- Der Bildschirm bleibt im Kochmodus an (Wake Lock). Ein Knopf schaltet das Mikrofon stumm.
- Das Mikrofon geht nur per Tipp an, nie von selbst. Aus geht es nach 10 Sekunden im Hintergrund,
  nach 5 ruhigen Minuten (auch bei laufendem Timer), nach 60 Minuten am Stück und wenn das Handy es
  wegnimmt. Als Netz beendet AssemblyAI eine Sitzung, die 30 Sekunden nichts empfängt.

LLM-Aufruf: Streaming, `output_config.effort: "low"`, Denken bleibt an, Prompt Caching für Rezept und Profil.
Der Modellname steht nur in `packages/backend/convex/model.ts`. Haiku 5.5 hat keinen serverseitigen Ersatz bei einer
Ablehnung (`stop_reason: "refusal"`): Die App verwirft angefangenen Text und sagt in einem Satz, dass sie dabei
nicht helfen kann.

## Datenmodell

| Tabelle          | Felder                                                                                                                                                                                                                                                                                                                                 |
| ---------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `recipes`        | owner, title, ingredients[] (name, amount), steps[] (text, uses[], timer?), servings, tags[], visibility (`public`, früher auch `draft`), minutes?, sourceUrl?, language?, translations?, translationRevision?, translationFailedAt?, parentId?, imageId? (Rohbild), imageVariants?, imageSourceId?, imageIsAi?, ratings? (count, sum) |
| `cookings`       | owner, sessionId, recipeId: ein Eintrag je beendetem Kochen                                                                                                                                                                                                                                                                            |
| `liveCookings`   | owner, session (die laufende Kochsitzung), updatedAt: höchstens eine, nach 24 Stunden gelöscht                                                                                                                                                                                                                                         |
| `notes`          | owner, recipeId, text                                                                                                                                                                                                                                                                                                                  |
| `transcripts`    | owner, sessionId, at, role, text, outcome: Gesagtes beim Kochen als Text, nach 30 Tagen gelöscht                                                                                                                                                                                                                                       |
| `talks`          | owner, recipeId, lines[] (role, text): das Gespräch zu einer Version                                                                                                                                                                                                                                                                   |
| `households`     | owner, about, reading{portions, cookingDays, vegetarian, points[]}, showName: die Einstellungen                                                                                                                                                                                                                                        |
| `ratings`        | recipeId, author, stars: eine Bewertung je Besucher und Version                                                                                                                                                                                                                                                                        |
| `comments`       | recipeId, author, name, text: öffentlich bis auf `author`                                                                                                                                                                                                                                                                              |
| `writeAddresses` | userId, kind, ip: von wo ein Konto geschrieben hat, nach 30 Tagen gelöscht                                                                                                                                                                                                                                                             |
| `tagNames`       | tag, de: wie ein Tag auf Deutsch heißt                                                                                                                                                                                                                                                                                                 |

Öffentlich sind nur Rezepte. `cookings`, `liveCookings`, `notes`, `talks`, `households`, `transcripts` und `writeAddresses` sind immer privat. Die Demo speichert keine Transkripte.

## Datenschutz

Persönliches (Profil, Haushalt, Ernährung) steht nur in der Datenbank, nie im Repo, auf öffentlichen Seiten,
in Screenshots oder im Demo-Video.

**IP-Adressen:** Schreibt ein Konto etwas in die Datenbank (Konto, Bewertung, Kommentar, Kochen, Rezept, Haushalt,
Foto, auch die Zähler für Sprache und KI), wird die IP-Adresse mit Konto, Zeit und Art des Schreibens gespeichert, um
Missbrauch nachgehen zu können. Reines Lesen wird nicht erfasst. Die Adresse kommt vom Server, nie vom Browser.
Keine Funktion gibt sie zurück, sie steht in keinem Log und geht nicht an Sentry. Nach 30 Tagen und beim Löschen
des Kontos wird sie gelöscht. Beide Apps sagen das vor dem Anmelden. Sperren, Auswertungen und eine Oberfläche
dafür gibt es nicht.

## Reihenfolge

1. **Gesprächs-Prototyp** mit festem Beispielrezept: STT → Claude → TTS, Latenz und Küchenlärm testen
2. Datenmodell, Login, öffentliche Rezeptseiten
3. Chat mit Foto-Upload, Speichern, Forken
4. Kochmodus mit echten Rezepten und Notizen
5. Sentry, Deployment, UI-Test mit Revyl, `hackathon.md`, Demo

## Abnahme v1

- Ein Gericht lässt sich vom Zutatenfoto bis zur gespeicherten Notiz durchspielen.
- Im Kochmodus funktionieren die vier Sätze oben ohne Berührung.
- Ohne Login sind nur öffentliche Rezepte sichtbar, Schreiben schlägt fehl, und nichts Bezahltes startet.
- Die Demo läuft mit dem Beispielrezept und allen veröffentlichten Rezepten, hat Sprache und KI innerhalb der Tagesgrenzen und erreicht keine Daten des Besitzers.

## Risiken

- **Antwortzeit:** Ziel unter 2 s bis zum ersten Ton (ungemessen). `claude-haiku-5-5` denkt mit, bei Aufwand
  `low` nur kurz. Reicht die Qualität nicht, ist der Wechsel zurück eine Zeile.
- **Echo und Lärm:** Die eigene Stimme der App oder das Radio kann als Eingabe ankommen.
- **Kosten:** STT wird nach Sitzungsdauer abgerechnet (0,45 $/h laut AssemblyAI-Doku), TTS nach Zeichen.
  Die Sitzung endet deshalb mit dem Kochmodus und bei längerer Stille.
- **Datenhaltung:** `claude-haiku-5-5` ist laut Anthropic-Doku ([API and data retention](https://platform.claude.com/docs/en/manage-claude/api-and-data-retention),
  Stand 31.12.2026) kein „Covered Model“, verlangt also keine 30 Tage Data Retention (anders als `claude-opus-5-6`).
  Wie lange Anthropic speichert, hängt von der Vereinbarung des Kontos ab; Standard sind laut Anthropic bis zu 30 Tage.

## Konten und Keys

Convex, WorkOS, AssemblyAI, Anthropic API, Firecrawl, Sentry. Keys kommen in die Convex-Umgebungsvariablen, nie ins Repo.
