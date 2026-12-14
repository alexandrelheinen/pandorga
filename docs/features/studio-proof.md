# Studio AI Proof (Correct and Refine)

## Intent

Studio AI Proof lets an authenticated editor run Correct or Refine on a
body selection (or the full body) through `POST /api/studio/rewrite`. The
feature proposes local patches; the SPA applies them only on success.

Google Gemini access has ended. This feature uses a provider-agnostic
OpenAI-compatible Chat Completions client (`POST {base_url}/chat/completions`),
configured only through environment variables. The first target is NVIDIA
NIM hosted on build.nvidia.com:

- Base URL: `https://integrate.api.nvidia.com/v1`
- Model: `nvidia/nemotron-3-ultra-550b-a55b`
- API key: generated on build.nvidia.com (an `nvapi-` key), stored as a
  Pages secret

Everything around the model call stays the same: authentication, the
Studio rate limit, request validation, prompts, block splitting and
flattening, patch sanitization, and the success response shape.

## Scope

In:

- OpenAI-compatible upstream client and environment configuration
- Request translation from the former Gemini body to chat messages
- Tolerant JSON extraction from model text
- HTTP error mapping and plain user-facing messages
- Studio SPA AI Proof error display (banner, retry, rate-limit countdown)
- Spec, tests, and the committed Studio bundle

Out:

- Changes to editorial prompt rules, patch format, sanitization rules,
  block splitting, or authentication
- Live provider calls in CI
- Screenshots, renders, or videos in the pull request
- Merging, tagging, or publishing a release from this work

## Traceability

Prefix: `AC-PRF`. Ids are append-only. Existing criteria `AC-PRF-01` through
`AC-PRF-17` describe Correct and Refine as implemented before the provider
swap. Criteria `AC-PRF-18` through `AC-PRF-37` describe the OpenAI-compatible
client and SPA error display.

## Constraints

- No live network calls to a provider in CI; tests mock `fetch`.
- Never log or return the API key, upstream bodies, or article text.
- No secrets or key literals in the repository.
- Scoped diff only: touch the files listed in this spec.
- American English in code, comments, commits, PR, and docs. Metric units.
- Do not name or link any private repository; refer to "the consuming site"
  for deployment notes.

---

## 1. Current behavior (before the provider swap)

Read from `main` at the Gemini client. Code comments and tests already
referenced this document; it was never committed. This section records that
behavior so `AC-PRF-01`–`AC-PRF-17` stay grounded.

### Upstream (Gemini)

`gemini.js` exported `callGemini(env, body)`. It read `GEMINI_API_KEY`
(missing or blank threw `gemini_unconfigured`) and `GEMINI_MODEL` (default
`gemini-2.5-flash`), and POSTed to
`https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent?key={key}`.
There was no timeout.

Non-2xx responses threw `gemini_upstream` with `status` and `detail` (first
400 characters of the upstream body). A non-JSON envelope threw
`gemini_bad_json` with code `gemini_upstream`. The model text was
`candidates[0].content.parts[*].text` joined, then `JSON.parse`; failure
threw `gemini_schema_json`. Return value: `{ patches, model, rawText }`,
with `patches: []` when the payload had no `patches` array.

### Prompts

`prompts.js` exported `buildGeminiRequest(...)`, returning
`{ systemInstruction, contents, generationConfig }` with temperature `0`
for Correct and `0.35` for Refine. Correct used `CORRECT_SCHEMA` (patches
with `start`, `end`, `original`, `replacement`, `category`, `reason`);
Refine used `REFINE_SCHEMA` (patches with `block`, `original`,
`replacement`, `category`, `reason`).

### Orchestration

`rewrite.js` (`runRewrite`) validates `mode` (`correct` or `refine`),
`language` and `text` (1 to 100,000 characters), loads the guidelines pack
and splits blocks for Refine, calls `buildGeminiRequest` and `callGemini`,
flattens Refine patches with `flattenBlockPatches`, and sanitizes with
`sanitizePatches` (max 40 patches for Correct, 60 for Refine). On error it
mapped `gemini_unconfigured` to HTTP 503 with code `gemini_upstream`; any
other error without a status got HTTP 502 and code `gemini_upstream`.

The router (`[[path]].js`) requires an authenticated session, applies the
dedicated rewrite limit (5 per 60 seconds per user and client IP), and
returns `{ error: code, message }` on failure. Its own 429 is
`rate_limited` with a `Retry-After` header.

