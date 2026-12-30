/** In development, the kitchen app has its own server. */
const kitchen = import.meta.env.DEV
  ? `${location.protocol}//${location.hostname}:5173/`
  : "/kitchen/";

export const kitchenUrl = kitchen;
export const cookUrl = (recipeId: string) =>
  `${kitchen}?recipe=${encodeURIComponent(recipeId)}`;
