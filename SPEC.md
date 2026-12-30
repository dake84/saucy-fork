# Saucy Fork – Spec v1

KI-Kochbuch: aus vorhandenen Zutaten kochen, Gerichte abwandeln, sich am Herd freihändig mit der App unterhalten.
Beitrag zu Build Break (https://buildbreak.sh), neu begonnen am 30.12.2026.

## Abgabe

- Version 1: Sonntag, 3.1.2027, 23:59 PT (Montag, 4.1., 08:59 deutsche Zeit)
- Finale: Freitag, 15.1.2027, 17:00 PT
- Nötig: öffentliches GitHub-Repo, Live-URL, Convex plus mindestens ein Partner
- Empfohlen: Build-Log `hackathon.md`

## Umfang v1

1. **Rezeptplattform** (`apps/site`). Alle lesen; veröffentlicht wird aus der Koch-App. In v1 hat nur der Besitzer ein Konto. Wer die App selbst nutzen will, betreibt den Code selbst. Dazu gibt es eine öffentliche Demo ohne Konto.
2. **Chat** mit Tippen und Foto-Upload. Zutatenfoto → erkannte Liste (korrigierbar) → passende eigene Gerichte → sonst neuer Vorschlag.
3. **Rezept speichern und forken.** Ein Fork ist eine Kopie mit Verweis auf das Original.
4. **Kochmodus mit Gespräch** (freihändig, Deutsch):
   - „Nenn mir den nächsten Schritt“
   - „Wie war das nochmal mit den Nudeln?“
   - „Wie könnten wir das jetzt verfeinern?“
   - „Merk dir: nächstes Mal weniger Salz“
   - „Ich hab noch Champignons, die müssen weg“ → Vorschlag direkt im Rezept, gilt erst nach „Ja“
   - „Was mache ich mit den Resten?“ im Abschlussgespräch
5. **Import** durch Einfügen eines alten Chats → Rezeptentwurf (privat).
6. Schalter im Kopf: Fleisch/vegetarisch, 1 Mahlzeit/Meal Prep. Meal Prep heißt: aus großen Zutatenmengen mehrere Gerichte vorschlagen, im Chat.
7. **Gekochte Versionen.** Mit Änderungen gekocht → neue private Version (Fork) mit Verweis auf das Original. 1:1 gekocht → nur als gekocht vermerkt. Der Abschluss fragt, ob die Version veröffentlicht wird. Veröffentlichte Versionen sind auf der Rezeptseite des Originals abrufbar.

Nicht in v1: Slots und Diff-Ansicht, Makro-Datenbank, Einkaufsliste, Link-Import (Firecrawl), Wochenplan, mehrere Gerichte gleichzeitig kochen.

## Bis zum Finale (15.1.)

- **Link-Import** mit Firecrawl: Link schicken → privater Rezeptentwurf.
- **Gerichtfotos:** eigenes Foto nach dem Kochen; ohne eigenes Foto erzeugt die App ein Bild über treg.
  - Kleines Modell: FLUX Schnell (`replicate.image-gen.flux-schnell`), 0,003 $ pro Bild.
  - Fester Stil im Prompt passend zum Saucy-Fork-Look: Hintergrund in Chilirot, Eidottergelb, Weiß oder Schwarz.
  - Sichtbar als KI-generiert: Das Wasserzeichen wird nach der Erzeugung auf dem Server ins Bild gebrannt,
    gespeichert wird nur die gekennzeichnete Fassung (die Ergebnis-URL des Anbieters läuft ab).
  - Token `TREG_TOKEN` nur in Convex. In der Demo wird nichts erzeugt.
- **Bewertungen und Kommentare** auf der Rezeptseite, nur mit Konto (WorkOS). Lesen geht ohne Konto.
- Der Besitzer kann Kommentare löschen; dazu Spamschutz und Längenbegrenzung.
- Besucherkonten dürfen nur bewerten und kommentieren. Sie bekommen keine Sprach- oder Claude-Tokens.
- Offen: Gilt eine Bewertung der einzelnen Version oder dem Rezept insgesamt?

Die Oberfläche ist Englisch. Gesprochen und getippt wird in beliebiger Sprache, zuerst getestet auf Deutsch.

## Stack

| Teil                  | Wahl                                                                                       |
| --------------------- | ------------------------------------------------------------------------------------------ |
| Monorepo              | Turborepo, npm workspaces                                                                  |
| `apps/kitchen`        | Koch-App: Chat, Foto, Kochmodus, Entwürfe (React + Vite, Tailwind)                         |
| `apps/site`           | Rezeptplattform: öffentliche Rezepte mit teilbaren Links (Next.js, serverseitig gerendert) |
| `packages/backend`    | Convex, von beiden Apps genutzt                                                            |
| Backend, DB, Dateien  | Convex                                                                                     |
| Login                 | WorkOS AuthKit                                                                             |
| Sprache → Text        | AssemblyAI Streaming (`assemblyai-stt-3-7-realtime-agent`)                                 |
| Text → Sprache        | AssemblyAI TTS (`assemblyai-tts-1-1`, Stimme `aai-magdalena` oder `aai-gunther`)           |
| LLM und Bilderkennung | Claude `claude-opus-5-6` über `@anthropic-ai/sdk`                                          |
| Fehler                | Sentry                                                                                     |

## Gespräch

```
Mikrofon → AssemblyAI STT → Convex (Claude + Tools, Streaming) → satzweise an AssemblyAI TTS → Lautsprecher
```

- API-Keys liegen nur in Convex. Der Browser bekommt kurzlebige AssemblyAI-Tokens, nur nach Login oder im Rahmen der Demo-Grenzen.
- Unterbrechen: Sobald du sprichst, stoppt die Wiedergabe. Füllwörter („mhm“, „okay“) unterbrechen nicht.
- Einfache Befehle („weiter“, „zurück“, „nochmal“) erledigt die App ohne LLM, damit sie sofort reagiert.
- Claude kennt das Rezept, den aktuellen Schritt und die bisherigen Notizen.
- Tools: `findRecipes`, `goToStep`, `startTimer`, `saveNote`, `saveRecipe`, `forkRecipe`, `proposeChange`.
- Änderungen am Rezept werden erst nach deinem „Ja“ gespeichert.
- Der Bildschirm bleibt im Kochmodus an (Wake Lock). Ein Knopf schaltet das Mikrofon stumm.

LLM-Aufruf: Streaming, `output_config.effort: "low"`, Prompt Caching für Rezept und Profil,
serverseitiges `fallbacks: "default"`.

## Datenmodell

| Tabelle    | Felder                                                                                                     |
| ---------- | ---------------------------------------------------------------------------------------------------------- |
| `recipes`  | owner, title, ingredients[], steps[], servings, tags[], visibility (`draft`/`public`), parentId?, imageId? |
| `notes`    | recipeId, text, createdAt                                                                                  |
| `messages` | owner, role, text, imageId?, recipeId?                                                                     |
| `profile`  | owner, Vorrat, Geräte, Vorlieben, Modus                                                                    |

`notes`, `messages` und `profile` sind immer privat.

## Datenschutz

Persönliches (Profil, Haushalt, Ernährung) steht nur in der Datenbank, nie im Repo, auf öffentlichen Seiten,
in Screenshots oder im Demo-Video.

## Reihenfolge

1. **Gesprächs-Prototyp** mit festem Beispielrezept: STT → Claude → TTS, Latenz und Küchenlärm testen
2. Datenmodell, Login, öffentliche Rezeptseiten
3. Chat mit Foto-Upload, Speichern, Forken
4. Kochmodus mit echten Rezepten und Notizen
5. Sentry, Deployment, UI-Test mit Revyl, `hackathon.md`, Demo

## Abnahme v1

- Ein Gericht lässt sich vom Zutatenfoto bis zur gespeicherten Notiz durchspielen.
- Im Kochmodus funktionieren die vier Sätze oben ohne Berührung.
- Ohne Login sind nur öffentliche Rezepte sichtbar, und Schreiben schlägt fehl. Tokens gibt es ohne Login nur für die Demo.
- Die Demo läuft nur auf Beispieldaten, hat Sprache, höchstens 3 Minuten pro Besucher und Tag plus eine Gesamtgrenze pro Tag (Vorschlag: 30 Minuten), und erreicht keine Daten des Besitzers.

## Risiken

- **Antwortzeit:** Ziel unter 2 s bis zum ersten Ton (ungemessen). `claude-opus-5-6` denkt immer mit.
  Ist es zu langsam, sind `claude-sonnet-5-6` oder `claude-haiku-5-5` die schnelleren Alternativen.
- **Echo und Lärm:** Die eigene Stimme der App oder das Radio kann als Eingabe ankommen.
- **Kosten:** STT wird nach Sitzungsdauer abgerechnet (0,45 $/h laut AssemblyAI-Doku), TTS nach Zeichen.
  Die Sitzung endet deshalb mit dem Kochmodus und bei längerer Stille.
- **Datenhaltung:** `claude-opus-5-6` setzt 30 Tage Data Retention bei Anthropic voraus.

## Konten und Keys

Convex, WorkOS, AssemblyAI, Anthropic API, Sentry. Keys kommen in die Convex-Umgebungsvariablen, nie ins Repo.
