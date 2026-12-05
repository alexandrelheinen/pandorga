import { missingMeta, metaFromEntry, rewriteDetailHtml } from "./detail-meta.mjs";

const chunks = [];
for await (const chunk of process.stdin) chunks.push(chunk);
const body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
let meta = body.meta;
if (!meta && body.kind === "hit") meta = metaFromEntry(body.entry, body.config || {});
if (!meta && body.kind === "missing") meta = missingMeta(body.config || {});
process.stdout.write(rewriteDetailHtml(body.html || "", meta));
