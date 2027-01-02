export type ScreenId =
  | "start" | "items" | "new" | "matches" | "suggestion" | "bundle" | "dish"
  | "page" | "steps" | "talk" | "closing" | "site" | "siteRecipe" | "settings";

export type Node = {
  id: ScreenId; name: string; hint: string;
  x: number; y: number;
  state: "built" | "planned";
};

export const W = 1160, H = 520, NW = 150, NH = 74;
const col = (n: number) => 20 + n * 194;
const row = [44, 214, 384];

export const nodes: Node[] = [
  { id: "new", name: "+ New recipe", hint: "Idee, Text, Link", x: col(1), y: row[0], state: "built" },
  { id: "suggestion", name: "Vorschlag", hint: "anpassen", x: col(2), y: row[0], state: "built" },
  { id: "bundle", name: "Rezept-Bund", hint: "vorkochen", x: col(3), y: row[0], state: "planned" },
  { id: "page", name: "Eine Seite", hint: "selbst lesen", x: col(4), y: row[0], state: "built" },
  { id: "start", name: "Startseite", hint: "Was ist da?", x: col(0), y: row[1], state: "built" },
  { id: "items", name: "Zutatenliste", hint: "korrigieren", x: col(1), y: row[1], state: "built" },
  { id: "matches", name: "Richtungen", hint: "eigene und neue", x: col(2), y: row[1], state: "built" },
  { id: "dish", name: "Gericht", hint: "die Drehscheibe", x: col(3), y: row[1], state: "built" },
  { id: "steps", name: "Schritt für Schritt", hint: "tippen", x: col(4), y: row[1], state: "built" },
  { id: "closing", name: "Abschluss", hint: "Notizen", x: col(5), y: row[1], state: "built" },
  { id: "settings", name: "Einstellungen", hint: "ein freier Text", x: col(0), y: row[2], state: "built" },
  { id: "site", name: "Kochbuch", hint: "öffentliche Seite", x: col(1), y: row[2], state: "built" },
  { id: "siteRecipe", name: "Rezept", hint: "öffentliche Seite", x: col(2), y: row[2], state: "built" },
  { id: "talk", name: "Sprechen", hint: "freihändig", x: col(4), y: row[2], state: "built" },
];

/** Drawn by hand, so that no line runs through a box. */
export const edges: Record<string, string> = {
  "start>settings": "M34 288 V384",
  "settings>start": "M54 384 V288",
  "start>items": "M170 251 H214",
  "start>new": "M95 214 V81 H214",
  "items>matches": "M364 251 H408",
  "matches>dish": "M558 251 H602",
  "matches>suggestion": "M450 214 V118",
  "new>suggestion": "M364 81 H408",
  "suggestion>bundle": "M558 81 H602",
  "bundle>dish": "M712 118 V214",
  "suggestion>dish": "M520 118 V146 H652 V214",
  "dish>suggestion": "M626 214 V164 H490 V118",
  "start>dish": "M130 288 V336 H640 V288",
  "start>steps": "M70 288 V356 H774 V270 H796",
  "dish>page": "M752 235 H764 V81 H796",
  "dish>steps": "M752 251 H796",
  "dish>talk": "M752 270 H758 V421 H796",
  "page>closing": "M946 81 H1065 V214",
  "steps>closing": "M946 251 H990",
  "talk>closing": "M946 421 H1065 V288",
  "site>siteRecipe": "M364 421 H408",
  "siteRecipe>dish": "M558 421 H700 V288",
  "closing>siteRecipe": "M1100 288 V492 H483 V458",
  "closing>start": "M1100 214 V16 H50 V214",
};

export type Step = { at: ScreenId; do: string; app: string; /** Decided, not built yet. */ later?: boolean };
export type Path = { id: string; name: string; when: string; steps: Step[] };

