import { useEffect, useState } from "react";
import { idToken, onUserChange } from "./auth";

const env = import.meta.env;
export const mainSite = String(env.VITE_MAIN_SITE_URL || "https://auralr.com").replace(/\/+$/, "");

export function apiBase() {
  const base = String(env.VITE_COMMAND_API_BASE_URL || "").trim().replace(/\/+$/, "");
  if (!base) throw new Error("AuraEats is not connected to the Aura service in this build.");
  const url = new URL(base, location.origin);
  const local = ["localhost", "127.0.0.1"].includes(url.hostname);
  if (url.protocol !== "https:" && !(url.protocol === "http:" && local))
    throw new Error("The Aura service must use HTTPS.");
  return base;
}

export class ApiError extends Error {
  constructor(message: string, public status = 0, public code?: string) {
    super(message);
  }
}

export async function request<T = any>(
  path: string,
  options: { body?: unknown; token?: string | null; idempotencyKey?: string } = {},
): Promise<T> {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (options.token) headers.Authorization = `Bearer ${options.token}`;
  if (options.idempotencyKey) headers["Idempotency-Key"] = options.idempotencyKey;
  let response: Response;
  try {
    response = await fetch(apiBase() + path, {
      method: options.body === undefined ? "GET" : "POST",
      headers,
      cache: "no-store",
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      signal: AbortSignal.timeout(30000),
    });
  } catch (e: any) {
    if (e?.name === "TimeoutError") throw new ApiError("This is taking longer than expected. Please try again.");
    if (e instanceof ApiError || e?.message?.includes("Aura service")) throw e;
    throw new ApiError("Could not connect. Check your internet connection and try again.");
  }
  let data: any = {};
  try {
    data = await response.json();
  } catch {
    if (!response.ok) throw new ApiError("The service is temporarily unavailable. Please try again.", response.status);
  }
  if (!response.ok) {
    const raw = String(data?.message || "");
    const safe = raw && raw.length <= 300 && !/Exception|https?:|<html|stack trace|PERMISSION_DENIED/i.test(raw);
    throw new ApiError(
      response.status >= 500
        ? "The service is temporarily unavailable. Please try again."
        : safe
          ? raw
          : "Could not complete this request. Please try again.",
      response.status,
      data?.code,
    );
  }
  return data as T;
}

// ---- Signed-in calls (business tools, messages, checkout) ----

export function friendly(e: any) {
  if (e?.name === "AbortError" || e?.name === "TimeoutError") return "This is taking longer than expected. Please try again.";
  if (e instanceof TypeError) return "Could not connect. Check your internet connection and try again.";
  if (e?.status >= 500) return "The service is temporarily unavailable. Please try again.";
  const text = String(e?.message || "Something went wrong. Please try again.");
  return /Exception|INTERNAL ASSERTION|PERMISSION_DENIED|https?:|<html|stack trace|Bearer |PRIVATE KEY/i.test(text)
    ? "Could not complete this request. Please try again."
    : text.slice(0, 300);
}

export async function command<T = any>(path: string, body?: unknown, idempotencyKey?: string): Promise<T> {
  const token = await idToken();
  if (!token) throw new ApiError("Sign in to continue.", 401);
  return request<T>(path, { body, token, idempotencyKey });
}

export function useRemote<T = any>(path: string | null, poll = 0) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(!!path);
  const [version, setVersion] = useState(0);
  const [uid, setUid] = useState<string | null>(null);
  useEffect(() => {
    return onUserChange((u) => setUid(u?.uid ?? null));
  }, []);
  useEffect(() => {
    setData(null);
    setLoading(!!path && !!uid);
  }, [path, uid]);
  useEffect(() => {
    if (!path || !uid) {
      setLoading(false);
      return;
    }
    let alive = true;
    let running = false;
    const run = async () => {
      if (running) return;
      running = true;
      try {
        const r = await command<T>(path);
        if (alive) {
          setData(r);
          setError(null);
        }
      } catch (e) {
        if (alive) setError(friendly(e));
      } finally {
        running = false;
        if (alive) setLoading(false);
      }
    };
    void run();
    const timer = poll ? setInterval(() => document.visibilityState === "visible" && void run(), poll) : undefined;
    return () => {
      alive = false;
      if (timer) clearInterval(timer);
    };
  }, [path, poll, uid, version]);
  return { data, error, loading, reload: () => setVersion((n) => n + 1), setData };
}

/** A public read that also sends the account when someone is signed in. */
export async function publicRead<T = any>(path: string): Promise<T> {
  return request<T>(path, { token: await idToken().catch(() => null) });
}

export function usePublic<T = any>(path: string | null) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  useEffect(() => {
    if (!path) return;
    let alive = true;
    setError(null);
    request<T>(path)
      .then((r) => alive && setData(r))
      .catch((e) => alive && setError(friendly(e)));
    return () => {
      alive = false;
    };
  }, [path, version]);
  return { data, error, loading: !!path && !data && !error, reload: () => setVersion((n) => n + 1) };
}
