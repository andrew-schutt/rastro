// scripts/identity-spike/corpus/apps.ts
// How each corpus app is entered and how each pre-registered screen is reached.
//
// The screens themselves come from manifest.ts, which is held to CORPUS.md. This file only says
// how to get to them: every route by a full load (CORPUS.md: "in its default state after
// load"), and the one screen CORPUS.md names by description rather than by route by doing what
// the description says.
import type { Page, Settle } from './browser.ts';
import type { AppId } from './manifest.ts';

export interface AppDriver {
  /** Actual needs cross-origin isolation for SharedArrayBuffer (CORPUS.md: COOP/COEP). */
  crossOriginIsolated: boolean;
  /** See `PageOptions.bypassServiceWorker`: true where the service worker is only a cache. */
  bypassServiceWorker: boolean;
  /** From a fresh browser context to the app's first screen, signed in or demo started. */
  enter: (page: Page, base: string) => Promise<void>;
  /** Reach one of manifest.ts's screens. */
  open: (page: Page, base: string, screen: string) => Promise<Settle>;
}

/** An in-page expression for the first button whose trimmed text is exactly `label`. */
export const button = (label: string) =>
  `[...document.querySelectorAll('button')].find((b) => b.textContent.trim() === ${JSON.stringify(label)})`;

async function expectLocation(page: Page, test: string, what: string): Promise<void> {
  const ok = await page.evaluate<boolean>(test);
  if (!ok) throw new Error(`${what} (at ${await page.evaluate<string>('location.href')})`);
}

/**
 * Actual's first account listed under "On budget", as an in-page expression. The sidebar lists
 * the section's link, then its accounts, so it is the first account link after the section's.
 * The register screen and rule 3's flow (row A1) both open it, so there is one definition.
 */
export const FIRST_ON_BUDGET_ACCOUNT = `(() => {
  const links = [...document.querySelectorAll('a[href^="/accounts/"]')];
  const section = links.findIndex((a) => a.getAttribute('href') === '/accounts/onbudget');
  const first = links.slice(section + 1)[0];
  return section === -1 || !first || first.getAttribute('href') === '/accounts/offbudget' ? null : first;
})()`;

/** The route of one account's register. */
export const ACCOUNT_REGISTER = `/^\\/accounts\\/[0-9a-f-]{36}$/.test(location.pathname)`;

const actual: AppDriver = {
  crossOriginIsolated: true,
  bypassServiceWorker: true,
  enter: async (page, base) => {
    await page.goto(`${base}/`);
    await page.waitFor(button('Try the demo'), 'the welcome screen');
    // CORPUS.md: "Try the demo" (no server).
    await page.click(button('Try the demo'));
    await page.settle();
    await expectLocation(page, `location.pathname === '/budget'`, 'Try the demo did not open the budget');
  },
  open: async (page, base, screen) => {
    if (screen.startsWith('/')) return page.goto(`${base}${screen}`);
    if (screen !== 'first on-budget account register') throw new Error(`actual: no driver for ${screen}`);
    // "The register of the first account listed under 'On budget'", clicked as a user would
    // open it, after the budget's own full load.
    await page.goto(`${base}/budget`);
    await page.click(FIRST_ON_BUDGET_ACCOUNT);
    const settled = await page.settle();
    await expectLocation(page, ACCOUNT_REGISTER, 'the first on-budget account did not open its register');
    return settled;
  },
};

export const SIGNED_IN = `document.querySelector('.RaLayout-appFrame') && !document.querySelector('input[name=username]')`;