export const paths: Path[] = [
  {
    id: "kuehlschrank", name: "Vom Kühlschrank bis zum Abschluss",
    when: "Der Hauptweg: Du weißt, was da ist, aber nicht, was du kochst.",
    steps: [
      { at: "start", do: "Kühlschrank fotografieren. Wenn du magst, gleich etwas dazuschreiben oder sagen.", app: "Liest das Foto sofort. Was du währenddessen abschickst, kommt dazu. Bis zu vier Fotos auf einmal." },
      { at: "items", do: "Meist nichts. Falsch Erkanntes tippst du an und änderst es.", app: "Zeigt die Liste und sucht von selbst weiter. Tippst du gerade, wartet sie auf dich." },
      { at: "matches", do: "Eine Richtung antippen. Vorher bei Bedarf Portionen, „Use it up“, Reste oder Saisonales wählen.", app: "Zeigt zuerst deine Rezepte, die passen: wenig fehlt, gut bewertet, oft gekocht. Darunter drei neue Ideen in je einer Zeile." },
      { at: "dish", do: "Lesen und entscheiden, wie du kochst.", app: "Zeigt Mengen, Schritte und die Notizen vom letzten Mal. Von hier geht alles weiter." },
      { at: "steps", do: "Kochen, Timer starten, bei Bedarf fragen.", app: "Führt groß und einzeln durch die Schritte." },
      { at: "closing", do: "Sagen, was nächstes Mal anders sein soll.", app: "Speichert die Notiz privat. Hast du etwas geändert, entsteht eine Variante, die gleich im Kochbuch steht." },
    ],
  },
  {
    id: "nichts-passt", name: "Eine neue Idee kochen",
    when: "Kein vorhandenes Rezept passt, oder eine neue Richtung reizt dich mehr.",
    steps: [
      { at: "start", do: "Sagen, was da ist.", app: "Nimmt Foto, Sprache und Text, einzeln oder zusammen." },
      { at: "items", do: "Liste prüfen.", app: "Behält die Liste, auch wenn du die Seite neu lädst." },
      { at: "matches", do: "Eine neue Richtung antippen, oder sagen: „lieber asiatisch“.", app: "Schreibt erst jetzt das ganze Rezept. „Other ideas“ bringt drei andere, die alten bleiben im Pfad." },
      { at: "suggestion", do: "Wünsche antippen, tippen oder sagen.", app: "Erfindet für genau dieses Rezept Wünsche, aus deinem Text und den Zutaten. Jede Änderung klebt als Sticker auf dem Rezept, jede frühere Fassung ist einen Tipp entfernt." },
      { at: "dish", do: "Speichern.", app: "Das Rezept ist sofort öffentlich, mit dem Hinweis „Not cooked yet“. Das Gespräch dazu hängt daran, nur für dich." },
      { at: "page", do: "Direkt von der Seite kochen.", app: "Alles steht auf einer Seite, Timer laufen unten mit." },
      { at: "closing", do: "„Cooked it“ und Notiz.", app: "Der Hinweis „Not cooked yet“ verschwindet." },
    ],
  },
  {
    id: "einrichten", name: "Einmal einrichten",
    when: "Damit die App weiß, für wen sie Vorschläge macht.",
    steps: [
      { at: "start", do: "Oben „Your kitchen“ tippen.", app: "Funktioniert auch ohne Einstellungen, dann mit zwei Portionen." },
      { at: "settings", do: "In eigenen Worten schreiben: wer mitisst, was ihr mögt, was nicht geht, wann du kochst.", app: "Die KI liest den Text und zeigt, was sie verstanden hat. Danach bekommt sie ihn bei jeder Anfrage mit. Öffentlich wird er nie." },
      { at: "start", do: "Zurück und loslegen.", app: "Die Portionen stehen schon richtig. Vorkochen reicht bis zum nächsten Kochtag." },
    ],
  },
  {
    id: "neues-rezept", name: "Direkt ein Rezept anlegen",
    when: "Du hast eine Idee, ein Rezept aus einem alten Chat oder einen Link.",
    steps: [
      { at: "start", do: "Oben auf „+ New recipe“ tippen.", app: "Der Knopf steht im Kopf der Startseite." },
      { at: "new", do: "Idee beschreiben, Text oder Link einfügen.", app: "Macht daraus ein Rezept mit Mengen und Schritten. Bei einem alten Chat nimmt sie nur das Rezept, nicht das Gespräch; stehen mehrere darin, wählst du eins aus. Die Seite hinter einem Link schreibt sie neu und merkt sich die Quelle. Steht in einem TikTok- oder Instagram-Beitrag kein Rezept, bittet sie um den Text." },
      { at: "suggestion", do: "Prüfen und anpassen.", app: "Dieselbe Ansicht wie bei jedem Vorschlag." },
      { at: "dish", do: "Speichern und später kochen.", app: "Steht auf der Startseite unter „Not cooked yet“." },
    ],
  },
  {
    id: "nochmal", name: "Noch mal kochen",
    when: "Du willst ein Gericht, das du schon kennst.",
    steps: [
      { at: "start", do: "Unter „Cook again“ ein Gericht antippen.", app: "Zeigt die zuletzt gekochte Fassung mit deiner Notiz." },
      { at: "dish", do: "Notiz lesen, loslegen.", app: "Stellt die Notizen vom letzten Mal über die Zutaten." },
      { at: "page", do: "Kochen.", app: "Hält den Bildschirm an." },
      { at: "closing", do: "Neue Notiz oder nichts.", app: "Unverändert gekocht: Es entsteht keine Variante." },
    ],
  },
  {
    id: "variante", name: "Anpassen und Variante behalten",
    when: "Ein gutes Rezept, aber heute ohne Sahne.",
    steps: [
      { at: "start", do: "Gericht öffnen.", app: "Aus „Cook again“ oder aus den Richtungen." },
      { at: "dish", do: "„Adapt“ tippen.", app: "Lässt das Original, wie es ist." },
      { at: "suggestion", do: "„Ohne Sahne, für vier.“", app: "Zeigt das Original gedruckt und deine Änderungen als Sticker darauf." },
      { at: "dish", do: "„Save as variant“.", app: "Öffnet die Variante. Sie hängt am Original und ist dort zu finden." },
      { at: "steps", do: "Kochen.", app: "Kocht die Variante, nicht das Original." },
      { at: "closing", do: "Notiz.", app: "Hängt an der Variante." },
    ],
  },
  {
    id: "vorkochen", name: "Vorkochen mit Rezept-Bund",
    when: "Viele Zutaten, mehrere Tage, ein Kochtermin.",
    steps: [
      { at: "start", do: "Den Großeinkauf fotografieren.", app: "Schätzt, für wie viele Portionen das reicht." },
      { at: "items", do: "Liste prüfen.", app: "Wie immer." },
      { at: "matches", do: "„Meal prep“ einschalten und die Portionen je Mahlzeit wählen.", app: "Schlägt Pläne vor: zwei bis drei Gerichte, die sich Zutaten teilen, oder ein großer Topf. Merkt sie, dass viel übrig bliebe, bietet sie Meal Prep selbst an." },
      { at: "suggestion", do: "Ein Gericht tauschen oder anpassen.", app: "Jedes Gericht ist ein eigener Vorschlag." },
      { at: "bundle", do: "Als Bund speichern.", app: "Hält die Gerichte zusammen, mit einer gemeinsamen Zutatenliste und einer Reihenfolge.", later: true },
      { at: "dish", do: "Mit dem ersten Gericht anfangen.", app: "Zeigt oben, welches Gericht des Bundes als Nächstes dran ist.", later: true },
      { at: "steps", do: "Nacheinander kochen.", app: "Nach jedem Gericht folgt das nächste.", later: true },
      { at: "closing", do: "Notizen.", app: "Eine je Gericht." },
    ],
  },
  {
    id: "weiterkochen", name: "Unterbrochen und weiterkochen",
    when: "Anruf, Kind, Handy gesperrt, oder du wechselst vom Handy ans Tablet.",
    steps: [
      { at: "start", do: "„Continue cooking“ tippen.", app: "Merkt sich den Schritt. Timer laufen weiter und klingeln auch hier. Beim Besitzer geht das auch auf dem zweiten angemeldeten Gerät." },
      { at: "steps", do: "Weitermachen, wo du warst.", app: "Fragt nach, bevor ein anderes Gericht das laufende ersetzt." },
      { at: "closing", do: "Abschließen.", app: "Wie immer." },
    ],
  },
  {
    id: "website", name: "Von der öffentlichen Seite",
    when: "Du findest ein Rezept im Kochbuch oder bekommst einen Link.",
    steps: [
      { at: "site", do: "Suchen oder nach Tags filtern.", app: "Zeigt alle veröffentlichten Gerichte." },
      { at: "siteRecipe", do: "„Cook this“ tippen.", app: "Lesen, vergleichen und bewerten geht ganz ohne Koch-App." },
      { at: "dish", do: "Weiterlesen oder kochen.", app: "Der Knopf öffnet das Gericht. Dort startest du „Step by step“ oder „Talk“." },
      { at: "talk", do: "Freihändig kochen.", app: "Braucht eine Anmeldung. Andere Konten probieren es als Demo, mit Tagesgrenzen." },
      { at: "closing", do: "Abschließen.", app: "Mit Änderungen gekocht: Deine Variante erscheint am Original. In der Demo bleibt sie im Browser." },
      { at: "siteRecipe", do: "Variante ansehen.", app: "Vom Gericht führt „View on the recipe site“ dorthin." },
    ],
  },
];

export const troubles = [
  ["Foto nicht lesbar", "Meldung am Foto-Knopf. Tippen und Sprechen gehen weiter."],
  ["Mikrofon gesperrt", "Die App sagt, wo man es erlaubt. Alle Knöpfe funktionieren."],
  ["Keine Verbindung", "Dein Text bleibt im Feld. Rezept und Timer laufen beim Kochen weiter."],
  ["Anderes Gericht läuft noch", "„Still cooking“: weiterkochen oder das neue öffnen."],
  ["Zu viele Anfragen", "Die App sagt, dass du kurz warten sollst, in der Demo bei erreichter Tagesgrenze, wann es weitergeht."],
  ["Rezept gibt es nicht mehr", "Eigene Meldung mit dem Weg zurück zu allen Gerichten."],
];
