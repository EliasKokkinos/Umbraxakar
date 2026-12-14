import { assign, attach } from './assignment';
import { chooseCommander } from './commanders';
import { setMapStyle, updatePortal, updateResource, updateTemple } from './dm-edits';
import { GameState, Result, newGame } from './game-state';
import { addLedgerLine } from './ledger';
import { NO_REVEAL, tableTreasury, tableView } from './table-view';
import { endTurn, resolveAll } from './turn';
import { RULES, SEED } from './testing';

const unwrap = (r: Result): GameState => {
  if (!r.ok) throw new Error(r.error);
  return r.state;
};
const commanders = SEED.commanders;

/** A session salted with secrets the table must never see. */
function secretive(): GameState {
  let s = newGame(SEED, RULES, 99);
  const [hiddenPortal, visiblePortal] = s.events.portals;
  s = unwrap(updatePortal(s, hiddenPortal.id, { hidden: true, dmNotes: 'SECRET-PORTAL-NOTE' }, RULES));
  s = unwrap(updatePortal(s, visiblePortal.id, { dmNotes: 'SECRET-VISIBLE-NOTE' }, RULES));
  s = unwrap(updateTemple(s, 'temple-jhag-odhan', { dmNotes: 'SECRET-TEMPLE-NOTE' }, RULES));
  s = unwrap(assign(s, 'bridgeburners', hiddenPortal.id, RULES));
  s = unwrap(updateResource(s, 'karsa-orlong', { fallen: true }));
  return s;
}

describe('tableView: nothing DM-only reaches the table', () => {
  const s = secretive();
  const view = tableView(s, RULES, commanders);
  const json = JSON.stringify(view);

  it('omits hidden events and undiscovered temples', () => {
    const hidden = s.events.portals[0];
    expect(view.portals.some((p) => p.id === hidden.id)).toBe(false);
    expect(json).not.toContain(hidden.name);
    for (const t of s.events.temples.filter((t) => !t.discovered)) expect(json).not.toContain(t.name);
    expect(view.temples.every((t) => t.discovered)).toBe(true);
  });

  it('strips every DM note', () => {
    expect(json).not.toMatch(/SECRET-/);
  });

  it('omits locked resources and the fallen', () => {
    for (const name of ['Anomander Rake', 'Tiamat', "Hood's Gathered Host", 'Avowed: Avernus Contingent', 'The Seguleh']) {
      expect(json).not.toContain(name);
    }
    expect(view.resources.some((r) => r.id === 'karsa-orlong')).toBe(false);
    expect(json).not.toMatch(/lockReason|Not yet resurrected/);
  });

  it('shows a card at a hidden event as away at the castle, not where it went', () => {
    expect(view.resources.find((r) => r.id === 'bridgeburners')!.location).toEqual({ kind: 'castle' });
  });

  it('gives odds only for events and cards the table can see', () => {
    const hidden = s.events.portals[0];
    expect(Object.keys(view.odds.send)).not.toContain(hidden.id);
    expect(Object.keys(view.odds.current)).not.toContain(hidden.id);
    const shownIds = new Set(view.resources.map((r) => r.id));
    for (const byCard of Object.values(view.odds.send)) {
      expect(Object.keys(byCard).every((id) => shownIds.has(id))).toBe(true);
      expect(Object.keys(byCard)).not.toContain('anomander-rake');
    }
    const any = Object.values(view.odds.send)[0]['malazan-legion-1'];
    expect(any.ok).toBe(true);
    // Only groups are sent, so only groups have odds.
    expect(Object.values(view.odds.send)[0]['uruk']).toBeUndefined();
  });

  it('never carries the local path of the source map', () => {
    expect(json).not.toContain('OneDrive');
    expect('source' in view.map).toBe(false);
  });

  it('hides the treasury when the DM says so', () => {
    expect(view.treasury).toBe(200000);
    const quiet = { ...s, castle: { ...s.castle, showTreasuryOnTable: false } };
    expect(tableView(quiet, RULES, commanders).treasury).toBeNull();
    expect(tableView(quiet, RULES, commanders).ledger).toBeNull();
  });
});

