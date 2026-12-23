import { useEffect, useState } from "react";
import type { Auth, ConfirmationResult, RecaptchaVerifier, User } from "firebase/auth";

// Same Firebase project as auralr.com and the phone app. Firebase loads only
// once someone has signed in before, or opens a page that needs an account,
// so browsing stays fast.
const env = import.meta.env;

// Google sign-in loads its helper page from the auth domain. Some networks
// (seen on Liberian mobile data) can't reach Firebase Hosting's
// *.firebaseapp.com at all, so sign-in failed there. With
// VITE_AUTH_ON_OWN_DOMAIN=true the helper is served from this site instead:
// vercel.json proxies /__/auth/* to Firebase. Turn it on only after adding
// https://<this host>/__/auth/handler to the Google OAuth client's
// authorized redirect URIs, or Google refuses the sign-in.
function authDomain() {
  const fallback = String(env.VITE_FIREBASE_AUTH_DOMAIN || "");
  const own = typeof location !== "undefined" && /(^|\.)auralr\.com$/.test(location.hostname);
  return env.VITE_AUTH_ON_OWN_DOMAIN === "true" && own ? location.host : fallback;
}

const config = {
  apiKey: String(env.VITE_FIREBASE_API_KEY || ""),
  authDomain: authDomain(),
  projectId: String(env.VITE_FIREBASE_PROJECT_ID || ""),
  appId: String(env.VITE_FIREBASE_APP_ID || ""),
  // Needed only for browser push (Firebase Cloud Messaging).
  messagingSenderId: String(env.VITE_FIREBASE_MESSAGING_SENDER_ID || ""),
};
// Sandbox sign-in, for `npm run dev` against backend/scripts/sandbox-server.mjs
// only: no Firebase, the account is just a name kept on this device. It is
// compiled out of production builds (import.meta.env.DEV is false there).
const sandbox = import.meta.env.DEV && env.VITE_SANDBOX_AUTH === "true";
const SANDBOX_KEY = "aura_sandbox_user";
function sandboxUser(name: string | null): User | null {
  if (!name) return null;
  const uid = name.toLowerCase().replace(/[^a-z0-9_-]/g, "").slice(0, 60) || "guest";
  const isAnonymous = uid.startsWith("guest-");
  return { uid, isAnonymous, displayName: isAnonymous ? null : name, phoneNumber: null, email: isAnonymous ? null : `${uid}@sandbox.test`, getIdToken: async () => `sandbox-${uid}` } as unknown as User;
}

export const authConfigured = sandbox || !!(config.apiKey && config.projectId && config.appId);

let authPromise: Promise<Auth> | null = null;
let current: User | null = null;
let ready = false;
const listeners = new Set<(u: User | null) => void>();
const FLAG = "aura_eats_signed_in";

/** The Firebase app, set up on first use (shared with push). */
export async function firebaseApp() {
  const { initializeApp, getApps, getApp } = await import("firebase/app");
  return getApps().length ? getApp() : initializeApp(config);
}

export function getAuthClient() {
  if (sandbox) return Promise.resolve({ currentUser: current } as unknown as Auth);
  if (!authConfigured) return Promise.reject(new Error("Sign-in is not set up for this build."));
  authPromise ??= (async () => {
    const [{ initializeApp, getApps, getApp }, authModule] = await Promise.all([import("firebase/app"), import("firebase/auth")]);
    const app = getApps().length ? getApp() : initializeApp(config);
    const auth = authModule.getAuth(app);
    authModule.onAuthStateChanged(auth, (u) => {
      current = u;
      ready = true;
      if (u) localStorage.setItem(FLAG, "1");
      else localStorage.removeItem(FLAG);
      listeners.forEach((l) => l(u));
    });
    return auth;
  })();
  return authPromise;
}

if (sandbox) {
  current = sandboxUser(localStorage.getItem(SANDBOX_KEY));
  ready = true;
} else if (authConfigured && localStorage.getItem(FLAG) === "1") void getAuthClient();

function setSandbox(name: string | null) {
  if (name) localStorage.setItem(SANDBOX_KEY, name);
  else localStorage.removeItem(SANDBOX_KEY);
  current = sandboxUser(name);
  listeners.forEach((l) => l(current));
  return current;
}

/** Calls back now and on every sign-in or sign-out. Loads Firebase if needed. */
export function onUserChange(listener: (u: User | null) => void) {
  listeners.add(listener);
  if (ready) listener(current);
  else if (authConfigured) void getAuthClient();
  else listener(null);
  return () => {
    listeners.delete(listener);
  };
}

/** A guest: an anonymous account made at checkout, so people can order without signing in. */
export const isGuest = (u: User | null | undefined) => !!u?.isAnonymous;

