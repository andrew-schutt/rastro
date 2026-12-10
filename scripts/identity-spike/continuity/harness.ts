// scripts/identity-spike/continuity/harness.ts
// Compile a variant of the base app in memory and render it, under one identity strategy.
//
// A variant is a map of repo-relative path → source. It is compiled with Babel: rastro's
// plugin first (for the attribute and call-site strategies, with run 3's caller plugin after it
// for call-site), then TypeScript and the automatic JSX runtime,
// then CommonJS, so a ten-line loader can link it. Babel and not a bundler, because esbuild's
// JS API fails inside jsdom test environments.
import { readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, posix } from 'node:path';
import { transformSync, type PluginItem } from '@babel/core';
import rastroPlugin from 'babel-plugin-rastro';
import { act, type ComponentType } from 'react';
import * as compilerRuntime from 'react/compiler-runtime';
import * as jsxRuntime from 'react/jsx-runtime';
import * as React from 'react';
import { createRoot } from 'react-dom/client';
import { fingerprint } from 'rastro-core';
import { roleNameFingerprint, selectorPathFingerprint } from '../src/baselines.js';
import { callSiteParts } from '../src/call-site.js';
import rastroCorpusCallers from '../src/caller-plugin.ts';
import { snapshotDocument, type SnapshotEntry } from '../src/continuity.js';
import rastroCorpusMarks from '../src/mark-plugin.ts';

/**
 * The strategies §3.2 measures. `attribute` is rastro-core's own `fingerprint()`, and the two
 * baselines are in `src/baselines.ts`. Run 2 measured three more, cut after it (docs/NOTES.md).
 * `call-site` is run 3's candidate (`src/call-site.ts`).
 */
export const STRATEGIES = ['attribute', 'role+name', 'selector-path', 'call-site'] as const;
export type Strategy = (typeof STRATEGIES)[number];

/**
 * The build plugins each strategy's build runs, before the measurement's own. The baselines read
 * no stamp, and an app using either would not have it. `call-site` is `attribute`'s build with
 * run 3's caller plugin after it, as the corpus's `call-site` build is.
 */
const PLUGINS: Record<Strategy, { stamps: boolean; callers: boolean }> = {
  attribute: { stamps: true, callers: false },
  'role+name': { stamps: false, callers: false },
  'selector-path': { stamps: false, callers: false },
  'call-site': { stamps: true, callers: true },
};

/**
 * Third-party code. A real build never runs the plugin over node_modules, so files here are
 * compiled without it under every strategy.
 */
const VENDOR = 'vendor/';

const FINGERPRINT: Record<Strategy, (element: Element) => string> = {
  attribute: (element) => fingerprint(element),
  'role+name': (element) => roleNameFingerprint(element),
  'selector-path': (element) => selectorPathFingerprint(element),
  'call-site': (element) => callSiteParts(element).fingerprint,
};

export type Files = ReadonlyMap<string, string>;

/** The attribute every interactive element in the base app carries: its ground-truth id. */
export const ORACLE_ATTRIBUTE = 'data-el';

const APP_ROOT = join(import.meta.dirname, 'app');
/** Where compiled files pretend to live. Marked files are relative to it: `src/App.tsx`. */
const VIRTUAL_ROOT = '/app';

/** The base app's sources, keyed `src/...` and `vendor/...`. */
export function loadBaseApp(): Map<string, string> {
  const files = new Map<string, string>();
  const walk = (dir: string): void => {
    for (const entry of readdirSync(join(APP_ROOT, dir), { withFileTypes: true })) {
      const path = posix.join(dir, entry.name);
      if (entry.isDirectory()) walk(path);
      else files.set(path, readFileSync(join(APP_ROOT, path), 'utf8'));
    }
  };
  walk('src');
  walk('vendor');
  return files;
}

// Babel resolves plugins named by string against `cwd`, which is virtual here, so they are
// passed as loaded objects instead.
const require = createRequire(import.meta.url);
const jsxPlugin = require('@babel/plugin-transform-react-jsx') as PluginItem;
const commonjsPlugin = require('@babel/plugin-transform-modules-commonjs') as PluginItem;
const typescriptPreset = require('@babel/preset-typescript') as PluginItem;