describe('tableView: the Treasury', () => {
  /** Books with a note and a line the DM keeps from the table. */
  function books(): GameState {
    let s = newGame(SEED, RULES, 7);
    s = unwrap(addLedgerLine(s, { kind: 'income', name: 'Harbour dues', amount: 3000, low: 2000, high: 4000, turnsLeft: null, note: 'SECRET-LEDGER-NOTE' }));
    s = unwrap(addLedgerLine(s, { kind: 'wage', name: 'SECRET-SPY-WAGE', amount: 1200, turnsLeft: null, private: true }));
    s = unwrap(addLedgerLine(s, { kind: 'income', name: 'SECRET-BRIBE', amount: 500, turnsLeft: 2, private: true }));
    s = unwrap(addLedgerLine(s, { kind: 'upkeep', name: 'Siege engines', amount: 800, turnsLeft: null }));
    return s;
  }

  it('never carries a note or the name of a line the DM keeps back, but the totals hold', () => {
    const s = books();
    const t = tableView(s, RULES, commanders).ledger!;
    const json = JSON.stringify(t);
    expect(json).not.toContain('SECRET');
    expect(json).not.toContain('lineId');
    expect(t.lines.map((l) => l.name)).toEqual(['Harbour dues', 'Siege engines', 'Other income', 'Other costs']);
    expect(t.lines.find((l) => l.name === 'Other costs')!.delta).toBe(-1200);
    expect(t.lines.find((l) => l.name === 'Other income')!.delta).toBe(500);
    expect(t.nextTurn).toBe(s.castle.treasury + 3000 + 500 - 800 - 1200);
    expect(t.lines.reduce((sum, l) => sum + l.delta, 0)).toBe(t.nextTurn - t.now);
    expect(t.net).toBe(3000 + 500 - 800 - 1200);
    expect(t.forecast).toHaveLength(3);
    expect(t.history.at(-1)).toEqual({ turn: s.events.turn, treasury: s.castle.treasury });
  });

  it('shows no "Other" lines when nothing is kept back', () => {
    const s = unwrap(addLedgerLine(newGame(SEED, RULES, 7), { kind: 'wage', name: 'Healers', amount: 400, turnsLeft: null }));
    expect(tableTreasury(s, RULES).lines.map((l) => l.name)).toEqual(['Healers']);
  });

  it('offers the castle-wide hires, marks what is proposed, and says why one cannot be', () => {
    const s = books();
    const offers = tableTreasury(s, RULES, ['entertainers']).offers;
    expect(offers.map((o) => o.action)).toEqual(['entertainers', 'militia']);
    expect(offers[0]).toMatchObject({ label: 'Hire entertainers', proposed: true, blocked: null });
    expect(offers[1].proposed).toBe(false);
    const poor = { ...s, castle: { ...s.castle, treasury: 0 } };
    const militia = tableTreasury(poor, RULES).offers[1];
    expect(militia.blocked).not.toBeNull();
  });
});

