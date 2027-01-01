import { api } from "@saucy-fork/backend/api";
import type { Id } from "@saucy-fork/backend/dataModel";
import { COMMENT_LENGTH } from "@saucy-fork/backend/reviewLimits";
import { useMutation, usePaginatedQuery, useQuery } from "convex/react";
import { useState } from "react";
import { useAccount } from "./account";
import type { Recipe } from "./dishes";
import { Star, StarOutline } from "./icons";
import { useText } from "./language";
import { Link } from "./Link";
import { Problem } from "./Problem";

const PAGE = 10;

function YourRating({ recipeId }: { recipeId: Id<"recipes"> }) {
  const mine = useQuery(api.reviews.mine, { recipeId });
  const rate = useMutation(api.reviews.rate).withOptimisticUpdate(
    (store, { recipeId, stars }) =>
      store.setQuery(api.reviews.mine, { recipeId }, { stars }),
  );
  const [pointed, setPointed] = useState(0);
  const [problem, setProblem] = useState<unknown>(null);
  const t = useText();
  const chosen = mine?.stars ?? 0;
  return (
    <fieldset disabled={!mine}>
      <legend className="text-xl font-bold">
        {chosen ? t.yourRating : t.rateThis}
      </legend>
      <div
        className="mt-1 -ml-1.5 flex flex-wrap text-chilli"
        onPointerLeave={() => setPointed(0)}
      >
        {[1, 2, 3, 4, 5].map((stars) => (
          <label
            key={stars}
            className={`${mine ? "cursor-pointer" : ""} rounded-lg p-1.5 has-focus-visible:outline-3 has-focus-visible:outline-ink`}
            onPointerEnter={(event) => {
              if (mine && event.pointerType === "mouse") setPointed(stars);
            }}
          >
            <input
              type="radio"
              name="stars"
              className="sr-only"
              checked={chosen === stars}
              onChange={() => {
                setProblem(null);
                rate({ recipeId, stars }).catch(setProblem);
              }}
            />
            <span className="sr-only">{t.stars(stars)}</span>
            {stars <= (pointed || chosen) ? (
              <Star className="size-9" />
            ) : (
              <StarOutline className="size-9" />
            )}
          </label>
        ))}
      </div>
      {problem !== null && <Problem error={problem} />}
    </fieldset>
  );
}

function CommentForm({ recipeId }: { recipeId: Id<"recipes"> }) {
  const { name } = useAccount();
  const add = useMutation(api.reviews.addComment);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [problem, setProblem] = useState<unknown>(null);
  const t = useText();
  const left = COMMENT_LENGTH - text.length;

  async function send() {
    setSending(true);
    setProblem(null);
    try {
      await add({ recipeId, text });
      setText("");
    } catch (error) {
      setProblem(error);
    }
    setSending(false);
  }

  return (
    <form
      className="words grid grid-cols-[minmax(0,1fr)] gap-4"
      // The browser's own hints speak its language, not the site's. An empty
      // comment gets the backend's answer.
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        if (!sending) void send();
      }}
    >
      <label className="grid gap-1.5 text-lg font-bold">
        {t.yourComment}
        <textarea
          className="field min-h-28 resize-y leading-snug font-medium"
          required
          maxLength={COMMENT_LENGTH}
          readOnly={sending}
          value={text}
          onChange={(event) => setText(event.target.value)}
        />
        {left <= 100 && (
          <span className="font-medium text-soft">
            {t.charactersLeft(left)}
          </span>
        )}
      </label>
      {name && (
        <p className="text-lg leading-snug wrap-anywhere">
          {t.postedAs} <b lang="">{name}</b>.{" "}
          <Link to="/account" className="text-link">
            {t.changeName}
          </Link>
        </p>
      )}
      {problem !== null && <Problem error={problem} />}
      <button
        className="printed-button min-h-13 max-w-full justify-self-start bg-ink px-6 text-xl text-white disabled:bg-white"
        disabled={sending}
      >
        {sending ? t.posting : t.postComment}
      </button>
    </form>
  );
}

type Comment = {
  _id: Id<"comments">;
  _creationTime: number;
  name: string;
  text: string;
  canDelete: boolean;
};

