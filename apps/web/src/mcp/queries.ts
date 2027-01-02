import {
  accountTypes,
  combatLevel,
  diaryTierDone,
  diaryTiers,
  sortSkills,
  totalLevel,
  totalXp,
  type QuestState,
} from "../features/character/character.ts";
import type { AccountFacts } from "../features/planner/account-facts.ts";
import type { ActivityAnswer, Answers } from "../features/planner/answers.ts";
import {
  grindNames,
  grinds,
  type GrindName,
} from "../features/planner/grinds.ts";
import { homesFor } from "../features/planner/pack.ts";
import { stashPieces, stashUnits } from "../features/storage/stash-sets.ts";
import {
  capacity,
  easyToReplace,
  fitsInCargo,
  ghostStorage,
  lostWithBoat,
  toolStores,
  tradeableForm,
} from "../features/planner/storage-rules.ts";
import {
  asRow,
  coins,
  houseRows,
  label,
  readStorages,
} from "../features/planner/storages.ts";
import type { Boat, Export } from "../features/storage/export-file.ts";
import { alreadyStored, takesCostume } from "../features/storage/house-sets.ts";
import { stashLabel } from "../features/storage/stash.ts";
import type { ItemBook, ItemFacts } from "@osrskit/game-data/item-facts";
import { items as defaultItems } from "@osrskit/game-data/items";
import type {
  AccountSnapshot,
  AnswersLookup,
  ProfileLookup,
} from "./source.ts";

type Container = Export["containers"][number];
type RawItem = Container["items"][number];

const pohFurniture = [
  "POH Armour Case",
  "POH Cape Rack",
  "POH Fancy Dress Box",
  "POH Magic Wardrobe",
  "POH Toy Box",
  "POH Treasure Chest",
] as const;

export type NormalizedItem = {
  /** Omitted for points and other counters that have no game item ID. */
  id?: number;
  name: string;
  noted: boolean;
  quantity: number;
};

export type StorageSummary = {
  name: string;
  category: string;
  known: boolean;
  seen?: string;
  /** Only set when known is true, so unobserved locations are never mistaken for empty. */
  itemCount?: number;
  totalQuantity?: number;
  minutesLeft?: number;
  deathbank?: { type: string; locked: boolean };
  boat?: Boat;
};

export type StorageDetail = {
  name: string;
  category: string;
  known: boolean;
  seen?: string;
  minutesLeft?: number;
  deathbank?: { type: string; locked: boolean };
  boat?: Boat;
  items: NormalizedItem[];
};

function canonicalStorageName(container: Container): string {
  return stashLabel(container.name);
}

function boatDisplayName(container: Container): string | undefined {
  if (!container.boat) return undefined;
  const numbered = `Sailing Boat ${container.boat.slot}`;
  return container.name !== numbered
    ? `${numbered} · ${container.name}`
    : numbered;
}

function storageMatchesLocation(container: Container, query: string): boolean {
  const target = query.trim().toLowerCase();
  if (!target) return false;
  if (canonicalStorageName(container).toLowerCase() === target) return true;
  if (container.name.toLowerCase() === target) return true;
  const boatName = boatDisplayName(container);
  return boatName !== undefined && boatName.toLowerCase() === target;
}

function normalizeItem(raw: RawItem, itemBook: ItemBook): NormalizedItem {
  if (raw.id > 0) {
    const known = itemBook.get(raw.id);
    const displayName = known
      ? label(raw.id, itemBook)
      : raw.noted && !raw.name.endsWith(" (noted)")
        ? `${raw.name} (noted)`
        : raw.name;
    return {
      id: raw.id,
      name: displayName,
      noted: known?.noted ?? raw.noted,
      quantity: raw.quantity,
    };
  }
  return {
    name: raw.name,
    noted: false,
    quantity: raw.quantity,
  };
}