describe('tableView: reveals', () => {
  it('shows only the battles the DM has revealed, and no harm', () => {
    let s = newGame(SEED, RULES, 12);
    const [a, b] = s.events.portals;
    s = unwrap(attach(s, 'karsa-orlong', 'malazan-legion-1'));
    s = unwrap(assign(s, 'malazan-legion-1', a.id, RULES));
    s = unwrap(assign(s, 'bridgeburners', b.id, RULES));
    const pending = resolveAll(s, RULES);

    expect(tableView(s, RULES, commanders, NO_REVEAL).reckoning).toBeNull();
    const none = tableView(s, RULES, commanders, { pending, revealed: [], showReport: false });
    expect(none.reckoning).toEqual([]);

    const one = tableView(s, RULES, commanders, { pending, revealed: [a.id], showReport: false });
    expect(one.reckoning).toEqual([
      expect.objectContaining({ eventId: a.id, eventName: a.name, d20: pending.battles[a.id].d20, cards: ['Malazan First Legion'] }),
    ]);
    expect(JSON.stringify(one.reckoning)).not.toMatch(/harm|threat|chance/);
  });

  it('never reveals a battle at a hidden event, nor names the fallen on a card', () => {
    let s = newGame(SEED, RULES, 12);
    const hidden = s.events.portals[0];
    s = unwrap(assign(s, 'bridgeburners', hidden.id, RULES));
    s = unwrap(updatePortal(s, hidden.id, { hidden: true }, RULES));
    const pending = resolveAll(s, RULES);
    const view = tableView(s, RULES, commanders, { pending, revealed: [hidden.id], showReport: false });
    expect(view.reckoning).toEqual([]);
    expect(JSON.stringify(view)).not.toContain(hidden.name);

    let t = newGame(SEED, RULES, 12);
    t = { ...t, resources: t.resources.map((r) => (r.id === 'blues' ? { ...r, attachedTo: 'avowed-prince', fallen: true } : r)) };
    expect(tableView(t, RULES, commanders).resources.find((r) => r.id === 'avowed-prince')!.attached).toEqual([]);
  });

  it('shows the turn report only when the DM does', () => {
    const s = endTurn(newGame(SEED, RULES, 3), RULES);
    expect(tableView(s, RULES, commanders).report).toBeNull();
    expect(tableView(s, RULES, commanders, { ...NO_REVEAL, showReport: true }).report?.turn).toBe(1);
  });

  it('names the commander once they take command, with their sway, but never over locked resources', () => {
    const s = unwrap(chooseCommander(newGame(SEED, RULES, 3), 'imogen', RULES));
    const c = tableView(s, RULES, commanders).commander!;
    expect(c.name).toBe('Imogen Ashborn');
    expect(c.player).toBe('marios.p (Marios)');
    expect(c.impact.map((i) => [i.name, i.delta])).toEqual([
      ['Cowl', 1],
      ["Kazz D'avore", -1],
    ]);
    // Neldor sways Anomander, who is locked: the table must not learn of him.
    const n = tableView(unwrap(chooseCommander(newGame(SEED, RULES, 3), 'neldor-andarist', RULES)), RULES, commanders).commander!;
    expect(n.impact.some((i) => i.name === 'Silchas Ruin')).toBe(true);
    // Reasons may name people the players know; the locked resources themselves must not be listed.
    expect(n.impact.map((i) => i.name)).not.toEqual(expect.arrayContaining(['Anomander Rake']));
    expect(n.impact.map((i) => i.name).filter((x) => ['Anomander Rake', 'Tiamat', 'The Seguleh'].includes(x))).toEqual([]);
  });

  it('shows no commander from a previous turn', () => {
    const s = endTurn(unwrap(chooseCommander(newGame(SEED, RULES, 3), 'imogen', RULES)), RULES);
    expect(tableView(s, RULES, commanders).commander).toBeNull();
  });
});

describe('tableView: the drawing of the map', () => {
  it('shows the style the DM picked, and never the archive path or the style list', () => {
    const s = newGame(SEED, RULES, 9);
    expect(tableView(s, RULES, RULES.commanders).map.asset).toBe(RULES.map.map.asset);
    const empire = unwrap(setMapStyle(s, 'malazan-empire', RULES));
    const view = tableView(empire, RULES, RULES.commanders);
    expect(view.map.asset).toBe('maps/world-of-the-malazan-empire.png');
    expect(view.map).not.toHaveProperty('styles');
    expect(view.map).not.toHaveProperty('source');
    // The same framing: regions and positions are untouched.
    expect(view.map.regions).toEqual(RULES.map.map.regions);
  });

  it('refuses a style the map does not have, and returns to the usual drawing', () => {
    const s = newGame(SEED, RULES, 9);
    expect(setMapStyle(s, 'the-moon', RULES)).toEqual({ ok: false, error: 'No map style the-moon' });
    const back = unwrap(setMapStyle(unwrap(setMapStyle(s, 'deserts-and-ice', RULES)), null, RULES));
    expect(back.mapStyle).toBeNull();
  });
});
