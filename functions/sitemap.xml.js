import { onSitemapRequest } from "./_lib/detail-handler.js";

export function onRequest(context) {
  return onSitemapRequest(context);
}
