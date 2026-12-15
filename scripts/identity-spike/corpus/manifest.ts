// scripts/identity-spike/corpus/manifest.ts
// docs/CORPUS.md as data, for the corpus runner.
//
// CORPUS.md is the pre-registration and stays the source of truth. This file is a transcription
// of it, and `manifest.test.ts` fails CI the moment the two disagree on a commit, a pin or a
// screen, without cloning anything. A runner that read a hand-edited copy would let a commit
// change after a number was seen, which is the one thing the pre-registration forbids.

export type AppId = 'actual' | 'react-admin' | 'excalidraw';

/** Runs 2 and 3's two apps. Excalidraw joined for run 4 (CORPUS.md, "Run 4"). */
export const RUN_3_APPS: readonly AppId[] = ['actual', 'react-admin'];

/**
 * Which build of a commit (docs/CORPUS.md, "Run 3", "Builds: two per commit"):
 *
 * - `as-shipped`: the app as it ships, with `babel-plugin-rastro`, the marks and the sites. Role
 *   + name, selector path and `attribute` are judged on it.
 * - `call-site`: the same, then run 3's caller plugin (src/caller-plugin.ts). The call-site
 *   chain is judged on it. The caller stamps can change a class name the selector path reads,
 *   so the other strategies are captured here too, and their differences are reported.
 *
 * Run 2 also built `mangled`, with identifier mangling forced on, for the fiber walk alone; that
 * walk was cut after it (docs/NOTES.md). Run 2's captures have `as-shipped` alone.
 */
export type BuildVariant = 'as-shipped' | 'call-site';

export const BUILD_VARIANTS: readonly BuildVariant[] = ['as-shipped', 'call-site'];

/** The scored runs whose commits the manifest holds. */
export type CorpusRun = 2 | 3 | 4;

export interface CorpusCommit {
  /** Which run's selection it is. Run 2's are rerun under run 3's runner, labelled seen. */
  run: CorpusRun;
  /** 1-based within its run, as numbered in CORPUS.md. Consecutive pairs are the deploys. */
  index: number;
  sha: string;
  /** Committer date, as CORPUS.md lists it. */
  date: string;
  /**
   * Set only where the committed lockfile is out of step with the manifests, so
   * `yarn install --immutable` refuses it. The install may then rewrite the lockfile, and
   * build.ts refuses unless every resolved package and checksum is unchanged (CORPUS.md,
   * amended 2026-11-17). The text is why, as recorded there.
   */
  lockfileOutOfStep?: string;
}

export interface CorpusApp {
  id: AppId;
  /** Clone URL. Third-party code: built by hand, locally, never in CI. */
  repository: string;
  /**
   * The commit that was build-checked: on 2026-10-30 for Actual and react-admin, the head runs 2
   * and 3 read their chains through. Excalidraw's is its run 4 pin, build-checked 2026-12-10.
   */
  pin: string;
  /**
   * Run 4's pin (CORPUS.md, "Run 4", "The commits"), named `4:0`. Not in run 4's window: it is
   * the exposed commit the runner is smoke-tested on before its freeze.
   */
  run4Pin: CorpusCommit;
  /** How the clone's dependencies are installed from its committed lockfile. */
  packageManager: 'yarn' | 'pnpm';
  /** Run 2's ten commits, oldest first. Seen: run 3 reruns them and they judge nothing. */
  commits: readonly CorpusCommit[];
  /**
   * Run 3's ten, from the forward window after the pin (CORPUS.md, "Run 3", "The commits"),
   * oldest first. Selected by select.ts on 2026-12-01, before any was built.
   */
  forward: readonly CorpusCommit[];
  /**
   * Repo-relative paths the app's browser build reads, as CORPUS.md lists them. A commit is
   * eligible only if its first-parent diff touches one (select.ts).
   */
  buildInputs: readonly string[];
  /** Repo-relative directory the build runs in. */
  buildDirectory: string;
  /** The build, as CORPUS.md gives it: environment, then the command. */
  build: { env: Readonly<Record<string, string>>; command: readonly string[] };
  /** Repo-relative directory the build writes the app to. */
  outputDirectory: string;
  /** Repo-relative Vite config the harness patch edits. */
  viteConfig: string;
  /**
   * `babel-plugin-rastro`'s `root`, relative to the clone. It is part of every stamped path,
   * so it is fixed here, never left to Babel's default (which follows cwd).
   */
  pluginRoot: string;
  /** The screens CORPUS.md lists, by route or by the name it gives them. */
  screens: readonly string[];
  /** Rule 3's flow: the one CORPUS.md lists for this app. */
  flow: CorpusFlow;
}

