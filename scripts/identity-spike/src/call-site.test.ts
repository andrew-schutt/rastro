// scripts/identity-spike/src/call-site.test.ts
// @vitest-environment jsdom
// Run 3's chain (call-site.ts) on hand-written stamped DOM. The real renders, through the
// plugins, are the continuity smoke test's `spread-primitive` and `spread-library` scenarios.
import { attributeChain, fingerprint } from 'rastro-core';
import { describe, expect, it } from 'vitest';
import { callSiteChain, callSiteParts, deepChainParts, qualifiedChainParts, RUN_4_DEPTH, unqualified } from './call-site.ts';

function render(html: string): Element {
  document.body.innerHTML = html;
  const target = document.querySelector('[data-target]');
  if (target === null) throw new Error('no [data-target] in the fixture');
  return target;
}

describe('callSiteChain', () => {
  it('qualifies a component with the caller that spread its props onto a host element, in one name', () => {
    const el = render(`
      <div data-rastro-component="Grid">
        <div data-rastro-component="View" data-rastro-caller="SelectCell">
          <button data-rastro-component="Button" data-target>x</button>
        </div>
      </div>`);
    expect(callSiteChain(el)).toEqual(['Grid', 'SelectCell:View', 'Button']);
  });

  it('is attributeChain where no caller stamp reached the DOM', () => {
    const el = render(`
      <main data-rastro-component="App"><section data-rastro-component="Page">
        <button data-rastro-component="Save" data-target>Save</button>
      </section></main>`);
    expect(callSiteChain(el)).toEqual(attributeChain(el));
    expect(callSiteParts(el).fingerprint).toBe(fingerprint(el));
  });

  // The reason for the qualified name: one slot per component, as attributeChain counts.
  it('reaches exactly as far up as attributeChain, callers or not', () => {
    const el = render(`
      <div data-rastro-component="Root">
        <div data-rastro-component="D" data-rastro-caller="DCaller">
          <div data-rastro-component="C" data-rastro-caller="CCaller">
            <div data-rastro-component="B" data-rastro-caller="BCaller">
              <button data-rastro-component="A" data-rastro-caller="ACaller" data-target>Go</button>
            </div>
          </div>
        </div>
      </div>`);
    expect(attributeChain(el)).toEqual(['D', 'C', 'B', 'A']);
    expect(callSiteChain(el)).toEqual(['DCaller:D', 'CCaller:C', 'BCaller:B', 'ACaller:A']);
  });

  it("qualifies the element's own component", () => {
    const el = render(`<button data-rastro-component="Button" data-rastro-caller="Toolbar" data-target>Go</button>`);
    expect(callSiteChain(el)).toEqual(['Toolbar:Button']);
  });

  it("takes a run's caller from its outermost element that has one, through unstamped elements", () => {
    const el = render(`
      <div data-rastro-component="View" data-rastro-caller="SelectCell">
        <span>
          <div data-rastro-component="View" data-rastro-caller="Inner">
            <div data-rastro-component="View">
              <button data-rastro-component="View" data-target>Go</button>
            </div>
          </div>
        </span>
      </div>`);
    expect(callSiteChain(el)).toEqual(['SelectCell:View']);
  });

  it('reads the last run to its outermost element even when the cap is full', () => {
    const el = render(`
      <div data-rastro-component="D" data-rastro-caller="Late">
        <div data-rastro-component="D">
          <div data-rastro-component="C"><div data-rastro-component="B">
            <button data-rastro-component="A" data-target>Go</button>
          </div></div>
        </div>
      </div>`);
    expect(callSiteChain(el)).toEqual(['Late:D', 'C', 'B', 'A']);
  });

  it('adds no qualifier for a NOISE caller, or a component calling itself', () => {
    const el = render(`
      <div data-rastro-component="Tree" data-rastro-caller="Tree">
        <button data-rastro-component="Button" data-rastro-caller="QueryClientProvider" data-target>Go</button>
      </div>`);
    expect(callSiteChain(el)).toEqual(['Tree', 'Button']);
  });

  it('skips a NOISE component with its caller, as attributeChain skips it', () => {
    const el = render(`
      <div data-rastro-component="App">
        <div data-rastro-component="ThemeProvider" data-rastro-caller="App">
          <button data-rastro-component="Button" data-target>Go</button>
        </div>
      </div>`);
    expect(callSiteChain(el)).toEqual(['App', 'Button']);
  });

  // A library component (node_modules) spreading the props an app component gave it: no host
  // stamp reaches its DOM, and the caller is all there is.
  it('names the caller on a library element that carries no component stamp', () => {
    const el = render(`
      <section data-rastro-component="OrderList">
        <div class="MuiToolbar">
          <button class="MuiButton" data-rastro-caller="OrderActions" data-target>Ship</button>
        </div>
      </section>`);
    expect(attributeChain(el)).toEqual(['OrderList']);
    expect(callSiteChain(el)).toEqual(['OrderList', 'OrderActions']);
  });

  it('collapses a library caller into the same component written just above it', () => {
    const el = render(`
      <section data-rastro-component="OrderList">
        <button class="MuiButton" data-rastro-caller="OrderList" data-target>Ship</button>
      </section>`);
    expect(callSiteChain(el)).toEqual(['OrderList']);
  });

  it('is empty without stamps, and the fingerprint says unknown, as fingerprint() does', () => {
    const el = render(`<button data-target>Go</button>`);
    expect(callSiteChain(el)).toEqual([]);
    expect(callSiteParts(el)).toEqual({ fingerprint: 'unknown|button|"Go"', role: 'button', name: 'Go' });
  });

  it('honours the override, as fingerprint() does', () => {
    const el = render(`<div data-telemetry-id="checkout"><button data-rastro-caller="X" data-target>Go</button></div>`);
    expect(callSiteParts(el)).toEqual({ fingerprint: 'id:checkout', role: 'button' });
  });

  it('composes chain, role and name with their parts', () => {
    const el = render(`<div data-rastro-component="View" data-rastro-caller="SelectCell"><input type="checkbox" aria-label="Pick" data-target /></div>`);
    expect(callSiteParts(el)).toEqual({ fingerprint: 'SelectCell:View|input:checkbox|"Pick"', role: 'input:checkbox', chain: 'SelectCell:View', name: 'Pick' });
  });
});

