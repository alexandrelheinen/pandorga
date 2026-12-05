import { onFeedRequest } from "./_lib/detail-handler.js";

export function onRequest(context) {
  return onFeedRequest(context);
}