/**
 * One row of a rule 3 table. Described by screen, role and visible label, never by fingerprint,
 * so the list is the same under every strategy. Matched to captured elements by hand.
 */
export interface FlowRow {
  id: string;
  /** The screen or state the row is judged in, as the table names it (backticks dropped). */
  state: string;
  element: string;
}

export interface CorpusFlow {
  name: string;
  rows: readonly FlowRow[];
}

/** A flow's states, each once, in the order its table first names them. */
export function flowStates(flow: CorpusFlow): string[] {
  return [...new Set(flow.rows.map((row) => row.state))];
}

export const CORPUS: Readonly<Record<AppId, CorpusApp>> = {
  actual: {
    id: 'actual',
    repository: 'https://github.com/actualbudget/actual.git',
    pin: 'e82ea4dc3594e7e0c32ba7b1039913c19e6ce9f9',
    run4Pin: { run: 4, index: 0, sha: '10a8b3486f73d46021ffda6a24bd581c5e70a8d5', date: '2026-12-09' },
    packageManager: 'yarn',
    commits: [
      { run: 2, index: 1, sha: '7f74953a5422c480e09175013ff872b9fd29500b', date: '2026-10-01' },
      { run: 2, index: 2, sha: '821caa264304b391f62216e4affa1ee5e6dc5410', date: '2026-10-03' },
      { run: 2, index: 3, sha: '1ad8477abdc432f318be27dc2fde25dde6ab0720', date: '2026-10-06' },
      { run: 2, index: 4, sha: '358823017c93dbe5bf4bd469e6b49eb2cac00cf8', date: '2026-10-09' },
      { run: 2, index: 5, sha: '52ac1f91e5b8c28311354a6faad6bed0d9ec7f8e', date: '2026-10-12' },
      { run: 2, index: 6, sha: '63180ceeabb119a9184200b04f388a6394f90073', date: '2026-10-17' },
      { run: 2, index: 7, sha: '6e68ee1de1c54cf3b8c69d17aa1c4fde219f64e2', date: '2026-10-21' },
      { run: 2, index: 8, sha: '168e174b47c0dc8a5cf4b0e9aef808371c6e393d', date: '2026-10-25' },
      { run: 2, index: 9, sha: 'd9d15c12fa41a0bb8380fab09519e0180333e146', date: '2026-10-27' },
      { run: 2, index: 10, sha: 'e82ea4dc3594e7e0c32ba7b1039913c19e6ce9f9', date: '2026-10-30' },
    ],
    forward: [
      { run: 3, index: 1, sha: '945fce10bb4b836d1b696f3baca82afa0ebe4fca', date: '2026-10-30' },
      { run: 3, index: 2, sha: '479db6081b4ad4d92524999d92a300b8e2425e91', date: '2026-11-03' },
      { run: 3, index: 3, sha: '87616c52beb92539b517f9a71cd609010430d07d', date: '2026-11-07' },
      { run: 3, index: 4, sha: '974fd9131737eba0c6288a01e5f9c977b92bc89b', date: '2026-11-09' },
      { run: 3, index: 5, sha: '414bfd31978847980a8b6dda74bf6c4e696eee5e', date: '2026-11-12' },
      { run: 3, index: 6, sha: '09cf46372a1c0bf638c45aaf0fee2fa0e62fb3e4', date: '2026-11-17' },
      { run: 3, index: 7, sha: '4feb430d5b60d946a83088a532ec11e15b9fb38f', date: '2026-11-20' },
      { run: 3, index: 8, sha: '6f339adb0fccf1c3e22f191e4989bd1cf9c0c9f5', date: '2026-11-22' },
      { run: 3, index: 9, sha: 'fde48adab61450623ae9a467c3dc983eafacf04e', date: '2026-11-26' },
      { run: 3, index: 10, sha: '567b878139e5e8eda7e78d20e24bccfe00d651a4', date: '2026-11-27' },
    ],
    buildInputs: [
      'packages/desktop-client',
      'packages/component-library',
      'packages/loot-core',
      'packages/crdt',
      'packages/plugins-service',
      'yarn.lock',
      'package.json',
    ],
    buildDirectory: '.',
    build: { env: {}, command: ['corepack', 'yarn', 'build:browser', '--skip-translations'] },
    outputDirectory: 'packages/desktop-client/build',
    viteConfig: 'packages/desktop-client/vite.config.mts',
    pluginRoot: '.',
    screens: ['/budget', '/reports', '/schedules', '/settings', '/accounts', 'first on-budget account register'],
    flow: {
      name: 'add a transaction to an account',
      rows: [
        { id: 'A1', state: 'sidebar', element: 'link: the first account under "On budget"' },
        { id: 'A2', state: 'sidebar', element: 'link: "Budget"' },
        { id: 'A3', state: 'register', element: 'button: "Add New"' },
        { id: 'A4', state: 'register', element: 'button: "Import"' },
        { id: 'A5', state: 'register', element: 'button: filter' },
        { id: 'A6', state: 'register', element: 'search input: "Search"' },
        { id: 'A7', state: 'register', element: 'button: "Account menu"' },
        { id: 'A8', state: 'register', element: 'button: "Reconcile"' },
        { id: 'A9', state: 'new transaction row', element: 'Date field' },
        { id: 'A10', state: 'new transaction row', element: 'Payee field' },
        { id: 'A11', state: 'new transaction row', element: 'Notes field' },
        { id: 'A12', state: 'new transaction row', element: 'Category field' },
        { id: 'A13', state: 'new transaction row', element: 'Payment field' },
        { id: 'A14', state: 'new transaction row', element: 'Deposit field' },
        { id: 'A15', state: 'new transaction row', element: 'button: "Add"' },
        { id: 'A16', state: 'new transaction row', element: 'button: "Cancel"' },
        { id: 'A17', state: 'payee suggestions open', element: 'the first suggested payee' },
        { id: 'A18', state: 'category suggestions open', element: 'the first suggested category' },
        { id: 'A19', state: 'after Add', element: "the new transaction's select checkbox" },
        { id: 'A20', state: 'after Add', element: "the new transaction's Payee cell" },
      ],
    },
  },
  'react-admin': {
    id: 'react-admin',
    repository: 'https://github.com/marmelab/react-admin.git',
    pin: '7845c813503898db5ec25365855f84ad7d070e56',
    run4Pin: { run: 4, index: 0, sha: '89b514dc6ff6fedf1c4e5e2ce8e54bf59745653a', date: '2026-12-07' },
    packageManager: 'yarn',
    commits: [
      { run: 2, index: 1, sha: '47890673cae903b9c5a33898c07a12ea94205b5a', date: '2026-10-02' },
      { run: 2, index: 2, sha: 'c2f0b8ffd19af658241cb10b67f0de18744136f5', date: '2026-10-11' },
      { run: 2, index: 3, sha: 'eec76175e77e1a47a7ec6471346c4f2fbdb940a1', date: '2026-10-11' },
      { run: 2, index: 4, sha: 'd19769a44762b9314e2d12a06b4b9ea9546929d9', date: '2026-10-11' },
      { run: 2, index: 5, sha: 'a66bd3ec1c279a70d13758c7ba86e72b10d25a4e', date: '2026-10-16' },
      { run: 2, index: 6, sha: 'a13cab504a42fb7888f9ede38cbc32a2e60ff69c', date: '2026-10-19' },
      { run: 2, index: 7, sha: '089ad1bf6d55500eab228f3833d12a5dbaf530cb', date: '2026-10-24' },
      { run: 2, index: 8, sha: 'fa22e2db862a6ea85941fa88cb294622c3012df4', date: '2026-10-25' },
      {
        run: 2,
        index: 9,
        sha: '679e5e17cd6803abf722acdfb0d1add34067a65f',
        date: '2026-10-25',
        lockfileOutOfStep: 'two zod entries resolving to zod@4.6.7, same checksum, are merged into one',
      },
      { run: 2, index: 10, sha: '61acd3f62174b9c2d3c1aa5856c7411d7713aaab', date: '2026-10-25' },
    ],
    forward: [
      { run: 3, index: 1, sha: 'c1e1850881f285cbe1b265850d87a2f5262478d6', date: '2026-11-01' },
      { run: 3, index: 2, sha: '1ed5b6f72c14ae3247c5760cb1f97682b2ad75dc', date: '2026-11-02' },
      { run: 3, index: 3, sha: '68bc3ee3a02400e1c2f24a9fb5e167ffbca08a05', date: '2026-11-07' },
      { run: 3, index: 4, sha: 'c99aef27f0319c5bde9cf668274d176e6d0bb15c', date: '2026-11-09' },
      { run: 3, index: 5, sha: '1dc3d281a3726aacf72dda31bfb78a2d2b3242e2', date: '2026-11-13' },
      { run: 3, index: 6, sha: '6bee747dab2e2dac8f9ca200524f20d09274fbec', date: '2026-11-17' },
      { run: 3, index: 7, sha: '751e5da79c4ed3848fc56b3ac1888a2838054b2d', date: '2026-11-19' },
      { run: 3, index: 8, sha: '7f51779ca14b6943e52c7a06c40e7f7d44ede911', date: '2026-11-23' },
      { run: 3, index: 9, sha: '3f588d31ded030c679cb60bafcb8dda0b455d1da', date: '2026-11-24' },
      { run: 3, index: 10, sha: '10255afc6a323b8928c1cb8782d991e3c8957750', date: '2026-11-24' },
    ],
    buildInputs: ['examples/demo', 'packages', 'examples/data-generator', 'yarn.lock', 'package.json'],
    buildDirectory: 'examples/demo',
    build: {
      env: { REACT_APP_DATA_PROVIDER: 'rest', NODE_ENV: 'production' },
      command: ['corepack', 'yarn', 'vite', 'build'],
    },
    outputDirectory: 'examples/demo/dist',
    viteConfig: 'examples/demo/vite.config.ts',
    pluginRoot: 'examples/demo',
    screens: ['/', '/orders', '/invoices', '/products', '/categories', '/customers', '/segments', '/reviews'],
    flow: {
      name: 'mark a pending order delivered',
      rows: [
        { id: 'R1', state: 'sidebar', element: 'menu toggle: "Sales"' },
        { id: 'R2', state: 'sidebar', element: 'link: "Orders"' },
        { id: 'R3', state: '/orders', element: 'tab: "ordered (n)"' },
        { id: 'R4', state: '/orders', element: 'tab: "delivered (n)"' },
        { id: 'R5', state: '/orders', element: 'tab: "cancelled (n)"' },
        { id: 'R6', state: '/orders', element: 'search input' },
        { id: 'R7', state: '/orders', element: 'button: add filter' },
        { id: 'R8', state: '/orders', element: 'button: columns' },
        { id: 'R9', state: '/orders', element: 'button: "Export"' },
        { id: 'R10', state: '/orders, ordered tab', element: 'the first row (its click opens the order)' },
        { id: 'R11', state: '/orders, ordered tab', element: "the first row's customer link" },
        { id: 'R12', state: '/orders/:id', element: 'button: previous order' },
        { id: 'R13', state: '/orders/:id', element: 'button: next order' },
        { id: 'R14', state: '/orders/:id', element: 'select: "Status"' },
        { id: 'R15', state: 'Status menu open', element: 'option: "delivered"' },
        { id: 'R16', state: '/orders/:id', element: 'switch: "Returned"' },
        { id: 'R17', state: '/orders/:id', element: "link: the customer's name" },
        { id: 'R18', state: '/orders/:id', element: "link: the first basket item's product" },
        { id: 'R19', state: '/orders/:id', element: 'button: "Save"' },
        { id: 'R20', state: '/orders/:id', element: 'button: "Delete"' },
      ],
    },
  },
  excalidraw: {
    id: 'excalidraw',
    repository: 'https://github.com/excalidraw/excalidraw.git',
    pin: '02fbf77ded170d9405ca7c4b94f30c4652d8278a',
    run4Pin: { run: 4, index: 0, sha: '02fbf77ded170d9405ca7c4b94f30c4652d8278a', date: '2026-12-09' },
    packageManager: 'pnpm',
    // Run 4 is Excalidraw's first.
    commits: [],
    forward: [],
    buildInputs: [
      'excalidraw-app',
      'packages/common',
      'packages/element',
      'packages/excalidraw',
      'packages/fractional-indexing',
      'packages/history',
      'packages/laser-pointer',
      'packages/math',
      'packages/sloppy',
      'public',
      'scripts/woff2',
      '.env.production',
      'tsconfig.json',
      'pnpm-lock.yaml',
      'pnpm-workspace.yaml',
      'package.json',
    ],
    buildDirectory: 'excalidraw-app',
    build: { env: {}, command: ['corepack', 'pnpm', 'build:app:docker'] },
    outputDirectory: 'excalidraw-app/build',
    viteConfig: 'excalidraw-app/vite.config.mts',
    pluginRoot: '.',
    screens: ['canvas', 'main menu open', 'help dialog', 'library open', 'rectangle selected', 'export image dialog'],
    flow: {
      name: 'draw a rectangle, style it and export it',
      rows: [
        { id: 'E1', state: 'canvas', element: 'button: "Rectangle"' },
        { id: 'E2', state: 'canvas', element: 'button: "Selection"' },
        { id: 'E3', state: 'canvas', element: 'button: "Library"' },
        { id: 'E4', state: 'canvas', element: 'button: "Undo"' },
        { id: 'E5', state: 'canvas', element: 'button: the main menu (top left, unlabelled)' },
        { id: 'E6', state: 'rectangle selected', element: 'button: the second stroke colour' },
        { id: 'E7', state: 'rectangle selected', element: 'button: the second background colour' },
        { id: 'E8', state: 'rectangle selected', element: 'radio: stroke width "Bold"' },
        { id: 'E9', state: 'rectangle selected', element: 'radio: stroke style "Dashed"' },
        { id: 'E10', state: 'rectangle selected', element: 'radio: edges "Round"' },
        { id: 'E11', state: 'rectangle selected', element: 'slider: "Opacity"' },
        { id: 'E12', state: 'rectangle selected', element: 'button: "Duplicate"' },
        { id: 'E13', state: 'rectangle selected', element: 'button: "Delete"' },
        { id: 'E14', state: 'main menu open', element: 'menu item: "Export image..."' },
        { id: 'E15', state: 'main menu open', element: 'menu item: "Save to..."' },
        { id: 'E16', state: 'main menu open', element: 'menu item: "Reset the canvas"' },
        { id: 'E17', state: 'export image dialog', element: 'checkbox: "Background"' },
        { id: 'E18', state: 'export image dialog', element: 'checkbox: "Embed scene"' },
        { id: 'E19', state: 'export image dialog', element: 'button: "Export to PNG"' },
        { id: 'E20', state: 'export image dialog', element: 'button: "Copy PNG to clipboard"' },
      ],
    },
  },
};

