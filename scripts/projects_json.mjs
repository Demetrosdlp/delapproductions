#!/usr/bin/env node
/* Affiche les projets de data/projects.json en JSON normalisé (utilisé par les scripts Python).
   Par défaut sans les projets « hidden » ; --all pour tout inclure. */
import { loadProjects, ProjectsError } from "./lib/projects.mjs";
try {
  process.stdout.write(JSON.stringify(loadProjects({ includeHidden: process.argv.includes("--all") }), null, 2));
} catch (e) {
  if (e instanceof ProjectsError) { console.error(e.message); process.exit(1); }
  throw e;
}
