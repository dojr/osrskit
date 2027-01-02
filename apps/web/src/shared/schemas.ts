import { z } from "zod";

/** Main-game OSRS player name (1-12 chars, alphanumeric with spaces, hyphens, or underscores). */
export const playerNameSchema = z
  .string()
  .regex(/^[a-z\d](?:[a-z\d _-]{0,10}[a-z\d])?$/i);

/** Lowercase 64-character hex SHA-256 hash. */
export const sha256Schema = z.string().regex(/^[0-9a-f]{64}$/);

/** Valid IANA timezone identifier (e.g. "UTC", "America/New_York"). */
export const ianaTimeZoneSchema = z.string().refine((zone) => {
  try {
    Intl.DateTimeFormat(undefined, { timeZone: zone });
    return true;
  } catch {
    return false;
  }
});

/** 16-character URL-safe picture ID used for shared timeline copies. */
export const pictureIdSchema = z.string().regex(/^[\w-]{16}$/);

/** Non-empty string. */
export const nonEmptyStringSchema = z.string().min(1);

/** The text of a storage.json export and its last-modified timestamp (ms). */
export const sharedExportSchema = z.object({
  text: z.string(),
  modified: z.int().positive(),
});

/** Cursor tuple for paginating a character's screenshots. */
export const screenshotCursorSchema = z.tuple([
  z.string(),
  z.string(),
  z.string(),
  z.string(),
]);

/** Optional string search param that safely falls back to undefined on invalid input. */
export const optionalStringParam = z.string().optional().catch(undefined);

/** Optional non-empty string search param that safely falls back to undefined on invalid/empty input. */
export const optionalNonEmptyParam = z
  .string()
  .min(1)
  .optional()
  .catch(undefined);

/** Optional valuation search param ("alch" or undefined). */
export const optionalAlchParam = z.literal("alch").optional().catch(undefined);
