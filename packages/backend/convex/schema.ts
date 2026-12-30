import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

export default defineSchema({
  recipes: defineTable({
    owner: v.string(),
    title: v.string(),
    ingredients: v.array(v.string()),
    steps: v.array(v.string()),
    servings: v.number(),
    tags: v.array(v.string()),
    visibility: v.union(v.literal("draft"), v.literal("public")),
    parentId: v.optional(v.id("recipes")),
    imageId: v.optional(v.id("_storage")),
    /** The picture is generated or restyled by AI. */
    imageIsAi: v.optional(v.boolean()),
  })
    .index("by_visibility", ["visibility"])
    .index("by_owner", ["owner"]),
});
