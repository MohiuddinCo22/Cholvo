// CHOLVO API health endpoint — safe scaffold.
// GET /api/health
// This endpoint intentionally reveals no Firebase project IDs, secrets or environment variables.
export async function onRequestGet() {
  return new Response(JSON.stringify({
    ok: true,
    service: "cholvo-api",
    apiVersion: "v1",
    status: "healthy"
  }), {
    status: 200,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store"
    }
  });
}
