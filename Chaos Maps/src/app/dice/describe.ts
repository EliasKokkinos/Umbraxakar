/**
 * Words for the DM's screens: an action as short chips, and the skills line as one editable
 * string. Plain data, no Angular; nothing here goes to the TV.
 */

import { ABILITY_NAMES, Monster, MonsterAction, Skill, signed } from './monster';

const SHORT: Record<string, string> = {
  str: 'Str',
  dex: 'Dex',
  con: 'Con',
  int: 'Int',
  wis: 'Wis',
  cha: 'Cha',
};

/** "+16 to hit", "4d12 + 12 slashing", "DC 21 Con save, half", "3× Frost Blade", "Recharge 5–6". */
export function actionChips(monster: Monster, action: MonsterAction): string[] {
  const chips: string[] = [];
  for (const ref of action.multi) {
    const target = monster.actions.find((a) => a.id === ref.action);
    if (target) chips.push(`${ref.count}× ${target.name || 'unnamed'}`);
  }
  if (action.attack !== null) chips.push(`${signed(action.attack)} to hit`);
  for (const d of action.damage) chips.push(d.type ? `${d.formula} ${d.type}` : d.formula);
  if (action.save) chips.push(`DC ${action.save.dc} ${SHORT[action.save.ability]} save${action.save.half ? ', half' : ''}`);
  if (action.recharge) chips.push(/^\d/.test(action.recharge) ? `Recharge ${action.recharge}` : `Recharges ${action.recharge}`);
  if (action.uses) chips.push(action.uses);
  return chips;
}

/** A save named in full, for a title: "Constitution". */
export function abilityName(key: keyof typeof ABILITY_NAMES): string {
  return ABILITY_NAMES[key];
}

/** "Perception +7, Stealth +5". */
export function skillsText(skills: readonly Skill[]): string {
  return skills.map((s) => `${s.name} ${signed(s.bonus)}`).join(', ');
}

/** Read the skills line back. Entries without a bonus are dropped. */
export function readSkillsText(text: string): Skill[] {
  const out: Skill[] = [];
  for (const raw of text.split(/[,;\n]/)) {
    const m = /^\s*([A-Za-z][A-Za-z '’-]{0,39}?)\s*([+\-−–]\s*\d{1,2})\s*$/.exec(raw);
    if (!m) continue;
    const bonus = Number(m[2].replace(/\s/g, '').replace(/[−–]/, '-'));
    const name = m[1].trim();
    if (!out.some((s) => s.name.toLowerCase() === name.toLowerCase())) out.push({ name, bonus });
  }
  return out.slice(0, 30);
}
