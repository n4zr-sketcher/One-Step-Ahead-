import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
} from "node:crypto";

/** 32 random bytes in base64 are used as-is; any other long secret is hashed to 32 bytes. */
export function keyBytes(secret) {
  const raw = Buffer.from(secret || "", "base64");
  if (raw.length === 32) return raw;
  if (String(secret || "").length >= 32)
    return createHash("sha256").update(String(secret)).digest();
  return Buffer.alloc(0);
}

/**
 * AES-256-GCM for OAuth tokens at rest. Output: "v1.<iv>.<tag>.<data>"
 * (base64url). Tampering or a different key makes decrypt() throw.
 */
export function tokenCipher(base64Key) {
  const key = keyBytes(base64Key);
  if (key.length !== 32)
    throw new Error("TOKEN_ENCRYPTION_KEY must be 32 bytes");
  return {
    encrypt(plain) {
      const iv = randomBytes(12);
      const cipher = createCipheriv("aes-256-gcm", key, iv);
      const data = Buffer.concat([
        cipher.update(String(plain), "utf8"),
        cipher.final(),
      ]);
      return ["v1", iv, cipher.getAuthTag(), data]
        .map((p) => (typeof p === "string" ? p : p.toString("base64url")))
        .join(".");
    },
    decrypt(sealed) {
      const [version, iv, tag, data] = String(sealed).split(".");
      if (version !== "v1" || !iv || !tag || data === undefined)
        throw new Error("Unreadable token");
      const decipher = createDecipheriv(
        "aes-256-gcm",
        key,
        Buffer.from(iv, "base64url"),
      );
      decipher.setAuthTag(Buffer.from(tag, "base64url"));
      return Buffer.concat([
        decipher.update(Buffer.from(data, "base64url")),
        decipher.final(),
      ]).toString("utf8");
    },
  };
}
