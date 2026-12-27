import { createCipheriv, createDecipheriv, createHash, randomBytes } from "crypto";

const ALGORITHM = "aes-256-gcm";
const IV_BYTES = 12;
const VERSION = 1;

interface EncryptedPayload {
  v: number;
  iv: string;
  tag: string;
  data: string;
}

function getEncryptionKey(): Buffer {
  const secret = process.env.GOOGLE_DRIVE_TOKEN_SECRET?.trim();
  if (!secret || secret.length < 32) {
    throw new Error(
      "GOOGLE_DRIVE_TOKEN_SECRET must be set to a random string of at least 32 characters"
    );
  }
  return createHash("sha256").update(secret, "utf8").digest();
}

export function isTokenEncryptionConfigured(): boolean {
  const secret = process.env.GOOGLE_DRIVE_TOKEN_SECRET?.trim();
  return Boolean(secret && secret.length >= 32);
}

/**
 * Encrypts a sensitive OAuth token using AES-256-GCM before persisting to PostgreSQL.
 */
export function encryptSecret(plaintext: string): string {
  const key = getEncryptionKey();
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv(ALGORITHM, key, iv);
  const ciphertext = Buffer.concat([
    cipher.update(plaintext, "utf8"),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();

  const payload: EncryptedPayload = {
    v: VERSION,
    iv: iv.toString("base64"),
    tag: tag.toString("base64"),
    data: ciphertext.toString("base64"),
  };
  return JSON.stringify(payload);
}

/**
 * Decrypts a token previously encrypted with encryptSecret().
 */
export function decryptSecret(serialized: string): string {
  const key = getEncryptionKey();
  const parsed = JSON.parse(serialized) as EncryptedPayload;
  if (
    parsed.v !== VERSION ||
    typeof parsed.iv !== "string" ||
    typeof parsed.tag !== "string" ||
    typeof parsed.data !== "string"
  ) {
    throw new Error("Invalid encrypted token payload");
  }

  const decipher = createDecipheriv(
    ALGORITHM,
    key,
    Buffer.from(parsed.iv, "base64")
  );
  decipher.setAuthTag(Buffer.from(parsed.tag, "base64"));
  const plaintext = Buffer.concat([
    decipher.update(Buffer.from(parsed.data, "base64")),
    decipher.final(),
  ]);
  return plaintext.toString("utf8");
}
