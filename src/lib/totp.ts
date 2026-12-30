import { createHash, randomBytes } from "crypto";
import { generateSecret, generateURI, verifySync } from "otplib/functional";

const ISSUER = "OutbackServers";

export function generateTotpSecret(): string {
  return generateSecret();
}

export function buildOtpAuthUrl(secret: string, account: string): string {
  return generateURI({ strategy: "totp", issuer: ISSUER, label: account, secret });
}

export function verifyTotp(secret: string, token: string): boolean {
  try {
    const result = verifySync({
      secret,
      token: token.replace(/\s/g, ""),
      strategy: "totp",
      epochTolerance: 30,
    });
    return result.valid === true;
  } catch {
    return false;
  }
}

export function generateBackupCodes(count = 10): string[] {
  return Array.from({ length: count }, () =>
    randomBytes(5).toString("hex").replace(/(.{5})(.{5})/, "$1-$2"),
  );
}

export function hashBackupCode(code: string): string {
  return createHash("sha256").update(code.trim().toLowerCase()).digest("hex");
}