### Studio SPA (before §8)

The SPA did not branch on the upstream error code. `api()` threw an
`Error` whose `message` was `data.message`, falling back to `data.error`,
and stored the code in `err.code` and the body in `err.data`; it did not
expose response headers. In `startRewrite`, the catch block called
`captureError(err)` and set `state.error` to "AI Proof failed." followed
by that message. Users often saw internal strings. The error banner used
`.studio-error-banner` with `role="alert"` and a Dismiss button. Correct
and Refine were disabled when `canAiProof()` was false or
`state.aiProofBusy` was true. UI strings are hardcoded English.

### Existing acceptance criteria (AC-PRF-01–17)

- `AC-PRF-01` Studio exposes Correct and Refine through
  `POST /api/studio/rewrite` and the SPA client `rewrite` helper. When the
  body selection is empty, the run uses the full body.
- `AC-PRF-02` The rewrite route is rate-limited separately from other
  mutating Studio routes (5 runs per 60 seconds per user and client IP).
- `AC-PRF-04` Rewrite does not write to GitHub; it only returns proposed
  patches.
- `AC-PRF-05` The sanitizer keeps only patches whose `original` matches the
  submitted text (with unique-locate recovery for wrong offsets).
- `AC-PRF-06` The sanitizer drops patches that overlap Liquid tags, fenced
  code, or inline code.
- `AC-PRF-07` Correct allows only spelling, typo, grammar, punctuation, and
  idiom categories; Refine also allows clarity, flow, and prose.
- `AC-PRF-08` Refine loads the published guidelines pack from object
  storage (`guidelines/studio-proof/pack.json`).
- `AC-PRF-11` Correct uses the mechanical-corrector system prompt and the
  Correct JSON schema (offset-based patches).
- `AC-PRF-12` The API surface, prompts, sanitizer, guidelines loader, and
  SPA rewrite client exist as static contract checks.
- `AC-PRF-15` Refine embeds the guidelines pack in the system prompt and
  uses block-indexed patches in the schema.
- `AC-PRF-16` When the selection is empty, Correct and Refine fall back to
  the full body.
- `AC-PRF-17` The Refine system prompt requires tone consistency with the
  submitted text and context.

---

## 2. Environment configuration

| Variable | Required | Default | Meaning |
|---|---|---|---|
| `STUDIO_LLM_API_KEY` | yes | none | Bearer token sent as `Authorization: Bearer <key>`. Missing or blank means unconfigured. Secret. |
| `STUDIO_LLM_BASE_URL` | no | `https://integrate.api.nvidia.com/v1` | API root, without `/chat/completions`. A trailing slash is stripped. |
| `STUDIO_LLM_MODEL` | no | `nvidia/nemotron-3-ultra-550b-a55b` | Model id sent in the request body and returned in the response `model` field. |
| `STUDIO_LLM_JSON_MODE` | no | `prompt` | `prompt`, `json_object` or `json_schema`. Controls whether and which `response_format` is sent. |
| `STUDIO_LLM_EXTRA_BODY` | no | none | JSON object merged into the request body for provider-specific fields, for example `{"chat_template_kwargs":{"enable_thinking":false}}` on NVIDIA. Invalid JSON is treated as a configuration error (`llm_unconfigured`). It must not override `model` or `messages`. |
| `STUDIO_LLM_TIMEOUT_MS` | no | `45000` | Upstream timeout. Clamped to the range 1000 to 55000. |
| `STUDIO_LLM_MAX_TOKENS` | no | `8192` | Sent as `max_tokens`. |
| `STUDIO_LLM_TEMPERATURE_CORRECT` | no | `0` | Overrides the Correct temperature. |
| `STUDIO_LLM_TEMPERATURE_REFINE` | no | `0.35` | Overrides the Refine temperature. |

The defaults reproduce the current temperatures. Configuration is read per
request from `env`; nothing is cached across requests except what already
exists.

### GEMINI_* migration

Remove `GEMINI_API_KEY` and `GEMINI_MODEL`. They are not read, and there is
no compatibility fallback. After the change is deployed, the consuming site
deletes `GEMINI_API_KEY` and `GEMINI_MODEL` from its Pages environment, and
sets the `STUDIO_LLM_*` variables. If only `GEMINI_*` is set, the endpoint
answers 503 `llm_unconfigured`.

---

## 3. Request translation

