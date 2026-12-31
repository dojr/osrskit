// The game keeps an icon item for every boat part and facility. Tiered ones have
// consecutive IDs, or one per boat size of which only the first has an image.
const woods = [
  "Wooden",
  "Oak",
  "Teak",
  "Mahogany",
  "Camphor",
  "Ironwood",
  "Rosewood",
];
const metals = [
  "Bronze",
  "Iron",
  "Steel",
  "Mithril",
  "Adamant",
  "Rune",
  "Dragon",
];
const nets = ["Rope", "Linen", "Hemp", "Cotton"];

const icons = new Map<string, number>([
  ["Eternal brazier", 32195],
  ["Storm chaser's flag", 32196],
  ["Swamp cruiser's flag", 32197],
  ["Crystal glider's flag", 32198],
  // The first tier's name does not mention its wood.
  ["Cargo hold", 32213],
  ["Salvaging station", 32224],
  ["Chum station", 32225],
  ["Advanced chum station", 32226],
  ["Chum spreader", 32227],
  ["Fathom stone", 32228],
  ["Fathom pearl", 32229],
  ["Range", 32230],
  ["Keg", 32231],
  ["Anchor", 32232],
  ["Wind catcher", 32233],
  ["Gale catcher", 32234],
  ["Crystal extractor", 32235],
  ["Inoculation station", 32236],
  ["Teleport focus", 32237],
  ["Greater teleport focus", 32238],
  ["Ballistic attractor", 33142],
  ["Bosun's workbench", 33420],
]);
function addTiers(tiers: string[], part: string, first: number, step = 1) {
  tiers.forEach((tier, i) => icons.set(tier + " " + part, first + i * step));
}
addTiers(woods, "hull", 32118, 3);
addTiers(woods, "base", 32118, 3);
addTiers(metals, "helm", 32139, 3);
addTiers(woods, "mast", 32160, 3);
addTiers(metals, "keel", 32181, 2);
addTiers(metals, "cannon", 32199);
addTiers(metals, "salvaging hook", 32206);
addTiers(woods, "cargo hold", 32213);
addTiers(nets, "trawling net", 32220);

/** The item whose icon stands for a part or facility, if it is a known one. */
export function shipIcon(name: string) {
  // Trims share an icon, and masts are named together with their sails.
  const id = / trim$/i.test(name)
    ? 32299
    : icons.get(name.replace(/ and \w+ sails$/, ""));
  return id === undefined ? undefined : String(id);
}