function CommentItem({ comment }: { comment: Comment }) {
  const remove = useMutation(api.reviews.removeComment);
  const [asking, setAsking] = useState(false);
  const [problem, setProblem] = useState<unknown>(null);
  const t = useText();
  const { _id, _creationTime, name, text, canDelete } = comment;
  return (
    <li className="py-5 first:pt-0 last:pb-0">
      <p className="flex flex-wrap items-baseline gap-x-3 text-lg">
        <b className="font-bold wrap-anywhere" lang="">
          {name}
        </b>
        <time
          className="text-soft"
          dateTime={new Date(_creationTime).toISOString()}
        >
          {t.date(_creationTime)}
        </time>
      </p>
      <p
        className="mt-1 max-w-[65ch] text-xl leading-snug whitespace-pre-line wrap-anywhere"
        lang=""
      >
        {text}
      </p>
      {canDelete && (
        <div className="words mt-1 flex flex-wrap items-center gap-x-5 text-lg">
          {asking ? (
            <>
              <span className="font-bold">{t.deleteCommentAsk}</span>
              <button
                className="text-link min-h-11 text-chilli"
                onClick={() => {
                  remove({ commentId: _id }).catch((error: unknown) => {
                    setAsking(false);
                    setProblem(error);
                  });
                }}
              >
                {t.delete}
              </button>
              <button
                className="text-link min-h-11"
                autoFocus
                onClick={() => setAsking(false)}
              >
                {t.keepIt}
              </button>
            </>
          ) : (
            <button
              className="text-link min-h-11"
              aria-label={t.deleteCommentBy(name)}
              onClick={() => {
                setProblem(null);
                setAsking(true);
              }}
            >
              {t.delete}
            </button>
          )}
        </div>
      )}
      {problem !== null && <Problem error={problem} />}
    </li>
  );
}

function Comments({ recipeId }: { recipeId: Id<"recipes"> }) {
  const { results, status, loadMore } = usePaginatedQuery(
    api.reviews.comments,
    { recipeId },
    { initialNumItems: PAGE },
  );
  const t = useText();
  if (status === "LoadingFirstPage") {
    return (
      <div role="status" aria-label={t.loadingComments}>
        <div className="skeleton h-6 w-1/3" />
        <div className="skeleton mt-3 h-6 w-4/5" />
      </div>
    );
  }
  if (results.length === 0) {
    return <p className="text-xl leading-snug">{t.noComments}</p>;
  }
  return (
    <>
      <ul className="divide-y-2 divide-rule">
        {results.map((comment) => (
          <CommentItem key={comment._id} comment={comment} />
        ))}
      </ul>
      {status !== "Exhausted" && (
        <button
          className="text-link words mt-5 min-h-11 max-w-full text-lg"
          disabled={status === "LoadingMore"}
          onClick={() => loadMore(PAGE)}
        >
          {status === "LoadingMore" ? t.loading : t.olderComments}
        </button>
      )}
    </>
  );
}

/** Everyone reads, signed-in visitors write. */
export function Reviews({ recipe }: { recipe: Recipe }) {
  const { available, status, signIn } = useAccount();
  const { _id, rating } = recipe;
  const t = useText();
  return (
    <section id="reviews" aria-labelledby="reviews-title" className="no-print">
      <h2 id="reviews-title" className="tab text-xl font-bold">
        {t.ratingsTitle}
      </h2>
      <div className="box grid grid-cols-[minmax(0,1fr)] gap-x-12 gap-y-8 p-gutter sm:p-7 @min-[64rem]/page:grid-cols-[21rem_minmax(0,1fr)]">
        <div className="grid content-start gap-6">
          {rating ? (
            <p className="flex flex-wrap items-center gap-3">
              <Star className="size-12 text-chilli" />
              <span className="text-6xl leading-none font-extrabold">
                <span className="sr-only">{t.ratedLabel} </span>
                {t.average(rating.average)}
              </span>
              <span className="text-lg leading-tight font-bold text-soft">
                {t.ofFive}
                <br />
                {t.ratings(rating.count)}
              </span>
            </p>
          ) : (
            <p className="text-xl leading-snug">{t.notRated}</p>
          )}
          {status === "signed-in" ? (
            <YourRating recipeId={_id} />
          ) : (
            available && (
              <div>
                <button
                  className="printed-button words min-h-13 max-w-full bg-white px-5 text-xl"
                  disabled={status === "loading"}
                  onClick={signIn}
                >
                  {t.signInToRate}
                </button>
                <p className="mt-4 text-lg leading-snug text-soft">
                  {t.onlyName} {t.ipStored}
                </p>
              </div>
            )
          )}
        </div>
        <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] content-start gap-8 @max-[64rem]/page:border-t-2 @max-[64rem]/page:border-rule @max-[64rem]/page:pt-7">
          {status === "signed-in" && <CommentForm recipeId={_id} />}
          <div className="min-w-0">
            <Comments recipeId={_id} />
          </div>
        </div>
      </div>
    </section>
  );
}
