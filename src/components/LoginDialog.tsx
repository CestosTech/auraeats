import { useEffect, useRef, useState, type FormEvent } from "react";
import type { ConfirmationResult, RecaptchaVerifier } from "firebase/auth";
import { Phone } from "lucide-react";
import { signInWithGoogle, startPhoneSignIn, useLoginPrompt, useUser } from "../lib/auth";
import { Dialog } from "./Pickers";
import { Button, Field, inputClass } from "./forms";

// Same sign-in as auralr.com: Google, or a Liberian phone number with an SMS code.
// Phone sign-in is hidden until it works on this domain; set
// VITE_PHONE_SIGN_IN=true to show it again.
const phoneEnabled = import.meta.env.VITE_PHONE_SIGN_IN === "true";
const localLiberian = (raw: string) => {
  let v = raw.replace(/[\s().-]/g, "");
  if (v.startsWith("+231")) v = v.slice(4);
  else if (v.startsWith("00231")) v = v.slice(5);
  else if (/^2310?[1-9]\d{8}$/.test(v)) v = v.slice(3);
  return v.replace(/^0(?=[1-9])/, "");
};

const messages: Record<string, string> = {
  "auth/unauthorized-domain": "This website still needs to be allowed in Firebase sign-in settings.",
  "auth/captcha-check-failed": "Phone verification was blocked. Complete the check and try again.",
  "auth/invalid-app-credential": "Phone verification could not validate this website. Try again later.",
  "auth/operation-not-allowed": "This sign-in method is not turned on.",
  "auth/popup-closed-by-user": "Google sign-in was closed. Try again when ready.",
  "auth/credential-already-in-use": "That Google account is already in use. Try again to switch to it.",
  "auth/popup-blocked": "Your browser blocked the Google window. Allow pop-ups and try again.",
  "auth/invalid-verification-code": "That SMS code is not right.",
  "auth/code-expired": "The code expired. Request a new one.",
  "auth/too-many-requests": "Too many attempts. Please wait and try again.",
  "auth/quota-exceeded": "We can't send more SMS codes right now. Try Google sign-in or try later.",
  "auth/invalid-phone-number": "Enter a valid Liberian phone number.",
  "auth/cancelled-popup-request": "Another Google window was already open. Try again.",
  "auth/network-request-failed": "No connection to Google. Check your internet and try again.",
  "auth/web-storage-unsupported": "Your browser is blocking the storage sign-in needs. Allow cookies for this site, or leave private browsing.",
  "auth/invalid-api-key": "Sign-in is not set up correctly on this website.",
  "auth/api-key-not-valid.-please-pass-a-valid-api-key.": "Sign-in is not set up correctly on this website.",
  "auth/user-disabled": "This account has been turned off. Contact Aura support.",
};
// Unknown errors keep Firebase's code (never its full message) so the cause can be found.
const failure = (e: unknown) => {
  const code = (e as { code?: string })?.code || "";
  console.warn("Sign-in failed", code || e);
  return messages[code] || `Sign-in could not be completed. Please try again.${code ? ` (${code.replace(/^auth\//, "")})` : ""}`;
};

export function LoginDialog() {
  const { prompt, finish } = useLoginPrompt();
  const user = useUser();
  const [phoneMode, setPhoneMode] = useState(false);
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [sentTo, setSentTo] = useState("");
  const [confirmation, setConfirmation] = useState<ConfirmationResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const container = useRef<HTMLDivElement>(null);
  const verifier = useRef<RecaptchaVerifier | null>(null);
  const attempt = useRef(0);

  const reset = () => {
    attempt.current++;
    verifier.current?.clear();
    verifier.current = null;
    if (container.current) container.current.innerHTML = "";
    setBusy(false);
    setConfirmation(null);
    setSentTo("");
    setCode("");
    setError("");
    setPhoneMode(false);
  };

  // Signed in (here or in another tab): close and continue.
  useEffect(() => {
    if (prompt && user && !user.isAnonymous) {
      reset();
      finish(true);
    }
  }, [prompt, user]);

  // Google's window closed without signing in: give the buttons back.
  useEffect(() => {
    if (!busy || phoneMode) return;
    const mine = attempt.current;
    let timer = 0;
    const back = () => {
      clearTimeout(timer);
      timer = window.setTimeout(() => {
        if (attempt.current === mine) {
          attempt.current++;
          setBusy(false);
          setError("Google sign-in did not finish. Try again.");
        }
      }, 4000);
    };
    window.addEventListener("focus", back);
    return () => {
      window.removeEventListener("focus", back);
      clearTimeout(timer);
    };
  }, [busy, phoneMode]);

  if (!prompt) return null;

  const close = () => {
    reset();
    finish(false);
  };

  const google = async () => {
    setPhoneMode(false);
    setBusy(true);
    setError("");
    const mine = ++attempt.current;
    try {
      await signInWithGoogle();
    } catch (e) {
      if (attempt.current === mine) setError(failure(e));
    } finally {
      if (attempt.current === mine) setBusy(false);
    }
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setError("");
    const mine = ++attempt.current;
    if (confirmation) {
      if (!/^\d{6}$/.test(code.trim())) return setError("Enter the six-digit SMS code.");
      setBusy(true);
      try {
        await confirmation.confirm(code.trim());
      } catch (err) {
        if (attempt.current === mine) setError(failure(err));
      } finally {
        if (attempt.current === mine) setBusy(false);
      }
      return;
    }
    if (!/^[1-9]\d{8}$/.test(phone)) return setError("Enter nine digits after +231, for example 770 400 338.");
    if (!container.current) return;
    setBusy(true);
    try {
      verifier.current?.clear();
      const full = `+231${phone}`;
      const r = await startPhoneSignIn(full, container.current, () => {
        if (attempt.current === mine) {
          setBusy(false);
          setError("The security check expired. Try again.");
        }
      });
      if (attempt.current !== mine) return;
      verifier.current = r.verifier;
      setConfirmation(r.confirmation);
      setSentTo(full);
    } catch (err) {
      if (attempt.current === mine) setError(failure(err));
    } finally {
      if (attempt.current === mine) setBusy(false);
    }
  };

  return (
    <Dialog title="Sign in to Aura" onClose={close}>
      <form onSubmit={submit} className="space-y-3">
        {prompt.reason && <p className="text-sm text-muted">{prompt.reason}</p>}
        <Button tone="secondary" className="w-full py-3" disabled={busy} onClick={google}>
          <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden>
            <path fill="#4285F4" d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.4h6.5a5.6 5.6 0 0 1-2.4 3.6v3h3.9c2.2-2.1 3.5-5.1 3.5-8.7Z" />
            <path fill="#34A853" d="M12 24c3.2 0 6-1.1 8-2.9l-3.9-3c-1.1.7-2.5 1.2-4.1 1.2-3.1 0-5.8-2.1-6.7-5H1.3v3.1A12 12 0 0 0 12 24Z" />
            <path fill="#FBBC05" d="M5.3 14.3a7.2 7.2 0 0 1 0-4.6V6.6h-4a12 12 0 0 0 0 10.8l4-3.1Z" />
            <path fill="#EA4335" d="M12 4.8c1.8 0 3.3.6 4.6 1.8l3.4-3.4A12 12 0 0 0 1.3 6.6l4 3.1c.9-2.9 3.6-4.9 6.7-4.9Z" />
          </svg>
          Continue with Google
        </Button>
        {phoneEnabled && <Button tone="secondary" className="w-full py-3" disabled={busy || !!confirmation} onClick={() => setPhoneMode((v) => !v)}>
          <Phone className="h-5 w-5" /> Continue with phone
        </Button>}
        {phoneEnabled && phoneMode && (
          <>
            <Field label="Phone number">
              <div className="flex overflow-hidden rounded-xl ring-1 ring-line focus-within:ring-2 focus-within:ring-aura">
                <span className="flex items-center bg-gray-50 px-3 text-sm font-semibold text-muted">+231</span>
                <input
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel-national"
                  placeholder="770 400 338"
                  disabled={busy || !!confirmation}
                  value={phone}
                  onChange={(e) => {
                    setPhone(localLiberian(e.target.value));
                    setError("");
                  }}
                  className="min-w-0 flex-1 px-3 py-2.5 text-sm outline-none"
                />
              </div>
            </Field>
            {confirmation && (
              <>
                <p role="status" className="text-sm">
                  We sent a code to <b>{sentTo}</b>. Check your SMS messages.
                </p>
                <Field label="6-digit SMS code">
                  <input
                    autoComplete="one-time-code"
                    inputMode="numeric"
                    maxLength={6}
                    value={code}
                    disabled={busy}
                    onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
                    className={inputClass + " tracking-[0.4em]"}
                  />
                </Field>
              </>
            )}
            <Button type="submit" className="w-full py-3" disabled={busy}>
              {busy ? "Please wait…" : confirmation ? "Verify code" : "Send SMS code"}
            </Button>
            {confirmation && (
              <Button
                tone="ghost"
                className="w-full"
                disabled={busy}
                onClick={() => {
                  verifier.current?.clear();
                  verifier.current = null;
                  setConfirmation(null);
                  setCode("");
                }}
              >
                Use a different number
              </Button>
            )}
          </>
        )}
        {busy && (
          <Button tone="ghost" className="w-full" onClick={() => { attempt.current++; setBusy(false); }}>
            Cancel
          </Button>
        )}
        <div ref={container} />
        {error && (
          <p role="alert" className="rounded-xl bg-deal-soft px-4 py-3 text-sm font-semibold text-deal">
            {error}
          </p>
        )}
        <p className="text-center text-xs text-muted">
          By continuing you agree to the{" "}
          <a className="underline" href="/terms" target="_blank" rel="noreferrer">
            Terms
          </a>{" "}
          and{" "}
          <a className="underline" href="/privacy" target="_blank" rel="noreferrer">
            Privacy Policy
          </a>
          .
        </p>
      </form>
    </Dialog>
  );
}
