import esbuild from "esbuild";
import { copyFileSync, mkdirSync, realpathSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const watch = process.argv[2] === "watch";

// `staging <test vault>` builds a copy that talks to the staging server and installs it in that vault.
// This folder is never its destination, so the everyday plugin cannot end up pointing at staging.
const staging = process.argv[2] === "staging";
const here = fileURLToPath(new URL(".", import.meta.url));
let outdir = here;
if (staging) {
  const vault = process.argv[3];
  if (!vault) {
    console.error('Give the folder of a test vault: npm run build:staging -- "/path/to/test vault"');
    process.exit(1);
  }
  outdir = join(resolve(vault), ".obsidian", "plugins", "obdoist");
  mkdirSync(outdir, { recursive: true });
  if (realpathSync(outdir) === realpathSync(here)) {
    console.error("That is the vault this plugin is developed in. Use a separate test vault.");
    process.exit(1);
  }
}

// Kept verbatim: PolyForm Shield requires redistributors to preserve
// plain-text lines that begin with "Required Notice:".
const banner = `/*
Required Notice: Copyright (c) 2026 Christen Blom-Dahl
https://polyformproject.org/licenses/shield/1.0.0
*/`;

const ctx = await esbuild.context({
  entryPoints: ["src/main.ts"],
  bundle: true,
  external: ["obsidian", "electron", "http", "crypto", "fs", "path", "@codemirror/*", "@lezer/*"],
  format: "cjs",
  target: "es2020",
  platform: "browser",
  logLevel: "info",
  sourcemap: watch ? "inline" : false,
  minify: !watch,
  treeShaking: true,
  banner: { js: banner },
  define: { __CONNECT_ORIGIN__: staging ? '"https://connect-staging.obdoist.com"' : "undefined" },
  absWorkingDir: here,
  outfile: join(outdir, "main.js"),
});

if (watch) {
  await ctx.watch();
} else {
  await ctx.rebuild();
  await ctx.dispose();
  if (staging) {
    for (const file of ["manifest.json", "styles.css"]) copyFileSync(join(here, file), join(outdir, file));
    console.log(`Staging build installed in ${outdir}`);
  }
}
