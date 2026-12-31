// Object IDs and clue tiers from RuneLite's STASHUnit and gameval.ObjectID.
// https://github.com/runelite/runelite/blob/master/runelite-client/src/main/java/net/runelite/client/plugins/cluescrolls/clues/emote/STASHUnit.java
const units = {
  Beginner: {
    34736: "Varrock, Aris's tent",
    34737: "Varrock, Fine Clothes",
    34738: "Lumbridge, Bob's Axes",
  },
  Easy: {
    28958: "Lumbridge Swamp shed",
    28959: "Wizards' Tower bridge",
    28960: "Draynor Village market",
    28961: "Limestone mine",
    28962: "Legends' Guild gates",
    28963: "Mudskipper Point",
    28964: "Port Sarim, Entrana ferry",
    28965: "Al Kharid scorpion mine",
    28966: "Draynor Manor fountain",
    28967: "Lumbridge windmill wheat field",
    28968: "Draynor north crossroads",
    28969: "Rimmington mine",
    28970: "Varrock Palace library",
    28971: "Ardougne windmill upstairs",
    28972: "Falador Party Room entrance",
    28973: "Taverley stone circle",
    28974: "Catherby beehives",
    28975: "Ardougne Zoo parrots",
    28976: "Rimmington north junction",
    28977: "Fishing Guild entrance",
    28978: "Keep Le Faye exterior",
    28979: "Sinclair Mansion south junction",
    28980: "Digsite Exam Centre exterior",
    28981: "Lumber Yard sawmill booth",
    28982: "Emir's Arena, Mubariz's room",
    28983: "Varrock Palace courtyard",
    28984: "Falador, Herquin's shop",
    28985: "Grand Exchange south side",
    28986: "Varrock, Aubury's rune shop",
    50738: "Civitas illa Fortis Grand Museum",
    58130: "Pandemonium bar",
  },
  Medium: {
    28987: "Canifis centre",
    28988: "Morytania mausoleum",
    28989: "Barbarian Village east bridge",
    28990: "Tai Bwo Wannai shrine, south",
    28991: "Castle Wars bank",
    28992: "Barbarian Outpost agility course",
    28993: "Gnome Stronghold balancing rope",
    28994: "Yanille bank entrance",
    28995: "Observatory",
    28996: "Ardougne Training Camp ogre cage",
    28997: "Digsite",
    28998: "Catherby, Hickton's archery shop",
    28999: "Shantay Pass",
    29000: "Lumbridge Swamp Caves",
    29001: "Catherby bank entrance",
    29002: "Seers' Village courthouse",
    29003: "Catherby, Harry's fishing shop",
    29004: "TzHaar weapon shop",
    29005: "Edgeville, north of Evil Dave's",
    29006: "Shayzien combat ring, north",
    29007: "Arceuus Library entrance",
    29008: "Draynor Village jail",
    34647: "Mount Karuulm north side",
    55403: "Twilight Temple north mine",
    55404: "River Ortus and Proudspire junction",
  },
  Hard: {
    29009: "Wilderness Chaos Temple, southeast",
    29010: "Fishing Guild bank",
    29011: "Lighthouse top floor",
    29012: "Sophanem Great Pyramid exterior",
    29013: "Wilderness, Noterazzo's shop",
    29014: "Karamja banana plantation, west",
    29015: "Mountain Camp goat pen",
    29016: "White Wolf Mountain glider",
    29017: "Shilo Village bank",
    29018: "Digsite Exam Centre interior",
    29019: "Kharazi Jungle northeast corner",
    29020: "Northeast Wilderness volcano",
    29021: "Jiggig centre",
    29022: "Agility Pyramid",
    29023: "Hosidius Mess",
    55405: "Twilight Temple entrance",
  },
  Elite: {
    29024: "West Ardougne chapel",
    29025: "Fremennik Isles runite rock",
    29026: "Wilderness Lava Maze ladder",
    29027: "Damis's cave entrance",
    29028: "Warriors' Guild bank",
    29029: "Edgeville Monastery southeast corner",
    29030: "Fishing Platform southeast corner",
    29031: "Slayer Tower gargoyle room",
    29032: "Trollheim summit",
    29033: "Heroes' Guild fountain",
    29034: "Ancient Cavern whirlpool entrance",
    29035: "Trollweiss Mountain midpoint",
    29036: "Shayzien war tent",
    29037: "Legends' Guild door",
    29038: "Ardougne market gem stall",
    29039: "Fight Arena pub entrance",
    41758: "Charcoal burners",
    50739: "Civitas illa Fortis temple",
    58131: "Wintumber Island",
  },
  Master: {
    29040: "Lava Dragon Isle southeast corner",
    29041: "Zul-Andra pier",
    29042: "Barrows chest",
    29043: "Well of Voyage",
    29044: "Castle Drakan north wall",
    29045: "Pyramid Plunder, chamber 7",
    29046: "Soul Altar",
    29047: "Warriors' Guild bank",
    29048: "Entrana chapel",
    29049: "TzHaar gem shop",
    29050: "Lord Iorwerth's camp tent",
    29051: "Mudknuckles' hut",
    29052: "Catacombs of Kourend centre",
    29053: "King Black Dragon lair",
    29054: "K'ril Tsutsaroth's chamber entrance",
    29055: "Varrock Palace gardens bear cage",
    29056: "Wilderness magic axe hut",
    29057: "Yanille Watchtower top floor",
    29058: "Death Altar",
    29059: "Draynor Village, behind Miss Schism",
    29060: "Enchanted Valley northwest corner",
    34953: "Prifddinas north maple trees",
    50740: "Cam Torum south gate approach",
    54275: "Salvager Overlook west side",
    58132: "Brittle Isle",
  },
};

const labels = new Map<string, string>();
const ranks = new Map<string, number>();
Object.entries(units).forEach(([tier, locations], rank) => {
  for (const [id, place] of Object.entries(locations)) {
    const label = tier + " · " + place;
    labels.set("STASH #" + id, label);
    ranks.set(label, rank);
  }
});

export function stashLabel(storage: string) {
  return labels.get(storage) ?? storage;
}

/** Splits a label into its clue tier and location. */
export function stashParts(label: string): [tier: string, place: string] {
  if (!ranks.has(label)) return ["Other", label];
  const at = label.indexOf(" · ");
  return [label.slice(0, at), label.slice(at + 3)];
}

export function compareStashes(a: string, b: string) {
  return (
    (ranks.get(a) ?? Infinity) - (ranks.get(b) ?? Infinity) ||
    a.localeCompare(b, "en")
  );
}
