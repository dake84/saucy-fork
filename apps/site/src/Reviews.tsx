import { api } from "@saucy-fork/backend/api";
import type { Id } from "@saucy-fork/backend/dataModel";
import { COMMENT_LENGTH } from "@saucy-fork/backend/reviewLimits";
import { useMutation, usePaginatedQuery, useQuery } from "convex/react";
import { useState } from "react";
import { useAccount } from "./account";
import type { Recipe } from "./dishes";
import { Star, StarOutline } from "./icons";
import { Link } from "./Link";
import { messageOf } from "./messageOf";
import { Problem } from "./Problem";
import { count } from "./text";

const PAGE = 10;
const dates = new Intl.DateTimeFormat("en", { dateStyle: "medium" });

function YourRating({ recipeId }: { recipeId: Id<"recipes"> }) {
  const mine = useQuery(api.reviews.mine, { recipeId });
  const rate = useMutation(api.reviews.rate).withOptimisticUpdate(
    (store, { recipeId, stars }) =>
      store.setQuery(api.reviews.mine, { recipeId }, { stars }),
  );
  const [pointed, setPointed] = useState(0);
  const [problem, setProblem] = useState("");
  const chosen = mine?.stars ?? 0;
  return (
    <fieldset disabled={!mine}>
      <legend className="text-xl font-bold">
        {chosen ? "Your rating" : "Rate this version"}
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
                setProblem("");
                rate({ recipeId, stars }).catch((error: unknown) =>
                  setProblem(messageOf(error)),
                );
              }}
            />
            <span className="sr-only">{count(stars, "star")}</span>
            {stars <= (pointed || chosen) ? (
              <Star className="size-9" />
            ) : (
              <StarOutline className="size-9" />
            )}
          </label>
        ))}
      </div>
      {problem && <Problem>{problem}</Problem>}
    </fieldset>
  );
}

function CommentForm({ recipeId }: { recipeId: Id<"recipes"> }) {
  const { name } = useAccount();
  const add = useMutation(api.reviews.addComment);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [problem, setProblem] = useState("");
  const left = COMMENT_LENGTH - text.length;

  async function send() {
    setSending(true);
    setProblem("");
    try {
      await add({ recipeId, text });
      setText("");
    } catch (error) {
      setProblem(messageOf(error));
    }
    setSending(false);
  }

  return (
    <form
      className="grid gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (!sending) void send();
      }}
    >
      <label className="grid gap-1.5 text-lg font-bold">
        Your comment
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
            {count(left, "character")} left
          </span>
        )}
      </label>
      {name && (
        <p className="text-lg leading-snug wrap-anywhere">
          Posted as <b>{name}</b>.{" "}
          <Link to="/account" className="text-link">
            Change name
          </Link>
        </p>
      )}
      {problem && <Problem>{problem}</Problem>}
      <button
        className="printed-button min-h-13 justify-self-start bg-ink px-6 text-xl text-white disabled:bg-white"
        disabled={sending}
      >
        {sending ? "Posting" : "Post comment"}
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
  const [problem, setProblem] = useState("");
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
          {dates.format(_creationTime)}
        </time>
      </p>
      <p
        className="mt-1 max-w-[65ch] text-xl leading-snug whitespace-pre-line wrap-anywhere"
        lang=""
      >
        {text}
      </p>
      {canDelete && (
        <div className="mt-1 flex flex-wrap items-center gap-x-5 text-lg">
          {asking ? (
            <>
              <span className="font-bold">Delete this comment for good?</span>
              <button
                className="text-link min-h-11 text-chilli"
                onClick={() => {
                  remove({ commentId: _id }).catch((error: unknown) => {
                    setAsking(false);
                    setProblem(messageOf(error));
                  });
                }}
              >
                Delete
              </button>
              <button
                className="text-link min-h-11"
                autoFocus
                onClick={() => setAsking(false)}
              >
                Keep it
              </button>
            </>
          ) : (
            <button
              className="text-link min-h-11"
              aria-label={`Delete the comment by ${name}`}
              onClick={() => {
                setProblem("");
                setAsking(true);
              }}
            >
              Delete
            </button>
          )}
        </div>
      )}
      {problem && <Problem>{problem}</Problem>}
    </li>
  );
}

function Comments({ recipeId }: { recipeId: Id<"recipes"> }) {
  const { results, status, loadMore } = usePaginatedQuery(
    api.reviews.comments,
    { recipeId },
    { initialNumItems: PAGE },
  );
  if (status === "LoadingFirstPage") {
    return (
      <div role="status" aria-label="Loading the comments">
        <div className="skeleton h-6 w-1/3" />
        <div className="skeleton mt-3 h-6 w-4/5" />
      </div>
    );
  }
  if (results.length === 0) {
    return <p className="text-xl leading-snug">No comments yet.</p>;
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
          className="text-link mt-5 min-h-11 text-lg"
          disabled={status === "LoadingMore"}
          onClick={() => loadMore(PAGE)}
        >
          {status === "LoadingMore" ? "Loading" : "Show older comments"}
        </button>
      )}
    </>
  );
}

/** Everyone reads, signed-in visitors write. */
export function Reviews({ recipe }: { recipe: Recipe }) {
  const { available, status, signIn } = useAccount();
  const { _id, rating } = recipe;
  return (
    <section id="reviews" aria-labelledby="reviews-title" className="no-print">
      <h2 id="reviews-title" className="tab text-xl font-bold">
        Ratings and comments
      </h2>
      <div className="box grid grid-cols-[minmax(0,1fr)] gap-x-12 gap-y-8 p-gutter sm:p-7 @min-[64rem]/page:grid-cols-[21rem_minmax(0,1fr)]">
        <div className="grid content-start gap-6">
          {rating ? (
            <p className="flex flex-wrap items-center gap-3">
              <Star className="size-12 text-chilli" />
              <span className="text-6xl leading-none font-extrabold">
                <span className="sr-only">Rated </span>
                {rating.average.toFixed(1)}
              </span>
              <span className="text-lg leading-tight font-bold text-soft">
                of 5
                <br />
                {count(rating.count, "rating")}
              </span>
            </p>
          ) : (
            <p className="text-xl leading-snug">
              Nobody has rated this version yet.
            </p>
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
                  Sign in to rate or comment
                </button>
                <p className="mt-4 text-lg leading-snug text-soft">
                  Only your display name is shown with a comment, never your
                  email address.
                </p>
              </div>
            )
          )}
        </div>
        <div className="grid min-w-0 content-start gap-8 @max-[64rem]/page:border-t-2 @max-[64rem]/page:border-rule @max-[64rem]/page:pt-7">
          {status === "signed-in" && <CommentForm recipeId={_id} />}
          <div className="min-w-0">
            <Comments recipeId={_id} />
          </div>
        </div>
      </div>
    </section>
  );
}