Replace `buildGeminiRequest` in `prompts.js` with `buildProofRequest`, which
returns a provider-neutral object:

```js
{
  mode,                 // "correct" or "refine"
  system,               // CORRECT_SYSTEM or refineSystem(truncateGuidelines(...)), unchanged text
  user,                 // the same joined user message as today
  temperature,          // 0 for correct, 0.35 for refine, before env overrides
  schema,               // CORRECT_SCHEMA or REFINE_SCHEMA
  schemaName,           // "correct_patches" or "refine_patches"
}
```

The system prompts, the user message layout (`mode:`, `language:`, `path:`,
`context.before`, `blocks:` with `[n]`, `text:`, `context.after`), guideline
truncation and both schemas stay byte-for-byte the same.

The client `functions/api/studio/_lib/llm.js` exports `callLlm(env, request)`
and builds:

```json
{
  "model": "<STUDIO_LLM_MODEL>",
  "messages": [
    { "role": "system", "content": "<system>\n\n<JSON contract>" },
    { "role": "user", "content": "<user>" }
  ],
  "temperature": 0,
  "max_tokens": 8192,
  "stream": false
}
```

- The "JSON contract" appended to the system message is the schema
  serialized with `JSON.stringify(schema)`, preceded by: "Return only one
  JSON object that validates against this JSON Schema. No Markdown code
  fences, no comments, no text before or after the object."
- `response_format` is added only when configured: `json_object` or
  `json_schema`. The default `prompt` sends no `response_format`.
- If the provider rejects a request that carries `response_format` with
  HTTP 400 or 422, the client retries once without `response_format`. No
  other automatic retry is made.
- `STUDIO_LLM_EXTRA_BODY` is merged after these fields, and cannot replace
  `model` or `messages`.
- Headers: `Authorization: Bearer <key>`, `Content-Type: application/json`,
  `Accept: application/json`. The key never goes in the URL.

---

## 4. Response parsing and tolerant extraction

The model text is `choices[0].message.content`. If `content` is an array of
parts, join the `text` of each part. `reasoning_content` and `reasoning` are
ignored.

Extraction, in order, stops at the first success:

1. Parse the trimmed text as JSON.
2. Strip a surrounding Markdown fence (```json ... ``` or ``` ... ```) and
   parse again.
3. Remove `<think>...</think>` blocks (including an unterminated `<think>`
   at the start) and repeat steps 1 and 2.
4. Scan for the first balanced top-level `{...}` object, respecting string
   literals and escapes, and parse it. If that object has no `patches`
   array, continue scanning later objects.
5. As a last resort, if the parsed value is an array, treat it as
   `{ "patches": <array> }`.

A parsed object whose `patches` is missing or not an array yields
`patches: []`. If no candidate parses, or the choice finished with
`finish_reason: "length"` and no valid object was found, throw
`llm_bad_response`. The extractor never repairs invalid JSON beyond the
steps above, and never executes content.

Return value: `{ patches, model, rawText }`. `model` is the configured
model id.

---

## 5. Errors and HTTP mapping

| Condition | Internal code | HTTP status | Response `error` | Response `message` |
|---|---|---|---|---|
| `STUDIO_LLM_API_KEY` missing, or `STUDIO_LLM_EXTRA_BODY` invalid | `llm_unconfigured` | 503 | `llm_unconfigured` | "AI Proof is not configured on this site." |
| Upstream 401 or 403 (bad or revoked key) | `llm_upstream` | 502 | `llm_upstream` | "AI Proof provider rejected the site's credentials." |
| Upstream 429 | `llm_rate_limited` | 429 | `llm_rate_limited` | "AI Proof provider is busy. Wait, then try again." Plus `Retry-After` when the upstream sent one. |
| Upstream other non-2xx | `llm_upstream` | 502 | `llm_upstream` | "AI Proof provider returned an error." |
| Network failure | `llm_upstream` | 502 | `llm_upstream` | "AI Proof provider could not be reached." |
| Timeout (abort) | `llm_timeout` | 504 | `llm_timeout` | "AI Proof provider took too long to answer." |
| Envelope not JSON, no choices, or extraction failed | `llm_bad_response` | 502 | `llm_bad_response` | "AI Proof provider returned an unreadable answer." |

