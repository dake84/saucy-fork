import type { ReactNode } from "react";
import type { ScreenId } from "./data";

/** Small drawings of the screens, in the app's own print. */
const Head = ({ children, back }: { children: ReactNode; back?: string }) => (
  <div className="ph-head">{back && <small>‹ {back}</small>}<b>{children}</b></div>
);
const Tab = ({ name, children }: { name: string; children: ReactNode }) => (
  <div className="ph-box"><i>{name}</i><div>{children}</div></div>
);
const Btn = ({ dark, live, fresh, children }: { dark?: boolean; live?: boolean; fresh?: boolean; children: ReactNode }) => (
  <span className={`ph-btn ${dark ? "dark" : ""} ${live ? "live" : ""} ${fresh ? "fresh" : ""}`}>{children}</span>
);
const Row = ({ children }: { children: ReactNode }) => <div className="ph-row">{children}</div>;
const Line = ({ title, note }: { title: string; note?: string }) => (
  <p><b>{title}</b>{note && <span>{note}</span>}</p>
);
const Shot = () => <span className="ph-shot"><em>AI image</em></span>;
const amounts = (extra?: ReactNode) => (
  <Tab name="Ingredients"><p className="ph-cells"><span>Nudeln <b>200 g</b></span><span>Tofu <b>200 g</b></span><span>Kohl <b>300 g</b></span>{extra ?? <span>Sesam <b>1 EL</b></span>}</p></Tab>
);

