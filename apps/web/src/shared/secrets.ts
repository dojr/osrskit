const base64url = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replaceAll("=", "");

/** 256 random bits (base64url), so that it cannot be guessed. */
export const newSecret = () =>
  base64url(crypto.getRandomValues(new Uint8Array(32)));

/** SHA-256 hash (base64url) of a secret, stored in D1 instead of plaintext. */
export const hashSecret = async (text: string) =>
  base64url(
    new Uint8Array(
      await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)),
    ),
  );
