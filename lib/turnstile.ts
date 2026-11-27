type VerificationResult = { success?: unknown };

export async function verifyTurnstileToken(token: unknown, ip: string | null): Promise<"valid" | "invalid" | "unavailable"> {
  const secret = process.env.TURNSTILE_SECRET_KEY?.trim();
  if (!secret) return "unavailable";
  if (typeof token !== "string" || !token || token.length > 2048) return "invalid";

  const payload = new URLSearchParams({ secret, response: token });
  if (ip) payload.set("remoteip", ip);

  try {
    const response = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      body: payload,
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) return "unavailable";
    const result = await response.json() as VerificationResult;
    return result.success === true ? "valid" : "invalid";
  } catch {
    return "unavailable";
  }
}
