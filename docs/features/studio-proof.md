# Studio AI Proof (Correct and Refine)

Studio AI Proof is the pair of actions on a Markdown entry that help an
editor fix a draft in place. **Correct** is the careful pass for spelling,
grammar, punctuation, typos, and idiom. **Refine** is the freer pass for
clarity, flow, and prose, still in the author's voice and under the
site's writing guidelines. Either one works on the current selection, or
on the whole body when nothing is selected, and both come back as
proposed patches. The editor applies a patch only when it is safe to
apply. Saving the entry is what commits the text.

The model that writes those patches is a setting. Studio calls an
OpenAI-compatible Chat Completions API, so any host and any model that
speak that API can serve Correct and Refine. With only an API key set,
the call goes to NVIDIA's hosted API and asks for Nemotron 3 Ultra
(`nvidia/nemotron-3-ultra-550b-a55b`). Changing provider later is a
change of environment variables.

Sites that already run Studio should follow the upgrade notes in
[Upgrading](../upgrading.md).

## What Correct and Refine do

Both actions are `POST /api/studio/rewrite` from a signed-in Studio
session. The route allows five runs per 60 seconds, counted separately
for each user and client address (`CF-Connecting-IP`, or `unknown` when
that header is absent). The response is the proposed patches. Saving the
entry is a later, separate commit.

The entry needs a `language` in front matter. Until that field is set,
Correct and Refine stay disabled and the editor asks you to set the
language before AI Proof. The text sent with the request has to be
non-empty and at most 100,000 characters. The buttons are on Markdown
entries.

**Correct** judges the text in the language code from front matter. The
only patch categories it may use are `spelling`, `typo`, `grammar`,
`punctuation`, and `idiom`. The prompt tells the model to leave meaning,
order, Liquid tags, fenced code, and inline code alone, and to prefer the
smallest edit that makes the sentence correct. Its temperature is 0
unless `STUDIO_LLM_TEMPERATURE_CORRECT` overrides it. The sanitizer keeps
at most 40 patches.

**Refine** is the pass you run when you want the prose tightened. It may
use `clarity`, `flow`, and `prose` as well as the Correct categories. It
loads the published guidelines pack from object storage
(`guidelines/studio-proof/pack.json`) and embeds that pack in the system
prompt. A pack longer than 48,000 characters is cut at that length. The
prompt requires the rewrite to keep the tone of the submitted text and of
any surrounding context. On a partial selection in the source editor, the
request includes up to 2,000 characters before the selection and 2,000
after it. Refine splits the selection into blocks, asks for patches by
block index, and flattens those patches back to offsets in the text. Its
temperature is 0.35 unless `STUDIO_LLM_TEMPERATURE_REFINE` overrides it.
The sanitizer keeps at most 60 patches.

If the guidelines pack cannot be loaded, Refine fails before any model
call. The editor treats that failure like an unknown error and shows
"AI Proof failed." with **Try again**.

After either mode, the sanitizer keeps a patch only when `original` is
found in the submitted text (a unique match can recover a bad offset),
the category is allowed for that mode, and the span does not overlap a
Liquid tag, a fenced code block, or inline code. The editor then applies
the kept patches to the open draft. The draft, the selection, and the
unsaved state stay as they were when the run fails. A run that keeps
nothing reports that in the status line, including the case where every
proposed patch was dropped.

A successful response has this shape:

```json
{
  "mode": "correct",
  "guidelines_version": null,
  "model": "nvidia/nemotron-3-ultra-550b-a55b",
  "patches": [],
  "stats": { "proposed": 0, "kept": 0, "dropped": 0 }
}
```

`guidelines_version` is the pack checksum for Refine and `null` for
Correct. `model` is the configured model id.

## Any OpenAI-compatible provider

`functions/api/studio/_lib/llm.js` exports `callLlm`. It reads
configuration from the request environment (nothing is cached across
requests) and sends:

`POST {STUDIO_LLM_BASE_URL}/chat/completions`

The headers are `Authorization: Bearer <STUDIO_LLM_API_KEY>`,
`Content-Type: application/json`, and `Accept: application/json`. The key
travels only in the Authorization header.

The body is a Chat Completions request with `stream` set to `false`:

```json
{
  "model": "<STUDIO_LLM_MODEL>",
  "messages": [
    { "role": "system", "content": "<system prompt, JSON contract, and schema>" },
    { "role": "user", "content": "<the Correct or Refine user message>" }
  ],
  "temperature": 0,
  "max_tokens": 8192,
  "stream": false
}
```

In that example, temperature and `max_tokens` are the Correct defaults.
Refine uses 0.35 unless its temperature setting overrides it, and
`max_tokens` follows `STUDIO_LLM_MAX_TOKENS`. The system message is the
Correct or Refine prompt, a blank line, the contract below, and the JSON
Schema for that mode:

> Return only one JSON object that validates against this JSON Schema. No Markdown code fences, no comments, no text before or after the object.

`response_format` is omitted when `STUDIO_LLM_JSON_MODE` is `prompt` or
any unrecognized value. `json_object` sends
`{"type":"json_object"}`. `json_schema` sends a `json_schema` payload
whose name is `correct_patches` or `refine_patches` and whose schema is
the one for that mode.

When the mode attached `response_format` and the provider answers 400 or
422, the client sends the request once more without that field. That is
the only automatic retry. `STUDIO_LLM_EXTRA_BODY` is merged on both
attempts, so a `response_format` inside the extra object is still sent
the second time. A provider rate limit waits for the countdown below.

`STUDIO_LLM_EXTRA_BODY` is merged over the standard fields, and `model`
and `messages` are then put back. Other fields in the extra object stay,
including `temperature`,
`max_tokens`, `stream`, and `response_format`. On NVIDIA, a useful extra
object is `{"chat_template_kwargs":{"enable_thinking":false}}`, which
asks the model to skip a reasoning trace. That value is optional. The
default is to send no extra object.

## Settings

Set these on the Cloudflare Pages project, for Production and Preview.
`STUDIO_LLM_API_KEY` is the only required one. The same list is summarized
in [Studio](../studio.md).

| Variable | Required | Default | Meaning |
|---|---|---|---|
| `STUDIO_LLM_API_KEY` | yes | none | Bearer token. Missing, empty, or whitespace makes the endpoint answer `llm_unconfigured` and skip the upstream call. Secret. |
| `STUDIO_LLM_BASE_URL` | no | `https://integrate.api.nvidia.com/v1` | API root, without `/chat/completions`. Unset or `""` uses the default. The value is trimmed and trailing slashes are removed. A value that is only spaces trims to an empty root, so leave the variable unset or set a real URL. |
| `STUDIO_LLM_MODEL` | no | `nvidia/nemotron-3-ultra-550b-a55b` | Model id sent in the body and returned as `model`. A missing, empty, or whitespace value uses the default. |
| `STUDIO_LLM_JSON_MODE` | no | `prompt` | `prompt`, `json_object`, or `json_schema`, compared in lower case. `prompt` and any other value omit `response_format`. A missing or empty value uses `prompt`. |
| `STUDIO_LLM_EXTRA_BODY` | no | none | A JSON object merged into the request. A blank value is ignored. Invalid JSON, an array, or any non-object is a configuration error (`llm_unconfigured`). `model` and `messages` are restored after the merge. |
| `STUDIO_LLM_TIMEOUT_MS` | no | `45000` | Abort the upstream call after this many milliseconds. A non-numeric value uses 45000. A numeric value is floored and clamped to the range 1000 to 55000, so a blank value (numeric zero) becomes 1000. |
| `STUDIO_LLM_MAX_TOKENS` | no | `8192` | Sent as `max_tokens`. A missing, non-numeric, zero, or negative value uses 8192. A positive value is floored. |
| `STUDIO_LLM_TEMPERATURE_CORRECT` | no | `0` | Correct temperature. A blank or non-numeric value keeps 0. Any finite number, including 0, replaces that default. |
| `STUDIO_LLM_TEMPERATURE_REFINE` | no | `0.35` | Refine temperature. A blank or non-numeric value keeps 0.35. Any finite number replaces that default. |

For the default host, create the key on build.nvidia.com and store it as
`STUDIO_LLM_API_KEY`. Another provider needs that key plus whatever
`STUDIO_LLM_BASE_URL` and `STUDIO_LLM_MODEL` the provider documents.
Redeploy so the Functions see the new variables.

## How an answer becomes patches

The model text is `choices[0].message.content`. When `content` is a list
of parts, the client joins each part's `text`. Only `content` is read,
so `reasoning_content` and `reasoning` stay out of the patch text.

Extraction stops at the first success:

1. Parse the trimmed text as JSON. An array becomes the patch list. An object uses its `patches` array, or an empty list when `patches` is missing or is not an array.
2. If a Markdown code fence wraps the whole text, with or without a `json` tag, strip the fence and parse again with the same rules.
3. Remove closed `<think>...</think>` blocks, and any text up through a remaining `<think>` tag, then repeat the two steps above.
4. Scan for a balanced `{...}` object that parses and has a `patches` array. An object without that array is skipped and the scan continues.
5. Scan for a balanced `[...]` array and use the first one that parses as the patch list.
6. If a balanced object parses and still has no `patches` array, return an empty list.

The balanced scan respects strings and backslash escapes. Past those
steps, broken JSON stays broken, and the text is never executed. When
nothing parses, the call fails with `llm_bad_response`. A parsed object
whose `patches` is missing is a success with an empty list, which the
editor reports as no proposed changes.

