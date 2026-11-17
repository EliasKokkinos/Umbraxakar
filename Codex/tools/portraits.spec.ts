import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { headSquare, imageStem, nameIndex, readOverrides, readStem } from './portraits';

const RECORDS = [
  { id: 'the-panion-seer-thetas', aliases: ['The Panion Seer / Thetas', 'The Panion Seer', 'Thetas'] },
  { id: 'silchas-ruin', aliases: ['Silchas Ruin'] },
  { id: 'kazz-davore', aliases: ["Kazz D'avore"] },
  { id: 'the-crippled-god', aliases: ['The Crippled God'] },
];

const index = nameIndex(RECORDS);

function folderWith(...files: string[]): string {
  const dir = mkdtempSync(join(tmpdir(), 'codex-portraits-'));
  for (const file of files) writeFileSync(join(dir, file), 'not really an image');
  return dir;
}

describe('nameIndex', () => {
  it('matches the id itself', () => {
    expect(index['thepanionseerthetas']).toBe('the-panion-seer-thetas');
  });

  it('matches any alias, so a file can be named for who the table calls them', () => {
    expect(index['thetas']).toBe('the-panion-seer-thetas');
    expect(index['thepanionseer']).toBe('the-panion-seer-thetas');
  });

  it('matches with or without a leading article', () => {
    expect(index['thecrippledgod']).toBe('the-crippled-god');
    expect(index['crippledgod']).toBe('the-crippled-god');
  });
});

describe('readOverrides', () => {
  it('accepts any sensible spelling of a name', () => {
    const dir = folderWith('Silchas Ruin.jpg', 'silchas-ruin.png');
    const { found } = readOverrides(dir, index);
    expect(found['silchas-ruin']).toBeDefined();
  });

  it('ignores case, spaces, apostrophes and punctuation', () => {
    const dir = folderWith("Kazz D'avore.webp");
    expect(readOverrides(dir, index).found['kazz-davore']).toBeDefined();
  });

  it('accepts an alias as a filename', () => {
    const dir = folderWith('Thetas.png');
    expect(readOverrides(dir, index).found['the-panion-seer-thetas']).toBeDefined();
  });

  it('reports a file that matches nobody rather than ignoring it', () => {
    // A misspelled filename that silently does nothing is worse than being told about.
    const dir = folderWith('Silhcas Ruin.jpg', 'Silchas Ruin.jpg');
    const { found, unmatched } = readOverrides(dir, index);
    expect(found['silchas-ruin']).toBeDefined();
    expect(unmatched).toEqual(['Silhcas Ruin.jpg']);
  });

  it('skips files that are not images, so a README can live in the folder', () => {
    const dir = folderWith('README.md', 'Thumbs.db', 'Silchas Ruin.jpg');
    const { found, unmatched } = readOverrides(dir, index);
    expect(Object.keys(found)).toEqual(['silchas-ruin']);
    expect(unmatched).toEqual([]);
  });

  it('returns nothing for a folder that does not exist yet', () => {
    const { found, unmatched } = readOverrides(join(tmpdir(), 'codex-no-such-folder-xyz'), index);
    expect(found).toEqual({});
    expect(unmatched).toEqual([]);
  });
});

describe('readStem', () => {
  it('reads a bare name as the primary picture', () => {
    expect(readStem('Lady Envy')).toEqual({ name: 'Lady Envy', index: 0 });
  });

  it('reads every separator the DM might type for a second picture', () => {
    for (const stem of ['Lady Envy 2', 'Lady Envy-2', 'Lady Envy_2', 'Lady Envy (2)', 'Lady Envy2']) {
      expect(readStem(stem)).toEqual({ name: 'Lady Envy', index: 1 });
    }
  });

  it('does not mistake a name that ends in a digit for a numbered picture', () => {
    // Col 911 is a record. `Col 911.jpg` is his primary picture, not Col's 911th.
    expect(readStem('Col 911')).toEqual({ name: 'Col 911', index: 0 });
    expect(readStem('ACL 911')).toEqual({ name: 'ACL 911', index: 0 });
  });

  it('treats a trailing 1 as part of the name, since numbering starts at 2', () => {
    expect(readStem('Varick 1')).toEqual({ name: 'Varick 1', index: 0 });
  });
});

describe('imageStem', () => {
  it('leaves the primary unsuffixed so existing paths do not move', () => {
    expect(imageStem('draconus', 0)).toBe('draconus');
    expect(imageStem('draconus', 1)).toBe('draconus-2');
    expect(imageStem('draconus', 3)).toBe('draconus-4');
  });
});

describe('readOverrides with galleries', () => {
  it('places a numbered file after the primary', () => {
    const dir = folderWith('Silchas Ruin.jpg', 'Silchas Ruin 2.png', 'Silchas Ruin (3).webp');
    const { found } = readOverrides(dir, index);
    expect(found['silchas-ruin']).toHaveLength(3);
    expect(found['silchas-ruin'][0]).toContain('Silchas Ruin.jpg');
    expect(found['silchas-ruin'][1]).toContain('Silchas Ruin 2.png');
    expect(found['silchas-ruin'][2]).toContain('Silchas Ruin (3).webp');
  });

  it('accepts a numbered file with no primary beside it', () => {
    const dir = folderWith('Thetas 2.jpg');
    const { found } = readOverrides(dir, index);
    expect(found['the-panion-seer-thetas'][1]).toContain('Thetas 2.jpg');
    expect(found['the-panion-seer-thetas'][0]).toBeUndefined();
  });
});

describe('headSquare', () => {
  it('takes a head-sized square near the top of a standing figure', () => {
    // Liara is 1920x3222. A centred square of that is a picture of her waist.
    const { side, top, left } = headSquare(1920, 3222);
    expect(side).toBeLessThan(1920);
    expect(top).toBeLessThan(3222 * 0.1);
    expect(left).toBe(Math.round((1920 - side) / 2));
  });

  it('takes the largest square from a landscape image', () => {
    const { side, top } = headSquare(1920, 1252);
    expect(side).toBe(1252);
    expect(top).toBe(0);
  });

  it('never asks for a crop outside the image', () => {
    for (const [w, h] of [[400, 400], [100, 2000], [2000, 100], [1, 1]] as const) {
      const c = headSquare(w, h);
      expect(c.left + c.side).toBeLessThanOrEqual(w);
      expect(c.top + c.side).toBeLessThanOrEqual(h);
      expect(c.side).toBeGreaterThan(0);
    }
  });
});
