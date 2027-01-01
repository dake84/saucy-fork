import {
  speechOf,
  viewerSpeech,
  type Speech,
} from "@saucy-fork/backend/speech";
import { useAccount } from "./account";

/** German for the owner and a German browser, English for everyone else. */
export function useViewerSpeech(): Speech {
  return viewerSpeech(useAccount().role === "owner", navigator.language);
}

/** What is spoken about a recipe on screen. */
export function useRecipeSpeech(language: string | undefined): Speech {
  return speechOf(language, useViewerSpeech());
}