/** High-level account & freshness overview without dumping every item. */
export function summarizeAccount(snapshot: AccountSnapshot) {
  const { containers } = snapshot.export;
  let observedLocations = 0;
  let unobservedLocations = 0;
  let nonEmptyObservedLocations = 0;
  let oldestObservedAt: string | undefined;
  let newestObservedAt: string | undefined;

  const categories: Record<
    string,
    { total: number; observed: number; unobserved: number }
  > = {};
  const deathbanks: {
    name: string;
    type: string;
    locked: boolean;
    itemCount: number;
    seen?: string;
  }[] = [];
  const deathpiles: {
    name: string;
    minutesLeft?: number;
    itemCount: number;
    seen?: string;
  }[] = [];

  for (const container of containers) {
    const stats = categories[container.category] ?? {
      total: 0,
      observed: 0,
      unobserved: 0,
    };
    stats.total += 1;
    if (container.observed) {
      observedLocations += 1;
      stats.observed += 1;
      if (container.items.length > 0) nonEmptyObservedLocations += 1;
      if (container.updatedAt) {
        if (!oldestObservedAt || container.updatedAt < oldestObservedAt) {
          oldestObservedAt = container.updatedAt;
        }
        if (!newestObservedAt || container.updatedAt > newestObservedAt) {
          newestObservedAt = container.updatedAt;
        }
      }
    } else {
      unobservedLocations += 1;
      stats.unobserved += 1;
    }
    categories[container.category] = stats;

    if (container.deathbank) {
      deathbanks.push({
        name: canonicalStorageName(container),
        type: container.deathbank.type,
        locked: container.deathbank.locked,
        itemCount: container.items.length,
        ...(container.updatedAt !== undefined && { seen: container.updatedAt }),
      });
    }
    if (container.deathpile) {
      deathpiles.push({
        name: canonicalStorageName(container),
        ...(container.deathpile.minutesLeft !== undefined && {
          minutesLeft: container.deathpile.minutesLeft,
        }),
        itemCount: container.items.length,
        ...(container.updatedAt !== undefined && { seen: container.updatedAt }),
      });
    }
  }

  return {
    state: "observed" as const,
    snapshot: snapshot.meta,
    summary: {
      totalLocations: containers.length,
      observedLocations,
      unobservedLocations,
      nonEmptyObservedLocations,
      ...(oldestObservedAt !== undefined && { oldestObservedAt }),
      ...(newestObservedAt !== undefined && { newestObservedAt }),
      categories,
      deathbanks,
      deathpiles,
    },
    availableCharacters: snapshot.availableCharacters,
  };
}

/** Lists every storage location with observation status and timestamps. */
export function listStorages(
  snapshot: AccountSnapshot,
  filters: {
    categories?: string[];
    knownOnly?: boolean;
    nonEmptyOnly?: boolean;
  } = {},
) {
  const categoryFilter = filters.categories?.length
    ? new Set(filters.categories.map((c) => c.trim().toLowerCase()))
    : undefined;

  const storages: StorageSummary[] = [];
  for (const container of snapshot.export.containers) {
    if (
      categoryFilter &&
      !categoryFilter.has(container.category.toLowerCase())
    ) {
      continue;
    }
    if (filters.knownOnly && !container.observed) continue;
    if (
      filters.nonEmptyOnly &&
      (!container.observed || container.items.length === 0)
    ) {
      continue;
    }
    storages.push({
      name: canonicalStorageName(container),
      category: container.category,
      known: container.observed,
      ...(container.updatedAt !== undefined && { seen: container.updatedAt }),
      ...(container.observed && {
        itemCount: container.items.length,
        totalQuantity: container.items.reduce(
          (sum, entry) => sum + entry.quantity,
          0,
        ),
      }),
      ...(container.deathpile?.minutesLeft !== undefined && {
        minutesLeft: container.deathpile.minutesLeft,
      }),
      ...(container.deathbank !== undefined && {
        deathbank: container.deathbank,
      }),
      ...(container.boat !== undefined && { boat: container.boat }),
    });
  }

  return {
    state: "observed" as const,
    snapshot: snapshot.meta,
    storages,
  };
}

