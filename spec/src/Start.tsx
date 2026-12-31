import { useState } from "react";

/** The first turns: photo, words or both, then directions to choose from. */

type Direction = { title: string; note: string; uses: string[]; own?: boolean; needs?: Extra };
type Extra = "season" | "left";
const have = ["Weißkohl, 1", "Karotten, 6", "Tofu, 200 g", "Nudeln, 250 g"];
const extras: Record<Extra, { name: string; button: string }> = {
  season: { name: "Lauch", button: "In season: Lauch" },
  left: { name: "Hafersahne", button: "Left from Gratin? Hafersahne" },
};
const directions: Direction[] = [
  { title: "Okonomiyaki", note: "★ 4,8 · 6 × cooked · 30 min", uses: ["Weißkohl"], own: true },
  { title: "Gebratene Nudeln", note: "knusprig, scharf · 25 min", uses: ["Weißkohl", "Karotten", "Tofu", "Nudeln"] },
  { title: "Kohl-Karotten-Curry", note: "mild, zum Löffeln · 35 min", uses: ["Weißkohl", "Karotten", "Tofu"] },
  { title: "Kohlsuppe mit Lauch", note: "klar, wärmend · 40 min", uses: ["Weißkohl", "Karotten"], needs: "season" },
  { title: "Cremige Kohlnudeln", note: "wie Krautfleckerl · 30 min", uses: ["Weißkohl", "Nudeln"], needs: "left" },
];

function TryIt() {
  const [useUp, setUseUp] = useState(false);
  const [portions, setPortions] = useState(2);
  const [added, setAdded] = useState<Extra[]>([]);
  const toggle = (extra: Extra) => setAdded(added.includes(extra) ? added.filter((e) => e !== extra) : [...added, extra]);
  const open = directions
    .filter(({ needs }) => !needs || added.includes(needs))
    .sort((a, b) => Number(!!b.needs) - Number(!!a.needs) || (useUp ? b.uses.length - a.uses.length : 0))
    .slice(0, 3);
  const [ahead, setAhead] = useState(false);
  return (
    <div className="try">
      <div className="panel">
        <h3>Probier es aus</h3>
        <p>Das Foto ist gelesen. Stell um, was dir wichtig ist, die Richtungen ändern sich mit. Beispieldaten.</p>
        <fieldset><legend>Aufbrauchen</legend>
          <button aria-pressed={useUp} onClick={() => setUseUp(!useUp)}>Use it up</button>
          <small>Nach vorn kommt, was am meisten vom Vorrat verbraucht.</small></fieldset>
        <fieldset><legend>Meal prep</legend>
          {[false, true].map((on) => <button key={String(on)} aria-pressed={ahead === on} onClick={() => setAhead(on)}>{on ? "Meal prep" : "1 meal"}</button>)}
          <small>Meal Prep reicht bis zu deinem nächsten Kochtag.</small></fieldset>
        <fieldset><legend>{ahead ? "Portionen je Mahlzeit" : "Portionen"}</legend>
          {[2, 4, 6].map((n) => <button key={n} aria-pressed={portions === n} onClick={() => setPortions(n)}>{n}</button>)}
          <small>Zwei heute und zwei morgen heißt: 2 Portionen und Meal Prep. Vorbelegt ist, wer laut Einstellungen mitisst.</small></fieldset>
        <fieldset><legend>Was passt noch dazu?</legend>
          {(Object.keys(extras) as Extra[]).map((key) => <button key={key} aria-pressed={added.includes(key)} onClick={() => toggle(key)}>{extras[key].button}</button>)}
          <small>Saison nach Datum. Reste aus den letzten sieben Tagen sind nur eine Vermutung, darum fragt die App, statt sie einzuplanen.</small></fieldset>
      </div>
      <div className="phone tall" aria-live="polite"><div>
        <div className="ph-head"><b>What’s in the kitchen?</b></div>
        <div className="ph-chips flat">{have.map((item) => <span key={item}>{item}</span>)}{added.map((key) => <span key={key} className="add">+ {extras[key].name}</span>)}</div>
        <div className="ph-box"><i>{ahead ? `Cook ahead, ${portions} per meal` : `Directions, ${portions} portions`}</i><div>
          {ahead
            ? <><p><b>Curry und Gebratene Nudeln</b><span>einmal schnippeln, zwei Gerichte · 55 min</span><span className="uses">uses all four</span></p>
              <p><b>Großer Topf Curry</b><span>hält 3 Tage · 45 min</span><span className="uses">leaves the noodles</span></p></>
            : open.map(({ title, note, uses, own, needs }) => (
              <p key={title}><b>{title}{own && <em>yours</em>}</b><span>{note}</span>
                <span className="uses">{uses.length === have.length ? "uses a bit of all four" : `uses ${uses.join(", ")}${needs ? `, ${extras[needs].name}` : ""}`}</span></p>))}
        </div></div>
        {!ahead && portions === 2 && <button className="ph-hint" onClick={() => setAhead(true)}>There is enough for about 6. <u>Cook ahead?</u></button>}
        <div className="ph-field end">Or say what you feel like</div>
      </div></div>
    </div>
  );
}