const reactCompiler = require('babel-plugin-react-compiler') as PluginItem;

export interface LoadOptions {
  /** Run the React Compiler after rastro's plugin, in the order its README documents. */
  reactCompiler?: boolean;
  /**
   * Also run the measurement's mark plugin, as the corpus builds do (`corpus/patch.ts`), so
   * `markedAncestry` can read every first-party component. No strategy reads marks.
   */
  marks?: boolean;
}

/** One file, as the harness compiles it under `strategy`. Exported for tests of the build itself. */
export function compile(path: string, source: string, strategy: Strategy, options: LoadOptions = {}): string {
  const own = !path.startsWith(VENDOR);
  // The corpus order (corpus/patch.ts): rastro's plugin, the marks, then the caller plugin.
  const { stamps, callers } = PLUGINS[strategy];
  const rastro: PluginItem[] = own
    ? [
        ...(stamps ? [rastroPlugin] : []),
        ...(options.marks === true ? [[rastroCorpusMarks, { root: VIRTUAL_ROOT }] as PluginItem] : []),
        ...(callers ? [rastroCorpusCallers] : []),
      ]
    : [];
  const compiler: PluginItem[] = options.reactCompiler === true ? [[reactCompiler, { target: '19' }]] : [];
  const result = transformSync(source, {
    filename: posix.join(VIRTUAL_ROOT, path),
    cwd: VIRTUAL_ROOT,
    babelrc: false,
    configFile: false,
    plugins: [...rastro, ...compiler, [jsxPlugin, { runtime: 'automatic' }], commonjsPlugin],
    presets: [[typescriptPreset, { isTSX: true, allExtensions: true }]],
  });
  if (result?.code == null) throw new Error(`Babel produced nothing for ${path}`);
  return result.code;
}

/** `./NavBar.js` from `src/App.tsx` → `src/NavBar.tsx`, the way TypeScript's NodeNext does. */
function resolveImport(files: Files, from: string, specifier: string): string {
  const base = posix.join(posix.dirname(from), specifier).replace(/\.js$/, '');
  for (const candidate of [`${base}.tsx`, `${base}.ts`]) if (files.has(candidate)) return candidate;
  throw new Error(`cannot resolve ${specifier} from ${from}`);
}

const EXTERNALS: Record<string, unknown> = {
  react: React,
  'react/jsx-runtime': jsxRuntime,
  'react/compiler-runtime': compilerRuntime,
};

/** Compile and link a variant, returning `src/App.tsx`'s `App`. */
export function loadApp(files: Files, strategy: Strategy, options: LoadOptions = {}): ComponentType {
  const modules = new Map<string, { exports: Record<string, unknown> }>();
  const load = (path: string): Record<string, unknown> => {
    const cached = modules.get(path);
    if (cached !== undefined) return cached.exports;
    const module = { exports: {} as Record<string, unknown> };
    modules.set(path, module);
    const source = files.get(path);
    if (source === undefined) throw new Error(`no such file: ${path}`);
    const requireIn = (specifier: string): unknown =>
      specifier.startsWith('.') ? load(resolveImport(files, path, specifier)) : EXTERNALS[specifier];
    // eslint-disable-next-line @typescript-eslint/no-implied-eval -- the loader's whole job
    const run = new Function('require', 'module', 'exports', compile(path, source, strategy, options)) as (
      require: (specifier: string) => unknown,
      module: { exports: Record<string, unknown> },
      exports: Record<string, unknown>,
    ) => void;
    run(requireIn, module, module.exports);
    return module.exports;
  };
  const app = load('src/App.tsx').App;
  if (typeof app !== 'function') throw new Error('src/App.tsx does not export App');
  return app as ComponentType;
}

/** Render a variant under one strategy and snapshot every interactive element. */
export function snapshotVariant(files: Files, strategy: Strategy): SnapshotEntry[] {
  const App = loadApp(files, strategy);
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  try {
    act(() => root.render(React.createElement(App)));
    return snapshotDocument(container, FINGERPRINT[strategy], { oracleAttribute: ORACLE_ATTRIBUTE });
  } finally {
    act(() => root.unmount());
    container.remove();
  }
}
