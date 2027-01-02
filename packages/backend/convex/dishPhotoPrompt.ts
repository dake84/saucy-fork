import { v, type Infer } from "convex/values";

export const photoGroundValidator = v.union(
  v.literal("yolk"),
  v.literal("chilli"),
  v.literal("white"),
);

export type PhotoGround = Infer<typeof photoGroundValidator>;

export const PHOTO_GROUNDS: readonly PhotoGround[] = [
  "yolk",
  "chilli",
  "white",
] as const;

export const GROUND_DESCRIPTIONS: Record<
  PhotoGround,
  { hex: string; backdrop: string; vesselHint: string }
> = {
  yolk: {
    hex: "#ffc629",
    backdrop: "EGG YOLK YELLOW (#ffc629)",
    vesselHint:
      "a sleek matte white ceramic plate/bowl or a matte black cast-iron skillet",
  },
  chilli: {
    hex: "#c81d1f",
    backdrop: "CHILLI RED (#c81d1f)",
    vesselHint:
      "a modern matte white ceramic bowl/plate or a matte black stoneware baking dish",
  },
  white: {
    hex: "#f4f3f0",
    backdrop: "WARM OFF-WHITE (#f4f3f0)",
    vesselHint:
      "a bold matte charcoal-black ceramic bowl or matte black cast-iron skillet for strong graphic contrast",
  },
};

export interface PhotoIngredient {
  name: string;
  amount?: string;
}

export type PhotoPromptMode = "transparent" | "chromakey" | "backdrop";

export interface ProductPhotoPromptInput {
  title?: string;
  ingredients: PhotoIngredient[];
  ground: PhotoGround;
  hasUserPhoto: boolean;
  /**
   * - `"transparent"`: isolated dish+vessel on transparent background (GPT Image).
   * - `"chromakey"`: isolated dish+vessel on flat solid #00D4FF cyan (Nano Banana).
   * - `"backdrop"`: full painted Saucy Fork studio backdrop (default).
   */
  mode?: PhotoPromptMode;
}

export const ALLOWED_IMAGE_MIME_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
]);

export const MAX_TITLE_LENGTH = 140;
export const MAX_INGREDIENTS = 50;
export const MAX_INGREDIENT_NAME_LENGTH = 100;
export const MAX_INGREDIENT_AMOUNT_LENGTH = 40;
/** Max decoded bytes for an uploaded reference dish photo (6 MB). */
export const MAX_SOURCE_IMAGE_BYTES = 6 * 1024 * 1024;

/** Deterministically picks one of the three Saucy Fork backdrop colors. */
export function pickPhotoGround(seed: string): PhotoGround {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) | 0;
  }
  return PHOTO_GROUNDS[Math.abs(hash) % PHOTO_GROUNDS.length];
}

function formatIngredients(ingredients: PhotoIngredient[]): string {
  return ingredients
    .map(({ name, amount }) => {
      const cleanName = name.trim();
      const cleanAmount = amount?.trim();
      return cleanAmount ? `${cleanAmount} ${cleanName}` : cleanName;
    })
    .filter(Boolean)
    .join(", ");
}

/**
 * Builds the unified Saucy Fork editorial food photography prompt for the image model.
 *
 * - Without a user photo: generates an appetizing finished dish from title + ingredients.
 * - With a user photo: preserves the user's real cooked dish from the attached reference
 *   image and restyles the environment, lighting, framing, and backdrop into the exact
 *   Saucy Fork studio look.
 * - With `mode: "transparent"` or `"chromakey"`: isolates the dish and its vessel
 *   (no table, props, or cast shadow) so the server renders a consistent studio shadow
 *   into a transparent WebP and the site applies the colored studio backdrop in CSS.
 */
