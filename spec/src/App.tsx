import { useEffect, useState } from "react";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { nodes, paths, troubles } from "./data";
import { FlowMap } from "./FlowMap";
import { Phone } from "./Phone";
import { Start } from "./Start";
import { Tasks } from "./Tasks";

const nameOf = (id: string) => nodes.find((node) => node.id === id)!.name;
const fromHash = () =>
  Math.max(
    0,
    paths.findIndex(({ id }) => `#${id}` === location.hash),
  );

function Flow() {
  const [chosen, setChosen] = useState(fromHash);
  const [step, setStep] = useState(0);
  const path = paths[chosen];
  const now = path.steps[step];
  useEffect(() => {
    const change = () => {
      if (paths.some(({ id }) => `#${id}` === location.hash)) {
        setChosen(fromHash());
        setStep(0);
      }
    };
    addEventListener("hashchange", change);
    return () => removeEventListener("hashchange", change);
  }, []);
  const choose = (index: number) => {
    setChosen(index);
    setStep(0);
    try {
      history.replaceState(null, "", `#${paths[index].id}`);
    } catch {
      /* The frame may refuse it. */
    }
  };

  return (
    <>
      <section className="chilli">
        <div className="wrap">
          <h1>Saucy Fork: Wege durch die App</h1>
          <p className="lead">
            Wähle einen Weg. Die Karte zeigt, welche Seiten er berührt.
          </p>
          <div className="paths" role="group" aria-label="Weg wählen">
            {paths.map(({ id, name }, index) => (
              <button
                key={id}
                aria-pressed={index === chosen}
                onClick={() => choose(index)}
              >
                {name}
              </button>
            ))}
          </div>
          <FlowMap path={path} step={step} onStep={setStep} />
          <p className="key">
            <b>
              <i /> gebaut
            </b>{" "}
            <b>
              <i className="dashed" /> beschlossen, noch nicht gebaut
            </b>
          </p>
        </div>
      </section>
      <section className="wrap player">
        <div className="show">
          <Phone screen={now.at} name={nameOf(now.at)} />
          <div className="nav">
            <button
              className="btn"
              disabled={step === 0}
              onClick={() => setStep(step - 1)}
            >
              Zurück
            </button>
            <span>
              {step + 1} von {path.steps.length}
            </span>
            <button
              className="btn dark"
              disabled={step === path.steps.length - 1}
              onClick={() => setStep(step + 1)}
            >
              Weiter
            </button>
          </div>
          <p className="caption" aria-live="polite">
            <b>{nameOf(now.at)}</b>
            {now.do}
          </p>
        </div>
        <div>
          <h2>{path.name}</h2>
          <p className="lead">{path.when}</p>
          <ol className="steps">
            {path.steps.map((s, index) => (
              <li key={index} className={index === step ? "now" : ""}>
                <button
                  aria-current={index === step ? "step" : undefined}
                  onClick={() => setStep(index)}
                >
                  <b className="num">{index + 1}</b>
                  <span>
                    <strong>
                      {nameOf(s.at)}
                      {s.later && <em className="new">noch nicht gebaut</em>}
                    </strong>
                    <span>{s.do}</span>
                    <small>{s.app}</small>
                  </span>
                </button>
              </li>
            ))}
          </ol>
        </div>
      </section>
    </>
  );
}

const Trouble = () => (
  <section className="wrap band">
    <h2>Wenn etwas schiefgeht</h2>
    <p className="lead">Alle sechs Fälle sind gebaut.</p>
    <Accordion
      type="multiple"
      defaultValue={troubles.map(([name]) => name)}
      className="trouble"
    >
      {troubles.map(([name, text]) => (
        <AccordionItem key={name} value={name}>
          <AccordionTrigger>{name}</AccordionTrigger>
          <AccordionContent>{text}</AccordionContent>
        </AccordionItem>
      ))}
    </Accordion>
  </section>
);

