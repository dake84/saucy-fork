import { Button, Notice } from "./Notice";
import type { RecipeProblem } from "./useRecipe";

const problems: Record<RecipeProblem, { title: string; text: string }> = {
  missing: {
    title: "Recipe not found.",
    text: "It may have been deleted, or it is not public.",
  },
  login: {
    title: "Please sign in.",
    text: "Sign in again to open the recipe.",
  },
  connection: {
    title: "No connection.",
    text: "The recipe could not be opened.",
  },
};

/** Why a recipe did not open, and the ways on from there. */
export function RecipeProblemNotice({
  problem,
  onRetry,
  onSignIn,
  onHome,
}: {
  problem: RecipeProblem;
  onRetry: () => void;
  onSignIn: () => void;
  onHome: () => void;
}) {
  return (
    <Notice {...problems[problem]}>
      {problem === "login" && <Button onClick={onSignIn}>Sign in</Button>}
      {problem === "connection" && <Button onClick={onRetry}>Try again</Button>}
      <Button quiet={problem !== "missing"} onClick={onHome}>
        All dishes
      </Button>
    </Notice>
  );
}
