/**
 * Studio rewrite orchestration (Correct / Refine).
 * Spec: docs/features/studio-proof.md §5, §7.
 */

import { flattenBlockPatches, splitIntoBlocks } from "./blocks.js";
import { buildProofRequest } from "./prompts.js";
import { callLlm } from "./llm.js";
import { loadGuidelinesPack } from "./guidelines.js";
import { clientAddress, takeToken } from "./rate-limit.js";
import { sanitizePatches } from "./sanitize.js";

const MAX_TEXT = 100_000;
const MAX_CONTEXT = 2_000;
const REWRITE_RATE = new Map();
const REWRITE_WINDOW_MS = 60_000;
const REWRITE_MAX = 5;
/** Allow more local patches when refining a long multi-block selection. */
const REFINE_MAX_PATCHES = 60;

const LLM_MESSAGES = {
  llm_unconfigured: "AI Proof is not configured on this site.",
  llm_upstream: "AI Proof provider returned an error.",
  llm_rate_limited: "AI Proof provider is busy. Wait, then try again.",
  llm_timeout: "AI Proof provider took too long to answer.",
  llm_bad_response: "AI Proof provider returned an unreadable answer.",
};

/**
 * @param {Request} request
 * @param {string} userId
 * @returns {{ allowed: boolean, retryAfterSec: number }}
 */
export function rewriteRateLimit(request, userId) {
  return takeToken(
    REWRITE_RATE,
    `rewrite:${userId}:${clientAddress(request)}`,
    Date.now(),
    { windowMs: REWRITE_WINDOW_MS, max: REWRITE_MAX }
  );
}

/**
 * @param {object} env
 * @param {object} body — parsed JSON body
 */
export async function runRewrite(env, body) {
  const mode = String(body?.mode || "").toLowerCase();
  if (mode !== "correct" && mode !== "refine") {
    const err = new Error("invalid_body");
    err.code = "invalid_body";
    err.status = 400;
    throw err;
  }

  const language = String(body?.language || "").trim();
  if (!language) {
    const err = new Error("language_required");
    err.code = "language_required";
    err.status = 400;
    throw err;
  }

  const text = String(body?.text ?? "");
  if (!text) {
    const err = new Error("invalid_body");
    err.code = "invalid_body";
    err.status = 400;
    throw err;
  }
  if (text.length > MAX_TEXT) {
    const err = new Error("invalid_body");
    err.code = "invalid_body";
    err.status = 400;
    throw err;
  }

  const path = String(body?.path || "");
  // Spec: when selection is present, `text` is already the slice; offsets are
  // relative to that slice. SPA applies against the same `text` it sent.
  const workText = text;

  let context = null;
  if (mode === "refine" && body?.context && typeof body.context === "object") {
    context = {
      before: String(body.context.before || "").slice(-MAX_CONTEXT),
      after: String(body.context.after || "").slice(0, MAX_CONTEXT),
    };
  }

  let guidelinesVersion = null;
  let guidelinesBody = "";
  if (mode === "refine") {
    const pack = await loadGuidelinesPack(env);
    guidelinesBody = pack.body_markdown;
    guidelinesVersion = pack.body_sha256;
  }

  const blocks = mode === "refine" ? splitIntoBlocks(workText) : null;

  const proofRequest = buildProofRequest({
    mode,
    language,
    path,
    text: workText,
    context,
    guidelinesBody,
    blocks,
  });

  let llm;
  try {
    llm = await callLlm(env, proofRequest);
  } catch (err) {
    mapLlmError(err);
    throw err;
  }

  const rawPatches =
    mode === "refine"
      ? flattenBlockPatches(blocks, llm.patches)
      : llm.patches;

  const { patches, stats } = sanitizePatches({
    mode,
    text: workText,
    patches: rawPatches,
    maxPatches: mode === "refine" ? REFINE_MAX_PATCHES : 40,
  });

  return {
    mode,
    guidelines_version: guidelinesVersion,
    model: llm.model,
    patches,
    stats,
  };
}

/**
 * Apply §5 HTTP status / message mapping without leaking upstream detail.
 * @param {any} err
 */
function mapLlmError(err) {
  const code = String(err?.code || "");
  if (code === "llm_unconfigured") {
    err.status = 503;
    err.message = LLM_MESSAGES.llm_unconfigured;
    delete err.detail;
    return;
  }
  if (code === "llm_rate_limited") {
    err.status = 429;
    err.message = LLM_MESSAGES.llm_rate_limited;
    if (!Number.isFinite(err.retryAfterSec) || err.retryAfterSec <= 0) {
      err.retryAfterSec = 60;
    }
    delete err.detail;
    return;
  }
  if (code === "llm_timeout") {
    err.status = 504;
    err.message = LLM_MESSAGES.llm_timeout;
    delete err.detail;
    return;
  }
  if (code === "llm_bad_response") {
    err.status = 502;
    err.message = LLM_MESSAGES.llm_bad_response;
    delete err.detail;
    return;
  }
  if (code === "llm_upstream") {
    // Preserve the more specific messages set by callLlm when present.
    if (!LLM_MESSAGES_SET.has(String(err.message))) {
      const msg = String(err.message || "");
      if (
        msg.includes("credentials") ||
        msg.includes("could not be reached") ||
        msg.includes("returned an error")
      ) {
        // keep callLlm wording
      } else {
        err.message = LLM_MESSAGES.llm_upstream;
      }
    }
    err.status = err.status || 502;
    delete err.detail;
    return;
  }
  if (!err.status) {
    err.status = 502;
    err.code = err.code || "llm_upstream";
    err.message = LLM_MESSAGES.llm_upstream;
    delete err.detail;
  }
}

const LLM_MESSAGES_SET = new Set(Object.values(LLM_MESSAGES));