type Bar = [kind: string, width: number, label: string];
const Evening = ({ bars }: { bars: Bar[][] }) => (
  <div className="evening">
    {bars.map((line, i) => (
      <div key={i}>
        {line.map(([kind, width, label], j) => (
          <span key={j} className={kind} style={{ flex: width }}>
            {label}
          </span>
        ))}
      </div>
    ))}
  </div>
);

const Create = () => (
  <section className="yolk" id="erstellen">
    <div className="wrap">
      <h2>Rezept erstellen</h2>
      <p className="lead">
        Vier Einstiege, ein Ziel: Alles landet in derselben Vorschlagsansicht.
        Dort wird angepasst und gespeichert.
      </p>
      <div className="entries">
        <ul>
          <li>
            <b>Zutaten</b>
            <span>
              Foto, Sprache oder Text, auch zusammen. Dann eine Richtung wählen.
            </span>
          </li>
          <li>
            <b>Idee</b>
            <span>Feld der Startseite: „Etwas Scharfes mit Kichererbsen“.</span>
          </li>
          <li>
            <b>Text, alter Chat oder Link</b>
            <span>
              „Import a recipe“: einfügen, die App nimmt nur das Rezept. Eine
              verlinkte Seite schreibt sie neu.
            </span>
          </li>
          <li>
            <b>Reste</b>
            <span>
              Im Abschluss: aus dem, was übrig ist, wird ein neues Rezept.
            </span>
          </li>
        </ul>
        <div className="arrow" aria-hidden="true">
          →
        </div>
        <Phone screen="suggestion" name="Vorschlag" />
        <div className="arrow" aria-hidden="true">
          →
        </div>
        <Phone screen="dish" name="Gericht" />
      </div>
      <h3>Vorkochen: Was ist ein Rezept-Bund?</h3>
      <p>
        Meal Prep schlägt bis zu drei Gerichte vor, die nach dem Speichern
        nichts mehr voneinander wissen. Drei Möglichkeiten, so sähe der
        Kochabend aus (schematisch):
      </p>
      <div className="options">
        <article>
          <h4>Lose Gerichte</h4>
          <Evening
            bars={[
              [
                ["prep", 1, "Prep"],
                ["cook", 2, "Dal"],
                ["prep", 1, "Prep"],
                ["cook2", 2, "Pfanne"],
                ["prep", 1, "Prep"],
                ["cook3", 2, "Suppe"],
              ],
            ]}
          />
          <p>
            So ist es heute. Einfach, aber du schneidest dreimal Zwiebeln und
            musst selbst zusammenrechnen, was du brauchst.
          </p>
        </article>
        <article className="pick">
          <h4>
            Rezept-Bund <em>Empfehlung</em>
          </h4>
          <Evening
            bars={[
              [
                ["prep", 1.6, "Prep für alle"],
                ["cook", 2, "Dal"],
                ["cook2", 2, "Pfanne"],
                ["cook3", 2, "Suppe"],
              ],
            ]}
          />
          <p>
            Die Gerichte bleiben zusammen: eine Zutatenliste, einmal
            vorbereiten, dann nacheinander kochen. Jedes bleibt ein eigenes
            Rezept.
          </p>
        </article>
        <article>
          <h4>Ein gemeinsamer Kochplan</h4>
          <Evening
            bars={[
              [
                ["prep", 1.6, "Prep für alle"],
                ["cook", 2.4, "Dal köchelt"],
              ],
              [
                ["gap", 2, ""],
                ["cook2", 2, "Pfanne"],
              ],
              [
                ["gap", 2.6, ""],
                ["cook3", 1.4, "Suppe"],
              ],
            ]}
          />
          <p>
            Alles läuft verschränkt. Am schnellsten, aber schwer zu planen und
            beim Kochen leicht durcheinander. Laut Spec nicht in Version 1.
          </p>
        </article>
      </div>
      <h3 style={{ marginTop: 56 }}>
        Wochenplan: Freitag planen, Samstag einkaufen
      </h3>
      <p>
        Ein Entwurf nach deinem Beispiel. Er steht laut Spec nicht in Version 1
        und würde auf dem Rezept-Bund aufbauen.
      </p>
      <ol className="week">
        <li>
          <b>Freitag</b>Die App schlägt Gerichte für deine Kochtage vor. Du
          tauschst, was nicht passt.
        </li>
        <li>
          <b>Freitagabend</b>Foto vom Kühlschrank. Was da ist, fällt von der
          Einkaufsliste.
        </li>
        <li>
          <b>Samstag</b>Einkaufen mit der Liste, zum Abhaken.
        </li>
        <li>
          <b>Kochtage</b>Das Gericht des Tages steht oben auf der Startseite.
        </li>
      </ol>
    </div>
  </section>
);