An unconfigured key keeps the code `llm_unconfigured`. Upstream 429 gets
its own 429 instead of 502. The SPA maps each `error` code as in §8.
Existing validation errors (`invalid_body`, `language_required`) and the
Studio's own `rate_limited` 429 keep their codes and HTTP statuses. The
response never includes the upstream body, the key, request headers or the
article text.

Every 429 from `rewrite` (`rate_limited` and `llm_rate_limited`) also
carries `retry_after_sec` (integer seconds) in its JSON body, in addition
to the `Retry-After` header. When the upstream 429 has no `Retry-After`,
`llm_rate_limited` uses 60.

---

## 6. Timeouts, limits and logging

- The upstream call uses `AbortController` with `STUDIO_LLM_TIMEOUT_MS`
  (default 45 seconds, clamped to 1000–55000).
- The Studio already caps rewrites at 5 per minute per user and IP. The
  client does not retry on 429.
- Logs: at most one `console.warn` per failed call with the internal code,
  the upstream HTTP status, the model id and the elapsed time in
  milliseconds. Never log the API key, the `Authorization` header, the
  request body, the article text, or the raw model output.

---

## 7. Files

| File | Change |
|---|---|
| `docs/features/studio-proof.md` | This specification. |
| `docs/studio.md` | Document the `STUDIO_LLM_*` variables and the removal of `GEMINI_*`. |
| `docs/deploy/cloudflare.md` | Mention `STUDIO_LLM_API_KEY` among Pages secrets. |
| `functions/api/studio/_lib/llm.js` | New OpenAI-compatible client. |
| `functions/api/studio/_lib/gemini.js` | Delete. |
| `functions/api/studio/_lib/prompts.js` | `buildProofRequest`; prompt text and schemas unchanged. |
| `functions/api/studio/_lib/rewrite.js` | `buildProofRequest` and `callLlm`; error mapping in §5. |
| `functions/api/studio/[[path]].js` | `Retry-After` and `retry_after_sec` for rewrite 429s; plain messages. |
| `functions/api/studio/_lib/blocks.js` | Comment wording only. |
| `scripts/test/test-studio-rewrite-api-contract.rb` | Check `llm.js`; no `GEMINI_` / `nvapi-` literals. |
| `scripts/test/test-studio-rewrite-sanitize.mjs` | `buildProofRequest` fields. |
| `scripts/test/test-studio-rewrite-llm-client.mjs` | Client tests with mocked `fetch`. |
| `studio-app/src/api/client.js` | Attach `retryAfterSec`. |
| `studio-app/src/lib/ai-proof-errors.js` | `describeAiProofError`. |
| `studio-app/src/main.js` | AI Proof error banner, retry, countdown. |
| `studio-app/src/styles/studio.css` | Hint or countdown only if needed. |
| `studio/`, `studio/assets/` | Rebuilt committed Studio bundle. |
| `scripts/test/test-studio-ai-proof-errors.mjs` | SPA error mapping unit tests. |
| `scripts/validate.sh` | Run the new and updated `.mjs` tests. |

Unchanged: `auth.js`, `rate-limit.js`, `sanitize.js`, block logic in
`blocks.js`, `guidelines.js`.

---

## 8. Studio SPA error display

The SPA branches on the `error` code of a failed `rewrite` response instead
of only printing `message`.

**Plumbing.**

- `studio-app/src/api/client.js`: on a non-2xx response, also attach
  `err.retryAfterSec`, taken from the body's `retry_after_sec` when it is a
  positive number, otherwise from the `Retry-After` header when it is a
  positive integer number of seconds, otherwise `null`.
- New `studio-app/src/lib/ai-proof-errors.js`: pure function
  `describeAiProofError({ code, status, message, retryAfterSec })` that
  returns `{ kind, message, hint, retry, cooldownSec }`. `kind` is one of
  `unconfigured`, `rate_limited`, `timeout`, `upstream`, `bad_response`,
  `validation`, `unknown`.
- `studio-app/src/main.js`: the `catch` block of `startRewrite` calls
  `describeAiProofError` and stores the result in `state.aiProofError`. It
  does not fill `state.errorDetail` for AI Proof errors. Banner actions
  follow the table below.
- `studio-app/src/styles/studio.css`: only if the banner needs a small
  addition for the hint line or the countdown.

**Code-to-UI-state mapping.**

