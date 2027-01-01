/**
 * What an account that is not the owner's may use per day, and all of them
 * together. Every number of the public demo stands here. The day starts at
 * midnight UTC. The owner's own limits are in kitchenLimits.ts.
 */
export const DEMO_LIMITS = {
  /** Seconds of listening. */
  voice: { account: 3 * 60, everyone: 30 * 60 },
  /** Characters spoken aloud, about the same three and thirty minutes. */
  speech: { account: 3000, everyone: 30_000 },
  /** Requests to Claude. Photos and suggestions count like every other. */
  claude: { account: 20, everyone: 300 },
  /** Pages read behind a link. */
  link: { account: 3, everyone: 30 },
};

/** One listening session of a guest. AssemblyAI takes no shorter limit. */
export const VOICE_SESSION_SECONDS = 60;
/**
 * A token opens any number of sessions until it expires, also at the same
 * time, and the server counts only one. So it expires as soon as a phone can
 * still connect. That narrows this gap and does not close it.
 */
export const GUEST_TOKEN_SECONDS = 5;

export type DemoKind = keyof typeof DEMO_LIMITS;