export function buildDishPhotoPrompt({
  title,
  ingredients,
  ground,
  hasUserPhoto,
  mode = "backdrop",
}: ProductPhotoPromptInput): string {
  const { backdrop, vesselHint } = GROUND_DESCRIPTIONS[ground];
  const cleanTitle = title?.trim();
  const ingredientList = formatIngredients(ingredients);

  const cameraLine =
    "- Camera angle: high three-quarter angle (~55-60 degrees above the table, viewed slightly diagonally from the front-side) shot with an 85mm telephoto lens so bowls and plates keep natural, undistorted round proportions (NOT low front-on, NOT wide-angle distortion).";

  const styleBlock =
    mode === "transparent"
      ? [
          "Unified Saucy Fork studio style (CRITICAL):",
          "- Authentic commercial editorial food photography shot on a full-frame camera with an 85mm lens, crisp focus, rich natural colors, mouth-watering realism (NOT CGI, NOT plastic, NOT illustration).",
          "- Soft directional overhead studio lighting from the top-left illuminating the food and the vessel (brighter top-left rim, gentle natural shading along the lower-right side of the vessel).",
          cameraLine,
          "- Framing: the ENTIRE vessel (including any skillet handle, rims, and full base) must fit comfortably inside the 1:1 square frame with generous empty transparent margin on all four sides (never cropped at the edges).",
          "- Background (CRITICAL): completely transparent background everywhere outside the single vessel. NO cast shadow on the background, NO table surface, NO horizon line, NO loose crumbs, NO utensils, napkins, or props outside the vessel.",
          `- Vessel & styling: serve in ${vesselHint}, with natural authentic homemade-at-its-best textures (glistening sauces, golden sear, fresh herbs).`,
          "- NO text, NO logos, NO watermarks, NO borders, NO frames.",
        ].join("\n")
      : mode === "chromakey"
        ? [
            "Unified Saucy Fork studio style (CRITICAL):",
            "- Authentic commercial editorial food photography shot on a full-frame camera with an 85mm lens, crisp focus, rich natural colors, mouth-watering realism (NOT CGI, NOT plastic, NOT illustration).",
            "- Soft directional overhead studio lighting from the top-left illuminating the food and the vessel (brighter top-left rim, gentle natural shading along the lower-right side of the vessel).",
            cameraLine,
            "- Framing: the ENTIRE vessel (including any skillet handle, rims, and full base) must fit comfortably inside the 1:1 square frame with generous empty margin on all four sides (never cropped at the edges).",
            "- Background (CRITICAL): completely flat, uniform, shadowless solid bright cyan chroma-key color (#00D4FF) everywhere outside the single vessel. NO cast shadow on the cyan background, NO gradients, NO table surface, NO horizon line, NO loose crumbs, NO utensils, napkins, or props outside the vessel.",
            `- Vessel & styling: serve in ${vesselHint}, with natural authentic homemade-at-its-best textures (glistening sauces, golden sear, fresh herbs).`,
            "- NO text, NO logos, NO watermarks, NO borders, NO frames.",
          ].join("\n")
        : [
            "Unified Saucy Fork studio style (CRITICAL):",
            "- Authentic commercial editorial food photography shot on a full-frame camera with an 85mm lens, crisp focus, rich natural colors, mouth-watering realism (NOT CGI, NOT plastic, NOT illustration).",
            "- Hard, directional sunlit editorial studio lighting from the top-left casting crisp, punchy graphic shadows down and to the right (modern cookbook aesthetic like Mob Kitchen / Bon Appétit).",
            cameraLine,
            "- Composition: centered hero dish with generous clean colored margin around the vessel so it crops cleanly into both 1:1 square and 4:3/16:9 frames.",
            `- Backdrop: solid matte seamless ${backdrop} studio surface.`,
            `- Vessel & styling: serve in ${vesselHint}, with natural authentic homemade-at-its-best textures (glistening sauces, golden sear, fresh herbs, subtle crumbs or utensils resting naturally).`,
            "- NO text, NO logos, NO watermarks, NO borders, NO frames.",
          ].join("\n");

  const dishContext = [
    cleanTitle ? `Dish name: "${cleanTitle}".` : null,
    ingredientList ? `Ingredients: ${ingredientList}.` : null,
  ]
    .filter(Boolean)
    .join("\n");

  if (hasUserPhoto) {
    return [
      "Transform the attached photo of the user's freshly cooked dish into a polished 1:1 square Saucy Fork editorial studio product photograph.",
      "",
      "Reference photo preservation (CRITICAL):",
      "- Keep the user's actual cooked dish from the reference photo as the unmistakable hero subject — preserve its real ingredients, cooking state, textures, colors, and homemade character.",
      "- Remove the cluttered kitchen counter, table, background objects, and uneven home lighting.",
      "- Place the dish cleanly into the unified studio setup below, tidying stray smudges on the rim while keeping the food genuinely appetizing and true to what the cook actually made.",
      "- Do NOT invent unrelated ingredients that are neither in the photo nor in the ingredient list.",
      "",
      styleBlock,
      dishContext ? `\nDish context:\n${dishContext}` : "",
    ]
      .filter((part) => part !== "")
      .join("\n");
  }

  return [
    "Generate a single 1:1 square high-resolution real editorial food photograph of this freshly cooked dish.",
    "",
    styleBlock,
    "",
    "Dish details:",
    dishContext,
    "- Show the finished, plated, ready-to-eat dish looking irresistible and faithful to these exact ingredients so the viewer immediately wants to cook it.",
  ].join("\n");
}