const Status = () => (
  <section className="white" id="stand">
    <div className="wrap">
      <h2>Was steht, was kommt</h2>
      <p className="lead">
        Stand 2. Januar 2027. „Gebaut“ heißt: läuft auf dem Rechner mit
        nachgestellten Antworten, noch nicht online und noch nicht mit der
        echten KI geprüft.
      </p>
      <div className="state">
        <article>
          <h3>Gebaut</h3>
          <ul>
            <li>Foto und Text zusammen, dann Richtungen</li>
            <li>
              Die Kochsitzung des Besitzers läuft live auf Handy und Tablet:
              Schritt, Timer und Änderungen; noch nicht mit echtem Backend und
              zwei Geräten geprüft
            </li>
            <li>
              Öffentliche Demo: ohne Anmeldung Rezepte, Schritte und Timer; mit
              eigenem Konto Sprache und KI mit Tagesgrenzen, Gespeichertes
              bleibt im Browser; noch nicht mit echtem AssemblyAI und Claude und
              nicht am Telefon geprüft
            </li>
            <li>
              Jede Anfrage an Claude enthält die Regel „nur Kochen“; das
              Prüfskript gegen das echte Claude lief noch nicht
            </li>
            <li>
              „Import a recipe“: Text oder alter Chat wird ein Vorschlag
            </li>
            <li>
              Link zu einer Rezeptseite, einem TikTok oder Instagram-Beitrag
              wird über Firecrawl ein neu geschriebener Vorschlag, ohne fremde
              Fotos, mit Quelle am Rezept; noch nicht mit echtem Firecrawl und
              Claude geprüft
            </li>
            <li>Am Gericht „Step by step“ und „Talk“ getrennt starten</li>
            <li>Portionen, Meal Prep und „Use it up“ getrennt wählbar</li>
            <li>Reste, Saisonales und Wünsche als Vorschläge der KI</li>
            <li>Weg mit Zurückspringen, Gespräch privat am Rezept</li>
            <li>
              Gericht mit „Adapt“ als Variante anpassen; das Gericht zeigt seine
              Varianten
            </li>
            <li>Einstellungen als freier Text, den die KI auswertet</li>
            <li>
              Eigene Gerichte, Rezeptansicht und Einstellungen aktualisieren
              sich ohne Neuladen, wenn ein anderes Gerät speichert; noch nicht
              mit echter Anmeldung und zwei Geräten geprüft
            </li>
            <li>Sofort öffentlich, Löschen unauffällig am Ende des Rezepts</li>
            <li>
              Gerichtfotos erzeugt GPT Image 2.5 Flare, für Premium-Nutzer bei
              Fehler oder Zeitüberschreitung Nano Banana; noch nicht mit echten
              Aufrufen geprüft
            </li>
            <li>
              Gerichtfotos in der Koch-App, auf der Startseite und groß am
              Gericht; ein neues Gericht bekommt beim Speichern eins erzeugt,
              eine Variante ohne eigenes zeigt das ihres Originals
            </li>
            <li>
              Eigenes Foto vom Gericht, am Gericht oder nach dem Speichern eines
              Kochvorgangs: fotografieren oder ein Bild wählen. Es ersetzt das
              Foto dieser Fassung, ist öffentlich und trägt kein „AI image“;
              noch nicht auf einem echten Telefon und nicht mit echtem Upload
              samt R2 geprüft
            </li>
            <li>
              Fehlende Fotos älterer Rezepte erzeugt ein Befehl; noch nicht echt
              ausgeführt
            </li>
            <li>
              Gerichtfotos verkleinert ausgeliefert, Rohbilder bleiben privat
            </li>
            <li>
              Erzeugte Fotos sind auch als Datei als KI-Bild erkennbar; ältere
              erst, wenn der Nachtrag gestartet wurde
            </li>
            <li>
              Gerichtfotos aus Cloudflare R2, wenn eingerichtet, jede neue Datei
              mit der Rezept-ID (ältere erst nach Start des Nachtrags); noch
              nicht mit echtem R2 geprüft
            </li>
            <li>
              Ein Befehl kopiert veröffentlichte Rezepte in ein anderes
              Deployment, etwa in die Produktion; noch nicht echt ausgeführt
            </li>
            <li>
              Fehlermeldungen beider Apps und des Backends an Sentry, ohne
              persönliche Daten, wenn eingerichtet; noch nicht mit echtem Sentry
              geprüft
            </li>
            <li>
              Gespeicherte Rezepte werden im Hintergrund auf Deutsch und
              Englisch übersetzt, Tags auf der Website in beiden Sprachen
              angezeigt; noch nicht mit der echten KI geprüft, ältere Rezepte
              erst nach Start des Nachtrags
            </li>
            <li>
              Rezeptseite ganz auf Deutsch (per du) und Englisch, mit einer
              Sprachwahl für Oberfläche und Rezepte
            </li>
            <li>
              Koch-App mit englischer Oberfläche: Gäste ohne deutschen Browser
              lesen und hören Rezepte auf Englisch, wenn übersetzt; noch nicht
              mit echter Stimme und nicht am Telefon geprüft
            </li>
            <li>
              Schreibt ein Konto etwas, auch bei Sprache und KI, wird seine
              IP-Adresse 30 Tage gespeichert; beide Apps sagen das vor dem
              Anmelden; noch nicht gegen ein echtes Deployment geprüft
            </li>
          </ul>
        </article>
        <article className="planned">
          <h3>Noch offen</h3>
          <ul>
            <li>
              Bleibt die Zutatenseite im Cook Mode? Sie bleibt, bis du beide
              verglichen hast.
            </li>
            <li>
              Kommt der Wochenplan in Version 1? Die Spec schließt ihn bisher
              aus.
            </li>
            <li>
              Fotos aus R2 über eine eigene Domain oder vorerst über r2.dev?
              r2.dev ist gedrosselt und nur für Tests gedacht.
            </li>
          </ul>
        </article>
      </div>
      <h2>Entschieden</h2>
      <ol className="open">
        {decisions.map(([q, a]) => (
          <li key={q}>
            <b>{q}</b>
            <span>{a}</span>
          </li>
        ))}
      </ol>
    </div>
  </section>
);