/** Batch-fetches one or more specific storage locations with their items. */
export function getStorages(
  snapshot: AccountSnapshot,
  { locations }: { locations: string[] },
  itemBook: ItemBook = defaultItems,
) {
  const storages: StorageDetail[] = [];
  const notFound: string[] = [];
  const included = new Set<Container>();

  for (const requested of locations) {
    const matched = snapshot.export.containers.filter((container) =>
      storageMatchesLocation(container, requested),
    );
    if (matched.length === 0) {
      notFound.push(requested);
      continue;
    }
    for (const container of matched) {
      if (included.has(container)) continue;
      included.add(container);
      storages.push({
        name: canonicalStorageName(container),
        category: container.category,
        known: container.observed,
        ...(container.updatedAt !== undefined && { seen: container.updatedAt }),
        ...(container.deathpile?.minutesLeft !== undefined && {
          minutesLeft: container.deathpile.minutesLeft,
        }),
        ...(container.deathbank !== undefined && {
          deathbank: container.deathbank,
        }),
        ...(container.boat !== undefined && { boat: container.boat }),
        items: container.items.map((item) => normalizeItem(item, itemBook)),
      });
    }
  }

  return {
    state: "observed" as const,
    snapshot: snapshot.meta,
    storages,
    notFound,
  };
}

export type ItemMatchLocation = {
  name: string;
  category: string;
  seen?: string;
  quantity: number;
};

export type AggregatedItemMatch = {
  id?: number;
  name: string;
  noted: boolean;
  totalQuantity: number;
  locations: ItemMatchLocation[];
};

export type ItemQueryResult = {
  query: string | number;
  totalQuantity: number;
  matches: AggregatedItemMatch[];
};

/**
 * Searches for one or more items across observed storages, aggregating counts
 * across locations and explicitly listing unobserved storages in scope.
 */
export function searchItems(
  snapshot: AccountSnapshot,
  {
    queries,
    match = "contains",
    locations,
    categories,
    includeNoted = true,
  }: {
    queries: (string | number)[];
    match?: "contains" | "exact";
    locations?: string[];
    categories?: string[];
    includeNoted?: boolean;
  },
  itemBook: ItemBook = defaultItems,
) {
  const categoryFilter = categories?.length
    ? new Set(categories.map((c) => c.trim().toLowerCase()))
    : undefined;

  const scopedContainers = snapshot.export.containers.filter((container) => {
    if (
      categoryFilter &&
      !categoryFilter.has(container.category.toLowerCase())
    ) {
      return false;
    }
    if (locations?.length) {
      return locations.some((loc) => storageMatchesLocation(container, loc));
    }
    return true;
  });

  const unobservedLocations = scopedContainers
    .filter((container) => !container.observed)
    .map(canonicalStorageName);

  const observedContainers = scopedContainers.filter(
    (container) => container.observed,
  );

  const results: ItemQueryResult[] = queries.map((query) => {
    const byItem = new Map<string, AggregatedItemMatch>();

    for (const container of observedContainers) {
      const locationName = canonicalStorageName(container);
      for (const raw of container.items) {
        const normalized = normalizeItem(raw, itemBook);
        if (
          !matchesItemQuery(
            raw,
            normalized,
            query,
            match,
            includeNoted,
            itemBook,
          )
        ) {
          continue;
        }
        const key = `${normalized.id ?? "counter"}:${normalized.name.toLowerCase()}`;
        let group = byItem.get(key);
        if (!group) {
          group = {
            ...(normalized.id !== undefined && { id: normalized.id }),
            name: normalized.name,
            noted: normalized.noted,
            totalQuantity: 0,
            locations: [],
          };
          byItem.set(key, group);
        }
        group.totalQuantity += normalized.quantity;
        const existingLoc = group.locations.find(
          (loc) =>
            loc.name === locationName && loc.category === container.category,
        );
        if (existingLoc) {
          existingLoc.quantity += normalized.quantity;
        } else {
          group.locations.push({
            name: locationName,
            category: container.category,
            ...(container.updatedAt !== undefined && {
              seen: container.updatedAt,
            }),
            quantity: normalized.quantity,
          });
        }
      }
    }

    const matches = [...byItem.values()].sort(
      (a, b) =>
        b.totalQuantity - a.totalQuantity || a.name.localeCompare(b.name),
    );
    const totalQuantity = matches.reduce(
      (sum, entry) => sum + entry.totalQuantity,
      0,
    );

    return { query, totalQuantity, matches };
  });

  return {
    state: "observed" as const,
    snapshot: snapshot.meta,
    results,
    unobservedLocations,
  };
}

