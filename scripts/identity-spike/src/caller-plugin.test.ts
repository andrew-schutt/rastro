// scripts/identity-spike/src/caller-plugin.test.ts
// Run 3's caller stamps (caller-plugin.ts), transform in, source out.
import { transformSync, type PluginItem } from '@babel/core';
import rastroComponentAnnotate from 'babel-plugin-rastro';
import { describe, expect, it } from 'vitest';
import rastroCorpusCallers from './caller-plugin.ts';
import rastroCorpusSites from './site-plugin.ts';

function stamped(source: string, plugins: PluginItem[] = [rastroCorpusCallers], filename = '/repo/src/Cell.tsx'): string {
  return (
    transformSync(source, {
      filename,
      cwd: '/repo',
      babelrc: false,
      configFile: false,
      parserOpts: { plugins: ['jsx', 'typescript'] },
      plugins,
    })?.code ?? ''
  );
}

const callers = (out: string): string[] => [...out.matchAll(/data-rastro-caller="([^"]*)"/g)].map((m) => m[1] ?? '');

describe('rastro-corpus-callers', () => {
  it('stamps a component element with the component that wrote it', () => {
    expect(stamped(`function SelectCell() { return <View />; }`)).toContain('<View data-rastro-caller="SelectCell" />');
  });

  it('leaves host elements alone: the host stamps already name their writer', () => {
    expect(callers(stamped(`function SelectCell() { return <div><span /></div>; }`))).toEqual([]);
  });

  it('stamps member-expression components', () => {
    expect(stamped(`function Menu() { return <Popover.Content />; }`)).toContain('<Popover.Content data-rastro-caller="Menu" />');
  });

  it('leaves fragments alone, in every spelling: React drops their props', () => {
    const out = stamped(`function List() { return <Fragment><React.Fragment><><Item /></></React.Fragment></Fragment>; }`);
    expect(callers(out)).toEqual(['List']);
  });

  it('leaves JSX outside any named component alone, as the host stamps do', () => {
    expect(callers(stamped(`export const icon = <Icon />; const render = () => <Item />;`))).toEqual([]);
  });

  it('names the component, not a lowercase helper inside it', () => {
    expect(callers(stamped(`function Table() { const row = () => <Row />; return <tbody>{row()}</tbody>; }`))).toEqual(['Table']);
  });

  // The nearest call site wins because the stamp comes after any spread.
  it('appends, so a spread before it is overridden', () => {
    expect(stamped(`function Inner(props) { return <View {...props} />; }`)).toContain('<View {...props} data-rastro-caller="Inner" />');
  });

  it('leaves an attribute already written alone, so a double transform adds nothing', () => {
    const once = stamped(`function A() { return <B />; }`);
    expect(callers(stamped(once))).toEqual(['A']);
    expect(callers(stamped(`function A() { return <B data-rastro-caller="X" />; }`))).toEqual(['X']);
  });

  it('skips files that are not .jsx/.tsx', () => {
    expect(callers(stamped(`function A() { return <B />; }`, [rastroCorpusCallers], '/repo/src/a.ts'))).toEqual([]);
  });

  // The corpus order: rastro's stamps, then the sites, then the callers. The site plugin wraps
  // every JSX element in a call before this runs, and no owner may move.
  it('stamps through the site wrapping, in the corpus order, and leaves host stamps as they were', () => {
    const out = stamped(`function SelectCell() { return <div><View /></div>; }`, [
      rastroComponentAnnotate,
      [rastroCorpusSites, { root: '/repo' }],
      rastroCorpusCallers,
    ]);
    expect(out).toContain('data-rastro-component="SelectCell"');
    expect(out).toMatch(/_rastroSite\(<View data-rastro-caller="SelectCell" \/>/);
    expect(callers(out)).toEqual(['SelectCell']);
  });
});