const decisions = [
  ["Notizen und Gespräche", "Bleiben privat. Öffentlich sind nur Rezepte."],
  [
    "Kochen auf zwei Geräten",
    "Nur für den Besitzer. Die laufende Sitzung ist privat und wird 24 Stunden nach der letzten Änderung gelöscht. Bei gleichzeitigen Änderungen gilt die letzte, das Mikrofon geht nie von selbst an. Ohne Netz kocht jedes Gerät lokal weiter.",
  ],
  [
    "Sprache der Koch-App",
    "Besitzer und deutsche Browser wie geschrieben, mit deutscher Stimme. Alle anderen auf Englisch, wenn übersetzt, sonst im Original.",
  ],
  [
    "Demo",
    "Lesen und Kochen ohne Anmeldung, Sprache und KI mit eigenem Konto. Was Gäste kochen und speichern, kommt nicht in die Datenbank oder auf die Rezeptseite.",
  ],
  [
    "Demo-Grenzen",
    "Pro Konto und Tag 3 Minuten Sprache und 20 KI-Aufrufe, für alle Gäste zusammen 30 Minuten und 300. Link-Importe: 3 und 30.",
  ],
  [
    "Rezept aus einem Link",
    "Die fremde Seite ist nur Inspiration: neu geschrieben, ohne ihre Fotos, mit Link zur Quelle. Bei TikTok und Instagram zählen Bildunterschrift und Transkript; fehlen Zutaten oder Zubereitung, bittet die App um den Text.",
  ],
  [
    "Nur Kochen",
    "Die App spricht nur über Essen, Kochen und die Küche, auch beim Besitzer.",
  ],
  [
    "Vorschläge",
    "Mit dem Speichern sofort öffentlich, auch ungekocht, mit dem Hinweis „Not cooked yet“.",
  ],
  [
    "Bisher private Rezepte",
    "Werden veröffentlicht. Dafür läuft einmal ein Befehl, nachdem die neue Fassung online ist.",
  ],
  [
    "Löschen",
    "Gibt es am Gericht, bewusst unauffällig. Andere Varianten bleiben.",
  ],
  [
    "Name am Gericht",
    "Standardmäßig aus. In den Einstellungen einschaltbar, dann an allen Gerichten.",
  ],
  [
    "Portionen und Meal Prep",
    "Zwei getrennte Schalter. Zwei Portionen heute und zwei morgen sind 2 Portionen plus Meal Prep.",
  ],
  [
    "Deine Küche",
    "Ein freier Text statt Formularfeldern. Die KI bekommt ihn bei jeder Anfrage ungekürzt mit. Im Rezept kommt davon nichts vor.",
  ],
  [
    "Wünsche am Rezept",
    "Schreibt die KI für jedes Rezept neu, aus deinem Text und den Zutaten. Feste Knöpfe gibt es nicht.",
  ],
  [
    "Bildmodell",
    "GPT Image 2.5 Flare, weil Nano Banana zu teuer ist. Kein Umschalter. Nano Banana springt nur für Premium-Nutzer ein.",
  ],
  [
    "IP-Adressen",
    "Wer etwas schreibt, dessen IP-Adresse wird 30 Tage gespeichert, um Missbrauch nachgehen zu können. Keine Sperren, Auswertungen oder Oberfläche dafür.",
  ],
];

