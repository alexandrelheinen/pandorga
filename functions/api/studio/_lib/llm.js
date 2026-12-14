/**
 * OpenAI-compatible Chat Completions client for Studio Correct / Refine.
 * Spec: docs/features/studio-proof.md §3–§6 (AC-PRF-18..26).
 */

const DEFAULT_BASE_URL = "https://integrate.api.nvidia.com/v1";
const DEFAULT_MODEL = "nvidia/nemotron-3-ultra-550b-a55b";
const DEFAULT_TIMEOUT_MS = 45_000;
const MIN_TIMEOUT_MS = 1_000;
const MAX_TIMEOUT_MS = 55_000;
const DEFAULT_MAX_TOKENS = 8192;
const JSON_CONTRACT =
  "Return only one JSON object that validates against this JSON Schema. No Markdown code fences, no comments, no text before or after the object.";

/**
 * @param {object} env
 * @param {{
 *   mode: string,
 *   system: string,
 *   user: string,
 *   temperature: number,
 *   schema: object,
 *   schemaName: string,
 * }} request
 * @returns {Promise<{ patches: unknown[], model: string, rawText: string }>}
 */
export async function callLlm(env, request) {
  const started = Date.now();
  const key = String(env.STUDIO_LLM_API_KEY || "").trim();
  const model = String(env.STUDIO_LLM_MODEL || DEFAULT_MODEL).trim() || DEFAULT_MODEL;
  let upstreamStatus = null;

  const fail = (code, status, message) => {
    const err = new Error(message);
    err.code = code;
    err.status = status;
    logFailure(code, upstreamStatus, model, Date.now() - started);
    throw err;
  };

  if (!key) {
    fail(
      "llm_unconfigured",
      503,
      "AI Proof is not configured on this site."
    );
  }

  let extraBody = null;
  const extraRaw = env.STUDIO_LLM_EXTRA_BODY;
  if (extraRaw != null && String(extraRaw).trim() !== "") {
    try {
      const parsed = JSON.parse(String(extraRaw));
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        fail(
          "llm_unconfigured",
          503,
          "AI Proof is not configured on this site."
        );
      }
      extraBody = parsed;
    } catch {
      fail(
        "llm_unconfigured",
        503,
        "AI Proof is not configured on this site."
      );
    }
  }

  const baseUrl = String(env.STUDIO_LLM_BASE_URL || DEFAULT_BASE_URL)
    .trim()
    .replace(/\/+$/, "");
  const url = `${baseUrl}/chat/completions`;
  const timeoutMs = clampTimeout(env.STUDIO_LLM_TIMEOUT_MS);
  const maxTokens = parsePositiveInt(env.STUDIO_LLM_MAX_TOKENS, DEFAULT_MAX_TOKENS);
  const temperature = resolveTemperature(env, request);
  const jsonMode = String(env.STUDIO_LLM_JSON_MODE || "prompt").trim().toLowerCase();

  const systemContent = `${request.system}\n\n${JSON_CONTRACT}\n${JSON.stringify(request.schema)}`;
  const basePayload = {
    model,
    messages: [
      { role: "system", content: systemContent },
      { role: "user", content: request.user },
    ],
    temperature,
    max_tokens: maxTokens,
    stream: false,
  };

  const withFormat = attachResponseFormat(basePayload, jsonMode, request);
  let payload = mergeExtraBody(withFormat, extraBody);

  const headers = {
    Authorization: `Bearer ${key}`,
    "Content-Type": "application/json",
    Accept: "application/json",
  };

  let res;
  try {
    res = await fetchWithTimeout(url, payload, headers, timeoutMs);
  } catch (err) {
    if (isAbortError(err)) {
      fail(
        "llm_timeout",
        504,
        "AI Proof provider took too long to answer."
      );
    }
    fail(
      "llm_upstream",
      502,
      "AI Proof provider could not be reached."
    );
  }

  upstreamStatus = res.status;

  if (
    !res.ok &&
    (res.status === 400 || res.status === 422) &&
    payload.response_format
  ) {
    payload = mergeExtraBody(basePayload, extraBody);
    try {
      res = await fetchWithTimeout(url, payload, headers, timeoutMs);
    } catch (err) {
      if (isAbortError(err)) {
        fail(
          "llm_timeout",
          504,
          "AI Proof provider took too long to answer."
        );
      }
      fail(
        "llm_upstream",
        502,
        "AI Proof provider could not be reached."
      );
    }
    upstreamStatus = res.status;
  }

  if (!res.ok) {
    if (res.status === 401 || res.status === 403) {
      fail(
        "llm_upstream",
        502,
        "AI Proof provider rejected the site's credentials."
      );
    }
    if (res.status === 429) {
      const retryAfterSec = parseRetryAfter(res.headers.get("Retry-After")) ?? 60;
      const err = new Error(
        "AI Proof provider is busy. Wait, then try again."
      );
      err.code = "llm_rate_limited";
      err.status = 429;
      err.retryAfterSec = retryAfterSec;
      logFailure(err.code, upstreamStatus, model, Date.now() - started);
      throw err;
    }
    fail(
      "llm_upstream",
      502,
      "AI Proof provider returned an error."
    );
  }

  let envelope;
  const raw = await res.text();
  try {
    envelope = JSON.parse(raw);
  } catch {
    fail(
      "llm_bad_response",
      502,
      "AI Proof provider returned an unreadable answer."
    );
  }

  const choice = envelope?.choices?.[0];
  if (!choice) {
    fail(
      "llm_bad_response",
      502,
      "AI Proof provider returned an unreadable answer."
    );
  }

  const rawText = messageContentToText(choice.message);
  const extracted = extractPatches(rawText);
  if (!extracted.ok) {
    fail(
      "llm_bad_response",
      502,
      "AI Proof provider returned an unreadable answer."
    );
  }

  return {
    patches: extracted.patches,
    model,
    rawText,
  };
}

