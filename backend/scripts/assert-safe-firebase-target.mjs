#!/usr/bin/env node
// Guard to run BEFORE any firebase CLI command. It deploys nothing and contacts nothing.
//   node scripts/assert-safe-firebase-target.mjs [--project <id>] [--rc <path-to-.firebaserc>] [--alias default]
// Exit 0 only when the resolved project is (a) not a known production id and (b) explicitly declared verified by a human via
//   CHOLVO_VERIFIED_NON_PRODUCTION_PROJECT=<that exact project id>
// "cholvo-staging" is NOT assumed safe: it must be verified (billing owner, data contents, who else uses it) and then declared.
import { existsSync, readFileSync } from "node:fs";
export const DEFAULT_PRODUCTION_IDS = ["chovo-35252"];

export function assessTarget({ projectId, productionIds = DEFAULT_PRODUCTION_IDS, verified = "" }) {
  if (!projectId) return { ok: false, code: "NO_PROJECT", message: "No Firebase project resolved. Pass --project or provide a .firebaserc." };
  if (productionIds.includes(projectId)) return { ok: false, code: "PRODUCTION_PROJECT", message: `Refused: ${projectId} is a production project.` };
  if (verified !== projectId) return { ok: false, code: "NOT_VERIFIED", message: `Refused: ${projectId} has not been verified as non-production. After verifying it yourself, set CHOLVO_VERIFIED_NON_PRODUCTION_PROJECT=${projectId}.` };
  return { ok: true, code: "OK", message: `${projectId} is declared verified non-production.` };
}

export function resolveProject({ args = [], rcText = null, env = {} }) {
  const val = n => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : undefined; };
  if (val("--project")) return val("--project");
  if (env.FIREBASE_PROJECT_ID) return env.FIREBASE_PROJECT_ID;
  if (rcText) { try { const rc = JSON.parse(rcText); return rc.projects?.[val("--alias") || "default"]; } catch { return undefined; } }
  return undefined;
}

if (process.argv[1]?.endsWith("assert-safe-firebase-target.mjs")) {
  const args = process.argv.slice(2); const rcPath = args.includes("--rc") ? args[args.indexOf("--rc") + 1] : ".firebaserc";
  const projectId = resolveProject({ args, rcText: existsSync(rcPath) ? readFileSync(rcPath, "utf8") : null, env: process.env });
  const extra = (process.env.CHOLVO_PRODUCTION_PROJECT_IDS || "").split(",").map(s => s.trim()).filter(Boolean);
  const result = assessTarget({ projectId, productionIds: [...DEFAULT_PRODUCTION_IDS, ...extra], verified: process.env.CHOLVO_VERIFIED_NON_PRODUCTION_PROJECT || "" });
  console[result.ok ? "log" : "error"](result.message); process.exit(result.ok ? 0 : 2);
}
