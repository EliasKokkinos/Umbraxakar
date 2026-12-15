// Mockup data, from the seed in data/*.json (already public in the repo). Positions are fractions of the atlas.
window.MOCK = {
  hue: { Bluerose: 212, Avowed: 356, 'Malazan Empire': 278, 'Iron Company': 32, 'Letheri Empire': 46, Umbraxakar: 176, Githyanki: 88, 'Kurald Galain': 262, Eleint: 10, Seguleh: 0, Oppon: 330, 'Warren of Justice': 50, Hood: 240 },
  groups: [
    { id: 'avowed-prince', name: "Avowed: The Prince's Company", f: 'Avowed', p: 7, m: 3, n: 70, max: 70, band: 'field', at: 'The Hungering Tear of Quon Tali', riders: ['Blues'] },
    { id: 'bluerose-1', name: 'Bluerose Cavalry: First Wing', f: 'Bluerose', p: 6, m: 4, n: 50, max: 50, band: 'castle' },
    { id: 'bluerose-2', name: 'Bluerose Cavalry: Second Wing', f: 'Bluerose', p: 6, m: 4, n: 50, max: 50, band: 'castle' },
    { id: 'bridgeburners', name: 'Bridgeburners', f: 'Malazan Empire', p: 5, m: 4, n: 40, max: 40, band: 'castle' },
    { id: 'letheri-fleet', name: 'Letheri Warship Fleet', f: 'Letheri Empire', p: 5, m: 4, n: 6, max: 6, band: 'castle' },
    { id: 'umbraxakar-1', name: 'Umbraxakar: First Host', f: 'Umbraxakar', p: 5, m: 4, n: 50, max: 50, band: 'castle' },
    { id: 'umbraxakar-2', name: 'Umbraxakar: Second Host', f: 'Umbraxakar', p: 5, m: 4, n: 50, max: 50, band: 'castle' },
    { id: 'malazan-legion-1', name: 'Malazan First Legion', f: 'Malazan Empire', p: 4, m: 4, n: 300, max: 300, band: 'castle' },
    { id: 'malazan-legion-2', name: 'Malazan Second Legion', f: 'Malazan Empire', p: 4, m: 4, n: 300, max: 300, band: 'castle' },
    { id: 'malazan-legion-3', name: 'Malazan Third Legion', f: 'Malazan Empire', p: 4, m: 4, n: 288, max: 300, band: 'castle' },
    { id: 'letheri-army-1', name: 'Letheri Army: Northern Host', f: 'Letheri Empire', p: 3, m: 1, n: 500, max: 500, band: 'castle' },
    { id: 'letheri-army-2', name: 'Letheri Army: Southern Host', f: 'Letheri Empire', p: 3, m: 3, n: 412, max: 500, band: 'castle' },
    { id: 'avowed-avernus', name: 'Avowed: Avernus Contingent', f: 'Avowed', p: 7, m: 2, n: 30, max: 30, band: 'locked', why: 'Barely holding the Nine Hells' },
    { id: 'githyanki', name: 'Githyanki Technomancers', f: 'Githyanki', p: 6, m: 3, n: 100, max: 100, band: 'locked', why: 'Recovering after the K’Chain war' },
    { id: 'seguleh', name: 'The Seguleh', f: 'Seguleh', p: 9, m: 4, n: 12, max: 12, band: 'locked', why: 'Won through honour or single combat' },
  ],
  heroes: [
    { name: 'Silchas Ruin', f: 'Bluerose', p: 9, m: 4 }, { name: 'Karsa Orlong', f: 'Iron Company', p: 8, m: 4 },
    { name: 'Uruk', f: 'Iron Company', p: 8, m: 3 }, { name: 'Korlat', f: 'Bluerose', p: 7, m: 4 },
    { name: 'Blues', f: 'Avowed', p: 7, m: 4, riding: "Avowed: The Prince's Company" }, { name: 'Cowl', f: 'Avowed', p: 7, m: 3 },
    { name: 'Shimmer', f: 'Avowed', p: 6, m: 4 }, { name: "Kazz D'avore", f: 'Githyanki', p: 6, m: 4 },
    { name: 'Sanjuro Sawa', f: 'Malazan Empire', p: 6, m: 4 }, { name: 'John (AHL117)', f: 'Iron Company', p: 6, m: 4 },
    { name: 'Trull Sengar', f: 'Bluerose', p: 5, m: 4, injured: true },
  ],
  // [x, y, corruption]
  portals: [[0.366, 0.322, 1], [0.679, 0.235, 2], [0.668, 0.268, 4], [0.746, 0.375, 1], [0.778, 0.477, 4], [0.768, 0.59, 3],
    [0.729, 0.728, 3], [0.761, 0.732, 5], [0.93, 0.852, 1], [0.448, 0.615, 1], [0.332, 0.726, 3], [0.232, 0.718, 5], [0.212, 0.683, 4]],
  selected: [0.503, 0.505, 1],
  // [x, y, active]
  temples: [[0.469, 0.282, 1], [0.699, 0.299, 1], [0.519, 0.457, 1], [0.12, 0.659, 1], [0.269, 0.718, 1], [0.585, 0.83, 0], [0.86, 0.33, 0]],
  commanders: [
    { name: 'Morgran Lightforge', title: 'Mortal Sword of Thyr, High Priest pending', sway: [[1, 'Bridgeburners', 'He held the flank beside Helia’s Bridgeburners at Goss.'], [1, 'Avatar of Thyr', 'Her Mortal Sword, marked by her before the world ended.', 'locked'], [1, 'Tiamat', 'He calmed her and saw her to her rooms at the Accords.', 'locked']] },
    { name: 'Imogen Ashborn', title: 'Shield Anvil of Hood', sway: [[1, 'Cowl', 'Hood’s High Priest stands in her divine chain.'], [-1, "Kazz D'avore", 'He told her to her face that she had failed the Avowed.']] },
    { name: 'Darwin (as Melvin)', title: 'Mortal Sword and High Priest of Liara', sway: [[1, 'Letheri Warship Fleet', 'Captain Luke’s flying ships sail in Liara’s name.'], [1, 'Trull Sengar', 'Darwin armed him from Draconus’s forge at Goss.'], [-1, 'Cowl', 'Hood does not look kindly on those who cheat death with clones.']] },
  ],
};
window.mono = (name) => name.replace(/[^A-Za-z' ]/g, ' ').split(/\s+/).filter((w) => w && !['The', 'of', 'Of'].includes(w)).slice(0, 2).map((w) => w[0]).join('');
window.tile = (name, f, cls = '') => `<span class="tile ${cls}" style="--h:${MOCK.hue[f] ?? 260}" aria-hidden="true">${mono(name)}</span>`;
window.pips = (m) => `<span class="morale" role="img" aria-label="Morale ${m} of 5">${[1, 2, 3, 4, 5].map((i) => `<i class="${i <= m ? 'on' : ''}"></i>`).join('')}</span>`;
window.mapMarkup = (opts = {}) => {
  const m = opts.size ?? 26;
  const aura = (opts.aura ?? 0.12);
  let s = `<img class="atlas" src="${opts.src ?? '../../public/maps/world-atlas-2019-3000.png'}" alt="The atlas of Edar">`;
  for (const [x, y, a] of MOCK.temples) if (a) s += `<span class="aura" style="left:${x * 100}%;top:${y * 100}%;width:${aura * 100}%;aspect-ratio:1"></span>`;
  for (const [x, y, a] of MOCK.temples) s += `<span class="marker temple ${a ? '' : 'dormant'}" style="left:${x * 100}%;top:${y * 100}%;--m:${m}px" title="Temple of Mother Dark">${icon('temple')}</span>`;
  for (const [x, y, c] of MOCK.portals) s += `<span class="marker portal ${c === 5 ? 'legendary' : ''}" data-c="${c}" style="left:${x * 100}%;top:${y * 100}%;--m:${m}px">${c}</span>`;
  const [sx, sy, sc] = MOCK.selected;
  s += `<span class="marker portal ${opts.selected === false ? '' : 'sel'}" data-c="${sc}" style="left:${sx * 100}%;top:${sy * 100}%;--m:${m}px">${sc}</span>`;
  return s;
};