const Adapt = () => (
  <section className="wrap band" id="anpassen">
    <h2>Rezept anpassen</h2>
    <p className="lead">
      Das Original ändert sich nie. Was du anpasst, wird eine Variante, die am
      Original hängt.
    </p>
    <div className="adapt">
      <article>
        <h3>Vor dem Kochen</h3>
        <p>
          Am Gericht „Adapt“ tippen und sagen, was anders sein soll. Sticker
          zeigen sofort, was sich ändert. „Save as variant“ übernimmt alles auf
          einmal.
        </p>
      </article>
      <article>
        <h3>Beim Kochen</h3>
        <p>
          „Ich hab noch Champignons, die müssen weg.“ Die App schlägt die
          Änderung im Schritt vor und übernimmt sie nach deinem Ja. Der
          Abschluss macht daraus die Variante.
        </p>
      </article>
      <div className="tree">
        <div className="card">
          <b>Kartoffelgratin</b>
          <span>Original</span>
          <p>Sahne 300 ml</p>
        </div>
        <div className="kids">
          <div className="card">
            <b>Kartoffelgratin</b>
            <span>Variante, 3 × gekocht</span>
            <p>
              <s>Sahne 300 ml</s> <mark>Hafersahne 300 ml</mark>
            </p>
          </div>
          <div className="card">
            <b>Kartoffelgratin</b>
            <span>Variante, 1 × gekocht</span>
            <p>
              Sahne 300 ml <mark>+ Lauch 1 Stange</mark>
            </p>
          </div>
        </div>
      </div>
    </div>
    <p className="note">
      Eine Variante einer Variante hängt ebenfalls am Original. So bleibt der
      Stammbaum flach und lesbar.
    </p>
  </section>
);

