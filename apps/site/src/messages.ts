/**
 * Every word the site says itself, in both languages. `de` has the type of
 * `en`, so a text that is missing on either side fails the typecheck.
 */
import {
  VISITOR_MESSAGES,
  type VisitorMessage,
} from "@saucy-fork/backend/visitorMessages";

/** Numbers, dates and plurals as one language writes them. */
function format(locale: string) {
  const number = new Intl.NumberFormat(locale);
  const average = new Intl.NumberFormat(locale, {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  });
  const date = new Intl.DateTimeFormat(locale, { dateStyle: "medium" });
  return {
    number: (n: number) => number.format(n),
    average: (n: number) => average.format(n),
    date: (time: number) => date.format(time),
    /** Both languages have a singular for one and a plural for the rest. */
    count: (n: number, one: string, many: string) =>
      `${number.format(n)} ${n === 1 ? one : many}`,
  };
}

const inEnglish = format("en");
const inGerman = format("de");

const en = {
  number: inEnglish.number,
  average: inEnglish.average,
  date: inEnglish.date,

  tagline: "Recipes, cooked and forked.",
  siteTitle: "Saucy Fork: recipes, cooked and forked",

  language: "Language",
  kitchen: "Kitchen",
  newRecipe: "New recipe",
  allDishes: "All dishes",
  seeAllDishes: "See all dishes",
  searchLabel: "Search dishes or ingredients",
  searchPlaceholder: "Dish or ingredient",
  clearSearch: "Clear the search",
  filterByTag: "Filter by tag",
  allTags: "All",
  footer:
    "Cooked with changes in the Saucy Fork kitchen app, a dish comes back as a fork of the original.",
  openKitchen: "Open the kitchen",
  aiImage: "AI image",
  ipStored:
    "When you write something or use voice or AI, we store your IP address for 30 days.",

  signIn: "Sign in",
  signOut: "Sign out",
  account: "Account",
  accountOf: (name: string) => `Account of ${name}`,
  signingIn: "Signing you in",
  toSignIn: "Taking you to sign in",

  pageNotFound: "Page not found",
  noPage: "There is no page here",
  mistyped: "The address may be mistyped or cut off.",
  loadErrorTitle: "The cookbook did not open",
  loadErrorText:
    "Something went wrong while loading it. Your ratings and comments are safe.",
  loadAgain: "Load it again",
  failed: "That did not work. Check your connection and try again.",
  fromBackend: (key: VisitorMessage) => VISITOR_MESSAGES[key] as string,

  loadingRecipes: "Loading the recipes",
  nothingPublished: "Nothing is published yet",
  nothingPublishedText:
    "A dish appears here as soon as it is saved in the kitchen app.",
  found: (dishes: number, tag: string, search: string) =>
    inEnglish.count(dishes, "dish", "dishes") +
    (tag && ` tagged ${tag}`) +
    (search && ` with “${search}”`),
  noMatch: (search: string, tag: string) =>
    "No dish matches" + (search && ` “${search}”`) + (tag && ` in ${tag}`),
  searchHint:
    "Try a single ingredient, in the language the recipe is written in.",
  showAll: "Show all",
  showAllDishes: "Show all dishes",

  servings: (n: number) => inEnglish.count(n, "serving", "servings"),
  noForks: "No forks yet",
  moreForks: (n: number) => inEnglish.count(n, "more fork", "more forks"),
  forkCount: (n: number) => inEnglish.count(n, "fork", "forks"),
  top: (place: number) => `Top ${place}`,
  ratedBy: (average: number, ratings: number) =>
    `Rated ${inEnglish.average(average)} of 5 by ${inEnglish.count(ratings, "visitor", "visitors")}`,

  added: (name: string) => ["with ", name, ""],
  removed: (name: string) => ["without ", name, ""],
  noAmount: (name: string) => ["", name, " without an amount"],
  changed: (amount: string, name: string, was: string) => [
    `${amount} `,
    name,
    was && ` instead of ${was}`,
  ],
  stepsChanged: (n: number) =>
    inEnglish.count(n, "step changed", "steps changed"),
  sameIngredients: "Same ingredients",
  sameSteps: "same steps",
  more: (n: number) => `${inEnglish.number(n)} more`,
  duration: (hours: number, minutes: number) =>
    [
      hours && `${inEnglish.number(hours)} h`,
      (minutes || !hours) && `${inEnglish.number(minutes)} min`,
    ]
      .filter(Boolean)
      .join(" "),

  loadingRecipe: "Loading the recipe",
  loadingRecipeBody: "Loading ingredients and steps",
  recipeNotFound: "Recipe not found",
  notPublished: "This recipe is not published",
  notPublishedText: "It may have been taken down, or the link is incomplete.",
  forkedFrom: "Forked from",
  otherVersionOf: "Another version of",
  byCook: "by",
  inspiredBy: "Inspired by",
  notCooked: "Not cooked yet as written. The AI wrote this recipe.",
  cookThis: "Cook this",
  cookNote: "Opens the dish in the kitchen app. Cooking it needs no account.",
  copyLink: "Copy link",
  linkCopied: "Link copied",
  copyFailed: "Copy it from the address bar",
  forks: "Forks",
  otherVersions: "Other versions",
  showFewer: "Show fewer",
  showAllVersions: (n: number) => `Show all ${inEnglish.number(n)}`,
  forServings: (n: number) =>
    `For ${inEnglish.count(n, "serving", "servings")}`,
  ingredients: "ingredients",
  steps: "Steps",

  ratingsTitle: "Ratings and comments",
  yourRating: "Your rating",
  rateThis: "Rate this version",
  stars: (n: number) => inEnglish.count(n, "star", "stars"),
  ratedLabel: "Rated",
  ofFive: "of 5",
  ratings: (n: number) => inEnglish.count(n, "rating", "ratings"),
  notRated: "Nobody has rated this version yet.",
  signInToRate: "Sign in to rate or comment",
  onlyName:
    "Only your display name is shown with a comment, never your email address.",
  yourComment: "Your comment",
  charactersLeft: (n: number) =>
    `${inEnglish.count(n, "character", "characters")} left`,
  postedAs: "Posted as",
  changeName: "Change name",
  posting: "Posting",
  postComment: "Post comment",
  deleteCommentAsk: "Delete this comment for good?",
  delete: "Delete",
  keepIt: "Keep it",
  deleteCommentBy: (name: string) => `Delete the comment by ${name}`,
  loadingComments: "Loading the comments",
  noComments: "No comments yet.",
  loading: "Loading",
  olderComments: "Show older comments",

  yourAccount: "Your account",
  loadingAccount: "Loading your account",
  signInToAccount: "Sign in to see your account",
  noAccounts: "This site has no accounts.",
  profile: "Profile",
  displayName: "Display name",
  nameHint:
    "Shown with your comments, old and new. Your email address is never shown.",
  saveName: "Save name",
  saving: "Saving",
  saved: "Saved",
  siteAndRecipes: "Site and recipes",
  deleteAccount: "Delete account",
  deleteAccountText:
    "Your ratings and comments stay, under a new made-up name that no longer leads to you. The text of your comments stays as written, so first delete any that say something about you.",
  deleteAccountAsk: "Delete your account for good?",
  deleting: "Deleting",
  yesDelete: "Yes, delete it",
  keepAccount: "Keep my account",
};

