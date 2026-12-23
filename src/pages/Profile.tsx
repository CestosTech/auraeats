import { lazy, Suspense, useEffect, useState } from "react";
import { MapPin } from "lucide-react";
import { friendly, useRemote } from "../lib/api";
import { useUser } from "../lib/auth";
import { fullPhone, saveProfile, useContact, type Contact } from "../lib/profile";
import { goBack } from "../lib/router";
import { useSeo } from "../lib/seo";
import { Busy, Button, Field, inputClass, Notice } from "../components/forms";
import { toast } from "../components/Toast";
import { PushSetting } from "../components/PushCard";
import { SignInGate } from "../components/ui";

const PlacePicker = lazy(() => import("../components/PlacePicker"));

// Many Liberian spots have only a map code ("76HQ+WV4, Monrovia"): never swap a typed landmark for one.
const MAP_CODE = /^[2-9CFGHJMPQRVWX]{4,8}\+/;

export function ProfilePage() {
  useSeo({ title: "Your profile", noindex: true });
  return (
    <SignInGate guests reason="Sign in to add your name, phone and location for the kitchens you order from.">
      <ProfileForm />
    </SignInGate>
  );
}

function ProfileForm() {
  const user = useUser();
  const me = useRemote<{ name: string; phone: string; address: string }>("/v1/me");
  const saved = useContact();
  const [form, setForm] = useState<Contact | null>(null);
  const [picking, setPicking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const patch = (p: Partial<Contact>) => setForm((f) => f && { ...f, ...p });

  useEffect(() => {
    if (form || !me.data || !saved.data) return;
    const d = saved.data.details;
    setForm({
      name: me.data.name || d?.name || user?.displayName || "",
      phone: d?.phone || me.data.phone || "",
      address: d?.address || me.data.address || "",
      area: d?.area || "",
      coords: d?.coords || null,
    });
  }, [me.data, saved.data]);

  if (!form) {
    const failed = me.error || saved.error;
    return failed ? (
      <Notice
        error={failed}
        retry={() => {
          me.reload();
          saved.reload();
        }}
      />
    ) : (
      <Busy />
    );
  }

  const save = async () => {
    const phone = fullPhone(form.phone);
    if (!form.name.trim()) return setError("Add your name so kitchens know what to call you.");
    if (phone === null) return setError("Check the phone number, for example 0770 400 338.");
    setBusy(true);
    setError(null);
    try {
      await saveProfile({ ...form, phone });
      toast("Profile saved");
      goBack("/");
    } catch (e) {
      setError(friendly(e));
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-xl space-y-4">
      <div>
        <h1 className="text-2xl font-extrabold">Your profile</h1>
        <p className="mt-1 text-sm text-muted">Kitchens use this to call you about your order. Your phone is shared only with kitchens you order from.</p>
      </div>
      <PushSetting />
      <form
        className="space-y-4 rounded-2xl bg-white p-4 ring-1 ring-line sm:p-5"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <Field label="Your name">
          <input autoComplete="name" maxLength={100} value={form.name} onChange={(e) => patch({ name: e.target.value })} className={inputClass} />
        </Field>
        <Field label="Phone number" hint="+231 is added to local numbers.">
          <input type="tel" autoComplete="tel" maxLength={25} placeholder="0770 400 338" value={form.phone} onChange={(e) => patch({ phone: e.target.value })} className={inputClass} />
        </Field>
        <Field label="Your location" hint="Street and landmark, so riders can find you.">
          <input autoComplete="street-address" maxLength={300} placeholder="e.g. 12th Street, Sinkor, near the pharmacy" value={form.address} onChange={(e) => patch({ address: e.target.value })} className={inputClass} />
        </Field>
        <div className="flex flex-wrap items-center gap-3">
          <Button tone="secondary" onClick={() => setPicking(true)}>
            <MapPin className="h-4 w-4 text-deal" /> {form.coords ? "Change map pin" : "Set on map"}
          </Button>
          {form.coords && (
            <button type="button" onClick={() => patch({ coords: null })} className="text-sm font-semibold text-muted underline underline-offset-4">
              Remove pin
            </button>
          )}
        </div>
        <Notice error={error} />
        <Button type="submit" className="w-full py-3" disabled={busy}>
          {busy ? "Saving…" : "Save profile"}
        </Button>
      </form>
      {picking && (
        <Suspense fallback={null}>
          <PlacePicker
            initial={form.coords}
            onClose={() => setPicking(false)}
            onChoose={(p) => {
              patch({ coords: p.coords, area: p.area.slice(0, 200), address: (form.address && (!p.address || MAP_CODE.test(p.address)) && !MAP_CODE.test(form.address) ? form.address : p.address).slice(0, 300) });
              setPicking(false);
            }}
          />
        </Suspense>
      )}
    </div>
  );
}