const ways = [
  {
    screen: "page" as const,
    name: "Eine Seite",
    who: "Du kennst das Rezept oder willst selbst lesen.",
    rows: [
      "Alles auf einmal, du scrollst",
      "Knopf am Schritt",
      "Nein",
      "Nein, dafür „Adapt“ vorher",
      "Keine",
    ],
  },
  {
    screen: "steps" as const,
    name: "Schritt für Schritt",
    who: "Du willst geführt werden, aber es ist laut oder jemand schläft.",
    rows: [
      "Ein Schritt, groß, zum Tippen",
      "Knopf am Schritt",
      "Getippt",
      "Ja, mit deinem Ja",
      "Nur bei Fragen",
    ],
  },
  {
    screen: "talk" as const,
    name: "Sprechen",
    who: "Teig an den Händen.",
    rows: [
      "Die App liest vor, du sagst „weiter“",
      "Per Zuruf",
      "Gesprochen, sie antwortet laut",
      "Ja, mit deinem Ja",
      "Solange das Mikrofon an ist",
    ],
  },
];
const aspects = [
  "Schritte",
  "Timer",
  "Fragen",
  "Unterwegs ändern",
  "Laufende Kosten",
];

const Cook = () => (
  <section className="chilli" id="kochen">
    <div className="wrap">
      <h2>Rezept kochen</h2>
      <p className="lead">
        Drei Arten, ein Rezept. Du kannst jederzeit wechseln, Timer laufen
        überall weiter.
      </p>
      <div className="ways">
        {ways.map(({ screen, name, who, rows }) => (
          <article key={name}>
            <Phone screen={screen} name={name} />
            <div>
              <h3>{name}</h3>
              <p>{who}</p>
              <dl>
                {rows.map((text, i) => (
                  <div key={aspects[i]}>
                    <dt>{aspects[i]}</dt>
                    <dd>{text}</dd>
                  </div>
                ))}
              </dl>
            </div>
          </article>
        ))}
      </div>
      <p className="note">
        Am Gericht wählst du zwischen „Step by step“ (Mikrofon aus) und „Talk“
        (Mikrofon an). Die Zutatenseite am Anfang des Cook Mode bleibt vorerst,
        damit du beide vergleichen kannst.
      </p>
    </div>
  </section>
);

const Public = () => (
  <section className="wrap band" id="sichtbar">
    <h2>Was andere sehen</h2>
    <p className="lead">
      Rezepte sind von Anfang an veröffentlicht. Was du beim Kochen sagst und
      notierst, bleibt bei dir.
    </p>
    <div className="see">
      <article>
        <h3>Öffentlich</h3>
        <ul>
          <li>Rezepte und Varianten</li>
          <li>Bewertung und wie oft gekocht</li>
          <li>Kommentare, mit Anzeigename</li>
        </ul>
      </article>
      <article className="mine">
        <h3>Nur für dich</h3>
        <ul>
          <li>Notizen für nächstes Mal</li>
          <li>Alles Gesagte beim Kochen, 30 Tage</li>
          <li>Fragen und Antworten zu einer Variante, bis du sie löschst</li>
          <li>Der Text über deine Küche</li>
          <li>Zutatenliste und Fotos vom Kühlschrank</li>
        </ul>
      </article>
      <article>
        <h3>Dein Name</h3>
        <ul>
          <li>Steht nicht am Gericht</li>
          <li>In den Einstellungen einschaltbar, dann an allen Gerichten</li>
        </ul>
      </article>
    </div>
  </section>
);

export default function App() {
  return (
    <main>
      <Flow />
      <Tasks />
      <Status />
      <Start />
      <Trouble />
      <Create />
      <Adapt />
      <Cook />
      <Public />
    </main>
  );
}
