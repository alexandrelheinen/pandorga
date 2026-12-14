/**
 * Map Studio rewrite API errors to UI state.
 * Spec: docs/features/studio-proof.md §8 (AC-PRF-30..33).
 */

const BARE_CODE = /^[a-z0-9_]+$/;

/**
 * @param {{
 *   code?: string,
 *   status?: number,
 *   message?: string,
 *   retryAfterSec?: number | null,
 * }} input
 * @returns {{
 *   kind: "unconfigured"|"rate_limited"|"timeout"|"upstream"|"bad_response"|"validation"|"unknown",
 *   message: string,
 *   hint: string,
 *   retry: boolean,
 *   cooldownSec: number | null,
 * }}
 */
export function describeAiProofError({
  code = "",
  status = 0,
  message = "",
  retryAfterSec = null,
} = {}) {
  const errCode = String(code || "").trim();
  void status;

  if (errCode === "llm_unconfigured") {
    return {
      kind: "unconfigured",
      message: "AI Proof is not configured on this site.",
      hint: "Ask the site administrator to set STUDIO_LLM_API_KEY in the Cloudflare Pages environment.",
      retry: false,
      cooldownSec: null,
    };
  }

  if (errCode === "llm_rate_limited" || errCode === "rate_limited") {
    const cooldownSec = clampCooldown(retryAfterSec);
    return {
      kind: "rate_limited",
      message: `AI Proof is busy. Try again in ${cooldownSec} s.`,
      hint: "",
      retry: false,
      cooldownSec,
    };
  }

  if (errCode === "llm_timeout") {
    return {
      kind: "timeout",
      message: "AI Proof took too long to answer.",
      hint: "Try again with a smaller selection.",
      retry: true,
      cooldownSec: null,
    };
  }

  if (errCode === "llm_upstream") {
    return {
      kind: "upstream",
      message: "The AI Proof provider failed. Try again in a moment.",
      hint: "",
      retry: true,
      cooldownSec: null,
    };
  }

  if (errCode === "llm_bad_response") {
    return {
      kind: "bad_response",
      message:
        "The AI Proof provider returned an answer that could not be read. Try again.",
      hint: "",
      retry: true,
      cooldownSec: null,
    };
  }

  if (errCode === "language_required") {
    return {
      kind: "validation",
      message: "Set language in front matter before AI Proof.",
      hint: "",
      retry: false,
      cooldownSec: null,
    };
  }

  if (errCode === "invalid_body") {
    return {
      kind: "validation",
      message: "AI Proof could not read this request.",
      hint: "",
      retry: false,
      cooldownSec: null,
    };
  }

  const readable = pickUnknownMessage(message, errCode);
  return {
    kind: "unknown",
    message: readable,
    hint: "",
    retry: true,
    cooldownSec: null,
  };
}

/**
 * @param {unknown} value
 * @returns {number}
 */
export function clampCooldown(value) {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return 60;
  return Math.min(600, Math.max(1, Math.floor(n)));
}

function pickUnknownMessage(message, code) {
  const msg = String(message || "").trim();
  if (msg && !BARE_CODE.test(msg)) return msg;
  const err = String(code || "").trim();
  if (err && !BARE_CODE.test(err)) return err;
  return "AI Proof failed.";
}
