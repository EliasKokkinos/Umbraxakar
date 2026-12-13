/**
 * The curated portrait map: record id to a file in the campaign archive.
 *
 * Curated, not inferred. An earlier automatic pass matched "Uruk" to a map of the
 * continent Jacuruku, "Andrew" to the artist andrew-baker and "Marius" to the artist
 * marius-bota, and would have put a landscape beside a K'Chain Marauder. Every entry
 * below was matched by an exact name or alias and then looked at.
 *
 * Paths are relative to the archive root and use forward slashes. A record with no
 * entry here gets a monogram, which is a designed state and not a missing image.
 */
export const PORTRAITS: Readonly<Record<string, string>> = {
  'albert-stein': 'Documents/The Future/_Session 2/NPC/_Albert Stein.jpg',
  'ancora': 'Previous Sessions/Session 28 - 29/Ancora.jpg',
  'andrew-fisherman': 'Previous Sessions/Session 8/Andrew.jpg',
  'anomander-rake': 'Previous Sessions/Session 48 - 49/The 12/Rake.png',
  'anuna': 'Previous Sessions/Session 42 - 43 Round Table/All/Evelyn Mandragoran - Anuna.png',
  'apollyon': 'Documents/The Future/_Session 2/NPC/Apollyon - Son of the Morning.jpg',
  'apollyons-daughters-keres': 'Images/Keres/tamara-konstanchenko-kera-stage-02.jpg',
  'asmodeus': 'Previous Sessions/Session 59/Asmodeus/Asmodeus.jpg',
  'avienta-von-esseus': 'Previous Sessions/Session 54/Avienda von Essens.jpg',
  'captain-luke': 'Session 62 - 64/Captain Luke.jpg',
  'captain-sandoval': '_Quick Access/Landsknecht/Sandoval.jpg',
  'chag': 'Previous Sessions/Session 37/Descent/Chag.jpg',
  'commander-blackdagger': 'Previous Sessions/Session 58/Army Malazan/Commander Blackdagger.jpg',
  'cotillion': 'Previous Sessions/Session 50/All/Rope.png',
  'd': 'Previous Sessions/Session 19/NPC/D.jpg',
  'd-vampire-lord': 'Previous Sessions/Session 9/vampire hunter d/hinchel-or-d-final-da.jpg',
  'dr-julius-divers': 'Previous Sessions/Session 31-32/Frostford/Julius.jpg',
  'draconus': 'Previous Sessions/Session 48 - 49/All/Draconus.jpg',
  'draconuss-apostle-of-the-crippled-god': 'Previous Sessions/Session 48 - 49/All/Crippled Gods Emissary.jpg',
  'elysse': 'NPC/_Elise.jpg',
  'empress-moraine': 'Previous Sessions/Session 58/Tennes or Edar - Moraine/God - Moraine (5).jpg',
  'erin-einhart': 'Images/NPC/The Future/_Erin Einhart.jpg',
  'errastas': '_Quick Access/Pantheon/Errastas.jpg',
  'father-leonardo': 'Previous Sessions/Session 59/Chappel/Father Leonarde.jpg',
  'fisher-kel-tath': 'Previous Sessions/Session 58/Fisher Kel Tath.jpg',
  'ganoes-paran': 'Images/Book Characters/Ganoes Paran.jpg',
  'general-whiskeyjack': 'Previous Sessions/Session 58/Army Malazan/General Whiskeyjack.jpg',
  'gothos': 'Session 67 - 68/Gothos.png',
  'hardrumli-hornbringer': 'Previous Sessions/Session 48 - 49/The 12/Hardrumli Hornbringer.jpg',
  'hull-beddict-seren-pedac': 'Previous Sessions/Session 8/Envoy/Hull Beddict.jpg',
  'iron-bars': 'Previous Sessions/Session 18/New folder/_Iron Bars.jpg',
  'iskaral-pust': 'Previous Sessions/Session 55/Iskaral Pust.jpg',
  'johanna-the-red-shrike': 'Previous Sessions/Session 30/Johanna the Red Shrike.jpg',
  'tzonis': '_Quick Access/John.jpg',
  'karsa-orlong': 'Previous Sessions/Session 38/Karsa/Karsa atempt 01.png',
  'kazz-davore': "Previous Sessions/Session 48 - 49/All/K'azz D'Avore.jpg",
  'kettle': 'Documents/The Future/_Session 2/NPC/_Kettle.jpg',
  'korlat': 'Previous Sessions/Session 41/Bluerose/Korlat.png',
  'lady-envy': 'Previous Sessions/Session 42 - 43 Round Table/All/Envy.jpg',
  'lestibournes-spook': 'Session 69 - 71/Scandria/Spook_by_lazifyre.webp.png',
  'liara-frosteyes': 'Images/NPC/Liara Frosteyes Human Form.jpg',
  'lolth-spider-queen': 'Previous Sessions/Session 50/All/Loth.png',
  'mael': 'Previous Sessions/Session 58/Bugg.jpg',
  'marius': 'Previous Sessions/Session 50/All/Marius_Bota_Of_Stone_Low.jpg',
  'meanas-ur-meanas': 'Previous Sessions/Session 55/ur meanas/Ur Meanas.jpg',
  'mother-dark': 'Previous Sessions/Session 20/New folder/mother dark.jpg',
  'nova-novac': 'Players/_Dead/Nova/Nova Novak.jpg',
  'orack': 'Previous Sessions/Session 25/orack.jpg',
  'quick-ben': 'Images/Quick Ben.jpeg',
  'raffyr': 'Players/_Dead/Raffyr/Raffyr.png',
  'samuel-yellin': 'Previous Sessions/Session 24/Samuel Yellin.jpg',
  'sanjuro-sawa': '_Quick Access/_Allies/Sanjuro.jpg',
  'sazath': "Previous Sessions/Session 51/S'Zath.png",
  'sazed': 'Session 69 - 71/Sazed.webp',
  'scabandari-bloodeye': 'Previous Sessions/Session 48 - 49/The 12/Scabandari.jpg',
  'shadowthrone': 'Previous Sessions/Session 48 - 49/All/Shadowthrone_091229.jpg',
  'shimmer': 'NPC/Avowed/Paralos 2nd 4rth/_Commander Shimmer.png',
  'silchas-ruin': 'Documents/The Future/_Session 2/NPC/_Silchas Ruin.jpg',
  'steel-inquisitors': 'Session 69 - 71/Kredik Shaw/Steel Inquisitors/CodeSlingerStudios_full_body_character_concept_art_of_a_Steel_1b9f8ad9-cbc1-436e-96e6-1fd11ef9971a_2.png',
  'tehold-beddict': 'Previous Sessions/Session 58/Home Base/Tehol Beddict.jpg',
  'the-crippled-god': 'Previous Sessions/Session 48 - 49/C.G/God - Crippled God - Alalu.jpg',
  'the-lord-ruler': 'Session 69 - 71/Kredik Shaw/Lord/images.jpg',
  'father-light-thetas-the-panion-seer': 'Previous Sessions/Session 26-27/Enemies/Seer/Panion Seer.jpg',
  'the-shield': 'Previous Sessions/Session 58/The Shield.jpg',
  'tiamat': 'Previous Sessions/Session 42 - 43 Round Table/All/Tiamat.jpg',
  'tom': '_Quick Access/_Allies/Tom.jpg',
  'trull-sengar': '_Quick Access/_Allies/Trull Sengal.jpg',
  'tyr-thyr': 'Previous Sessions/Session 58/Lobby/Thyr.jpg',
  'uruk': 'Session 69 - 71/Jaghut/Uruk.jpg',
  'varick': 'Previous Sessions/Session 12/Varrik the Ratcatcher.jpg',
  'veronica-visconti': 'Previous Sessions/Session 58/Veronica Vicondi.jpg',
  'warchief-rhulad-sengar': 'Previous Sessions/Session 17/Edur/R/Ruhlad.jpg',
};


