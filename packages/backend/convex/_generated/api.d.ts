/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as accounts from "../accounts.js";
import type * as cook from "../cook.js";
import type * as cooking from "../cooking.js";
import type * as cookings from "../cookings.js";
import type * as crons from "../crons.js";
import type * as demo from "../demo.js";
import type * as demoLimits from "../demoLimits.js";
import type * as dishImages from "../dishImages.js";
import type * as dishPhoto from "../dishPhoto.js";
import type * as dishPhotoPrompt from "../dishPhotoPrompt.js";
import type * as errorReports from "../errorReports.js";
import type * as household from "../household.js";
import type * as http from "../http.js";
import type * as imageVariants from "../imageVariants.js";
import type * as ingredients from "../ingredients.js";
import type * as kitchen from "../kitchen.js";
import type * as kitchenLimits from "../kitchenLimits.js";
import type * as kitchenNames from "../kitchenNames.js";
import type * as lineage from "../lineage.js";
import type * as link from "../link.js";
import type * as liveCooking from "../liveCooking.js";
import type * as liveMerge from "../liveMerge.js";
import type * as monitoring from "../monitoring.js";
import type * as owner from "../owner.js";
import type * as photoStore from "../photoStore.js";
import type * as plan from "../plan.js";
import type * as planning from "../planning.js";
import type * as recipeCopy from "../recipeCopy.js";
import type * as recipes from "../recipes.js";
import type * as reviewLimits from "../reviewLimits.js";
import type * as reviews from "../reviews.js";
import type * as sampleRecipe from "../sampleRecipe.js";
import type * as site from "../site.js";
import type * as studioBackdrop from "../studioBackdrop.js";
import type * as talks from "../talks.js";
import type * as transcripts from "../transcripts.js";
import type * as translate from "../translate.js";
import type * as translation from "../translation.js";
import type * as visitorMessages from "../visitorMessages.js";
import type * as writeAddresses from "../writeAddresses.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  accounts: typeof accounts;
  cook: typeof cook;
  cooking: typeof cooking;
  cookings: typeof cookings;
  crons: typeof crons;
  demo: typeof demo;
  demoLimits: typeof demoLimits;
  dishImages: typeof dishImages;
  dishPhoto: typeof dishPhoto;
  dishPhotoPrompt: typeof dishPhotoPrompt;
  errorReports: typeof errorReports;
  household: typeof household;
  http: typeof http;
  imageVariants: typeof imageVariants;
  ingredients: typeof ingredients;
  kitchen: typeof kitchen;
  kitchenLimits: typeof kitchenLimits;
  kitchenNames: typeof kitchenNames;
  lineage: typeof lineage;
  link: typeof link;
  liveCooking: typeof liveCooking;
  liveMerge: typeof liveMerge;
  monitoring: typeof monitoring;
  owner: typeof owner;
  photoStore: typeof photoStore;
  plan: typeof plan;
  planning: typeof planning;
  recipeCopy: typeof recipeCopy;
  recipes: typeof recipes;
  reviewLimits: typeof reviewLimits;
  reviews: typeof reviews;
  sampleRecipe: typeof sampleRecipe;
  site: typeof site;
  studioBackdrop: typeof studioBackdrop;
  talks: typeof talks;
  transcripts: typeof transcripts;
  translate: typeof translate;
  translation: typeof translation;
  visitorMessages: typeof visitorMessages;
  writeAddresses: typeof writeAddresses;
}>;

/**
 * A utility for referencing Convex functions in your app's public API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = api.myModule.myFunction;
 * ```
 */
export declare const api: FilterApi<
  typeof fullApi,
  FunctionReference<any, "public">
>;

/**
 * A utility for referencing Convex functions in your app's internal API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = internal.myModule.myFunction;
 * ```
 */
export declare const internal: FilterApi<
  typeof fullApi,
  FunctionReference<any, "internal">
>;

export declare const components: {
  r2Public: import("@convex-dev/r2/_generated/component.js").ComponentApi<"r2Public">;
  r2Private: import("@convex-dev/r2/_generated/component.js").ComponentApi<"r2Private">;
  rateLimiter: import("@convex-dev/rate-limiter/_generated/component.js").ComponentApi<"rateLimiter">;
  siteHosting: import("@convex-dev/static-hosting/_generated/component.js").ComponentApi<"siteHosting">;
  kitchenHosting: import("@convex-dev/static-hosting/_generated/component.js").ComponentApi<"kitchenHosting">;
};
