/**
 * Where dish photos are kept when Cloudflare R2 is set up: the variants in a
 * public bucket, the raw photos in a private one. Without R2 variables they
 * stay in Convex storage.
 */
import { R2 } from "@convex-dev/r2";
import type { Infer } from "convex/values";
import { components } from "./_generated/api";
import { env, type MutationCtx } from "./_generated/server";
import type { r2ImageValidator } from "./schema";

export type R2Image = Infer<typeof r2ImageValidator>;
export type Bucket = "public" | "private";

/** The keys of a photo with their buckets. */
export const keysOf = ({ raw, source, variants }: R2Image) => [
  { bucket: "private" as const, key: raw },
  ...(source === undefined
    ? []
    : [{ bucket: "private" as const, key: source }]),
  ...variants.map(({ key }) => ({ bucket: "public" as const, key })),
];

const settings = () => ({
  R2_ENDPOINT: env.R2_ENDPOINT,
  R2_ACCESS_KEY_ID: env.R2_ACCESS_KEY_ID,
  R2_SECRET_ACCESS_KEY: env.R2_SECRET_ACCESS_KEY,
  R2_PUBLIC_BUCKET: env.R2_PUBLIC_BUCKET,
  R2_PRIVATE_BUCKET: env.R2_PRIVATE_BUCKET,
  R2_PUBLIC_URL: env.R2_PUBLIC_URL,
});

/**
 * The two buckets, or null if no R2 variable is set. Throws if only some are,
 * so that a typo does not quietly keep the photos in Convex.
 */
export function r2Buckets(): Record<Bucket, R2> | null {
  const all = settings();
  const missing = Object.entries(all).flatMap(([name, value]) =>
    value ? [] : [name],
  );
  if (missing.length === Object.keys(all).length) return null;
  if (missing.length > 0) {
    throw new Error(`R2 is only partly set up, missing: ${missing.join(", ")}`);
  }
  const bucket = (
    component: ConstructorParameters<typeof R2>[0],
    name: string,
  ) =>
    new R2(component, {
      bucket: name,
      endpoint: all.R2_ENDPOINT,
      accessKeyId: all.R2_ACCESS_KEY_ID,
      secretAccessKey: all.R2_SECRET_ACCESS_KEY,
    });
  if (all.R2_PUBLIC_BUCKET === all.R2_PRIVATE_BUCKET) {
    throw new Error("R2_PUBLIC_BUCKET and R2_PRIVATE_BUCKET must differ");
  }
  return {
    public: bucket(components.r2Public, all.R2_PUBLIC_BUCKET!),
    private: bucket(components.r2Private, all.R2_PRIVATE_BUCKET!),
  };
}

/** The address of an object in the public bucket, or null without a base. */
export function publicUrl(key: string): string | null {
  const base = env.R2_PUBLIC_URL?.replace(/\/+$/, "");
  return base ? `${base}/${key}` : null;
}

/**
 * Deletes objects in R2 once the mutation commits. Without the variables this
 * throws, rather than leaving the files behind.
 *
 * Calls the component itself: `R2.deleteObject` would pass the secret key
 * along, and the component's retrier writes its arguments to the database.
 */
export async function deleteObjects(
  ctx: MutationCtx,
  objects: ReturnType<typeof keysOf>,
) {
  if (!r2Buckets()) {
    throw new Error("The photo is in R2, but R2 is not set up");
  }
  for (const { bucket, key } of objects) {
    const component =
      bucket === "public" ? components.r2Public : components.r2Private;
    await ctx.runMutation(component.lib.deleteObject, { key });
  }
}
