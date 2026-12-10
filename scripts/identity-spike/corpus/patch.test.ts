// scripts/identity-spike/corpus/patch.test.ts
// The harness patch on configs written here, shaped like each app's at its anchors. No
// third-party code is read or run: the real configs are only ever patched by build.ts, by hand.
import { describe, expect, it } from 'vitest';
import { PATCH_MARKER, patchViteConfig, type PatchPaths } from './patch.ts';

const PATHS: PatchPaths = {
  rastroPlugin: '/r/packages/babel-plugin/dist/index.js',
  markPlugin: '/corpus/builds/mark-plugin.cjs',
  sitePlugin: '/corpus/builds/site-plugin.cjs',
  rolldownBabel: '/r/node_modules/@rolldown/plugin-babel/dist/index.mjs',
  babelCore: '/r/node_modules/@babel/core/lib/index.js',
  pluginRoot: '/corpus/app',
};

// The lines the patch keys on, in the order and indentation the real configs use.
const ACTUAL = `
      build: {
        rolldownOptions: {
          output: {
            minify: {
              compress: true,
              mangle: false,
              codegen: true,
            },
          },
        },
      },
      babel({
        include: [reactCompilerInclude],
        presets: [reactCompilerPreset()],
      }),
`;

const REACT_ADMIN = `import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
export default defineConfig(async ({ mode }) => {
    return {
        plugins: [
            react(),
            visualizer({}),
        ],
        build: {
            rolldownOptions: {
                output: {
                    keepNames: true,
                },
            },
        },
    };
});
`;

const SITES = `["/corpus/builds/site-plugin.cjs", {"root":"/corpus/app"}]`;
const RASTRO = `"/r/packages/babel-plugin/dist/index.js", ["/corpus/builds/mark-plugin.cjs", {"root":"/corpus/app"}], ${SITES}`;

describe('patchViteConfig — Actual', () => {
  it('adds the plugin, then the marks and the sites, to the existing compiler call', () => {
    const out = patchViteConfig('actual', ACTUAL, PATHS);

    expect(out).toContain(`presets: [reactCompilerPreset()], ${PATCH_MARKER}`);
    expect(out).toContain(`plugins: [${RASTRO}],`);
    expect(out).toContain('include: [reactCompilerInclude],');
    expect(out).toContain('mangle: false,');
  });

  it('refuses a config whose anchor has moved, rather than guessing', () => {
    const moved = ACTUAL.replace('presets: [reactCompilerPreset()],', 'presets: [compiler()],');
    expect(() => patchViteConfig('actual', moved, PATHS)).toThrow(/anchor not found/);
  });
});

describe('patchViteConfig — react-admin', () => {
  it('adds a Babel step scoped to examples/demo/src, right after react()', () => {
    const out = patchViteConfig('react-admin', REACT_ADMIN, PATHS);
    const lines = out.split('\n');
    const react = lines.findIndex((line) => line === '            react(),');

    expect(out).toContain(
      `import rastroCorpusBabel from "/r/node_modules/@rolldown/plugin-babel/dist/index.mjs"; ${PATCH_MARKER}`,
    );
    expect(lines[react + 1]).toBe(
      `            rastroCorpusBabel({ include: [/[\\\\/]examples[\\\\/]demo[\\\\/]src[\\\\/]/], plugins: [${RASTRO}] }),`,
    );
    expect(lines[react + 2]).toBe(
      `            rastroCorpusBabel({ include: [/[\\\\/]packages[\\\\/][^\\\\/]+[\\\\/]src[\\\\/]/], plugins: [${SITES}] }),`,
    );
    expect(out).toContain('keepNames: true,');
  });

  it('writes an include that matches the demo source and nothing in packages/', () => {
    const out = patchViteConfig('react-admin', REACT_ADMIN, PATHS);
    const source = out.match(/include: \[(\/.*\/)\]/)?.[1] ?? '';
    const include = new RegExp(source.slice(1, -1));

    expect(include.test('/c/examples/demo/src/orders/OrderList.tsx')).toBe(true);
    expect(include.test('C:\\c\\examples\\demo\\src\\App.tsx')).toBe(true);
    expect(include.test('/c/packages/ra-ui-materialui/src/list/List.tsx')).toBe(false);
  });

  // The library gets the referee's site stamps and nothing else.
  it('writes a second include, for the sites alone, that matches packages/*/src and not the demo', () => {
    const out = patchViteConfig('react-admin', REACT_ADMIN, PATHS);
    const [, second] = [...out.matchAll(/include: \[(\/.*\/)\], plugins: \[(.*)\] \}/g)];
    const include = new RegExp((second?.[1] ?? '').slice(1, -1));

    expect(second?.[2]).toBe(SITES);
    expect(include.test('/c/packages/ra-ui-materialui/src/list/List.tsx')).toBe(true);
    expect(include.test('C:\\c\\packages\\ra-core\\src\\index.ts')).toBe(true);
    expect(include.test('/c/examples/demo/src/App.tsx')).toBe(false);
    expect(include.test('/c/node_modules/@mui/material/esm/Button/Button.js')).toBe(false);
  });
});

describe('patchViteConfig', () => {
  it('refuses a config that is already patched', () => {
    const once = patchViteConfig('actual', ACTUAL, PATHS);
    expect(() => patchViteConfig('actual', once, PATHS)).toThrow(/already patched/);
  });

  it('refuses an anchor that occurs twice', () => {
    expect(() => patchViteConfig('actual', ACTUAL + ACTUAL, PATHS)).toThrow(
      /more than once/,
    );
  });
});