function matchesItemQuery(
  raw: RawItem,
  normalized: NormalizedItem,
  query: string | number,
  match: "contains" | "exact",
  includeNoted: boolean,
  itemBook: ItemBook,
): boolean {
  if (!includeNoted && normalized.noted) return false;
  if (typeof query === "number") {
    if (normalized.id === undefined) return false;
    if (normalized.id === query) return true;
    const queryFacts = itemBook.get(query);
    if (queryFacts?.noted) return false;
    if (!includeNoted) return false;
    const itemFacts = itemBook.get(normalized.id);
    return itemFacts?.noted === true && itemFacts.id === query;
  }

  const needle = query.trim().toLowerCase();
  if (!needle) return false;
  const displayLower = normalized.name.toLowerCase();
  const baseLower = raw.name.toLowerCase();

  if (match === "exact") {
    if (displayLower === needle) return true;
    if (!needle.endsWith(" (noted)") && includeNoted && baseLower === needle) {
      return true;
    }
    return false;
  }

  return displayLower.includes(needle) || baseLower.includes(needle);
}

/** Resolves an item ID or name (including "<name> (noted)") against ItemBook. */
function resolveItemRef(
  ref: string | number,
  itemBook: ItemBook,
  ownedIds: number[],
): { id: number; facts: ItemFacts } | undefined {
  if (typeof ref === "number") {
    const facts = itemBook.get(ref);
    return facts ? { id: ref, facts } : undefined;
  }
  const trimmed = ref.trim();
  if (!trimmed) return undefined;
  const lower = trimmed.toLowerCase();

  // Prefer an exact ID the player already owns (important for recolours/variants).
  for (const id of ownedIds) {
    if (label(id, itemBook).toLowerCase() === lower) {
      const facts = itemBook.get(id);
      if (facts) return { id, facts };
    }
  }

  const wantsNoted = /\s+\(noted\)$/i.test(trimmed);
  const baseName = wantsNoted ? trimmed.replace(/\s+\(noted\)$/i, "") : trimmed;
  const base = itemBook.find(baseName);
  if (!base) return undefined;
  if (!wantsNoted) return { id: base.id, facts: base };

  // Find the noted ID linked to this base item.
  for (let delta = -5; delta <= 50; delta++) {
    const candidate = base.id + delta;
    if (candidate <= 0) continue;
    const facts = itemBook.get(candidate);
    if (facts?.noted && facts.id === base.id) {
      return { id: candidate, facts };
    }
  }
  return undefined;
}

/**
 * Looks up UIM storage options for one or more items, combining current
 * observed-state options (`homesFor`) with authoritative storage rules.
 */
