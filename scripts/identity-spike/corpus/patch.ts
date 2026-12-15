// scripts/identity-spike/corpus/patch.ts
// The harness patch: docs/CORPUS.md's "Harness patch" row, applied to each app's Vite config.
//
// Pure text edits with exact anchors. Every anchor must match exactly once, or the patch throws
// rather than guessing. A config that has moved under the anchor is a finding to record against
// CORPUS.md, and a silent near-miss would build an app that is not the one pre-registered. Both
// apps' anchors were checked at all ten commits before this was written.
import type { AppId } from './manifest.ts';

export interface PatchPaths {
  /** Absolute path to `babel-plugin-rastro`'s built entry. */
  rastroPlugin: string;
  /** Absolute path to the measurement's mark plugin, bundled for this build (build.ts). */
  markPlugin: string;
  /** Absolute path to the measurement's site plugin, bundled likewise. */
  sitePlugin: string;
  /**
   * Absolute path to run 3's caller plugin, bundled likewise, on the `call-site` build only.
   * Absent on `as-shipped`, which then gets exactly run 2's plugins.
   */
  callerPlugin?: string;
  /** Absolute path to `@rolldown/plugin-babel`'s entry. Only react-admin needs it. */
  rolldownBabel: string;
  /** Absolute path to `@babel/core`'s entry. Only Excalidraw needs it. */
  babelCore: string;
  /** Absolute path the mark and site plugins' `root` resolves to: CORPUS.md's `root`. */
  pluginRoot: string;
}

/** Marks a patched config, so a run can prove from the file that its build was patched. */
export const PATCH_MARKER = '/* rastro corpus harness patch */';

function replaceOnce(text: string, anchor: string, replacement: string, where: string): string {
  const first = text.indexOf(anchor);
  if (first === -1) throw new Error(`${where}: anchor not found: ${JSON.stringify(anchor)}`);
  if (text.indexOf(anchor, first + anchor.length) !== -1) {
    throw new Error(`${where}: anchor found more than once: ${JSON.stringify(anchor)}`);
  }
  return text.slice(0, first) + replacement + text.slice(first + anchor.length);
}

/** The measurement's site stamps, for the collision referee (src/site-plugin.ts). */
function siteEntry(paths: PatchPaths): string {
  return `[${JSON.stringify(paths.sitePlugin)}, ${JSON.stringify({ root: paths.pluginRoot })}]`;
}

/**
 * The Babel plugins both apps' own source gets: rastro's, as an app installs it, with no options,
 * then the measurement's marks for rule 2's ancestry (src/mark-plugin.ts), then its site stamps.
 * No strategy reads the marks or the sites. On the `call-site` build, run 3's caller plugin
 * comes last (src/caller-plugin.ts), so the build differs from `as-shipped` by it alone. Its
 * scope is the app's own source, as the stamps' is, never the library source the sites reach.
 */
function pluginEntries(paths: PatchPaths): string {
  const caller = paths.callerPlugin === undefined ? '' : `, ${JSON.stringify(paths.callerPlugin)}`;
  return `${JSON.stringify(paths.rastroPlugin)}, [${JSON.stringify(paths.markPlugin)}, ${JSON.stringify({ root: paths.pluginRoot })}], ${siteEntry(paths)}${caller}`;
}

/**
 * Actual: add the plugin to the existing `babel({ presets: [reactCompilerPreset()] })` call. Its
 * `include` already scopes Babel to `packages/*\/src`, which is exactly what rule 1 calls
 * Actual's own source. Babel runs plugins before presets, so rastro reads every component before
 * the compiler rewrites it, as the plugin README requires.
 */
function patchActual(config: string, paths: PatchPaths): string {
  return replaceOnce(
    config,
    'presets: [reactCompilerPreset()],',
    `presets: [reactCompilerPreset()], ${PATCH_MARKER}\n        plugins: [${pluginEntries(paths)}],`,
    'actual vite.config.mts',
  );
}

