#!/usr/bin/env node
// Offline, read-only, DRY-RUN rider migration planner.
//   node scripts/phase11-plan-rider-migration.mjs --input riders-export.json --out plan.json [--strict]
// Input: a JSON export you made yourself (for example the admin panel's backup: { collections: { riders: { <uid>: {...} } } }).
// This script imports no Firebase SDK, makes no network request and never modifies the input file. It writes ONLY --out.
// There is deliberately NO --apply mode.
import { readFileSync, writeFileSync } from "node:fs";
import { planRiderMigration } from "../functions/_shared/compat/migration-plan.js";

const args = process.argv.slice(2);
const flag = name => args.includes(name);
const value = name => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; };
if (flag("--apply") || flag("--execute") || flag("--commit")) { console.error("Refused: this tool is dry-run only. Applying a migration is a separate, reviewed, staging-first step."); process.exit(2); }
const input = value("--input"); const out = value("--out");
if (!input || !out || input === out) { console.error("Usage: phase11-plan-rider-migration.mjs --input <export.json> --out <plan.json> [--strict]"); process.exit(1); }
const text = readFileSync(input, "utf8");
if (/"private_key"\s*:|BEGIN (RSA )?PRIVATE KEY/.test(text)) { console.error("Refused: the input appears to contain service-account credentials. Remove them and retry."); process.exit(3); }
const plan = planRiderMigration(JSON.parse(text), { strict: flag("--strict"), now: new Date() });
writeFileSync(out, JSON.stringify(plan, null, 2));
console.log(`DRY RUN — no database was contacted and no data was written (writes: ${plan.writes}).`);
console.log(JSON.stringify(plan.summary));
for (const line of plan.ownerDecisionsRequired) console.log(`DECISION NEEDED: ${line}`);
console.log(`Plan written to ${out}`);