export function findStorageOptions(
  snapshot: AccountSnapshot,
  {
    items: refs,
    account,
  }: { items: (string | number)[]; account?: AccountFacts },
  itemBook: ItemBook = defaultItems,
) {
  const storages = readStorages(snapshot.export, itemBook);
  const ownedIds = [...storages.places.values()].flatMap(({ stacks }) =>
    stacks.map(({ id }) => id),
  );
  const pohRows = houseRows(storages, itemBook);

  const results = refs.map((ref) => {
    const resolved = resolveItemRef(ref, itemBook, ownedIds);
    if (!resolved) {
      return {
        query: ref,
        found: false as const,
        message: `No item matching "${ref}" was found in the item catalog.`,
      };
    }

    const { id, facts } = resolved;
    const displayName = label(id, itemBook);
    const owned = [...storages.places.values()]
      .filter(({ observed }) => observed)
      .flatMap((place) =>
        place.stacks
          .filter((stack) => {
            if (stack.id === id) return true;
            const stackFacts = itemBook.get(stack.id);
            return stackFacts?.id === facts.id;
          })
          .map((stack) => ({
            location: stashLabel(place.name),
            category: place.category,
            id: stack.id,
            name: label(stack.id, itemBook),
            quantity: stack.quantity,
          })),
      );

    const form = tradeableForm(facts, itemBook, account?.levels.Smithing);
    const availableNow = homesFor([{ id, quantity: 1 }], storages, {
      items: itemBook,
      account,
    }).map((home) => ({
      location: stashLabel(home.place),
      ...(home.set !== undefined && { set: home.set }),
      freesSlots: home.slots,
      items: home.stacks.map((stack) => ({
        id: stack.id,
        name: label(stack.id, itemBook),
        quantity: stack.quantity,
      })),
    }));

    const row = asRow({ id, quantity: 1 }, "", itemBook);
    const pohLocations = facts.noted
      ? []
      : pohFurniture.filter((furniture) => takesCostume(furniture, row));
    const alreadyInPoh = pohLocations.length > 0 && alreadyStored(pohRows, row);

    const matchingStashes = facts.noted
      ? []
      : stashUnits
          .filter((unit) =>
            stashPieces(unit).some(
              (piece) => piece.toLowerCase() === facts.name.toLowerCase(),
            ),
          )
          .map((unit) => {
            const place = storages.places.get(unit);
            return {
              location: stashLabel(unit),
              pieces: stashPieces(unit),
              known: place?.observed ?? false,
              occupied: (place?.stacks.length ?? 0) > 0,
            };
          });

    const carriedContainers = Object.entries(capacity)
      .filter(([, rule]) => rule.takes(facts))
      .map(([name]) => name);

    const matchingToolStores = facts.noted
      ? []
      : Object.entries(toolStores)
          .filter(([, rule]) => rule.takes.test(facts.name))
          .map(([name, rule]) => ({
            location: name,
            holds: rule.holds,
            ...(rule.quest !== undefined && { quest: rule.quest }),
          }));

    const ghostEntry = Object.entries(ghostStorage).find(([, entry]) =>
      entry.items.includes(facts.name.replace(/ \(l\)$/, "")),
    );
    const replaceable = easyToReplace.get(id);

    return {
      query: ref,
      found: true as const,
      item: {
        id,
        baseId: facts.id,
        name: displayName,
        noted: facts.noted,
        tradeable: facts.tradeable,
        stackable: facts.stackable,
        ...(facts.slot !== undefined && { slot: facts.slot }),
        twoHanded: facts.twoHanded,
      },
      owned,
      lootingBag: {
        allowed: facts.tradeable,
        ...(form !== undefined && {
          tradeableForm: {
            id: form.id,
            name: label(form.id, itemBook),
            how: form.how,
            coins: form.coins,
            standCoins: form.standCoins,
            ...(form.loses !== undefined && { loses: form.loses }),
            ...(form.gives !== undefined && {
              gives: {
                id: form.gives.id,
                name: label(form.gives.id, itemBook),
                quantity: form.gives.quantity,
              },
            }),
          },
        }),
      },
      availableNow,
      eligibleStorages: {
        poh: pohLocations.map((location) => ({
          location,
          alreadyStored: alreadyInPoh,
        })),
        stashes: matchingStashes,
        carriedContainers,
        toolStores: matchingToolStores,
        cargoHold: {
          allowed: !facts.noted && fitsInCargo(facts.name),
          lostWithBoat: !facts.noted && lostWithBoat(facts.name),
        },
        ...(id === coins && { coffers: ["LMS Coffer"] }),
      },
      ...(ghostEntry !== undefined && {
        ghostStorage: {
          container: ghostEntry[0],
          works: ghostEntry[1].works,
        },
      }),
      ...(replaceable !== undefined && { easyToReplace: replaceable }),
    };
  });

  return {
    state: "observed" as const,
    snapshot: snapshot.meta,
    results,
  };
}