| `error` code | `kind` | Message shown | Hint or action | Buttons |
|---|---|---|---|---|
| `llm_unconfigured` | `unconfigured` | "AI Proof is not configured on this site." | "Ask the site administrator to set STUDIO_LLM_API_KEY in the Cloudflare Pages environment." | No retry button. Correct and Refine stay disabled while this error is shown. Dismiss clears it. |
| `llm_rate_limited`, `rate_limited` | `rate_limited` | "AI Proof is busy. Try again in {n} s." with a countdown | none | Correct and Refine are disabled until the wait elapses, then re-enabled automatically. No retry button. |
| `llm_timeout` | `timeout` | "AI Proof took too long to answer." | "Try again with a smaller selection." | Retry allowed: a "Try again" button repeats the same mode. |
| `llm_upstream` | `upstream` | "The AI Proof provider failed. Try again in a moment." | none | Retry allowed, same as timeout. |
| `llm_bad_response` | `bad_response` | "The AI Proof provider returned an answer that could not be read. Try again." | none | Retry allowed, same as timeout. |
| `invalid_body`, `language_required` | `validation` | "Set language in front matter before AI Proof." for `language_required`; "AI Proof could not read this request." for `invalid_body` | none | Unchanged behavior otherwise. |
| any other code, or a network failure with no code | `unknown` | `message` if it is a non-empty string that does not look like an internal code, otherwise `error`, otherwise "AI Proof failed." | none | Retry allowed. |

**Rate-limit countdown.** The wait is `retryAfterSec` from the response. If
it is missing or invalid, use 60 seconds. Clamp it to 1 to 600 seconds. The
banner and the disabled buttons' `title` show the remaining seconds,
updated once per second. When it reaches zero, the error clears and the
buttons return to their normal state from `canAiProof()`. Starting a new
run, opening another file or dismissing the error cancels the timer.

**Safety rules.**

- An error never changes the editor text, the selection or the dirty state.
- The SPA never displays raw internal strings such as `llm_upstream`,
  `gemini_http_503` or `HTTP 502` as the message, never displays the
  upstream body, stack traces or JSON dumps, and never displays anything
  that looks like a key.
- For `unknown`, a `message` or `error` value that matches `^[a-z0-9_]+$`
  (a bare code) is treated as internal and replaced by "AI Proof failed.".
- All strings are English, matching the rest of the Studio UI.

---

## 9. Acceptance criteria (provider swap)