function clampTimeout(raw) {
  const n = Number(raw);
  if (!Number.isFinite(n)) return DEFAULT_TIMEOUT_MS;
  return Math.min(MAX_TIMEOUT_MS, Math.max(MIN_TIMEOUT_MS, Math.floor(n)));
}

function parsePositiveInt(raw, fallback) {
  const n = Number(raw);
  if (!Number.isFinite(n) || n <= 0) return fallback;
  return Math.floor(n);
}

function resolveTemperature(env, request) {
  const key =
    request.mode === "refine"
      ? "STUDIO_LLM_TEMPERATURE_REFINE"
      : "STUDIO_LLM_TEMPERATURE_CORRECT";
  if (env[key] == null || String(env[key]).trim() === "") {
    return request.temperature;
  }
  const n = Number(env[key]);
  if (!Number.isFinite(n)) return request.temperature;
  return n;
}

function attachResponseFormat(payload, jsonMode, request) {
  if (jsonMode === "json_object") {
    return { ...payload, response_format: { type: "json_object" } };
  }
  if (jsonMode === "json_schema") {
    return {
      ...payload,
      response_format: {
        type: "json_schema",
        json_schema: {
          name: request.schemaName,
          schema: request.schema,
        },
      },
    };
  }
  return { ...payload };
}

function mergeExtraBody(payload, extraBody) {
  if (!extraBody) return { ...payload };
  const merged = { ...payload, ...extraBody };
  merged.model = payload.model;
  merged.messages = payload.messages;
  return merged;
}

async function fetchWithTimeout(url, payload, headers, timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      method: "POST",
      headers,
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }
}

function isAbortError(err) {
  return (
    err?.name === "AbortError" ||
    /aborted|abort/i.test(String(err?.message || ""))
  );
}

function parseRetryAfter(value) {
  if (value == null || value === "") return null;
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return null;
  return Math.floor(n);
}

function messageContentToText(message) {
  const content = message?.content;
  if (typeof content === "string") return content;
  if (Array.isArray(content)) {
    return content.map((part) => String(part?.text || "")).join("");
  }
  return "";
}

/**
 * Tolerant extraction — docs/features/studio-proof.md §4.
 * @param {string} rawText
 * @returns {{ ok: true, patches: unknown[] } | { ok: false }}
 */