/** Compact RuneProfile lookup status attached to planner responses. */
export function summarizeProfileStatus(lookup: ProfileLookup) {
  if (!lookup.checked) {
    return {
      status: lookup.status,
      checked: false as const,
      message: lookup.message,
    };
  }
  return {
    status: lookup.status,
    checked: true as const,
    username: lookup.username,
    ...(lookup.updatedAt !== undefined && { updatedAt: lookup.updatedAt }),
  };
}

/** Formats RuneProfile data into compact JSON for get_character_profile. */
export function summarizeProfile(
  lookup: ProfileLookup,
  options: { questState?: QuestState | "all" } = {},
) {
  if (!lookup.checked) {
    return {
      status: lookup.status,
      checked: false as const,
      message: lookup.message,
    };
  }

  const { profile, accountFacts } = lookup;
  const sortedSkills = sortSkills(profile.skills);
  const finishedQuests = profile.quests.list.filter(
    (q) => q.state === "finished",
  );
  const inProgressQuests = profile.quests.list.filter(
    (q) => q.state === "in_progress",
  );
  const notStartedQuests = profile.quests.list.filter(
    (q) => q.state === "not_started",
  );
  const questFilter = options.questState ?? "finished";
  const listedQuests =
    questFilter === "all"
      ? profile.quests.list
      : profile.quests.list.filter((q) => q.state === questFilter);

  return {
    status: "loaded" as const,
    checked: true as const,
    username: profile.username,
    ...(profile.updatedAt !== undefined && { updatedAt: profile.updatedAt }),
    ...(profile.account !== undefined && {
      accountType: {
        key: profile.account,
        label: accountTypes[profile.account],
      },
    }),
    ...(profile.clan !== undefined && { clan: profile.clan }),
    ...(profile.groupName !== undefined && { groupName: profile.groupName }),
    totalLevel: totalLevel(sortedSkills),
    totalXp: totalXp(sortedSkills),
    ...(combatLevel(sortedSkills) !== undefined && {
      combatLevel: combatLevel(sortedSkills),
    }),
    skills: sortedSkills,
    quests: {
      points: profile.quests.points,
      totalPoints: profile.quests.totalPoints,
      counts: {
        finished: finishedQuests.length,
        inProgress: inProgressQuests.length,
        notStarted: notStartedQuests.length,
      },
      filter: questFilter,
      list: listedQuests.map(({ name, state, points, type }) => ({
        name,
        state,
        points,
        ...(type !== undefined && { type }),
      })),
    },
    diaries: profile.diaries.map((diary) => ({
      name: diary.name,
      completedTiers: diaryTiers.filter((tier) => diaryTierDone(diary[tier])),
      tiers: {
        easy: diary.easy,
        medium: diary.medium,
        hard: diary.hard,
        elite: diary.elite,
      },
    })),
    ...(profile.combatAchievements !== undefined && {
      combatAchievements: profile.combatAchievements,
    }),
    accountFacts,
  };
}

/** Exposes supported planner activities and their wiki/player notes from grinds.ts. */
export function getPlannerActivities(activity?: GrindName) {
  const names = activity ? [activity] : [...grindNames];
  return {
    activities: names.map((name) => {
      const grind = grinds[name];
      return {
        name,
        unsafe: grind.activity.unsafe,
        ...(grind.activity.freeSlots !== undefined && {
          freeSlots: grind.activity.freeSlots,
        }),
        ...(grind.activity.needs !== undefined && {
          needs: grind.activity.needs,
        }),
        recommended: grind.recommended,
        ...(grind.counts === "kills"
          ? {
              counts: grind.counts,
              wants: grind.wants,
              rate: grind.rate,
              ...(grind.task !== undefined && { task: grind.task }),
            }
          : {
              counts: grind.counts,
              skill: grind.skill,
              xpAnHour: grind.rates.map(([fromLevel, xpAnHour]) => ({
                fromLevel,
                xpAnHour,
              })),
              freeSlotsForThat: grind.slots,
            }),
        travel: grind.travel,
        spells: grind.spells,
        setups: grind.setups,
        advice: grind.advice,
        ask: grind.ask,
        sources: grind.sources,
        read: grind.read,
      };
    }),
  };
}