A failed call logs one warning, and that line is the whole record: the
internal code, the upstream HTTP status (or `-` when there was none),
the model id, and the elapsed milliseconds. The warning and the HTTP
response both omit the API key, the `Authorization` header, the request
body, the article text, and the raw model output.

## Errors the endpoint returns

| Condition | HTTP | `error` | `message` |
|---|---|---|---|
| `STUDIO_LLM_API_KEY` missing or blank, or `STUDIO_LLM_EXTRA_BODY` invalid | 503 | `llm_unconfigured` | AI Proof is not configured on this site. |
| Upstream 401 or 403 | 502 | `llm_upstream` | AI Proof provider rejected the site's credentials. |
| Upstream 429 | 429 | `llm_rate_limited` | AI Proof provider is busy. Wait, then try again. |
| Any other upstream non-2xx | 502 | `llm_upstream` | AI Proof provider returned an error. |
| The host could not be reached | 502 | `llm_upstream` | AI Proof provider could not be reached. |
| The call was aborted at the timeout | 504 | `llm_timeout` | AI Proof provider took too long to answer. |
| The envelope is not JSON, has no choice, or no patch text could be read | 502 | `llm_bad_response` | AI Proof provider returned an unreadable answer. |
| The Studio limit of five runs per 60 seconds is already spent | 429 | `rate_limited` | AI Proof is limited to a few runs a minute. Wait, then try again. |
| The mode is not `correct` or `refine`, the text is empty, or the text is longer than 100,000 characters | 400 | `invalid_body` | `invalid_body` |
| `language` is missing | 400 | `language_required` | `language_required` |

Every 429 also sends `retry_after_sec` (an integer number of seconds) in
the JSON body and the same integer in the `Retry-After` header. For
`llm_rate_limited`, that number is the upstream `Retry-After` when it is
a positive number of seconds, and 60 when the header is missing or not a
positive number. For Studio's own `rate_limited`, it is the remainder of
the 60 second window, and at least 1 second.

## What the editor shows

The editor maps each `error` code to its own sentence, a hint, and
whether **Try again** is offered. Several of those sentences differ from
the API `message` in the table above. The banner is an alert. **Dismiss**
is always available. **Try again** repeats the same mode (Correct or
Refine).

The client prefers `retry_after_sec` from the body. If that value is
missing, it uses a `Retry-After` header that is a positive number of
seconds.

| `error` | Message in the banner | Hint | Try again |
|---|---|---|---|
| `llm_unconfigured` | AI Proof is not configured on this site. | Ask the site administrator to set STUDIO_LLM_API_KEY in the Cloudflare Pages environment. | No. Correct and Refine stay disabled until you dismiss the banner. |
| `llm_rate_limited`, `rate_limited` | AI Proof is busy. Try again in {n} s. | none | No. The buttons stay disabled until the countdown ends. |
| `llm_timeout` | AI Proof took too long to answer. | Try again with a smaller selection. | Yes. |
| `llm_upstream` | The AI Proof provider failed. Try again in a moment. | none | Yes. The three upstream sentences above all use this one banner. |
| `llm_bad_response` | The AI Proof provider returned an answer that could not be read. Try again. | none | Yes. |
| `language_required` | Set language in front matter before AI Proof. | none | No. |
| `invalid_body` | AI Proof could not read this request. | none | No. |
| Any other code, or a failure with no code | The API `message` when it is a readable sentence. A value that is only a short code (`llm_upstream`, `server_error`, and the same pattern of lowercase letters, digits, and underscores) is replaced with "AI Proof failed." | none | Yes. |

What the banner shows is that sentence, the hint when there is one, and
the buttons. Internal codes, the upstream body, JSON dumps, stack traces,
and key-like strings stay off the screen.

## Retry and the rate-limit countdown

Two retries show up in this feature, and they do different jobs.

The client retries a request by itself only in the JSON-format case
above: one more call, without the `response_format` the mode added, after
an HTTP 400 or 422. A timeout, a network failure, a credential rejection,
and a 429 wait for the next run you start.

**Try again** in the banner is the editor asking you to run the same mode
once more. It is offered for a timeout, an upstream failure, an unreadable
answer, and an unknown error. It is withheld when AI Proof is not
configured, when the request failed validation, and while a rate limit is
counting down.

For `llm_rate_limited` and `rate_limited`, the wait is `retry_after_sec`
from the response. A missing or non-positive value becomes 60 seconds.
The number is then clamped to the range 1 to 600 seconds. The banner and
the disabled buttons' titles show the remaining seconds and update once
a second ("AI Proof is busy. Try again in 12 s."). When one second is
left, the next tick clears the error. Correct and Refine are enabled
again if a Markdown file is open and `language` is set.

Dismissing the banner, starting another run, opening a file, or leaving
the entry cancels the timer. The draft stays as it was.