const screens: Record<ScreenId, ReactNode> = {
  start: <>
    <div className="ph-head"><em className="ph-new">+ New recipe</em><b>What’s in the kitchen?</b><div className="ph-switch"><span>1 meal</span><span>Meal prep</span></div></div>
    <div className="ph-field with"><i>Photo</i>was Scharfes, muss schnell gehen</div>
    <Row><Btn>Photo</Btn><Btn>Talk</Btn><Btn dark>Go</Btn></Row>
    <Tab name="Cook again"><div className="ph-dish"><Line title="Linsen-Dal" note="Your note: mehr Zitrone" /><Shot /></div><Line title="Kartoffelgratin" note="Your note: länger backen" /></Tab>
  </>,
  items: <>
    <Head>What’s in the kitchen?</Head>
    <Tab name="You have"><div className="ph-chips"><span>Weißkohl, ½ ×</span><span>Tofu, 200 g ×</span><span>Nudeln ×</span><span>Karotten, 4 ×</span></div><small>Tap a word to correct it.</small></Tab>
    <p className="ph-pad">Looking for dishes…</p>
  </>,
  matches: <>
    <Head>What’s in the kitchen?</Head>
    <div className="ph-trail"><span>Photo</span>›<span>lieber asiatisch</span></div>
    <Tab name="Yours and new">
      <Line title="Okonomiyaki" note="yours · ★ 4,8 · 6 × cooked" />
      <Line title="Gebratene Nudeln" note="new · scharf · 25 min" />
      <Line title="Kohl-Karotten-Curry" note="new · mild · 35 min" />
    </Tab>
    <Row><Btn>Ohne Soja</Btn><Btn>Unter 20 min</Btn><Btn dark>Other ideas</Btn></Row>
  </>,
  settings: <>
    <Head back="All dishes">Your kitchen</Head>
<Tab name="About your kitchen"><p>Wir sind zu zweit. Gern mild, keine Rosinen. Ich koche montags und freitags.</p></Tab>
    <Tab name="What the AI understood"><p><b>2 portions</b></p><p><b>Cooks Mo and Fr</b></p><p><b>Keine Rosinen</b></p></Tab>
    <Btn dark>Done</Btn>
  </>,
  new: <>
    <Head back="All dishes">New recipe</Head>
    <div className="ph-field tall">Describe a dish, or paste a recipe, an old chat or a link</div>
    <Btn dark>Write the recipe</Btn>
  </>,
  suggestion: <>
    <Head back="All dishes">Gebratene Nudeln mit Tofu</Head>
    <div className="ph-trail"><span>First version</span>›<span>Mehr Säure</span></div>
    {amounts(<span className="ph-sticker">+ Reisessig <b>1 EL</b></span>)}
    <Row><Btn>Undo</Btn><Btn>Ohne Ofen</Btn><Btn>Milder</Btn></Row>
    <Row><Btn>Talk</Btn><Btn dark>Save</Btn></Row>
  </>,
  bundle: <>
    <Head back="All dishes">Three days, one evening</Head>
    <Tab name="Dishes"><Line title="1  Linsen-Dal" note="keeps 4 days" /><Line title="2  Kohlpfanne" note="keeps 3 days" /><Line title="3  Gemüsesuppe" note="freezes well" /></Tab>
    <Tab name="Ingredients for all"><p>Kohl <b>1 kg</b> · Linsen <b>400 g</b></p></Tab>
    <Btn dark>Start with 1</Btn>
  </>,
  dish: <>
    <Head back="All dishes">Gebratene Nudeln mit Tofu</Head>
    <div className="ph-photo"><Shot /></div>
    <Tab name="Your photo"><Row><Btn>Take photo</Btn><Btn>Choose picture</Btn></Row></Tab>
    <Tab name="Your notes"><p><b>Weniger Sojasoße</b></p></Tab>
    {amounts()}
    <Row><Btn>Adapt</Btn><Btn>View on site</Btn></Row>
    <Row><Btn>Step by step</Btn><Btn>Talk</Btn><Btn dark>Cooked it</Btn></Row>
    <Tab name="Variants"><Line title="Mit Räuchertofu" note="+ Räuchertofu, no Speck" /></Tab>
  </>,
  page: <>
    <Head back="All dishes">Gebratene Nudeln mit Tofu</Head>
    <Tab name="Steps"><p><b className="ph-no">1</b>Kohl in Streifen schneiden.</p><p><b className="ph-no">2</b>Nudeln kochen.</p><p><b className="ph-no">3</b>Tofu knusprig braten.</p></Tab>
    <Btn dark>Cooked it</Btn>
    <div className="ph-timer">Nudeln 3:12</div>
  </>,
  steps: <>
    <div className="ph-head slim"><b>Step 3 of 5</b></div>
    <div className="ph-step">Tofu in heißem Öl knusprig braten.</div>
    <div className="ph-timer">Tofu 4:59</div>
    <Row><Btn>Back</Btn><Btn>Mic off</Btn><Btn dark>Next</Btn></Row>
  </>,
  talk: <>
    <div className="ph-head slim"><b>Step 3 of 5</b></div>
    <div className="ph-step">Tofu in <s>heißem Öl</s> <mark>Sesamöl</mark> braten.</div>
    <div className="ph-say"><span>You: Geht auch Sesamöl?</span><b>Ja, aber bei mittlerer Hitze.</b></div>
    <Row><Btn>Back</Btn><Btn live>Listening</Btn><Btn dark>Next</Btn></Row>
  </>,
  closing: <>
    <Head>Cooked.</Head>
    <Tab name="Next time"><p><b>Weniger Sojasoße</b></p></Tab>
    <Tab name="Leftovers"><p>What is left?</p></Tab>
    <Tab name="Your variant"><p>Sesamöl <span className="ph-soft">statt Öl</span></p></Tab>
    <Btn dark>Save</Btn>
  </>,
  site: <>
    <div className="ph-head white"><b>Saucy Fork</b><Btn>Kitchen</Btn></div>
    <div className="ph-field">Dish or ingredient</div>
    <div className="ph-tiles"><span>Okonomiyaki<small>★ 4,8 · 2 forks</small></span><span>Dal<small>★ 4,5</small></span><span>Gratin<small>★ 4,3</small></span></div>
  </>,
  siteRecipe: <>
    <div className="ph-head white"><b>Okonomiyaki</b></div>
    <p className="ph-pad">★ 4,8 · 2 servings · 2 forks</p>
    <Row><Btn live>Cook this</Btn><Btn>Copy link</Btn></Row>
    <Tab name="Forks"><Line title="Mit Räuchertofu" note="+ Räuchertofu, − Speck" /></Tab>
    <Tab name="Reviews"><p>★★★★★</p></Tab>
  </>,
};

export const Phone = ({ screen, name }: { screen: ScreenId; name: string }) => (
  <div className="phone" role="img" aria-label={`Skizze: ${name}`}><div key={screen}>{screens[screen]}</div></div>
);
