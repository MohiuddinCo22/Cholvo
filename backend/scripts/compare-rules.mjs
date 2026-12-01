#!/usr/bin/env node
// Offline structural comparison of two Firestore rules files.  node scripts/compare-rules.mjs <old.rules> <new.rules>
// Reports, per `match` path and per operation, whether an allow rule was added, removed or changed, plus changed helper functions.
import { readFileSync } from "node:fs";
export function parseRules(text) {
  const clean = text.replace(/\/\/.*$/gm, "");
  const functions = {}; const matches = {};
  for (const m of clean.matchAll(/function\s+(\w+)\s*\(([^)]*)\)\s*\{\s*return\s+([\s\S]*?);\s*\}/g)) functions[m[1]] = m[3].replace(/\s+/g, " ").trim();
  const stack = []; let depth = 0;
  const re = /match\s+(\/(?:[^{}\s]|\{\w+(?:=\*\*)?\})*)\s*\{|allow\s+([\w,\s]+?)\s*:\s*if\s+([\s\S]*?);|allow\s+([\w,\s]+?)\s*;|\{|\}/g; let m;
  while ((m = re.exec(clean))) {
    if (m[1]) { depth++; stack.push({ path: m[1], depth }); }
    else if (m[2] || m[4]) {
      const ops = (m[2] || m[4]).split(",").map(x => x.trim()); const cond = (m[3] ?? "false (no condition)").replace(/\s+/g, " ").trim();
      const path = stack.map(x => x.path).join("").replace(/^\/databases\/\{database\}\/documents/, "") || "/";
      for (const op of ops) (matches[path] ||= {})[op] = cond;
    } else if (m[0] === "{") depth++;
    else if (m[0] === "}") { if (stack.length && stack.at(-1).depth === depth) stack.pop(); depth--; }
  }
  return { functions, matches };
}
export function compareRules(oldText, newText) {
  const a = parseRules(oldText), b = parseRules(newText); const rows = [];
  for (const path of [...new Set([...Object.keys(a.matches), ...Object.keys(b.matches)])].sort()) {
    const ao = a.matches[path] || {}, bo = b.matches[path] || {};
    for (const op of [...new Set([...Object.keys(ao), ...Object.keys(bo)])].sort()) {
      if (ao[op] === undefined) rows.push({ path, op, change: "ADDED", old: null, new: bo[op] });
      else if (bo[op] === undefined) rows.push({ path, op, change: "REMOVED", old: ao[op], new: null });
      else if (ao[op] !== bo[op]) rows.push({ path, op, change: "CHANGED", old: ao[op], new: bo[op] });
    }
  }
  const fn = [];
  for (const name of [...new Set([...Object.keys(a.functions), ...Object.keys(b.functions)])].sort()) {
    if (a.functions[name] === undefined) fn.push({ name, change: "ADDED", old: null, new: b.functions[name] });
    else if (b.functions[name] === undefined) fn.push({ name, change: "REMOVED", old: a.functions[name], new: null });
    else if (a.functions[name] !== b.functions[name]) fn.push({ name, change: "CHANGED", old: a.functions[name], new: b.functions[name] });
  }
  return { rows, functions: fn, oldMatches: Object.keys(a.matches).length, newMatches: Object.keys(b.matches).length };
}
if (process.argv[1] && process.argv[1].endsWith("compare-rules.mjs") && process.argv[2]) {
  const r = compareRules(readFileSync(process.argv[2], "utf8"), readFileSync(process.argv[3], "utf8"));
  console.log(JSON.stringify(r, null, 2));
}
