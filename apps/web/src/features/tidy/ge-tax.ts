// The Grand Exchange takes 2% of what each item sells for, rounded down, and at
// most 5M an item. https://oldschool.runescape.wiki/w/Grand_Exchange#Convenience_fee_and_item_sink
const taxCap = 5_000_000;
/** The items it takes nothing for, from the same page. */
const untaxed = new Set([
  13190, // Old school bond
  ...[3008, 3010, 3012, 3014], // Energy potion
  // Bronze, iron and steel arrows and darts, and the mind rune
  ...[882, 884, 886, 806, 807, 808, 558],
  365, // Bass
  2309, // Bread
  1891, // Cake
  2140, // Cooked chicken
  2142, // Cooked meat
  347, // Herring
  379, // Lobster
  355, // Mackerel
  2327, // Meat pie
  351, // Pike
  329, // Salmon
  315, // Shrimps
  361, // Tuna
  8011, // Ardougne teleport
  8010, // Camelot teleport
  28824, // Civitas illa fortis teleport
  8009, // Falador teleport
  28790, // Kourend castle teleport
  8008, // Lumbridge teleport
  8013, // Teleport to house
  8007, // Varrock teleport
  3853, // Games necklace(8)
  2552, // Ring of dueling(8)
  1755, // Chisel
  5325, // Gardening trowel
  1785, // Glassblowing pipe
  2347, // Hammer
  1733, // Needle
  233, // Pestle and mortar
  5341, // Rake
  8794, // Saw
  5329, // Secateurs
  5343, // Seed dibber
  1735, // Shears
  952, // Spade
  5331, // Watering can
]);

/** The tax on one item sold for this much. */
export const tax = (id: number, price: number) =>
  untaxed.has(id) ? 0 : Math.min(Math.floor(price / 50), taxCap);
