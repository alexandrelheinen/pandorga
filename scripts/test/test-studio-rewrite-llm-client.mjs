#!/usr/bin/env node
/**
 * AC-PRF-18..28 — OpenAI-compatible Studio LLM client (mocked fetch).
 * Spec: docs/features/studio-proof.md §3–§6
 */
import assert from "node:assert/strict";
import { buildProofRequest } from "../../functions/api/studio/_lib/prompts.js";
import { callLlm } from "../../functions/api/studio/_lib/llm.js";

const DEFAULT_BASE = "https://integrate.api.nvidia.com/v1";
const DEFAULT_MODEL = "nvidia/nemotron-3-ultra-550b-a55b";

/** @type {Array<{ url: string, init: RequestInit }>} */
const fetchLog = [];
/** @type {((url: string, init?: RequestInit) => Promise<Response>) | null} */
let fetchImpl = null;

const realFetch = globalThis.fetch;

function installFetch(impl) {
  fetchLog.length = 0;
  fetchImpl = impl;
  globalThis.fetch = async (url, init) => {
    fetchLog.push({ url: String(url), init: init || {} });
    return fetchImpl(String(url), init);
  };
}

function restoreFetch() {
  globalThis.fetch = realFetch;
  fetchImpl = null;
  fetchLog.length = 0;
}

function jsonResponse(body, status = 200, headers = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", ...headers },
  });
}

function chatOk(content, extra = {}) {
  return jsonResponse({
    choices: [
      {
        finish_reason: extra.finish_reason || "stop",
        message: {
          content,
          reasoning_content: extra.reasoning_content,
          reasoning: extra.reasoning,
        },
      },
    ],
  });
}

function baseEnv(overrides = {}) {
  return {
    STUDIO_LLM_API_KEY: "test-key-not-a-secret",
    ...overrides,
  };
}

function correctRequest() {
  return buildProofRequest({
    mode: "correct",
    language: "en",
    path: "content/collections/articles/x.md",
    text: "teh",
  });
}

function refineRequest() {
  return buildProofRequest({
    mode: "refine",
    language: "pt-BR",
    path: "content/collections/posts/x.md",
    text: "Short prose.\n\nAnother beat.",
    guidelinesBody: "You are not a co-author.\n",
    blocks: [
      { index: 0, text: "Short prose." },
      { index: 1, text: "Another beat." },
    ],
  });
}

function lastBody() {
  assert.ok(fetchLog.length >= 1, "expected at least one fetch");
  return JSON.parse(String(fetchLog[fetchLog.length - 1].init.body || "{}"));
}

function lastHeaders() {
  const h = fetchLog[fetchLog.length - 1].init.headers || {};
  if (h instanceof Headers) {
    return Object.fromEntries(h.entries());
  }
  return h;
}

let failed = 0;
function check(name, fn) {
  try {
    const result = fn();
    if (result && typeof result.then === "function") {
      return result
        .then(() => {
          console.log(`ok - ${name}`);
        })
        .catch((err) => {
          failed += 1;
          console.error(`FAIL - ${name}: ${err.message || err}`);
        });
    }
    console.log(`ok - ${name}`);
    return Promise.resolve();
  } catch (err) {
    failed += 1;
    console.error(`FAIL - ${name}: ${err.message || err}`);
    return Promise.resolve();
  }
}

