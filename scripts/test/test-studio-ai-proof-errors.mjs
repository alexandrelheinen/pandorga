#!/usr/bin/env node
/**
 * AC-PRF-29..34 — describeAiProofError + retryAfterSec (no DOM, no network).
 * Spec: docs/features/studio-proof.md §5, §8
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describeAiProofError } from "../../studio-app/src/lib/ai-proof-errors.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");

{
  // AC-PRF-30
  const ui = describeAiProofError({
    code: "llm_unconfigured",
    status: 503,
    message: "AI Proof is not configured on this site.",
    retryAfterSec: null,
  });
  assert.equal(ui.kind, "unconfigured");
  assert.equal(ui.message, "AI Proof is not configured on this site.");
  assert.match(ui.hint || "", /STUDIO_LLM_API_KEY/);
  assert.equal(ui.retry, false);
}

{
  // AC-PRF-31
  for (const code of ["llm_rate_limited", "rate_limited"]) {
    const ui = describeAiProofError({
      code,
      status: 429,
      message: "busy",
      retryAfterSec: 42,
    });
    assert.equal(ui.kind, "rate_limited");
    assert.equal(ui.cooldownSec, 42);
    assert.equal(ui.retry, false);
    assert.match(ui.message, /42/);
  }
  const def = describeAiProofError({
    code: "llm_rate_limited",
    status: 429,
    message: "busy",
    retryAfterSec: null,
  });
  assert.equal(def.cooldownSec, 60);
  const low = describeAiProofError({
    code: "rate_limited",
    status: 429,
    message: "busy",
    retryAfterSec: 0,
  });
  assert.equal(low.cooldownSec, 60);
  const clamped = describeAiProofError({
    code: "rate_limited",
    status: 429,
    message: "busy",
    retryAfterSec: 9999,
  });
  assert.equal(clamped.cooldownSec, 600);
  const min = describeAiProofError({
    code: "rate_limited",
    status: 429,
    message: "busy",
    retryAfterSec: -5,
  });
  assert.equal(min.cooldownSec, 60);
}

{
  // AC-PRF-32
  const timeout = describeAiProofError({
    code: "llm_timeout",
    status: 504,
    message: "took too long",
    retryAfterSec: null,
  });
  assert.equal(timeout.kind, "timeout");
  assert.equal(timeout.retry, true);
  assert.match(timeout.hint || "", /smaller selection/i);
  assert.equal(timeout.message, "AI Proof took too long to answer.");

  const upstream = describeAiProofError({
    code: "llm_upstream",
    status: 502,
    message: "provider failed",
    retryAfterSec: null,
  });
  assert.equal(upstream.kind, "upstream");
  assert.equal(upstream.retry, true);
  assert.equal(
    upstream.message,
    "The AI Proof provider failed. Try again in a moment."
  );

  const bad = describeAiProofError({
    code: "llm_bad_response",
    status: 502,
    message: "unreadable",
    retryAfterSec: null,
  });
  assert.equal(bad.kind, "bad_response");
  assert.equal(bad.retry, true);
  assert.match(bad.message, /could not be read/i);
}

{
  // AC-PRF-33
  const lang = describeAiProofError({
    code: "language_required",
    status: 400,
    message: "language",
    retryAfterSec: null,
  });
  assert.equal(lang.kind, "validation");
  assert.equal(lang.message, "Set language in front matter before AI Proof.");

  const body = describeAiProofError({
    code: "invalid_body",
    status: 400,
    message: "bad",
    retryAfterSec: null,
  });
  assert.equal(body.kind, "validation");
  assert.equal(body.message, "AI Proof could not read this request.");

  const readable = describeAiProofError({
    code: "weird_code",
    status: 500,
    message: "Something went sideways on the server.",
    retryAfterSec: null,
  });
  assert.equal(readable.kind, "unknown");
  assert.equal(readable.message, "Something went sideways on the server.");
  assert.equal(readable.retry, true);

  const bare = describeAiProofError({
    code: "server_error",
    status: 500,
    message: "server_error",
    retryAfterSec: null,
  });
  assert.equal(bare.kind, "unknown");
  assert.equal(bare.message, "AI Proof failed.");

  const bareOnly = describeAiProofError({
    code: "server_error",
    status: 500,
    message: "",
    retryAfterSec: null,
  });
  assert.equal(bareOnly.message, "AI Proof failed.");
}

{
  // AC-PRF-34 — client attaches retryAfterSec (prefer body over header).
  const clientSrc = fs.readFileSync(
    path.join(root, "studio-app/src/api/client.js"),
    "utf8"
  );
  assert.match(clientSrc, /retryAfterSec/);
  assert.match(clientSrc, /retry_after_sec/);
  assert.match(clientSrc, /Retry-After/i);

  // Dynamic import + mocked fetch against the real api helper.
  const realFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url, init) => {
    calls.push({ url: String(url), init });
    return new Response(
      JSON.stringify({
        error: "llm_rate_limited",
        message: "busy",
        retry_after_sec: 33,
      }),
      {
        status: 429,
        headers: {
          "Content-Type": "application/json",
          "Retry-After": "99",
        },
      }
    );
  };
  try {
    // Import a fresh module graph under a query so we can stub getToken.
    const mod = await import(`../../studio-app/src/api/client.js?t=${Date.now()}`);
    mod.setTokenGetter(async () => "tok");
    await assert.rejects(
      () => mod.studioApi.rewrite({ mode: "correct", language: "en", text: "x" }),
      (err) => {
        assert.equal(err.retryAfterSec, 33);
        assert.equal(err.code, "llm_rate_limited");
        return true;
      }
    );
  } finally {
    globalThis.fetch = realFetch;
  }

  globalThis.fetch = async () =>
    new Response(JSON.stringify({ error: "rate_limited", message: "busy" }), {
      status: 429,
      headers: {
        "Content-Type": "application/json",
        "Retry-After": "17",
      },
    });
  try {
    const mod = await import(`../../studio-app/src/api/client.js?t=${Date.now() + 1}`);
    mod.setTokenGetter(async () => "tok");
    await assert.rejects(
      () => mod.studioApi.rewrite({ mode: "correct", language: "en", text: "x" }),
      (err) => err.retryAfterSec === 17
    );
  } finally {
    globalThis.fetch = realFetch;
  }
}

{
  // AC-PRF-29 — router includes retry_after_sec on rewrite 429s.
  const apiSrc = fs.readFileSync(
    path.join(root, "functions/api/studio/[[path]].js"),
    "utf8"
  );
  const rewriteIdx = apiSrc.indexOf('head === "rewrite"');
  assert.ok(rewriteIdx > 0, "rewrite route present");
  const rewriteSlice = apiSrc.slice(rewriteIdx, rewriteIdx + 2500);
  assert.match(rewriteSlice, /retry_after_sec/);
  assert.match(rewriteSlice, /Retry-After/);
  // Studio budget 429 and llm_rate_limited path both mention retry_after_sec.
  const count = (apiSrc.match(/retry_after_sec/g) || []).length;
  assert.ok(count >= 2, "both rewrite 429 paths should set retry_after_sec");
}

console.log("All Studio AI Proof error checks passed.");