/**
 * The commits the runner may build while it is being written: run 4's pins (CORPUS.md, "Run 4":
 * "Before the freeze, only they are built, to smoke-test the runner"). Everything else stays
 * unbuilt by this runner until it is frozen, so it cannot be tuned on the numbers it produces.
 * Runs 2 and 3 exposed their own pins, under their own freezes.
 */
export const EXPOSED_COMMITS: Readonly<Record<AppId, string>> = {
  actual: CORPUS.actual.run4Pin.sha,
  'react-admin': CORPUS['react-admin'].run4Pin.sha,
  excalidraw: CORPUS.excalidraw.run4Pin.sha,
};

/** Every recorded commit: run 2's, run 3's, then run 4's pin. */
export function allCommits(app: CorpusApp): CorpusCommit[] {
  return [...app.commits, ...app.forward, app.run4Pin];
}

/**
 * Resolve `3:4` (run 3's fourth), `2:10`, `4:0` (run 4's pin), a sha prefix of 7 or more, or a
 * full sha to one of an app's commits, or throw. A bare index is refused: each run numbers its
 * own commits from 1.
 */
export function findCommit(app: CorpusApp, ref: string): CorpusCommit {
  const indexed = /^([234]):(\d+)$/.exec(ref);
  const matches = indexed !== null
    ? allCommits(app).filter((commit) => commit.run === Number(indexed[1]) && commit.index === Number(indexed[2]))
    : /^[0-9a-f]{7,40}$/.test(ref)
      ? allCommits(app).filter((commit) => commit.sha.startsWith(ref))
      : [];
  const [match] = matches;
  if (match === undefined || matches.length > 1) {
    const hint = /^\d+$/.test(ref) ? ` Name the run too: 2:${ref}, 3:${ref} or 4:${ref}.` : '';
    throw new Error(`${app.id}: "${ref}" names none of CORPUS.md's commits.${hint}`);
  }
  return match;
}
