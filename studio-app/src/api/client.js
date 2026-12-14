let getToken = async () => null;

export function setTokenGetter(fn) {
  getToken = fn;
}

/**
 * Prefer JSON `retry_after_sec`, else `Retry-After` header (integer seconds).
 * Spec: docs/features/studio-proof.md §8 (AC-PRF-34).
 * @param {any} data
 * @param {Response} res
 * @returns {number | null}
 */
function readRetryAfterSec(data, res) {
  const fromBody = Number(data?.retry_after_sec);
  if (Number.isFinite(fromBody) && fromBody > 0) {
    return Math.floor(fromBody);
  }
  const header = res.headers.get("Retry-After");
  if (header != null && header !== "") {
    const fromHeader = Number(header);
    if (Number.isFinite(fromHeader) && fromHeader > 0) {
      return Math.floor(fromHeader);
    }
  }
  return null;
}

async function api(path, init = {}) {
  const token = await getToken();
  const headers = {
    Accept: "application/json",
    ...(init.headers || {}),
  };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (init.body && !headers["Content-Type"]) {
    headers["Content-Type"] = "application/json";
  }
  const res = await fetch(`/api/studio/${path.replace(/^\//, "")}`, {
    ...init,
    headers,
  });
  const text = await res.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = { raw: text };
  }
  if (!res.ok) {
    // Prefer the sentence. Joining the code in front (`server_error: …`) is
    // what a narrow toolbar ellipsizes down to the code alone.
    const message = String(data?.message || data?.error || `HTTP ${res.status}`);
    const err = new Error(message);
    err.status = res.status;
    err.code = data?.error || "";
    err.data = data;
    err.retryAfterSec = readRetryAfterSec(data, res);
    throw err;
  }
  return data;
}

export const studioApi = {
  session: () => api("session"),
  tree: (collectionPath) =>
    api(`tree?path=${encodeURIComponent(collectionPath)}`),
  getFile: (path) => api(`file?path=${encodeURIComponent(path)}`),
  putFile: ({ path, content, message, sha }) =>
    api("file", {
      method: "PUT",
      body: JSON.stringify({ path, content, message, sha }),
    }),
  deleteFile: ({ path, message, sha }) =>
    api("file", {
      method: "DELETE",
      body: JSON.stringify({ path, message, sha }),
    }),
  listMedia: (dirPath) =>
    api(`media?path=${encodeURIComponent(dirPath || "content/media")}`),
  uploadMedia: ({ path, content_base64, message }) =>
    api("media", {
      method: "POST",
      body: JSON.stringify({ path, content_base64, message }),
    }),
  createMediaFolder: ({ path, message }) =>
    api("media/folder", {
      method: "POST",
      body: JSON.stringify({ path, message }),
    }),
  searchXcite: (q) => api(`search/xcite?q=${encodeURIComponent(q || "")}`),
  searchCite: (q) => api(`search/cite?q=${encodeURIComponent(q || "")}`),
  /** Correct / Refine — docs/features/studio-proof.md (AC-PRF-01). */
  rewrite: (payload) =>
    api("rewrite", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  /** Content-pipeline run for a commit SHA, or latest on the branch when omitted. */
  pipelineStatus: (sha = null, workflow = null) => {
    const params = new URLSearchParams();
    if (sha) params.set("sha", String(sha));
    if (workflow) params.set("workflow", String(workflow));
    const q = params.toString();
    return api(q ? `pipeline-status?${q}` : "pipeline-status");
  },
};
