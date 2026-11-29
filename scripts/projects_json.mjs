#!/usr/bin/env node
/* Affiche assets/js/projects.js en JSON (utilisé par les scripts Python). */
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const sandbox = { globalThis: {} };
sandbox.window = sandbox;
vm.runInNewContext(fs.readFileSync(path.join(ROOT, "assets/js/projects.js"), "utf8"), sandbox);
process.stdout.write(JSON.stringify(sandbox.DLP_PROJECTS, null, 2));
