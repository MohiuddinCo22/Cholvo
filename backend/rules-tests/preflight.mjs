#!/usr/bin/env node
// Preflight for the Firebase Emulator suites. Deploys nothing, contacts no Firebase project. Run: node preflight.mjs [--json]
// Each check reports PASS / WARN / FAIL with a concrete fix. Exit 1 if any FAIL.
import { accessSync, constants, existsSync, readFileSync, statSync } from "node:fs";
import { createServer } from "node:net";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
export const PORTS = [8080, 9199];

export function parseJavaMajor(text) {
  const m = /version "(\d+)(?:\.(\d+))?/.exec(text || "");
  if (!m) return null;
  return m[1] === "1" ? Number(m[2]) : Number(m[1]); // "1.8.0" -> 8, "21.0.1" -> 21
}
export const parseNodeMajor = v => Number(String(v).replace(/^v/, "").split(".")[0]);
export function cacheDir(env = process.env, home = homedir()) { return join(env.XDG_CACHE_HOME || join(home, ".cache"), "firebase", "emulators"); }

const portFree = port => new Promise(res => { const s = createServer(); s.once("error", () => res(false)); s.once("listening", () => s.close(() => res(true))); s.listen(port, "127.0.0.1"); });
const isExec = p => { try { accessSync(p, constants.X_OK); return true; } catch { return false; } };
const isWritable = p => { try { accessSync(p, constants.W_OK); return true; } catch { return false; } };

export async function runChecks({ dir = HERE, env = process.env, nodeVersion = process.version, javaText, portProbe = portFree } = {}) {
  const out = []; const add = (id, status, message, fix = "") => out.push({ id, status, message, fix });
  const nodeMajor = parseNodeMajor(nodeVersion);
  nodeMajor >= 20 ? add("node", "PASS", `Node ${nodeVersion}`) : add("node", "FAIL", `Node ${nodeVersion} is too old`, "Install Node 20+ (the root test suite uses module.registerHooks, which needs Node 22.15+).");

  const jt = javaText ?? (() => { const r = spawnSync("java", ["-version"], { encoding: "utf8" }); return r.error ? null : `${r.stderr}${r.stdout}`; })();
  const jv = parseJavaMajor(jt);
  if (jt == null || jv == null) add("java", "FAIL", "Java runtime not found", "Install a JDK (21+ recommended) and make sure `java -version` works in the same shell.");
  else if (jv < 21) add("java", "WARN", `Java ${jv} found; recent firebase-tools emulators require 21+`, "Check the installed firebase-tools release notes; upgrade the JDK if the emulator refuses to start.");
  else add("java", "PASS", `Java ${jv}`);

  const bin = join(dir, "node_modules", ".bin", "firebase");
  if (!existsSync(join(dir, "node_modules"))) add("deps", "FAIL", "rules-tests/node_modules is missing", "Run `npm ci` inside rules-tests (needs network + a package-lock.json).");
  else if (!existsSync(bin)) add("firebase-cli", "FAIL", "node_modules/.bin/firebase is missing", "Run `npm ci` inside rules-tests; do not rely on a globally installed firebase.");
  else if (!isExec(bin)) add("firebase-cli", "FAIL", "node_modules/.bin/firebase exists but is NOT executable (a typical cause of 'permission denied')", "Re-run `npm ci` (do not copy node_modules between machines or through zip/Windows), or `chmod +x node_modules/.bin/*` and the package's bin target.");
  else add("firebase-cli", "PASS", "firebase CLI is present and executable");
  for (const pkg of ["vitest", "@firebase/rules-unit-testing", "firebase"]) if (existsSync(join(dir, "node_modules"))) existsSync(join(dir, "node_modules", pkg)) ? add(`dep:${pkg}`, "PASS", `${pkg} installed`) : add(`dep:${pkg}`, "FAIL", `${pkg} not installed`, "Run `npm ci` inside rules-tests.");

  existsSync(join(dir, "package-lock.json")) ? add("lockfile", "PASS", "package-lock.json present") : add("lockfile", "WARN", "no package-lock.json in rules-tests: installs are not reproducible", "On a networked machine run `npm install --package-lock-only` in rules-tests and commit the file.");

  const cache = cacheDir(env);
  if (existsSync(cache)) isWritable(cache) ? add("emulator-cache", "PASS", `${cache} is writable`) : add("emulator-cache", "FAIL", `${cache} is not writable by this user (emulator jars cannot be stored)`, `Fix ownership: chown -R "$USER" "${cache}" (do not run firebase with sudo), or set XDG_CACHE_HOME to a writable directory.`);
  else { let p = dirname(cache); while (!existsSync(p) && dirname(p) !== p) p = dirname(p); isWritable(p) ? add("emulator-cache", "PASS", `${cache} will be created under writable ${p}`) : add("emulator-cache", "FAIL", `cannot create ${cache}: ${p} is not writable`, "Set XDG_CACHE_HOME to a writable directory."); }

  for (const port of PORTS) (await portProbe(port)) ? add(`port:${port}`, "PASS", `port ${port} free`) : add(`port:${port}`, "FAIL", `port ${port} is already in use`, `Stop the process using ${port} (a previous emulator is the usual cause).`);

  for (const f of ["../firestore/firestore.rules.phase11", "../firestore/firestore.rules.phase11-postcutover", "../storage.rules", "../firestore/firestore.rules.phase10"]) existsSync(resolve(dir, f)) ? add(`file:${f}`, "PASS", `${f} found`) : add(`file:${f}`, "FAIL", `${f} missing`, "Restore the file from the package.");
  try { const fj = JSON.parse(readFileSync(join(dir, "firebase.json"), "utf8")); fj.firestore?.rules ? add("firebase.json", "PASS", `firestore rules: ${fj.firestore.rules}`) : add("firebase.json", "FAIL", "firebase.json has no firestore.rules"); } catch { add("firebase.json", "FAIL", "firebase.json unreadable"); }
  return out;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const results = await runChecks();
  if (process.argv.includes("--json")) console.log(JSON.stringify(results, null, 2));
  else for (const r of results) console.log(`${r.status.padEnd(4)} ${r.id.padEnd(46)} ${r.message}${r.fix && r.status !== "PASS" ? `\n     fix: ${r.fix}` : ""}`);
  const fails = results.filter(r => r.status === "FAIL").length;
  console.log(fails ? `\nPREFLIGHT FAILED (${fails}). The emulator suite was NOT run.` : "\nPreflight passed. (This does not mean the emulator tests pass.)");
  process.exit(fails ? 1 : 0);
}
