// scripts/identity-spike/src/caller-plugin.ts
// Run 3's candidate stamps (docs/VALIDATION-PLAN.md §3.2, "Run 3"): every component element a
// named component writes is stamped with that component's name, `data-rastro-caller="<owner>"`.
// Measurement-only, and lives here until the candidate passes. Nothing in the published packages
// changes for run 3.
//
// What it adds to `babel-plugin-rastro`'s host stamps. A host stamp names the component that
// wrote a DOM element, so a `View` div reads `View` wherever it is used. The caller stamp is a
// prop on `<View>`, naming the component that wrote `<View>`. It reaches the DOM only where a
// component spreads unknown props onto a host element, and there the call-site chain
// (call-site.ts) reads `SelectCell:View`.
//
// - **Component elements only:** a capitalised or member-expression name, except fragments.
//   React keeps only a fragment's children, so a prop on one is dropped (and warned about).
// - **The owner is the plugin's own** (`owningComponent`), imported rather than copied, so the
//   caller names exactly the components the host stamps name. JSX outside any named component
//   is left alone, as the host stamps leave it.
// - **Appended.** Where props pass through several components (`<Outer>` → `<Inner {...props}>`
//   → `<div {...props}>`), each later spread is overridden by the stamp after it, so the nearest
//   call site wins, as it does for host stamps. An attribute already written is left alone, so a
//   double transform adds nothing.
// - **In `Program.enter`,** before a compiler hoists `.map()` callbacks out of their component,
//   for the reason `babel-plugin-rastro` gives. Listed after the site plugin in each build, it
//   sees JSX the site plugin has wrapped in a call, which leaves every owner where it was.
import type { NodePath, PluginObj, PluginPass, types as BabelTypes } from '@babel/core';
import { owningComponent } from 'babel-plugin-rastro';
import { CALLER_ATTRIBUTE } from './fiber.ts';

const JSX_EXTENSIONS = /\.[jt]sx$/;

/** `<Fragment>`, `<React.Fragment>`, or any `<X.Fragment>`. */
function isFragment(name: BabelTypes.JSXOpeningElement['name']): boolean {
  if (name.type === 'JSXIdentifier') return name.name === 'Fragment';
  return name.type === 'JSXMemberExpression' && name.property.name === 'Fragment';
}

/** React's rule: a capitalised identifier or any member expression is a component. */
export function isComponentElement(name: BabelTypes.JSXOpeningElement['name']): boolean {
  if (isFragment(name)) return false;
  if (name.type === 'JSXMemberExpression') return true;
  if (name.type !== 'JSXIdentifier') return false; // `<svg:rect>`, a namespaced host name
  const first = name.name[0];
  return first !== undefined && first >= 'A' && first <= 'Z';
}

function hasAttribute(element: BabelTypes.JSXOpeningElement, attribute: string): boolean {
  return element.attributes.some(
    (attr) => attr.type === 'JSXAttribute' && attr.name.type === 'JSXIdentifier' && attr.name.name === attribute,
  );
}

export default function rastroCorpusCallers(babel: { types: typeof BabelTypes }): PluginObj<PluginPass> {
  const t = babel.types;
  return {
    name: 'rastro-corpus-callers',
    visitor: {
      Program: {
        enter(program, state) {
          const filename = state.filename;
          if (filename === undefined || !JSX_EXTENSIONS.test(filename)) return;
          program.traverse({
            JSXOpeningElement(path: NodePath<BabelTypes.JSXOpeningElement>) {
              if (!isComponentElement(path.node.name) || hasAttribute(path.node, CALLER_ATTRIBUTE)) return;
              const owner = owningComponent(path);
              if (owner === null) return;
              path.node.attributes.push(t.jsxAttribute(t.jsxIdentifier(CALLER_ATTRIBUTE), t.stringLiteral(owner.name)));
            },
          });
        },
      },
    },
  };
}
