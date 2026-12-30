import { api } from "@saucy-fork/backend/api";
import { fetchQuery } from "convex/nextjs";

export const dynamic = "force-dynamic";

export default async function Home() {
  const recipes = process.env.NEXT_PUBLIC_CONVEX_URL
    ? await fetchQuery(api.recipes.listPublic)
    : [];

  return (
    <main>
      <h1>Saucy Fork</h1>
      {recipes.length === 0 ? (
        <p>No published recipes yet.</p>
      ) : (
        <ul>
          {recipes.map((recipe) => (
            <li key={recipe._id}>{recipe.title}</li>
          ))}
        </ul>
      )}
    </main>
  );
}
