#!/usr/bin/env node
/**
 * Runs the end-to-end tests side by side, each with its own Worker, database and browser:
 *   journey.mjs  a client's whole life, from sign-up to a published case study
 *   portal.mjs   the client portal in depth, on a project that's already under way
 *
 * Usage: npm run test:e2e              (both)
 *        npm run test:e2e -- portal    (one of them)
 */
import { spawn } from "node:child_process";
import { join } from "node:path";

const wanted = process.argv.slice(2);
const tests = ["journey", "portal"].filter((t) => !wanted.length || wanted.includes(t));
const children = [];
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => children.forEach((c) => c.kill("SIGINT")));

const results = await Promise.all(
  tests.map(
    (name) =>
      new Promise((done) => {
        const child = spawn(process.execPath, [join(import.meta.dirname, `${name}.mjs`)], { stdio: ["ignore", "pipe", "pipe"] });
        children.push(child);
        let out = "";
        child.stdout.on("data", (d) => (out += d));
        child.stderr.on("data", (d) => (out += d));
        child.on("close", (code) => {
          // One test's output at a time, so the two don't mix.
          console.log(`\n════ ${name} ════\n${out.trim()}`);
          done(code ?? 1);
        });
      }),
  ),
);
process.exit(tests.length && results.every((code) => code === 0) ? 0 : 1);