/**
 * Makes sure there is an account to order with. Someone signed out gets a guest
 * (Firebase anonymous) account on this device; signing in with Google later
 * keeps the same account, so their orders stay with them.
 */
export async function ensureAccount(): Promise<User> {
  if (sandbox) return current || setSandbox(`guest-${crypto.randomUUID().slice(0, 8)}`)!;
  const auth = await getAuthClient();
  await auth.authStateReady();
  if (auth.currentUser) return auth.currentUser;
  const { signInAnonymously } = await import("firebase/auth");
  return (await signInAnonymously(auth)).user;
}

export function useUser() {
  return useAuthState().user;
}

/** ready is false until Firebase has said whether someone is signed in. */
export function useAuthState() {
  const [state, setState] = useState({ user: current, ready: ready || !authConfigured });
  useEffect(() => onUserChange((user) => setState({ user, ready: true })), []);
  return state;
}

export async function idToken() {
  if (sandbox) return current ? current.getIdToken() : null;
  if (!authConfigured) return null;
  const auth = await getAuthClient();
  return auth.currentUser ? auth.currentUser.getIdToken() : null;
}

export async function signInWithGoogle() {
  if (sandbox) {
    const name = window.prompt("Sandbox account name (for example: kitchen or diner)", "diner")?.trim();
    if (!name) throw Object.assign(new Error("closed"), { code: "auth/popup-closed-by-user" });
    return setSandbox(name)!;
  }
  const auth = await getAuthClient();
  const { GoogleAuthProvider, signInWithPopup, linkWithPopup, signInWithCredential } = await import("firebase/auth");
  const provider = new GoogleAuthProvider();
  const guest = auth.currentUser?.isAnonymous ? auth.currentUser : null;
  if (!guest) return (await signInWithPopup(auth, provider)).user;
  // A guest who signs in keeps the same account (and the orders they placed).
  try {
    const user = (await linkWithPopup(guest, provider)).user;
    listeners.forEach((l) => l(user));
    return user;
  } catch (e) {
    // That Google account already has an Aura account: switch to it. Orders placed
    // as a guest stay with the guest account.
    const credential = (e as { code?: string }).code === "auth/credential-already-in-use" ? GoogleAuthProvider.credentialFromError(e as never) : null;
    if (!credential) throw e;
    return (await signInWithCredential(auth, credential)).user;
  }
}

export async function startPhoneSignIn(phone: string, container: HTMLElement, onExpired: () => void) {
  const auth = await getAuthClient();
  const { RecaptchaVerifier: Verifier, signInWithPhoneNumber } = await import("firebase/auth");
  const verifier: RecaptchaVerifier = new Verifier(auth, container, { size: "normal", "expired-callback": onExpired });
  try {
    const confirmation: ConfirmationResult = await signInWithPhoneNumber(auth, phone, verifier);
    return { confirmation, verifier };
  } catch (e) {
    verifier.clear();
    throw e;
  }
}

/** Updates the name shown in the header; the account itself is saved in lib/profile.ts. */
export async function renameUser(name: string) {
  if (sandbox) return void (current && Object.assign(current, { displayName: name }));
  const auth = await getAuthClient();
  if (!auth.currentUser || auth.currentUser.displayName === name) return;
  const { updateProfile } = await import("firebase/auth");
  await updateProfile(auth.currentUser, { displayName: name });
  listeners.forEach((l) => l(auth.currentUser));
}

export async function signOutUser() {
  if (sandbox) return void setSandbox(null);
  const auth = await getAuthClient();
  const { signOut } = await import("firebase/auth");
  await signOut(auth);
}

// ---- "Sign in to continue" prompt, opened from anywhere ----

type Prompt = { reason?: string; resolve: (ok: boolean) => void } | null;
let prompt: Prompt = null;
const promptListeners = new Set<(p: Prompt) => void>();
const setPrompt = (p: Prompt) => {
  prompt = p;
  promptListeners.forEach((l) => l(p));
};

/** Resolves true once signed in with a real account (not a guest), false if the person closes the dialog. */
export async function requireLogin(reason?: string): Promise<boolean> {
  if (!authConfigured) return false;
  if (!sandbox) await getAuthClient();
  if (current && !current.isAnonymous) return true;
  prompt?.resolve(false);
  return new Promise((resolve) => setPrompt({ reason, resolve }));
}

export function useLoginPrompt() {
  const [p, setP] = useState<Prompt>(prompt);
  useEffect(() => {
    promptListeners.add(setP);
    return () => {
      promptListeners.delete(setP);
    };
  }, []);
  return {
    prompt: p,
    open: () => {
      if (!prompt) setPrompt({ resolve: () => {} });
    },
    finish: (ok: boolean) => {
      prompt?.resolve(ok);
      setPrompt(null);
    },
  };
}