const openings = [
  { send: "Nur ein Foto", say: "", then: ["Zutaten erkennen", "3 Richtungen zeigen", "Du tippst eine an", "Rezept"], why: "Du musst nichts schreiben. Antippen ersetzt den Prompt." },
  { send: "Foto und Stimmung", say: "„was Scharfes, muss schnell gehen“", then: ["Zutaten erkennen", "3 scharfe, schnelle Richtungen", "Du tippst eine an", "Rezept"], why: "Dein Text filtert die Richtungen." },
  { send: "Foto und klarer Auftrag", say: "„mach ein Curry für vier daraus“", then: ["Zutaten erkennen", "Rezept"], why: "Du weißt es schon, also fragt die App nicht nach." },
];

export const Start = () => (
  <section className="white" id="gespraech">
    <div className="wrap">
      <h2>Foto, Prompt oder beides</h2>
      <p className="lead">Foto und Text gehen zusammen ab. Je klarer dein Text, desto weniger Schritte folgen.</p>
      <div className="openings">
        {openings.map(({ send, say, then, why }) => (
          <article key={send}>
            <h3>{send}</h3>
            {say && <p className="say">{say}</p>}
            <ol>{then.map((text) => <li key={text} className={text.startsWith("Du") ? "you" : ""}>{text}</li>)}</ol>
            <p>{why}</p>
          </article>
        ))}
      </div>
      <TryIt />
      <h3>So bleibt es ein Gespräch, ohne ein Chat zu werden</h3>
      <ul className="rules">
        <li><b>Jede Nachricht ändert die Seite.</b> „Lieber asiatisch“ tauscht die Richtungen aus, „der Tofu ist weg“ ändert die Liste.</li>
        <li><b>Der Weg bleibt gespeichert.</b> Oben steht, wie du hierher kamst. Ein Tipp führt zurück, andere Versuche bleiben unter „Also tried“. Zwölf Stunden, nur auf diesem Gerät.</li>
        <li><b>Das Gespräch gehört zum Rezept.</b> Beim Speichern hängt es sich an die Variante. Nur du siehst es, unter „How it came about“.</li>
        <li><b>Wünsche schlägt die KI vor.</b> Keine festen Knöpfe. Sie entstehen je Rezept aus deinem Text in den Einstellungen und den Zutaten.</li>
        <li><b>Noch ein Foto ergänzt.</b> Erst Kühlschrank, dann Vorratsregal: Die Liste wächst.</li>
        <li><b>Richtungen sind kurz.</b> Das ganze Rezept schreibt die App erst, wenn du eine wählst. So wartest du weniger.</li>
      </ul>
    </div>
  </section>
);
