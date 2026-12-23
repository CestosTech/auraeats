import { useEffect, useState } from "react";
import { command } from "./api";
import { firebaseApp, onUserChange } from "./auth";

// Browser push through Firebase Cloud Messaging: the same device list the
// app and auralr.com use, so order alerts and Aura Points notices reach this
// browser too. The service worker (public/sw.js) shows them and only for the
// account that turned them on here.

const TOKEN = "aura_eats_push_token";
const vapidKey = String(import.meta.env.VITE_FIREBASE_VAPID_KEY || "");

export type PushState = "unsupported" | "needs-install" | "blocked" | "off" | "on";

const isIos = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const installed = () => matchMedia("(display-mode: standalone)").matches || (navigator as any).standalone === true;

export function pushState(): PushState {
  if (!vapidKey || !("serviceWorker" in navigator) || !("PushManager" in window) || typeof Notification === "undefined")
    // iPhones support web push only for sites added to the Home Screen.
    return isIos() && !installed() ? "needs-install" : "unsupported";
  if (Notification.permission === "denied") return "blocked";
  return Notification.permission === "granted" && localStorage.getItem(TOKEN) ? "on" : "off";
}

async function readyWorker() {
  const registration = (await navigator.serviceWorker.getRegistration("/")) || (await navigator.serviceWorker.register("/sw.js", { scope: "/" }));
  if (registration.active) return registration;
  return navigator.serviceWorker.ready;
}

/** Tell the worker whose notifications this browser may show. */
async function setPushAccount(uid: string) {
  if (!("caches" in window)) return;
  const cache = await caches.open("aura-eats-push");
  await cache.put("/push-account", new Response(uid));
}

export async function enablePush(uid: string) {
  const state = pushState();
  if (state === "needs-install") throw new Error("On iPhone, add AuraEats to your Home Screen first (Share, then Add to Home Screen), then turn on notifications there.");
  if (state === "unsupported") throw new Error("This browser can't show notifications. You'll still see updates on your order page.");
  const permission = await Notification.requestPermission();
  if (permission !== "granted") throw new Error("Notifications are blocked. Allow them for this site in your browser settings.");
  const registration = await readyWorker();
  const [{ getMessaging, getToken, isSupported }, app] = await Promise.all([import("firebase/messaging"), firebaseApp()]);
  if (!(await isSupported())) throw new Error("This browser can't show notifications. You'll still see updates on your order page.");
  const token = await getToken(getMessaging(app), { vapidKey, serviceWorkerRegistration: registration });
  await command("/v1/devices", { token, targetType: "token", active: true });
  await setPushAccount(uid);
  localStorage.setItem(TOKEN, token);
  window.dispatchEvent(new Event("aura-push-change"));
}

export async function disablePush() {
  const token = localStorage.getItem(TOKEN);
  localStorage.removeItem(TOKEN);
  await setPushAccount("").catch(() => {});
  if (token) await command("/v1/devices", { token, active: false }).catch(() => {});
  window.dispatchEvent(new Event("aura-push-change"));
}

export function usePushState() {
  const [state, setState] = useState<PushState>(() => (typeof window === "undefined" ? "unsupported" : pushState()));
  useEffect(() => {
    const update = () => setState(pushState());
    window.addEventListener("aura-push-change", update);
    window.addEventListener("focus", update);
    return () => {
      window.removeEventListener("aura-push-change", update);
      window.removeEventListener("focus", update);
    };
  }, []);
  return state;
}

// Signing out stops this browser showing the account's notifications;
// signing back in as the same person resumes them.
let lastUid: string | null = null;
if (localStorage.getItem(TOKEN)) onUserChange((user) => {
  if (!localStorage.getItem(TOKEN)) return;
  if (!user) void setPushAccount("").catch(() => {});
  else if (user.uid !== lastUid) void setPushAccount(user.uid).catch(() => {});
  lastUid = user?.uid ?? null;
});
