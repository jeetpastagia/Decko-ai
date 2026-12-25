"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Check, CircleHelp, KeyRound, LogIn, LogOut, Monitor, Moon, Sparkles, Sun, UserPlus, UserRound } from "lucide-react";
import { AppShell } from "@/components/shell/AppShell";
import { FEEDBACK_URL } from "@/components/shell/links";
import { useAppearance, type Appearance } from "@/components/editor/appearance";
import { useUiMotion, type UiMotion } from "@/features/settings/ui-motion";
import { signOut, useAuth } from "@/features/auth/useAuth";

const appVersion = (process.env.NEXT_PUBLIC_APP_VERSION ?? "").replace(/^(\d+\.\d+)\.0$/, "$1") || "2.0";

/** A tiny picture of the app in light or dark, for the appearance cards. */
function Preview({ dark }: { dark: boolean }) {
  const c = dark
    ? { bg: "#000", side: "#111", line: "#2a2a2a", card: "#151515", text: "#3a3a3a" }
    : { bg: "#f8f8fc", side: "#fff", line: "#e9e6f2", card: "#fff", text: "#dcd9e6" };
  return (
    <span aria-hidden className="flex h-[84px] overflow-hidden rounded-lg border" style={{ background: c.bg, borderColor: c.line }}>
      <span className="flex w-[30%] flex-col gap-1.5 border-r p-2" style={{ background: c.side, borderColor: c.line }}>
        <span className="h-2 w-[70%] rounded" style={{ background: "#7357ed" }} />
        <span className="h-1.5 w-[80%] rounded" style={{ background: c.text }} />
        <span className="h-1.5 w-[60%] rounded" style={{ background: c.text }} />
      </span>
      <span className="flex flex-1 flex-col gap-1.5 p-2">
        <span className="h-2 w-[55%] rounded" style={{ background: c.text }} />
        <span className="flex-1 rounded-md border" style={{ background: c.card, borderColor: c.line }} />
      </span>
    </span>
  );
}

const appearanceOptions: { id: Appearance; label: string; hint: string; icon: typeof Sun }[] = [
  { id: "light", label: "Light", hint: "Bright and clean", icon: Sun },
  { id: "dark", label: "Dark", hint: "Black, easy on the eyes", icon: Moon },
  { id: "system", label: "System", hint: "Follows your device", icon: Monitor }
];

const motionOptions: { id: UiMotion; label: string; hint: string }[] = [
  { id: "full", label: "Full", hint: "Smooth hovers and transitions" },
  { id: "reduced", label: "Reduced", hint: "No lifts, slides or sweeps" }
];

function Card({ id, title, hint, children }: { id: string; title: string; hint: string; children: React.ReactNode }) {
  return (
    <section aria-labelledby={id} className="panel p-5">
      <h2 id={id} className="m-0 font-[family-name:var(--font-manrope)] text-[16px] font-extrabold text-[var(--ed-ink)]">{title}</h2>
      <p className="m-0 mb-4 mt-0.5 text-[12.5px] text-[var(--ed-muted)]">{hint}</p>
      {children}
    </section>
  );
}