const reactAdmin: AppDriver = {
  crossOriginIsolated: false,
  // Its service worker is Mock Service Worker: the demo's backend, not a cache.
  bypassServiceWorker: false,
  enter: async (page, base) => {
    await page.goto(`${base}/`);
    await page.waitFor(`document.querySelector('input[name=username]')`, 'the login form');
    // CORPUS.md: sign-in accepts any credentials.
    for (const [field, value] of [['username', 'demo'], ['password', 'demo']] as const) {
      await page.click(`document.querySelector('input[name=${field}]')`);
      await page.type(value);
    }
    await page.click(button('Sign in'));
    // Not the URL: once signed in, the demo can render its whole layout while the hash still
    // reads #/login. The layout appearing, and the form going, is what signed in looks like.
    await page.waitFor(SIGNED_IN, 'sign-in to complete');
    await page.settle();
  },
  // The demo routes by hash, and a hash change is a same-document navigation, not a load.
  // CORPUS.md captures each screen "in its default state after load", so every screen is
  // reached through about:blank, which makes the next navigation a real load.
  open: async (page, base, screen) => {
    await page.goto('about:blank');
    const settled = await page.goto(`${base}/#${screen}`);
    await page.waitFor(SIGNED_IN, `${screen} to render signed in`);
    return settled;
  },
};

/** An in-page expression for the first element whose `aria-label` is exactly `label`. */
export const labelled = (label: string) => `document.querySelector(${JSON.stringify(`[aria-label="${label}"]`)})`;

/** Excalidraw's main menu trigger, top left. It has no accessible name. */
export const EXCALIDRAW_MAIN_MENU = `document.querySelector('[data-testid="main-menu-trigger"]')`;
/** The toolbar, rendered once the editor has mounted. */
export const EXCALIDRAW_READY = `Boolean(${labelled('Rectangle')})`;
/** A shape is selected once its properties panel offers to delete it. */
export const EXCALIDRAW_SELECTED = `Boolean(${labelled('Delete')})`;
/** CORPUS.md, "Run 4": the rectangle every Excalidraw state that needs one draws, in viewport px. */
export const EXCALIDRAW_RECTANGLE = { from: { x: 500, y: 300 }, to: { x: 700, y: 450 } } as const;

/** Pick the Rectangle tool and drag one rectangle out. Excalidraw selects what it just drew. */
export async function drawRectangle(page: Page): Promise<void> {
  await page.click(labelled('Rectangle'));
  await page.drag(EXCALIDRAW_RECTANGLE.from, EXCALIDRAW_RECTANGLE.to);
  await page.settle();
  await expectLocation(page, EXCALIDRAW_SELECTED, 'the rectangle was not drawn and selected');
}

/**
 * Excalidraw is one route. Its screens are states reached from a fresh canvas. The app restores
 * its last scene from browser storage, so each starts by clearing the origin from about:blank:
 * a screen never sees what an earlier one drew.
 */
async function freshCanvas(page: Page, base: string): Promise<Settle> {
  await page.goto('about:blank');
  await page.clearOrigin(base);
  const settled = await page.goto(`${base}/`);
  await page.waitFor(EXCALIDRAW_READY, 'the editor to render');
  return settled;
}

const excalidraw: AppDriver = {
  crossOriginIsolated: false,
  // Its service worker is Workbox's precache: a cache, as Actual's is.
  bypassServiceWorker: true,
  enter: async (page, base) => {
    await freshCanvas(page, base);
  },
  open: async (page, base, screen) => {
    const fresh = await freshCanvas(page, base);
    switch (screen) {
      case 'canvas':
        return fresh;
      case 'main menu open':
        await page.click(EXCALIDRAW_MAIN_MENU);
        await page.waitFor(labelled('Export image...'), 'the main menu to open');
        break;
      case 'help dialog':
        await page.click(`document.querySelector('.help-icon')`);
        await page.waitFor(`document.querySelector('.HelpDialog')`, 'the help dialog to open');
        break;
      case 'library open':
        await page.click(labelled('Library'));
        await page.waitFor(`document.querySelector('.layer-ui__library')`, 'the library to open');
        break;
      case 'rectangle selected':
        await drawRectangle(page);
        break;
      case 'export image dialog':
        await drawRectangle(page);
        await page.click(EXCALIDRAW_MAIN_MENU);
        await page.waitFor(labelled('Export image...'), 'the main menu to open');
        await page.click(labelled('Export image...'));
        await page.waitFor(labelled('Export to PNG'), 'the export image dialog to open');
        break;
      default:
        throw new Error(`excalidraw: no driver for ${screen}`);
    }
    return page.settle();
  },
};

export const DRIVERS: Readonly<Record<AppId, AppDriver>> = { actual, 'react-admin': reactAdmin, excalidraw };