/**
 * Merges saved planner answers with temporary per-call overrides without
 * mutating either object. Activity and item maps merge per key.
 */
export function mergeAnswers(
  saved: Answers | undefined,
  overrides: Answers | undefined,
): Answers | undefined {
  if (!saved) return overrides;
  if (!overrides) return saved;

  const activities: Partial<Record<GrindName, ActivityAnswer>> = {};
  for (const name of grindNames) {
    const base = saved.activities?.[name];
    const next = overrides.activities?.[name];
    if (base || next) {
      activities[name] = { ...base, ...next };
    }
  }

  const items =
    saved.items || overrides.items
      ? { ...saved.items, ...overrides.items }
      : undefined;

  return {
    ...(saved.unsafeDeathpiles !== undefined && {
      unsafeDeathpiles: saved.unsafeDeathpiles,
    }),
    ...(overrides.unsafeDeathpiles !== undefined && {
      unsafeDeathpiles: overrides.unsafeDeathpiles,
    }),
    ...(saved.deathpileHours !== undefined && {
      deathpileHours: saved.deathpileHours,
    }),
    ...(overrides.deathpileHours !== undefined && {
      deathpileHours: overrides.deathpileHours,
    }),
    ...(saved.hoursADay !== undefined && { hoursADay: saved.hoursADay }),
    ...(overrides.hoursADay !== undefined && {
      hoursADay: overrides.hoursADay,
    }),
    ...(Object.keys(activities).length > 0 && { activities }),
    ...(items !== undefined && { items }),
  };
}

/** Compact saved-answers lookup metadata attached to planner responses. */
export function summarizeAnswersStatus(
  lookup: AnswersLookup,
  hasOverrides: boolean,
) {
  if (!lookup.loaded) {
    return {
      status: lookup.status,
      loaded: false as const,
      message: lookup.message,
      hasOverrides,
    };
  }
  return {
    status: lookup.status,
    loaded: true as const,
    character: lookup.character,
    fetchedAt: lookup.fetchedAt,
    hasOverrides,
  };
}

/** Formats saved planner answers with resolved item names for get_planner_answers. */
export function formatSavedAnswers(
  lookup: AnswersLookup,
  itemBook: ItemBook = defaultItems,
) {
  if (!lookup.loaded) {
    return {
      status: lookup.status,
      loaded: false as const,
      message: lookup.message,
    };
  }

  const items = Object.entries(lookup.answers.items ?? {})
    .map(([rawId, entry]) => {
      const id = Number(rawId);
      return {
        id,
        name: label(id, itemBook),
        plan: entry.plan,
        ...(entry.how !== undefined && { how: entry.how }),
        ...(entry.hours !== undefined && { hours: entry.hours }),
        ...(entry.why !== undefined && { why: entry.why }),
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name) || a.id - b.id);

  const activities = Object.fromEntries(
    Object.entries(lookup.answers.activities ?? {}).flatMap(
      ([name, activity]) => {
        if (!activity) return [];
        return [
          [
            name,
            {
              ...activity,
              ...(activity.worn !== undefined && {
                worn: activity.worn.map((id) => ({
                  id,
                  name: label(id, itemBook),
                })),
              }),
              ...(activity.bring !== undefined && {
                bring: activity.bring.map(({ id, quantity }) => ({
                  id,
                  name: label(id, itemBook),
                  quantity,
                })),
              }),
            },
          ],
        ];
      },
    ),
  );

  return {
    status: "loaded" as const,
    loaded: true as const,
    character: lookup.character,
    fetchedAt: lookup.fetchedAt,
    answers: lookup.answers,
    items,
    activities,
  };
}
