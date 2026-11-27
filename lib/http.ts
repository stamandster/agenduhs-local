import { NextResponse } from "next/server";

export function jsonError(message: string, status = 400) {
  return NextResponse.json({ error: message }, { status });
}

export async function jsonBody(request: Request): Promise<Record<string, unknown> | null> {
  try {
    const value: unknown = await request.json();
    return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null;
  } catch {
    return null;
  }
}

export async function limitedBody(request: Request, maximum: number): Promise<Uint8Array | null> {
  const length = request.headers.get("content-length");
  if (length && Number(length) > maximum) return null;
  if (!request.body) return new Uint8Array();
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maximum) {
        void reader.cancel().catch(() => {});
        return null;
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const body = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) { body.set(chunk, offset); offset += chunk.byteLength; }
  return body;
}

export function validText(value: unknown, max: number, required = true): string | null {
  if (typeof value !== "string") return null;
  const text = value.trim();
  if ((required && !text) || text.length > max) return null;
  return text;
}

export function hostKey(request: Request) {
  return request.headers.get("x-agenduhs-admin");
}

export function inviteKey(request: Request) {
  return request.headers.get("x-agenduhs-invite");
}
