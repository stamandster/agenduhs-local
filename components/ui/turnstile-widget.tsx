"use client";

import { useEffect, useRef, useState } from "react";

type TurnstileApi = {
  render: (container: HTMLElement, options: {
    sitekey: string;
    theme: "light";
    size: "flexible";
    "response-field": false;
    callback: (token: string) => void;
    "expired-callback": () => void;
    "error-callback": (code: string) => void;
  }) => string;
  remove: (widgetId: string) => void;
};

declare global { interface Window { turnstile?: TurnstileApi } }

const siteKey = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY || "";
let scriptPromise: Promise<void> | null = null;

function loadTurnstile() {
  if (window.turnstile) return Promise.resolve();
  scriptPromise ??= new Promise<void>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
    script.async = true;
    script.onload = () => window.turnstile ? resolve() : reject(new Error("Turnstile did not initialize"));
    script.onerror = () => reject(new Error("Turnstile could not load"));
    document.head.appendChild(script);
  });
  return scriptPromise;
}

export function TurnstileWidget({ onToken, resetKey = 0 }: { onToken: (token: string) => void; resetKey?: number }) {
  const [scriptReady, setScriptReady] = useState(false);
  const [error, setError] = useState("");
  const containerRef = useRef<HTMLDivElement>(null);
  const callbackRef = useRef(onToken);
  useEffect(() => { callbackRef.current = onToken; }, [onToken]);

  useEffect(() => {
    let active = true;
    if (!siteKey) {
      queueMicrotask(() => { if (active) setError("Human verification is not configured for this site."); });
      return () => { active = false; };
    }
    loadTurnstile().then(
      () => { if (active) setScriptReady(true); },
      () => { if (active) setError("Verification could not load. Please refresh the page and try again."); },
    );
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!scriptReady || !containerRef.current || !window.turnstile) return;
    const widgetId = window.turnstile.render(containerRef.current, {
      sitekey: siteKey,
      theme: "light",
      size: "flexible",
      "response-field": false,
      callback: (token) => { setError(""); callbackRef.current(token); },
      "expired-callback": () => callbackRef.current(""),
      "error-callback": (code) => {
        callbackRef.current("");
        setError(code === "110200"
          ? "Human verification is not configured for this site address. Please contact the site administrator."
          : "Verification could not complete. Please refresh the page and try again.");
      },
    });
    return () => { window.turnstile?.remove(widgetId); callbackRef.current(""); };
  }, [scriptReady, resetKey]);

  return <>
    <div ref={containerRef} className="contact-turnstile" aria-label="Human verification" />
    {!scriptReady && !error && <p className="text-muted text-sm" role="status">Loading human verification…</p>}
    {error && <p className="form-error" role="alert">{error}</p>}
  </>;
}
