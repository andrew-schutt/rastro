/**
 * @vitest-environment jsdom
 *
 * scripts/identity-spike/src/page.test.ts
 * The runner's in-page capture, on hand-written stamped DOM: every captured strategy on every
 * element, and caller reach, which run 3's runner could not record.
 */
import { describe, expect, it } from 'vitest';
import { capturePage } from './page.ts';
import { CAPTURED_STRATEGIES } from './strategies.ts';

describe('capturePage', () => {
  it("captures run 3's strategies and run 4's candidates, and whether a caller stamp is on or above each element", () => {
    document.body.innerHTML = `
      <main data-rastro-component="App">
        <div data-rastro-component="Toolbar" data-rastro-caller="Page">
          <button data-rastro-component="Button">Save</button>
        </div>
        <button data-rastro-component="Button" data-rastro-caller="App">Own</button>
        <button data-rastro-component="Button">Plain</button>
      </main>`;
    const { annotated, elements } = capturePage();

    expect(annotated).toBe(true);
    expect(elements.map((element) => element.callerStamped)).toEqual([true, true, false]);
    for (const element of elements) {
      expect(Object.keys(element.fingerprints).sort()).toEqual([...CAPTURED_STRATEGIES].sort());
      expect(Object.keys(element.parts).sort()).toEqual([...CAPTURED_STRATEGIES].sort());
    }
    expect(elements[0]?.fingerprints['qualified-chain']).toBe('App>Page:Toolbar>Button|button|"Save"');
    expect(elements[0]?.fingerprints['deep-chain']).toBe('App>Toolbar>Button|button|"Save"');
    expect(window.__rastroCorpus?.strategies).toEqual(CAPTURED_STRATEGIES);
  });
});
