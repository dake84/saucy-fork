import type { CookRecipe } from "./cooking";

/** Stands in until recipes can be saved from the chat. */
export const sampleRecipe: CookRecipe = {
  title: "Sichuan-Nudeln mit Räuchertofu und Weißkohl",
  servings: 2,
  ingredients: [
    { name: "Weizennudeln", amount: "200 g" },
    { name: "Räuchertofu", amount: "200 g" },
    { name: "Weißkohl", amount: "300 g" },
    { name: "Knoblauch", amount: "2 Zehen" },
    { name: "Sojasoße", amount: "2 EL" },
    { name: "Reisessig", amount: "1 EL" },
    { name: "Lao Gan Ma", amount: "1 EL" },
    { name: "Sichuanpfeffer", amount: "1 TL" },
    { name: "Öl", amount: "2 EL" },
  ],
  steps: [
    {
      text: "Weißkohl in feine Streifen schneiden, Tofu würfeln, Knoblauch hacken.",
      uses: ["Weißkohl", "Räuchertofu", "Knoblauch"],
    },
    {
      text: "Sojasoße, Reisessig und Lao Gan Ma zu einer Soße verrühren.",
      uses: ["Sojasoße", "Reisessig", "Lao Gan Ma"],
    },
    {
      text: "Nudeln nach Packung kochen, aber eine Minute kürzer. Eine Tasse Kochwasser aufheben.",
      uses: ["Weizennudeln"],
    },
    {
      text: "Öl im Wok stark erhitzen und den Tofu knusprig braten, etwa vier Minuten.",
      uses: ["Öl", "Räuchertofu"],
      timer: { label: "Tofu", minutes: 4 },
    },
    {
      text: "Sichuanpfeffer und Knoblauch kurz mitbraten, dann den Kohl dazugeben und drei Minuten pfannenrühren.",
      uses: ["Sichuanpfeffer", "Knoblauch", "Weißkohl"],
      timer: { label: "Kohl", minutes: 3 },
    },
    {
      text: "Nudeln, Soße und einen Schuss Kochwasser dazugeben und eine Minute durchschwenken.",
      uses: [],
      timer: { label: "Wok", minutes: 1 },
    },
  ],
};
