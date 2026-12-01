const JSON_HEADERS = {
  "Content-Type": "application/json; charset=utf-8",
  "Cache-Control": "no-store"
};

function allowedOrigins(env) {
  return (env.ALLOWED_ORIGINS || "").split(",").map(x => x.trim()).filter(Boolean);
}

export function json(data, status = 200, env = {}) {
  return new Response(JSON.stringify(data), { status, headers: JSON_HEADERS });
}

export function errorJson(code, message, status = 400, env = {}) {
  return json({ ok: false, error: { code, message } }, status, env);
}

export function withCors(response, request, env) {
  const origin = request.headers.get("Origin");
  const allowed = allowedOrigins(env);
  const headers = new Headers(response.headers);
  if (origin && allowed.includes(origin)) {
    headers.set("Access-Control-Allow-Origin", origin);
    headers.set("Vary", "Origin");
    headers.set("Access-Control-Allow-Headers", "Authorization, Content-Type, Idempotency-Key");
    headers.set("Access-Control-Allow-Methods", "GET, POST, PATCH, DELETE, OPTIONS");
  }
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

export function preflight(request, env) {
  const origin = request.headers.get("Origin");
  if (!origin || !allowedOrigins(env).includes(origin)) {
    return new Response(null, { status: 403 });
  }
  return withCors(new Response(null, { status: 204 }), request, env);
}
