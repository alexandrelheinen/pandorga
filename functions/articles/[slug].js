import { onDetailRequest } from "../_lib/detail-handler.js";

export function onRequest(context) {
  return onDetailRequest(context);
}