/**
 * React-admin's demo: it has no Babel step, so add one with `@rolldown/plugin-babel@0.2.4`,
 * right after `react()`. `include` scopes it to `examples/demo/src`, because Vite aliases every
 * react-admin package to its source, and an unscoped plugin would stamp the library as if the
 * app had written it. No React Compiler here: the demo does not use one.
 *
 * A second step gives the library's source, `packages/*\/src`, the site stamps alone. They are
 * the referee's, never a fingerprint's, and without them every control react-admin renders
 * would sit in unstamped code, where the referee can only give a range.
 */
function patchReactAdmin(config: string, paths: PatchPaths): string {
  const where = 'react-admin examples/demo/vite.config.ts';
  let out = replaceOnce(
    config,
    "import { defineConfig } from 'vite';",
    `import { defineConfig } from 'vite';\nimport rastroCorpusBabel from ${JSON.stringify(paths.rolldownBabel)}; ${PATCH_MARKER}`,
    where,
  );
  out = replaceOnce(
    out,
    '            react(),\n',
    '            react(),\n' +
      `            rastroCorpusBabel({ include: [/[\\\\/]examples[\\\\/]demo[\\\\/]src[\\\\/]/], plugins: [${pluginEntries(paths)}] }),\n` +
      `            rastroCorpusBabel({ include: [/[\\\\/]packages[\\\\/][^\\\\/]+[\\\\/]src[\\\\/]/], plugins: [${siteEntry(paths)}] }),\n`,
    where,
  );
  return out;
}

/**
 * Excalidraw: its `@vitejs/plugin-react` (3.1.0) runs Babel only on files under the Vite root,
 * `excalidraw-app/`, and the app compiles its workspace packages from their source in
 * `packages/*`, outside that root (`resolve.conditions: ["excalidraw-source"]`). So the patch
 * adds its own Babel step, before `react()`, scoped to both: Excalidraw's own source (CORPUS.md,
 * "Run 4", "Excalidraw's admission"). Every plugin runs on all of it, as on Actual's.
 *
 * `@babel/core` is loaded with `createRequire` at config time, not imported: Vite bundles the
 * config, and would inline an absolute import of Babel that then cannot load its own parts.
 * Babel only parses TypeScript here; esbuild strips it afterwards, as it does unpatched.
 */
function patchExcalidraw(config: string, paths: PatchPaths): string {
  const where = 'excalidraw excalidraw-app/vite.config.mts';
  const anchor = 'import react from "@vitejs/plugin-react";\n';
  let out = replaceOnce(
    config,
    anchor,
    `${anchor}import { createRequire as rastroCorpusRequire } from "module"; ${PATCH_MARKER}\n` +
      `const rastroCorpusBabel = rastroCorpusRequire(import.meta.url)(${JSON.stringify(paths.babelCore)});\n`,
    where,
  );
  const scopes = ['excalidraw-app', 'packages'].map((dir) => `${paths.pluginRoot}/${dir}/`);
  out = replaceOnce(
    out,
    '      react(),\n',
    `      {
        name: "rastro-corpus-babel",
        enforce: "pre",
        async transform(code, id) {
          const file = id.split("?")[0];
          if (!/\\.[cm]?[jt]sx?$/.test(file) || file.includes("/node_modules/")) return null;
          if (!${JSON.stringify(scopes)}.some((scope) => file.startsWith(scope))) return null;
          const result = await rastroCorpusBabel.transformAsync(code, {
            filename: file,
            babelrc: false,
            configFile: false,
            sourceMaps: true,
            parserOpts: { plugins: ["jsx", "typescript"] },
            plugins: [${pluginEntries(paths)}],
          });
          return result && { code: result.code, map: result.map };
        },
      },
      react(),
`,
    where,
  );
  return out;
}

export function patchViteConfig(app: AppId, config: string, paths: PatchPaths): string {
  if (config.includes(PATCH_MARKER)) throw new Error(`${app}: the config is already patched`);
  if (app === 'actual') return patchActual(config, paths);
  if (app === 'react-admin') return patchReactAdmin(config, paths);
  return patchExcalidraw(config, paths);
}