export function extractPatches(rawText) {
  const text = String(rawText || "");
  const tryParse = (candidate) => {
    try {
      return { ok: true, value: JSON.parse(candidate) };
    } catch {
      return { ok: false };
    }
  };

  const asPatches = (value) => {
    if (Array.isArray(value)) {
      return { ok: true, patches: value };
    }
    if (value && typeof value === "object") {
      return {
        ok: true,
        patches: Array.isArray(value.patches) ? value.patches : [],
      };
    }
    return null;
  };

  const attempt = (candidate) => {
    const trimmed = String(candidate || "").trim();
    if (!trimmed) return null;
    let parsed = tryParse(trimmed);
    if (parsed.ok) {
      const result = asPatches(parsed.value);
      if (result) return result;
    }
    const unfenced = stripFence(trimmed);
    if (unfenced !== trimmed) {
      parsed = tryParse(unfenced);
      if (parsed.ok) {
        const result = asPatches(parsed.value);
        if (result) return result;
      }
    }
    return null;
  };

  let hit = attempt(text);
  if (hit) return hit;

  const withoutThink = stripThink(text);
  if (withoutThink !== text) {
    hit = attempt(withoutThink);
    if (hit) return hit;
  }

  const scanSource = withoutThink !== text ? withoutThink : text;
  for (const obj of scanBalancedObjects(scanSource)) {
    const parsed = tryParse(obj);
    if (!parsed.ok) continue;
    if (parsed.value && typeof parsed.value === "object" && !Array.isArray(parsed.value)) {
      if (Array.isArray(parsed.value.patches)) {
        return { ok: true, patches: parsed.value.patches };
      }
      // Object without patches array: keep scanning for a later object that has one.
      continue;
    }
  }

  // Last resort: bare array already tried in attempt(); also scan for `[...]`.
  for (const arr of scanBalancedArrays(scanSource)) {
    const parsed = tryParse(arr);
    if (parsed.ok && Array.isArray(parsed.value)) {
      return { ok: true, patches: parsed.value };
    }
  }

  // Object without patches yields empty list when it is the only parseable object.
  for (const obj of scanBalancedObjects(scanSource)) {
    const parsed = tryParse(obj);
    if (parsed.ok && parsed.value && typeof parsed.value === "object" && !Array.isArray(parsed.value)) {
      return {
        ok: true,
        patches: Array.isArray(parsed.value.patches) ? parsed.value.patches : [],
      };
    }
  }

  return { ok: false };
}

function stripFence(text) {
  const m = text.match(/^```(?:json)?\s*\r?\n?([\s\S]*?)\r?\n?```$/i);
  return m ? m[1].trim() : text;
}

function stripThink(text) {
  let out = text.replace(/<think>[\s\S]*?<\/think>/gi, "");
  out = out.replace(/^[\s\S]*?<think>/i, "");
  return out;
}

function scanBalancedObjects(text) {
  return scanBalanced(text, "{", "}");
}

function scanBalancedArrays(text) {
  return scanBalanced(text, "[", "]");
}

function scanBalanced(text, open, close) {
  const out = [];
  for (let i = 0; i < text.length; i += 1) {
    if (text[i] !== open) continue;
    let depth = 0;
    let inString = false;
    let escape = false;
    for (let j = i; j < text.length; j += 1) {
      const ch = text[j];
      if (inString) {
        if (escape) {
          escape = false;
        } else if (ch === "\\") {
          escape = true;
        } else if (ch === '"') {
          inString = false;
        }
        continue;
      }
      if (ch === '"') {
        inString = true;
        continue;
      }
      if (ch === open) depth += 1;
      else if (ch === close) {
        depth -= 1;
        if (depth === 0) {
          out.push(text.slice(i, j + 1));
          break;
        }
      }
    }
  }
  return out;
}

function logFailure(code, upstreamStatus, model, elapsedMs) {
  console.warn(
    `studio_llm ${code} status=${upstreamStatus == null ? "-" : upstreamStatus} model=${model} ${elapsedMs}ms`
  );
}
