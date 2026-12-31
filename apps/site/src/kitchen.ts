/** In development, the kitchen app has its own server. */
const kitchen = import.meta.env.DEV
  ? `${location.protocol}//${location.hostname}:5173/`
  : "/kitchen/";

export const kitchenUrl = kitchen;
/** The dish in the kitchen app, where cooking starts. */
export const cookUrl = (recipeId: string) =>
  `${kitchen}?read=${encodeURIComponent(recipeId)}`;
