/**
 * The Company's portraits: character id to a file in the players' own folder.
 *
 * `<campaign>/Players/`, the folder each player keeps for their character, which is not
 * the AI archive and not the NPC art (`CODEX_PLAYERS_FOLDER`). Paths are relative to it and
 * use forward slashes: filenames only, nothing of the pictures themselves.
 *
 * **Curated, not inferred**, for the same reason as the NPC map: the folders hold items,
 * friends, familiars, class reference sheets and play aids beside the character. Every
 * entry was looked at; the ones whose filename does not name the character were chosen
 * by eye and are marked so below.
 *
 * **A character with an NPC record takes the NPC's portrait instead**, so the same person
 * has the same face on the roster and on the Company page. They have no entry here.
 */
export const COMPANY_PORTRAITS: Readonly<Record<string, string>> = {
  'col-911': 'Col/Col_911.jpg',
  'darwin': 'Darwin/human_darwin (1).png',
  // not named for her; chosen by eye
  'imogen': 'Imogen/120770956_1310695599277699_1361376535429676415_n.jpg',
  // not named for him; chosen by eye
  'morgran': 'Morgran Lightforge/1631372739009.jpg',
  'neldor-andarist': 'Neldor/Neldor.jpeg',
  'onos-toolan': "Onos T'oolan/Onos Toolan.jpg",
};

/**
 * Paths in the players' folder that are never published, whatever a map says. The build
 * refuses to run if a portrait or a sheet points at one of these: a DM-only picture (see
 * `PORTRAIT_DM_ONLY` in `dossier/portraits.ts`) and the DM's play aids.
 */
export const NEVER_PUBLISHED: readonly RegExp[] = [
  /(^|\/)Johanna Tattoo\.[a-z]+$/i,
  /(^|\/)Fight Flow\//i,
  /(^|\/)Per Class Sheets\//i,
  /(^|\/)Friends\//i,
];

export function neverPublished(path: string): boolean {
  return NEVER_PUBLISHED.some((re) => re.test(path.replace(/\\/g, '/')));
}
