#!/usr/bin/env node
// Writes www/scripts.json — the uci-defaults scripts shipped with the site.
//
// Run with: npm run manifest
import { readdirSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const sourceDir = join(root, "files", "etc", "uci-defaults");
const target = join(root, "www", "scripts.json");

const scripts = readdirSync(sourceDir)
    .filter(name => !name.startsWith("."))
    .filter(name => statSync(join(sourceDir, name)).isFile())
    .sort();

writeFileSync(target, JSON.stringify(scripts, null, 2) + "\n");
console.log(`Wrote ${scripts.length} script(s) to ${target}`);
