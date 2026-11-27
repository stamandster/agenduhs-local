import { isIP } from "node:net";

// Only use forwarding headers when an ingress that overwrites them is configured.
export function clientAddress(request: Request) {
  if (process.env.AGENDUHS_TRUST_FORWARDED_FOR !== "true") return null;
  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return forwarded && isIP(forwarded) ? forwarded : null;
}
