import { itemBook, type ItemData } from "./item-facts.ts";
import data from "./item-facts.json" with { type: "json" };

/**
 * What is known about every item. It is large, so pages have to load whatever
 * uses this only once it is needed.
 */
// The file is written as ItemData, but its lists are not read as tuples.
export const items = itemBook(data as unknown as ItemData);