/**
 * The other pictures of someone, after the primary in `PORTRAITS`.
 *
 * Mostly these are layered identities, which is the whole reason the gallery exists:
 * one record, several faces, and no way to tell the story with a single thumbnail.
 * Published as `<id>-2`, `<id>-3` and so on, in this order.
 */
export const PORTRAIT_GALLERIES: Readonly<Record<string, readonly string[]>> = {
  // the earlier bald depiction. (`Dragonus & Bill.jpg` is NOT him despite the filename,
  // and neither is `Draconus Alter Ego.png` — both were checked and rejected.)
  'draconus': ['Documents/The Future/_Session 5/_Draconus.jpg'],
  // her back tattoo, which only Morgran has seen — see PORTRAIT_DM_ONLY
  'johanna-the-red-shrike': ['Players/Johanna Younghand/Johanna Tattoo.jpg'],
  // a second likeness, from the Scadrial sessions
  'ganoes-paran': ['Session 69 - 71/Jaghut/Ganoes Paran.jpeg'],
  // the record is two people, so the gallery is the other one
  'hull-beddict-seren-pedac': ['Previous Sessions/Session 8/Envoy/Seren Pedac.jpg'],
  // her dragon, and the Apocalyptic
  'elysse': [
    'NPC/_Elise Dragon Form.jpg',
    'NPC/_Elise the Apocalyptic.jpg',
  ],
  // Lady Luck, and the Frosteyes of the ruined future
  'liara-frosteyes': [
    'Previous Sessions/Session 9/Liara - Lady Luck.jpg',
    'Images/NPC/The Future/Liara Frosteyes.jpg',
  ],
  // the spymaster she was before the throne
  'meanas-ur-meanas': [
    'Previous Sessions/Session 42 - 43 Round Table/All/Meanas.jpg',
  ],
  // Thetas, the man under the lich
  'father-light-thetas-the-panion-seer': [
    'Session 67 - 68/Enemies/Thetas.jpg',
  ],
};

