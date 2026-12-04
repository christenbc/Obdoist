import { execFileSync } from "node:child_process";
import esbuild from "esbuild";
import { copyFileSync, mkdirSync, realpathSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const watch = process.argv[2] === "watch";

// `staging <test vault>` installs a copy in that vault. It forces the staging server from any branch.
// A normal build follows the checked-out branch: `staging` talks to connect-staging, and every other
// branch talks to production. A release is built from a tag, which has no branch, so it stays on production.
const install = process.argv[2] === "staging";
const here = fileURLToPath(new URL(".", import.meta.url));
const branch = checkedOutBranch(here);
const staging = install || branch === "staging";
let outdir = here;
if (install) {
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

const origin = staging ? "https://connect-staging.obdoist.com" : "https://connect.obdoist.com";
const why = install ? "build:staging" : branch && branch !== "HEAD" ? `branch ${branch}` : "no branch";
console.log(`Connect: ${origin} (${why})`);

if (watch) {
  await ctx.watch();
} else {
  await ctx.rebuild();
  await ctx.dispose();
  if (install) {
    for (const file of ["manifest.json", "styles.css"]) copyFileSync(join(here, file), join(outdir, file));
    console.log(`Staging build installed in ${outdir}`);
  }
}

/** The branch checked out at `cwd`, or `HEAD` when detached, or `""` when this folder is not a git checkout. */
function checkedOutBranch(cwd) {
  try {
    return execFileSync("git", ["rev-parse", "--abbrev-ref", "HEAD"], {
      cwd,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
  } catch {
    return "";
  }
}
