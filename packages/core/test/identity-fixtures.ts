export const identityFixtures = {
  named: {
    name: "Iron Al",
    alias: "iron_al",
    uppercaseAlias: "IRON AL",
    accountHash: "-417",
  },
  special: {
    name: "Iron Al",
    mode: "Deadman",
    label: "Iron Al (Deadman)",
    alias: "IRON_AL (DEADMAN)",
    profileType: "DEADMAN",
    accountHash: "-417",
  },
  unnamed: {
    label: "Unnamed (-900)",
    accountHash: "-900",
  },
  profileModes: {
    standardType: "STANDARD",
    specialType: "GRID_MASTER",
    specialMode: "Grid Master",
  },
} as const;
