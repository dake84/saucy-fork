/** In development, the recipe site has its own server. */
export const siteUrl = import.meta.env.DEV
  ? `${location.protocol}//${location.hostname}:3000/`
  : "/";

export const siteRecipeUrl = (recipeId: string) =>
  `${siteUrl}recipe/${encodeURIComponent(recipeId)}`;
