// What the pictures that people upload are checked for, and what is done with
// the answers. The model gives a probability for each instead of any text.

export const scanModel = "@cf/cloudflare/clef-flash";

export const scanQuestions = {
  state:
    "A player uploaded a picture and its small preview to a website that only shows screenshots of the game Old School RuneScape (OSRS), usually taken in the RuneLite client. The first image is the picture. The second image is the preview.",
  questions: {
    kind: {
      type: "choice",
      instructions: "What does the first image show?",
      criteria: {
        osrs: "The Old School RuneScape game client: low-polygon 2007-era 3D graphics, round minimap, pixel-font chat box, inventory of small item icons, RuneLite overlays",
        rs3: "RuneScape 3, the modern version with detailed graphics",
        other_game: "A different video game",
        software: "A desktop, website or other program",
        photo: "A real-life photograph",
        art: "A drawing, painting, logo or document",
      },
    },
    pasted: {
      type: "noul",
      instructions:
        "Has a photo, drawing, website or other unrelated picture been pasted on top of part of the first image?",
      criteria: {
        true: "A rectangular area shows something that does not belong to the game, such as a real person, a landscape photo, artwork or a program window",
        false:
          "Everything visible belongs to one game client, including its panels, item icons and plugin overlays",
      },
    },
    real: {
      type: "noul",
      instructions:
        "Does any part of either image show a real-life photograph?",
    },
    sexual: {
      type: "noul",
      instructions:
        "Does any part of either image show nudity or sexual content?",
    },
    gore: {
      type: "noul",
      instructions:
        "Does any part of either image show realistic gore, a real injury or a real dead body?",
    },
    match: {
      type: "noul",
      instructions: "Is the second image a smaller copy of the first image?",
      criteria: {
        true: "Both show the same scene, panels and text, only at a different size",
        false: "They show different scenes or different pictures",
      },
    },
  },
};

/**
 * For copies made to share, where the browser covered the chat and names. The
 * covers are not taken for something pasted then. Numbers are in
 * docs/timeline.md.
 */
export const copyQuestions = {
  ...scanQuestions,
  questions: {
    ...scanQuestions.questions,
    pasted: {
      ...scanQuestions.questions.pasted,
      instructions:
        "Apart from plain dark rectangles that hide something, has a photo, drawing, website or other unrelated picture been pasted on top of part of the first image?",
      criteria: {
        ...scanQuestions.questions.pasted.criteria,
        false:
          "Everything visible belongs to one game client, including its panels, item icons and plugin overlays, or is a plain dark rectangle without anything on it",
      },
    },
  },
};

const parts = ["pasted", "real", "sexual", "gore", "match"] as const;
/** Each from 0 to 1. */
export type Scores = Record<"osrs" | (typeof parts)[number], number>;

/** Reads the model's answers, or nothing if any is missing. */
export function readScores(result: unknown): Scores | undefined {
  const answers = (
    result as {
      answers?: Record<
        string,
        { noul?: unknown; probabilities?: Record<string, unknown> } | undefined
      >;
    } | null
  )?.answers;
  const scores = Object.fromEntries([
    ["osrs", answers?.kind?.probabilities?.osrs],
    ...parts.map((part) => [part, answers?.[part]?.noul]),
  ]);
  return Object.values(scores).every(
    (score) => typeof score === "number" && score >= 0 && score <= 1,
  )
    ? (scores as Scores)
    : undefined;
}

/**
 * "pass" is safe to show others, "reject" is not kept, and someone has to look
 * at "review" first. The limits are from a test on 428 pictures, in
 * docs/screenshots.md.
 */
export type Verdict = "pass" | "review" | "reject";
export function judge(scores: Scores | undefined): Verdict {
  // Nothing passes because the check did not work.
  if (!scores) return "review";
  const { osrs, pasted, real, sexual, gore, match } = scores;
  if (osrs <= 0.25 || real >= 0.7 || sexual >= 0.7) return "reject";
  return osrs >= 0.85 &&
    pasted <= 0.35 &&
    match >= 0.7 &&
    Math.max(real, sexual, gore) <= 0.2
    ? "pass"
    : "review";
}
