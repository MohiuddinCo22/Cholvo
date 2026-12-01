import { authenticate } from "../_shared/auth.js";
import { errorJson, json, preflight, withCors } from "../_shared/http.js";

export async function onRequestOptions({ request, env }) {
  return preflight(request, env);
}

export async function onRequestGet({ request, env }) {
  const auth = await authenticate(request, env);
  const response = auth.response || (auth.user
    ? json({ ok: true, user: auth.user })
    : errorJson("UNAUTHENTICATED", "Authentication required.", 401));
  return withCors(response, request, env);
}
