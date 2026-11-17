import { describe, expect, it } from 'vitest';
import catalogueJson from '../../../public/forge.json';
import { ladderTotal, validateCatalogue, type Catalogue } from './catalogue';

const catalogue = catalogueJson as unknown as Catalogue;

describe('the catalogue that ships', () => {
  it('breaks none of the house rules', () => {
    expect(validateCatalogue(catalogue)).toEqual([]);
  });

  it('has no Chaos warren, and marks the one Chaos material unusable', () => {
    expect(catalogue.warrens.some((w) => /chaos/i.test(w.name))).toBe(false);
    const metal = catalogue.materials.find((m) => /chaos/i.test(m.name));
    expect(metal?.usable).toBe(false);
    expect(metal?.standing).toBe('unusable');
  });

  it('is set in the castle, with Morgran at the anvil and Sam at the bench', () => {
    expect(catalogue.forges[0].id).toBe('castle');
    expect(catalogue.forges[0].warrens).toEqual(['draconus', 'kurald-galain', 'starvald-demelain']);
    expect(catalogue.smiths[0].name).toBe('Morgran Lightforge');
    expect(catalogue.enchanters[0].name).toBe('Samuel Yellin');
  });

  it("sums Morgran's ladder to the +16 on his sheet", () => {
    expect(ladderTotal(catalogue.smiths[0].ladder)).toBe(16);
  });

  it('knows otataral is not for the forge', () => {
    const otataral = catalogue.materials.find((m) => m.id === 'otataral');
    expect(otataral?.usable).toBe(false);
    expect(otataral?.standing).toBe('not-for-the-forge');
  });
});

describe('validateCatalogue', () => {
  it('refuses a Chaos warren', () => {
    const bad: Catalogue = {
      ...catalogue,
      warrens: [...catalogue.warrens, { id: 'chaos', name: 'Chaos', aspect: 'Unmaking' }],
    };
    expect(validateCatalogue(bad)).toEqual([
      'Warren "Chaos": Chaos is not a warren an enchantment may draw on.',
    ]);
  });

  it('refuses a favour to a warren that does not exist', () => {
    const bad: Catalogue = {
      ...catalogue,
      materials: [
        ...catalogue.materials,
        { id: 'x', name: 'x', kind: 'metal', standing: 'common', favours: ['no-such'], usable: true },
      ],
    };
    expect(validateCatalogue(bad)[0]).toMatch(/favours unknown warren "no-such"/);
  });

  it('refuses a catalogue with no master enchanter', () => {
    const bad: Catalogue = {
      ...catalogue,
      enchanters: catalogue.enchanters.map((e) => ({ ...e, master: false })),
    };
    expect(validateCatalogue(bad)).toContain('No master enchanter: nothing could ever be studied.');
  });
});