/** Settings (v3 redesign, ADR-039): appearance for the whole site, interface motion, account shortcuts. */
export default function SettingsPage() {
  const { appearance, resolved, setAppearance } = useAppearance();
  const { motion, setMotion } = useUiMotion();
  const auth = useAuth();
  const router = useRouter();
  const guest = auth.status === "signed-in" && auth.guest;

  const row = "soft-button no-underline";

  return (
    <AppShell active="settings" crumb="Settings">
      <div className="mb-6">
        <h1 className="m-0 font-[family-name:var(--font-manrope)] text-[28px] font-extrabold tracking-tight text-[var(--ed-ink)]">Settings</h1>
        <p className="m-0 mt-1 text-[13px] text-[var(--ed-muted)]">How Decko looks and feels on this device. Your slides keep their own theme.</p>
      </div>

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="space-y-5">
          <Card id="appearance-h" title="Appearance" hint="Applies to every screen: home, create, the editor and your account.">
            <div role="radiogroup" aria-labelledby="appearance-h" className="grid gap-3 sm:grid-cols-3">
              {appearanceOptions.map(({ id, label, hint, icon: Icon }) => {
                const on = appearance === id;
                return (
                  <button key={id} type="button" role="radio" aria-checked={on} onClick={() => setAppearance(id)}
                    className={`choice relative rounded-xl border-2 bg-[var(--ed-surface)] p-2.5 text-left ${on ? "border-[var(--ed-accent)]" : "border-[var(--ed-line)]"}`}>
                    {id === "system" ? (
                      <span aria-hidden className="grid grid-cols-2 gap-1"><Preview dark={false} /><Preview dark /></span>
                    ) : <Preview dark={id === "dark"} />}
                    <span className="mt-2.5 flex items-center gap-2">
                      <Icon size={15} className={on ? "text-[var(--ed-accent)]" : "text-[var(--ed-muted)]"} aria-hidden />
                      <span className="min-w-0 flex-1"><b className="block text-[13px] text-[var(--ed-ink)]">{label}</b><small className="block text-[11px] text-[var(--ed-muted)]">{hint}</small></span>
                      {on && <span className="grid h-5 w-5 place-items-center rounded-full bg-[var(--ed-accent)] text-white"><Check size={12} aria-hidden /></span>}
                    </span>
                  </button>
                );
              })}
            </div>
            {appearance === "system" && <p className="m-0 mt-3 text-[12px] text-[var(--ed-muted)]">Your device is using <b className="text-[var(--ed-ink2)]">{resolved}</b> mode right now.</p>}
          </Card>

          <Card id="motion-h" title="Interface animations" hint="Hover lifts, sliding arrows and button sweeps. Presenting keeps each deck's own motion.">
            <div role="radiogroup" aria-labelledby="motion-h" className="grid gap-3 sm:grid-cols-2">
              {motionOptions.map(({ id, label, hint }) => {
                const on = motion === id;
                return (
                  <button key={id} type="button" role="radio" aria-checked={on} onClick={() => setMotion(id)}
                    className={`choice flex items-center gap-3 rounded-xl border-2 bg-[var(--ed-surface)] p-3 text-left ${on ? "border-[var(--ed-accent)]" : "border-[var(--ed-line)]"}`}>
                    <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-lg ${on ? "bg-[var(--ed-accent)] text-white" : "bg-[var(--ed-subtle)] text-[var(--ed-muted)]"}`}><Sparkles size={16} aria-hidden /></span>
                    <span><b className="block text-[13px] text-[var(--ed-ink)]">{label}</b><small className="block text-[11px] text-[var(--ed-muted)]">{hint}</small></span>
                  </button>
                );
              })}
            </div>
            <p className="m-0 mt-3 text-[11.5px] text-[var(--ed-faint)]">If your device is set to reduce motion, Decko always uses reduced.</p>
          </Card>
        </div>

        <div className="space-y-5">
          <Card id="account-h" title="Account" hint={auth.status === "signed-in" ? (guest ? "You're trying Decko as a guest." : auth.email) : auth.status === "disabled" ? "Accounts are off in this copy of Decko." : "Sign in to keep your presentations safe."}>
            <div className="flex flex-col gap-2">
              {auth.status === "signed-in" && <Link href="/account" className={row}><UserRound size={15} /> Account &amp; usage</Link>}
              {auth.status === "signed-in" && !guest && <Link href="/account/password" className={row}><KeyRound size={15} /> Change password</Link>}
              {guest && <Link href="/login?mode=sign-up&next=%2Fsettings" className={row}><UserPlus size={15} /> Save your work</Link>}
              {auth.status === "signed-in" && !guest && (
                <button type="button" className={row} onClick={() => void signOut().then(() => router.refresh())}><LogOut size={15} /> Sign out</button>
              )}
              {auth.status === "signed-out" && (
                <>
                  <Link href="/login?next=%2Fsettings" className={row}><LogIn size={15} /> Sign in</Link>
                  <Link href="/login?mode=sign-up&next=%2Fsettings" className={row}><UserPlus size={15} /> Create a free account</Link>
                </>
              )}
            </div>
          </Card>

          <Card id="about-h" title="About Decko" hint={`Version ${appVersion}`}>
            <div className="flex flex-col gap-2">
              <a href={FEEDBACK_URL} target="_blank" rel="noopener noreferrer" className={row}><CircleHelp size={15} /> Help &amp; feedback</a>
            </div>
            <p className="m-0 mt-3 text-[11.5px] text-[var(--ed-faint)]">These settings are saved in this browser.</p>
          </Card>
        </div>
      </div>
    </AppShell>
  );
}