// Run 4's two candidates (docs/VALIDATION-PLAN.md §3.2, "Run 4").
describe("run 4: A, the deep chain, and B, the qualified chain", () => {
  const ten = (attrs: (i: number) => string) =>
    Array.from({ length: 10 }, (_, i) => `<div data-rastro-component="C${i}" ${attrs(i)}>`).join('') +
    '<button data-target>Go</button>' +
    '</div>'.repeat(10);

  it('A is attributeChain at a cap of 8, composed as fingerprint() composes it', () => {
    const el = render(ten(() => ''));
    expect(attributeChain(el)).toEqual(['C6', 'C7', 'C8', 'C9']);
    expect(deepChainParts(el)).toEqual({
      fingerprint: 'C2>C3>C4>C5>C6>C7>C8>C9|button|"Go"',
      role: 'button',
      chain: 'C2>C3>C4>C5>C6>C7>C8>C9',
      name: 'Go',
    });
  });

  it('B qualifies each of the same 8 names', () => {
    const el = render(ten((i) => `data-rastro-caller="K${i}"`));
    expect(qualifiedChainParts(el).chain).toBe('K2:C2>K3:C3>K4:C4>K5:C5>K6:C6>K7:C7>K8:C8>K9:C9');
  });

  // The one run 3 rule B drops.
  it('B adds nothing for a caller on an element with no component stamp', () => {
    const el = render(`
      <section data-rastro-component="OrderList">
        <button class="MuiButton" data-rastro-caller="OrderActions" data-target>Ship</button>
      </section>`);
    expect(callSiteChain(el)).toEqual(['OrderList', 'OrderActions']);
    expect(qualifiedChainParts(el).chain).toBe('OrderList');
    expect(deepChainParts(el).chain).toBe('OrderList');
  });

  it('both honour the override, and say unknown without stamps', () => {
    expect(deepChainParts(render(`<div data-telemetry-id="x"><button data-target>Go</button></div>`))).toEqual({ fingerprint: 'id:x', role: 'button' });
    expect(qualifiedChainParts(render(`<button data-rastro-caller="X" data-target>Go</button>`)).fingerprint).toBe('unknown|button|"Go"');
  });

  it('B is A on a document with no caller stamps, as on the as-shipped build', () => {
    const el = render(ten(() => ''));
    expect(qualifiedChainParts(el)).toEqual(deepChainParts(el));
  });

  // The enforcement the pre-registration asks for: comparing B with A compares the caller alone.
  it('B with its qualifiers removed is A, on random stamped trees', () => {
    let seed = 7;
    const random = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
    const names = ['App', 'Grid', 'View', 'Button', 'ThemeProvider', 'QueryClientProvider', ''];
    const pick = () => names[Math.floor(random() * names.length)]!;
    for (let trial = 0; trial < 500; trial += 1) {
      const depth = 1 + Math.floor(random() * 14);
      let html = '<button data-target>Go</button>';
      for (let i = 0; i < depth; i += 1) {
        const component = random() < 0.75 ? ` data-rastro-component="${pick()}"` : '';
        const caller = random() < 0.5 ? ` data-rastro-caller="${pick()}"` : '';
        html = `<div${component}${caller}>${html}</div>`;
      }
      const el = render(html);
      const a = attributeChain(el, RUN_4_DEPTH);
      const b = callSiteChain(el, { max: RUN_4_DEPTH, libraryCallers: false });
      expect(unqualified(b), html).toEqual(a);
      expect(deepChainParts(el).chain ?? '', html).toBe(a.join('>'));
    }
  });
});