- `AC-PRF-18` `POST /api/studio/rewrite` calls an OpenAI-compatible `POST {STUDIO_LLM_BASE_URL}/chat/completions` with `Authorization: Bearer <STUDIO_LLM_API_KEY>`. With only the key set, the base URL is `https://integrate.api.nvidia.com/v1` and the model is `nvidia/nemotron-3-ultra-550b-a55b`. No source file under `functions/` references `GEMINI_`, `generativelanguage.googleapis.com` or `callGemini`.
- `AC-PRF-19` The chat request carries one system message (the unchanged Correct or Refine system prompt plus the serialized schema and the JSON-only instruction) and one user message identical to the user text `buildGeminiRequest` produced. Temperature is 0 for Correct and 0.35 for Refine unless overridden by `STUDIO_LLM_TEMPERATURE_CORRECT` or `STUDIO_LLM_TEMPERATURE_REFINE`. `max_tokens` comes from `STUDIO_LLM_MAX_TOKENS` (default 8192).
- `AC-PRF-20` `response_format` is absent by default. It is sent as `json_object` or `json_schema` only when `STUDIO_LLM_JSON_MODE` says so. A 400 or 422 to a request that carried `response_format` is retried once without it.
- `AC-PRF-21` `STUDIO_LLM_EXTRA_BODY`, when valid JSON, is merged into the request body without replacing `model` or `messages`. When invalid, the endpoint answers 503 `llm_unconfigured`.
- `AC-PRF-22` Patches are extracted from plain JSON, fenced JSON, JSON preceded by `<think>` reasoning, JSON surrounded by prose, and a bare array. `reasoning_content` is ignored. A missing or non-array `patches` yields an empty list. Unparseable output, or truncated output (`finish_reason: "length"`) without a valid object, yields 502 `llm_bad_response`.
- `AC-PRF-23` A missing or blank `STUDIO_LLM_API_KEY` yields 503 with `error: "llm_unconfigured"`, and no upstream call is made. `GEMINI_API_KEY` alone does not configure the client.
- `AC-PRF-24` Upstream 401 or 403 and other non-2xx responses yield 502 `llm_upstream`; a network failure yields 502 `llm_upstream`; upstream 429 yields 429 `llm_rate_limited` and forwards `Retry-After` when present; a timeout yields 504 `llm_timeout`. Each error response has the plain `message` from section 5 and never contains the upstream body, the key or the article text.
- `AC-PRF-25` The upstream call is aborted after `STUDIO_LLM_TIMEOUT_MS` (default 45000, clamped to 1000 to 55000).
- `AC-PRF-26` Failure logs contain only the internal code, upstream status, model id and elapsed time.
- `AC-PRF-27` A successful response keeps the shape `{ mode, guidelines_version, model, patches, stats }`. `model` is the configured model id. Patch format, Refine block flattening, sanitization, authentication, request validation and the Studio's own 5-per-minute rewrite limit are unchanged. The Studio SPA changes only its AI Proof error handling, as specified in section 8.
- `AC-PRF-28` `scripts/validate.sh` runs the new client test and `test-studio-rewrite-sanitize.mjs`. No test makes a live network call.
- `AC-PRF-29` Every 429 from `POST /api/studio/rewrite` (`rate_limited` and `llm_rate_limited`) includes `retry_after_sec` as an integer number of seconds in the JSON body and a matching `Retry-After` header. `llm_rate_limited` without an upstream `Retry-After` uses 60.
- `AC-PRF-30` `describeAiProofError` maps `llm_unconfigured` to `kind: "unconfigured"` with the message "AI Proof is not configured on this site.", the administrator hint naming `STUDIO_LLM_API_KEY`, and `retry: false`.
- `AC-PRF-31` `describeAiProofError` maps `llm_rate_limited` and `rate_limited` to `kind: "rate_limited"` with `cooldownSec` from `retryAfterSec`, default 60, clamped to 1 to 600, and `retry: false`.
- `AC-PRF-32` `describeAiProofError` maps `llm_timeout` to `kind: "timeout"` with the hint to try a smaller selection and `retry: true`; `llm_upstream` to `kind: "upstream"` with `retry: true`; `llm_bad_response` to `kind: "bad_response"` with `retry: true`.
- `AC-PRF-33` `describeAiProofError` keeps `invalid_body` and `language_required` as `kind: "validation"`. An unknown code returns `message` when it is a readable sentence, else `error`, else "AI Proof failed.". A bare code such as `server_error` is never returned as the message.
- `AC-PRF-34` The API client attaches `retryAfterSec` to thrown errors, preferring the body's `retry_after_sec` and falling back to the `Retry-After` header.
- `AC-PRF-35` In the Studio, a failed AI Proof run shows the mapped message in the error banner and leaves the body text, the selection and the dirty state unchanged. No AI Proof error shows an internal code, the upstream body, a JSON dump, a stack trace or a key.
- `AC-PRF-36` After `llm_rate_limited` or `rate_limited`, Correct and Refine are disabled and the remaining seconds are shown until the wait elapses, then both are re-enabled. After `llm_unconfigured`, no retry button is shown and Correct and Refine stay disabled until the error is dismissed. After `llm_timeout`, `llm_upstream` or `llm_bad_response`, a "Try again" action repeats the same mode.
- `AC-PRF-37` The committed Studio bundle under `studio/` is rebuilt from the changed `studio-app/` sources, and `scripts/validate.sh` runs `test-studio-ai-proof-errors.mjs`.

---

## 10. Configuration on the consuming site

In the Cloudflare Pages project of the consuming site, for Production and
Preview:

- Add `STUDIO_LLM_API_KEY` as an encrypted secret, with the key created on
  build.nvidia.com.
- Optionally add `STUDIO_LLM_BASE_URL`, `STUDIO_LLM_MODEL`,
  `STUDIO_LLM_JSON_MODE`, `STUDIO_LLM_EXTRA_BODY`, `STUDIO_LLM_TIMEOUT_MS`
  and `STUDIO_LLM_MAX_TOKENS`. The defaults target NVIDIA NIM and Nemotron
  3 Ultra.
- Recommended on NVIDIA, to avoid reasoning text and latency:
  `STUDIO_LLM_EXTRA_BODY` =
  `{"chat_template_kwargs":{"enable_thinking":false}}`.
- Delete `GEMINI_API_KEY` and `GEMINI_MODEL`.
- Redeploy so the Functions pick up the new variables.

Switching later to another OpenAI-compatible provider needs only environment
changes.