/** How many records the archive has a portrait for. */
export const PORTRAIT_COUNT = Object.keys(PORTRAITS).length;

/**
 * Pictures the players must not see, by published stem.
 *
 * Johanna's back tattoo is known only to Morgran. The *sentence* saying so stays visible
 * — that was a deliberate decision — but a picture every player can open is a different
 * thing from a line of prose about a secret.
 *
 * This is enforced twice, and both are necessary. `projectFor` drops the entry from the
 * player payload, and `npm run build:player` does not write the file at all — because a
 * JPEG sitting in `public/portraits/` is served to anyone who guesses its name, whether
 * or not any JSON points at it.
 */
export const PORTRAIT_DM_ONLY: ReadonlySet<string> = new Set([
  'johanna-the-red-shrike-2',
]);

/**
 * Portraits that need turning, in degrees clockwise.
 *
 * Deliberately explicit rather than read from EXIF. Thirteen files in the archive carry
 * an orientation tag whose rotation is already baked into their pixels — honouring the
 * tag as well lays the figure on its side. Put an id here when a thumbnail comes out
 * wrong and the build will turn it; leave it out and the pixels are used as they are.
 */
export const PORTRAIT_ROTATIONS: Readonly<Record<string, 90 | 180 | 270>> = {
  // These three are genuinely on their side in the pixels. Degrees are clockwise.
  'gothos': 270, // head at the right edge
  'korlat': 90, // head at the left edge
  'meanas-ur-meanas-2': 270, // the old spymaster portrait, head at the right edge
  //
  // How to judge a turn, because getting it wrong is easy: look at the BUILT file in
  // `public/portraits/full/`, never at the source. sharp strips EXIF on output, so the
  // built file shows the raw pixels; an image viewer, and a Read of the source, both
  // apply the orientation tag and will show you a rotation that is not in the data.
  // Seventeen sources in this archive carry a stale tag, and Empress Moraine cost two
  // wrong turns before that was understood — she is stored upright at 1920×2300 and
  // only *displays* as 2300×1920 on her side.
  //
  // Head at the right edge turns 270. Head at the left edge turns 90.
};