// Run 3's `call-site` build: the same plugins, then the caller plugin, in the app's own source
// only. The library source the sites reach on react-admin never gets callers.
describe('patchViteConfig — the call-site build', () => {
  const CALLER = '/corpus/builds/caller-plugin.cjs';
  const CALLED: PatchPaths = { ...PATHS, callerPlugin: CALLER };

  it('Actual: appends the caller plugin after the sites, and changes nothing else', () => {
    const out = patchViteConfig('actual', ACTUAL, CALLED);
    expect(out).toContain(`plugins: [${RASTRO}, ${JSON.stringify(CALLER)}],`);
    expect(out.replace(`, ${JSON.stringify(CALLER)}`, '')).toBe(patchViteConfig('actual', ACTUAL, PATHS));
  });

  it('react-admin: appends it to the demo step alone, never the library step', () => {
    const out = patchViteConfig('react-admin', REACT_ADMIN, CALLED);
    const steps = [...out.matchAll(/rastroCorpusBabel\(\{ include: .*\}\),/g)].map((m) => m[0]);
    expect(steps).toHaveLength(2);
    expect(steps[0]).toContain(`plugins: [${RASTRO}, ${JSON.stringify(CALLER)}]`);
    expect(steps[1]).not.toContain(CALLER);
    expect(out.replace(`, ${JSON.stringify(CALLER)}`, '')).toBe(patchViteConfig('react-admin', REACT_ADMIN, PATHS));
  });

  it('as-shipped gets no caller plugin', () => {
    expect(patchViteConfig('actual', ACTUAL, PATHS)).not.toContain('caller');
    expect(patchViteConfig('react-admin', REACT_ADMIN, PATHS)).not.toContain('caller');
  });
});

const EXCALIDRAW = `import path from "path";
import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import svgrPlugin from "vite-plugin-svgr";
export default defineConfig(({ mode }) => {
  return {
    resolve: {
      conditions: ["excalidraw-source"],
    },
    plugins: [
      woff2BrowserPlugin(),
      react(),
      checker({ typescript: true }),
    ],
  };
});
`;

describe('patchViteConfig — Excalidraw', () => {
  /** The patched config's own Babel step, run as Vite would run it, with a stand-in Babel. */
  function step(out: string): { scoped: (file: string) => Promise<boolean>; plugins: unknown[] } {
    const body = out.slice(out.indexOf('      {\n        name: "rastro-corpus-babel"'), out.indexOf('      react(),\n'));
    const seen: unknown[] = [];
    const rastroCorpusBabel = {
      transformAsync: (_code: string, options: { plugins: unknown[] }) => {
        seen.push(...options.plugins);
        return Promise.resolve({ code: 'out', map: null });
      },
    };
    // eslint-disable-next-line @typescript-eslint/no-implied-eval -- the patch writes code; running it is the test
    const make = new Function('rastroCorpusBabel', `return (${body.trim().replace(/,$/, '')});`) as (
      babel: typeof rastroCorpusBabel,
    ) => { transform: (code: string, id: string) => Promise<unknown> };
    const plugin = make(rastroCorpusBabel);
    return { scoped: async (file) => (await plugin.transform('x', file)) !== null, plugins: seen };
  }

  it('loads Babel at config time and adds its own step before react(), scoped to the app and its packages', async () => {
    const out = patchViteConfig('excalidraw', EXCALIDRAW, PATHS);
    expect(out).toContain(`import { createRequire as rastroCorpusRequire } from "module"; ${PATCH_MARKER}`);
    expect(out).toContain(`rastroCorpusRequire(import.meta.url)("/r/node_modules/@babel/core/lib/index.js")`);
    expect(out.indexOf('name: "rastro-corpus-babel"')).toBeLessThan(out.indexOf('      react(),'));
    expect(out).toContain('resolve: {\n      conditions: ["excalidraw-source"]');

    const { scoped, plugins } = step(out);
    expect(await scoped('/corpus/app/excalidraw-app/App.tsx')).toBe(true);
    expect(await scoped('/corpus/app/packages/excalidraw/components/App.tsx?v=1')).toBe(true);
    expect(await scoped('/corpus/app/packages/common/src/utils.ts')).toBe(true);
    expect(await scoped('/corpus/app/node_modules/react/index.js')).toBe(false);
    expect(await scoped('/corpus/app/packages/excalidraw/node_modules/x/index.js')).toBe(false);
    expect(await scoped('/corpus/app/excalidraw-app/index.scss')).toBe(false);
    expect(await scoped('/elsewhere/packages/x/index.ts')).toBe(false);
    expect(plugins).toHaveLength(9);
  });

  it('adds the caller plugin last on the call-site build alone', () => {
    const shipped = patchViteConfig('excalidraw', EXCALIDRAW, PATHS);
    const called = patchViteConfig('excalidraw', EXCALIDRAW, { ...PATHS, callerPlugin: '/corpus/builds/caller-plugin.cjs' });
    expect(shipped).toContain(`plugins: [${RASTRO}],`);
    expect(called).toContain(`plugins: [${RASTRO}, "/corpus/builds/caller-plugin.cjs"],`);
  });

  it('refuses a config whose anchor has moved, or one already patched', () => {
    expect(() => patchViteConfig('excalidraw', EXCALIDRAW.replace('      react(),\n', '      react({}),\n'), PATHS)).toThrow(/anchor not found/);
    const once = patchViteConfig('excalidraw', EXCALIDRAW, PATHS);
    expect(() => patchViteConfig('excalidraw', once, PATHS)).toThrow(/already patched/);
  });
});