async function run() {
  await check("AC-PRF-18 defaults URL, model, Bearer; key never in URL", async () => {
    installFetch(async () =>
      chatOk(JSON.stringify({ patches: [] }))
    );
    try {
      const out = await callLlm(baseEnv(), correctRequest());
      assert.equal(out.model, DEFAULT_MODEL);
      assert.equal(fetchLog.length, 1);
      assert.equal(fetchLog[0].url, `${DEFAULT_BASE}/chat/completions`);
      assert.ok(!fetchLog[0].url.includes("test-key"));
      const headers = lastHeaders();
      const auth = headers.Authorization || headers.authorization;
      assert.equal(auth, "Bearer test-key-not-a-secret");
      assert.equal(lastBody().model, DEFAULT_MODEL);
      assert.equal(lastBody().stream, false);
    } finally {
      restoreFetch();
    }
  });

  await check("AC-PRF-18 no GEMINI-only env does not configure", async () => {
    installFetch(async () => chatOk(JSON.stringify({ patches: [] })));
    try {
      await assert.rejects(
        () => callLlm({ GEMINI_API_KEY: "ignored" }, correctRequest()),
        (err) => err.code === "llm_unconfigured"
      );
      assert.equal(fetchLog.length, 0);
    } finally {
      restoreFetch();
    }
  });

  await check("AC-PRF-19 Correct system+user shape and temperature 0", async () => {
    installFetch(async () =>
      chatOk(JSON.stringify({ patches: [{ start: 0, end: 3, original: "teh", replacement: "the", category: "spelling", reason: "typo" }] }))
    );
    try {
      const req = correctRequest();
      await callLlm(baseEnv(), req);
      const body = lastBody();
      assert.equal(body.messages.length, 2);
      assert.equal(body.messages[0].role, "system");
      assert.equal(body.messages[1].role, "user");
      assert.ok(body.messages[0].content.startsWith(req.system));
      assert.ok(
        body.messages[0].content.includes(
          "Return only one JSON object that validates against this JSON Schema"
        )
      );
      assert.ok(body.messages[0].content.includes(JSON.stringify(req.schema)));
      assert.equal(body.messages[1].content, req.user);
      assert.equal(body.temperature, 0);
      assert.equal(body.max_tokens, 8192);
      assert.equal("response_format" in body, false);
    } finally {
      restoreFetch();
    }
  });

  await check("AC-PRF-19 Refine temperature 0.35 and env overrides", async () => {
    installFetch(async () => chatOk(JSON.stringify({ patches: [] })));
    try {
      const req = refineRequest();
      assert.equal(req.temperature, 0.35);
      assert.ok(req.user.includes("blocks:"));
      await callLlm(
        baseEnv({
          STUDIO_LLM_TEMPERATURE_REFINE: "0.2",
          STUDIO_LLM_MAX_TOKENS: "4096",
        }),
        req
      );
      const body = lastBody();
      assert.equal(body.temperature, 0.2);
      assert.equal(body.max_tokens, 4096);
      assert.equal(body.messages[1].content, req.user);
    } finally {
      restoreFetch();
    }
  });

  await check("AC-PRF-20 json_object mode and 422 retry without response_format", async () => {
    let n = 0;
    installFetch(async () => {
      n += 1;
      if (n === 1) {
        return new Response("bad format", { status: 422 });
      }
      return chatOk(JSON.stringify({ patches: [] }));
    });
    try {
      await callLlm(baseEnv({ STUDIO_LLM_JSON_MODE: "json_object" }), correctRequest());
      assert.equal(fetchLog.length, 2);
      const first = JSON.parse(String(fetchLog[0].init.body));
      const second = JSON.parse(String(fetchLog[1].init.body));
      assert.deepEqual(first.response_format, { type: "json_object" });
      assert.equal("response_format" in second, false);
    } finally {
      restoreFetch();
    }
  });

  await check("AC-PRF-20 json_schema mode", async () => {
    installFetch(async () => chatOk(JSON.stringify({ patches: [] })));
    try {
      const req = correctRequest();
      await callLlm(baseEnv({ STUDIO_LLM_JSON_MODE: "json_schema" }), req);
      const body = lastBody();
      assert.equal(body.response_format.type, "json_schema");
      assert.equal(body.response_format.json_schema.name, req.schemaName);
      assert.deepEqual(body.response_format.json_schema.schema, req.schema);
    } finally {
      restoreFetch();
    }
  });

  await check("AC-PRF-21 EXTRA_BODY merge without replacing model/messages", async () => {
    installFetch(async () => chatOk(JSON.stringify({ patches: [] })));
    try {
      await callLlm(
        baseEnv({
          STUDIO_LLM_EXTRA_BODY: JSON.stringify({
            chat_template_kwargs: { enable_thinking: false },
            model: "hijack",
            messages: [],
          }),
        }),
        correctRequest()
      );
      const body = lastBody();
      assert.equal(body.model, DEFAULT_MODEL);
      assert.equal(body.messages.length, 2);
      assert.deepEqual(body.chat_template_kwargs, { enable_thinking: false });
    } finally {
      restoreFetch();
    }
  });

  await check("AC-PRF-21 invalid EXTRA_BODY is llm_unconfigured", async () => {
    installFetch(async () => chatOk(JSON.stringify({ patches: [] })));
    try {
      await assert.rejects(
        () =>
          callLlm(
            baseEnv({ STUDIO_LLM_EXTRA_BODY: "{not-json" }),
            correctRequest()
          ),
        (err) => err.code === "llm_unconfigured"
      );
      assert.equal(fetchLog.length, 0);
    } finally {
      restoreFetch();
    }
  });

  await check("AC-PRF-22 extraction: plain, fenced, think, prose, array", async () => {
    const cases = [
      ['{"patches":[{"start":0,"end":1,"original":"a","replacement":"b","category":"spelling","reason":"x"}]}', 1],
      ['```json\n{"patches":[{"start":0,"end":1,"original":"a","replacement":"b","category":"spelling","reason":"x"}]}\n```', 1],
      ['<think>plan</think>\n{"patches":[{"start":0,"end":1,"original":"a","replacement":"b","category":"spelling","reason":"x"}]}', 1],
      ['Here you go:\n{"patches":[{"start":0,"end":1,"original":"a","replacement":"b","category":"spelling","reason":"x"}]}\nThanks', 1],
      ['[{"start":0,"end":1,"original":"a","replacement":"b","category":"spelling","reason":"x"}]', 1],
      ['{"other":true}', 0],
    ];
    for (const [content, expected] of cases) {
      installFetch(async () => chatOk(content, { reasoning_content: "ignore me" }));
      try {
        const out = await callLlm(baseEnv(), correctRequest());
        assert.equal(out.patches.length, expected, `content=${content.slice(0, 40)}`);
      } finally {
        restoreFetch();
      }
    }
  });

  await check("AC-PRF-22 unparseable and length without object → llm_bad_response", async () => {
    installFetch(async () => chatOk("not json at all"));
    try {
      await assert.rejects(
        () => callLlm(baseEnv(), correctRequest()),
        (err) => err.code === "llm_bad_response"
      );
    } finally {
      restoreFetch();
    }

    installFetch(async () =>
      chatOk("still broken {", { finish_reason: "length" })
    );
    try {
      await assert.rejects(
        () => callLlm(baseEnv(), correctRequest()),
        (err) => err.code === "llm_bad_response"
      );
    } finally {
      restoreFetch();
    }
  });

  await check("AC-PRF-23 blank key yields llm_unconfigured without fetch", async () => {
    installFetch(async () => chatOk(JSON.stringify({ patches: [] })));
    try {
      await assert.rejects(
        () => callLlm({ STUDIO_LLM_API_KEY: "  " }, correctRequest()),
        (err) => err.code === "llm_unconfigured"
      );
      assert.equal(fetchLog.length, 0);
    } finally {
      restoreFetch();
    }
  });

  await check("AC-PRF-24 upstream errors map correctly", async () => {
    const cases = [
      [401, "llm_upstream"],
      [403, "llm_upstream"],
      [500, "llm_upstream"],
      [429, "llm_rate_limited"],
    ];
    for (const [status, code] of cases) {
      installFetch(async () =>
        new Response("upstream body secret", {
          status,
          headers: status === 429 ? { "Retry-After": "42" } : {},
        })
      );
      try {
        await assert.rejects(
          () => callLlm(baseEnv(), correctRequest()),
          (err) => {
            assert.equal(err.code, code);
            if (status === 429) {
              assert.equal(err.status, 429);
              assert.equal(err.retryAfterSec, 42);
            } else {
              assert.equal(err.status, 502);
            }
            assert.ok(!String(err.message).includes("upstream body"));
            assert.ok(!String(err.detail || "").includes("upstream body"));
            return true;
          }
        );
      } finally {
        restoreFetch();
      }
    }

    installFetch(async () => {
      throw new TypeError("fetch failed");
    });
    try {
      await assert.rejects(
        () => callLlm(baseEnv(), correctRequest()),
        (err) => err.code === "llm_upstream" && err.status === 502
      );
    } finally {
      restoreFetch();
    }
  });

  await check("AC-PRF-24/25 timeout abort → llm_timeout", async () => {
    installFetch(async (_url, init) => {
      const signal = init?.signal;
      return new Promise((_resolve, reject) => {
        if (signal?.aborted) {
          reject(Object.assign(new Error("aborted"), { name: "AbortError" }));
          return;
        }
        signal?.addEventListener("abort", () => {
          reject(Object.assign(new Error("aborted"), { name: "AbortError" }));
        });
      });
    });
    try {
      await assert.rejects(
        () =>
          callLlm(
            baseEnv({ STUDIO_LLM_TIMEOUT_MS: "1000" }),
            correctRequest()
          ),
        (err) => err.code === "llm_timeout" && err.status === 504
      );
    } finally {
      restoreFetch();
    }
  });

  await check("AC-PRF-25 timeout clamp 1000..55000 via request AbortSignal", async () => {
    /** @type {number | null} */
    let seenTimeout = null;
    const realSetTimeout = globalThis.setTimeout;
    const realClearTimeout = globalThis.clearTimeout;
    globalThis.setTimeout = (fn, ms, ...args) => {
      if (typeof ms === "number" && ms >= 1000) seenTimeout = ms;
      return realSetTimeout(fn, ms, ...args);
    };
    installFetch(async () => chatOk(JSON.stringify({ patches: [] })));
    try {
      await callLlm(
        baseEnv({ STUDIO_LLM_TIMEOUT_MS: "50" }),
        correctRequest()
      );
      assert.equal(seenTimeout, 1000, "timeout below 1000 clamps up");
      seenTimeout = null;
      await callLlm(
        baseEnv({ STUDIO_LLM_TIMEOUT_MS: "999999" }),
        correctRequest()
      );
      assert.equal(seenTimeout, 55000, "timeout above 55000 clamps down");
    } finally {
      globalThis.setTimeout = realSetTimeout;
      globalThis.clearTimeout = realClearTimeout;
      restoreFetch();
    }
  });

  await check("AC-PRF-26 failure logs only code, status, model, elapsed", async () => {
    const warns = [];
    const realWarn = console.warn;
    console.warn = (...args) => {
      warns.push(args.join(" "));
    };
    installFetch(async () => new Response("nope", { status: 500 }));
    try {
      await assert.rejects(() => callLlm(baseEnv(), correctRequest()));
      assert.equal(warns.length, 1);
      const line = warns[0];
      assert.ok(line.includes("llm_upstream"));
      assert.ok(line.includes("500"));
      assert.ok(line.includes(DEFAULT_MODEL));
      assert.match(line, /\d+ms/);
      assert.ok(!line.includes("test-key"));
      assert.ok(!line.includes("nope"));
      assert.ok(!line.includes("teh"));
    } finally {
      console.warn = realWarn;
      restoreFetch();
    }
  });

  await check("AC-PRF-27 trailing slash stripped from base URL", async () => {
    installFetch(async () => chatOk(JSON.stringify({ patches: [] })));
    try {
      await callLlm(
        baseEnv({ STUDIO_LLM_BASE_URL: `${DEFAULT_BASE}/` }),
        correctRequest()
      );
      assert.equal(fetchLog[0].url, `${DEFAULT_BASE}/chat/completions`);
    } finally {
      restoreFetch();
    }
  });

  if (failed) {
    console.error(`${failed} LLM client check(s) failed`);
    process.exit(1);
  }
  console.log("All Studio rewrite LLM client checks passed.");
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