export type Messages = typeof en;

const germanFromBackend: Record<VisitorMessage, string> = {
  signIn: "Bitte melde dich zuerst an.",
  unpublished: "Dieses Rezept ist nicht mehr veröffentlicht.",
  tooFast: "Das war viel in kurzer Zeit. Versuch es in {n} Min. noch einmal.",
  stars: "Eine Bewertung hat 1 bis 5 Sterne.",
  noComment: "Schreib zuerst einen Kommentar.",
  commentLength: "Ein Kommentar hat höchstens {n} Zeichen.",
  notYourComment: "Du kannst nur deine eigenen Kommentare löschen.",
  accountDeleted: "Dieses Konto wurde gelöscht.",
  nameLength: "Ein Name hat 1 bis {n} Zeichen.",
  languageCode: "Das ist kein Sprachkürzel.",
  manyChanges: "Das waren viele Änderungen. Versuch es später noch einmal.",
  ownerAccount: "Das Konto des Besitzers lässt sich hier nicht löschen.",
  noDeletion: "Konten lassen sich noch nicht löschen.",
  deletionFailed: "Das Konto ließ sich nicht löschen. Versuch es noch einmal.",
};

const de: Messages = {
  number: inGerman.number,
  average: inGerman.average,
  date: inGerman.date,

  tagline: "Rezepte, gekocht und abgewandelt.",
  siteTitle: "Saucy Fork: Rezepte, gekocht und abgewandelt",

  language: "Sprache",
  kitchen: "Küche",
  newRecipe: "Neues Rezept",
  allDishes: "Alle Gerichte",
  seeAllDishes: "Alle Gerichte ansehen",
  searchLabel: "Gerichte oder Zutaten suchen",
  searchPlaceholder: "Gericht, Zutat",
  clearSearch: "Suche löschen",
  filterByTag: "Nach Tag filtern",
  allTags: "Alle",
  footer:
    "Kochst du ein Gericht in der Koch-App von Saucy Fork anders, kommt es als Variante des Originals zurück.",
  openKitchen: "Zur Küche",
  aiImage: "KI-Bild",
  ipStored:
    "Wenn du etwas schreibst oder Sprache oder KI nutzt, speichern wir deine IP-Adresse 30 Tage lang.",

  signIn: "Anmelden",
  signOut: "Abmelden",
  account: "Konto",
  accountOf: (name) => `Konto von ${name}`,
  signingIn: "Du wirst angemeldet",
  toSignIn: "Weiter zur Anmeldung",

  pageNotFound: "Seite nicht gefunden",
  noPage: "Diese Seite gibt es nicht",
  mistyped: "Vielleicht ist die Adresse vertippt oder abgeschnitten.",
  loadErrorTitle: "Das Kochbuch ließ sich nicht öffnen",
  loadErrorText:
    "Beim Laden ist etwas schiefgegangen. Deine Bewertungen und Kommentare sind sicher.",
  loadAgain: "Neu laden",
  failed:
    "Das hat nicht geklappt. Prüf deine Verbindung und versuch es noch einmal.",
  fromBackend: (key) => germanFromBackend[key],

  loadingRecipes: "Rezepte werden geladen",
  nothingPublished: "Noch ist nichts veröffentlicht",
  nothingPublishedText:
    "Ein Gericht erscheint hier, sobald es in der Koch-App gespeichert ist.",
  found: (dishes, tag, search) =>
    inGerman.count(dishes, "Gericht", "Gerichte") +
    (tag && ` mit dem Tag ${tag}`) +
    (search && ` zu „${search}“`),
  noMatch: (search, tag) =>
    "Kein Gericht passt" +
    (search && ` zu „${search}“`) +
    (tag && ` beim Tag ${tag}`),
  searchHint:
    "Versuch es mit einer einzelnen Zutat, in der Sprache des Rezepts.",
  showAll: "Alle zeigen",
  showAllDishes: "Alle Gerichte zeigen",

  servings: (n) => inGerman.count(n, "Portion", "Portionen"),
  noForks: "Noch keine Varianten",
  moreForks: (n) => inGerman.count(n, "weitere Variante", "weitere Varianten"),
  forkCount: (n) => inGerman.count(n, "Variante", "Varianten"),
  top: (place) => `Top ${place}`,
  ratedBy: (average, ratings) =>
    `Bewertet mit ${inGerman.average(average)} von 5, ${inGerman.count(ratings, "Bewertung", "Bewertungen")}`,

  added: (name) => ["mit ", name, ""],
  removed: (name) => ["ohne ", name, ""],
  noAmount: (name) => ["", name, " ohne Mengenangabe"],
  changed: (amount, name, was) => [`${amount} `, name, was && ` statt ${was}`],
  stepsChanged: (n) =>
    inGerman.count(n, "Schritt geändert", "Schritte geändert"),
  sameIngredients: "Gleiche Zutaten",
  sameSteps: "gleiche Schritte",
  more: (n) => `${inGerman.number(n)} weitere`,
  duration: (hours, minutes) =>
    [
      hours && `${inGerman.number(hours)} Std.`,
      (minutes || !hours) && `${inGerman.number(minutes)} Min.`,
    ]
      .filter(Boolean)
      .join(" "),

  loadingRecipe: "Rezept wird geladen",
  loadingRecipeBody: "Zutaten und Schritte werden geladen",
  recipeNotFound: "Rezept nicht gefunden",
  notPublished: "Dieses Rezept ist nicht veröffentlicht",
  notPublishedText:
    "Vielleicht wurde es zurückgezogen, oder der Link ist unvollständig.",
  forkedFrom: "Abgewandelt von",
  otherVersionOf: "Andere Version von",
  byCook: "von",
  inspiredBy: "Inspiriert von",
  notCooked: "So noch nie gekocht. Die KI hat dieses Rezept geschrieben.",
  cookThis: "Nachkochen",
  cookNote:
    "Öffnet das Gericht in der Koch-App. Zum Kochen brauchst du kein Konto.",
  copyLink: "Link kopieren",
  linkCopied: "Link kopiert",
  copyFailed: "Kopier ihn aus der Adresszeile",
  forks: "Varianten",
  otherVersions: "Andere Versionen",
  showFewer: "Weniger zeigen",
  showAllVersions: (n) => `Alle ${inGerman.number(n)} zeigen`,
  forServings: (n) => `Für ${inGerman.count(n, "Portion", "Portionen")}`,
  ingredients: "Zutaten",
  steps: "Schritte",

  ratingsTitle: "Bewertungen und Kommentare",
  yourRating: "Deine Bewertung",
  rateThis: "Diese Version bewerten",
  stars: (n) => inGerman.count(n, "Stern", "Sterne"),
  ratedLabel: "Bewertet mit",
  ofFive: "von 5",
  ratings: (n) => inGerman.count(n, "Bewertung", "Bewertungen"),
  notRated: "Diese Version hat noch niemand bewertet.",
  signInToRate: "Zum Bewerten und Kommentieren anmelden",
  onlyName:
    "Bei einem Kommentar steht nur dein Anzeigename, nie deine E-Mail-Adresse.",
  yourComment: "Dein Kommentar",
  charactersLeft: (n) => `Noch ${inGerman.count(n, "Zeichen", "Zeichen")}`,
  postedAs: "Du schreibst als",
  changeName: "Name ändern",
  posting: "Wird gesendet",
  postComment: "Kommentar senden",
  deleteCommentAsk: "Diesen Kommentar endgültig löschen?",
  delete: "Löschen",
  keepIt: "Behalten",
  deleteCommentBy: (name) => `Kommentar von ${name} löschen`,
  loadingComments: "Kommentare werden geladen",
  noComments: "Noch keine Kommentare.",
  loading: "Lädt",
  olderComments: "Ältere Kommentare zeigen",

  yourAccount: "Dein Konto",
  loadingAccount: "Dein Konto wird geladen",
  signInToAccount: "Zum Konto anmelden",
  noAccounts: "Diese Seite hat keine Konten.",
  profile: "Profil",
  displayName: "Anzeigename",
  nameHint:
    "Steht bei deinen Kommentaren, auch bei alten. Deine E-Mail-Adresse wird nie gezeigt.",
  saveName: "Name speichern",
  saving: "Wird gespeichert",
  saved: "Gespeichert",
  siteAndRecipes: "Für Seite und Rezepte",
  deleteAccount: "Konto löschen",
  deleteAccountText:
    "Deine Bewertungen und Kommentare bleiben, unter einem neuen erfundenen Namen, der nicht mehr zu dir führt. Der Text deiner Kommentare bleibt, wie er ist. Lösch also vorher alle, die etwas über dich verraten.",
  deleteAccountAsk: "Dein Konto endgültig löschen?",
  deleting: "Wird gelöscht",
  yesDelete: "Ja, löschen",
  keepAccount: "Konto behalten",
};

export const messages = { de, en };
