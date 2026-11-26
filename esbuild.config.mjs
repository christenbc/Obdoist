import esbuild from "esbuild";

const watch = process.argv[2] === "watch";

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
  outfile: "main.js",
});

if (watch) {
  await ctx.watch();
} else {
  await ctx.rebuild();
  await ctx.dispose();
}
