import { describe, expect, it } from 'vitest';
import { actionChips, readSkillsText, skillsText } from './describe';
import { parseStatBlock } from './statblock';
import { ARCHIVE_BLOCK, PLAIN_2014 } from './testing';
import { Monster } from './monster';

const of = (text: string): Monster => ({ ...parseStatBlock(text).monster, id: 'm', updatedAt: '' });

describe('actionChips', () => {
  it('says what a press will roll', () => {
    const raider = of(PLAIN_2014);
    const knife = raider.actions.find((a) => a.name === 'Hook Knife')!;
    expect(actionChips(raider, knife)).toEqual(['+4 to hit', '1d6 + 2 slashing']);
  });

  it('names the attacks of a multiattack and the save of a breath', () => {
    const warden = of(ARCHIVE_BLOCK);
    const multi = warden.actions.find((a) => a.name === 'Multiattack')!;
    expect(actionChips(warden, multi)[0]).toMatch(/^\d× /);
    const saving = warden.actions.find((a) => a.save)!;
    expect(actionChips(warden, saving).some((c) => /^DC \d+ [A-Z][a-z]{2} save/.test(c))).toBe(true);
  });
});

describe('skills text', () => {
  it('round-trips', () => {
    const skills = [
      { name: 'Perception', bonus: 7 },
      { name: 'Stealth', bonus: -1 },
    ];
    expect(skillsText(skills)).toBe('Perception +7, Stealth −1');
    expect(readSkillsText(skillsText(skills))).toEqual(skills);
  });

  it('drops what has no bonus and keeps one of each', () => {
    expect(readSkillsText('Athletics +5; arcana, Athletics +2, Sleight of Hand + 4')).toEqual([
      { name: 'Athletics', bonus: 5 },
      { name: 'Sleight of Hand', bonus: 4 },
    ]);
  });
});
