import { build } from "esbuild";
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";

const result = await build({
  entryPoints: ["src/material.js"],
  outdir: "www/assets",
  entryNames: "js/material",
  bundle: true,
  format: "esm",
  minify: true,
  write: false,
  legalComments: "none",
});

for (const file of result.outputFiles) {
  const isCss = file.path.endsWith(".css");
  const out = resolve(isCss ? "www/assets/css/material.css" : "www/assets/js/material.js");
  await mkdir(dirname(out), { recursive: true });
  await writeFile(out, file.contents);
  console.log(`Built ${out.replace(process.cwd() + "\\", "")} (${file.contents.length} bytes)`);
}