export interface ParsedProductPhotoRequest {
  title?: string;
  ingredients: PhotoIngredient[];
  ground?: PhotoGround;
  /** The recipe that gets the photo. */
  recipeId: string;
}

/** Validates and bounds user-supplied product photo inputs. */
export function parseProductPhotoInput(
  raw: unknown,
): ParsedProductPhotoRequest | null {
  if (!raw || typeof raw !== "object") return null;
  const body = raw as Record<string, unknown>;

  let title: string | undefined;
  if (body.title !== undefined && body.title !== null) {
    if (typeof body.title !== "string") return null;
    const trimmed = body.title.trim();
    if (trimmed.length > MAX_TITLE_LENGTH) return null;
    if (trimmed.length > 0) title = trimmed;
  }

  if (
    !Array.isArray(body.ingredients) ||
    body.ingredients.length === 0 ||
    body.ingredients.length > MAX_INGREDIENTS
  ) {
    return null;
  }

  const ingredients: PhotoIngredient[] = [];
  for (const item of body.ingredients) {
    if (typeof item === "string") {
      const name = item.trim();
      if (!name || name.length > MAX_INGREDIENT_NAME_LENGTH) return null;
      ingredients.push({ name });
      continue;
    }
    if (!item || typeof item !== "object") return null;
    const obj = item as Record<string, unknown>;
    if (typeof obj.name !== "string") return null;
    const name = obj.name.trim();
    if (!name || name.length > MAX_INGREDIENT_NAME_LENGTH) return null;
    let amount: string | undefined;
    if (obj.amount !== undefined && obj.amount !== null) {
      if (typeof obj.amount !== "string") return null;
      const trimmedAmount = obj.amount.trim();
      if (trimmedAmount.length > MAX_INGREDIENT_AMOUNT_LENGTH) return null;
      if (trimmedAmount.length > 0) amount = trimmedAmount;
    }
    ingredients.push(amount ? { name, amount } : { name });
  }

  let ground: PhotoGround | undefined;
  if (body.ground !== undefined && body.ground !== null) {
    if (
      typeof body.ground !== "string" ||
      !(PHOTO_GROUNDS as readonly string[]).includes(body.ground)
    ) {
      return null;
    }
    ground = body.ground as PhotoGround;
  }

  const { recipeId } = body;
  if (typeof recipeId !== "string" || !/^\w{1,64}$/.test(recipeId)) return null;

  return { title, ingredients, ground, recipeId };
}
