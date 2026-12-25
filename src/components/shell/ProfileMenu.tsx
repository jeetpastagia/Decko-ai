"use client";

import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronDown, CircleHelp, Clock3, LogIn, LogOut, Monitor, Moon, Settings, Sun, UserRound, UserPlus } from "lucide-react";
import { signOut, useAuth } from "@/features/auth/useAuth";
import { useAppearance, type Appearance } from "@/components/editor/appearance";

import { FEEDBACK_URL } from "./links";

const appearances: { id: Appearance; label: string; icon: typeof Sun }[] = [
  { id: "light", label: "Light", icon: Sun },
  { id: "dark", label: "Dark", icon: Moon },
  { id: "system", label: "System", icon: Monitor }
];

/**
 * The profile button in the top bar (v3 redesign, ADR-039): avatar, name and a menu with
 * Settings, account, appearance (Light / Dark / System), help and sign in/out.
 */
export function ProfileMenu() {
  const auth = useAuth();
  const router = useRouter();
  const { appearance, setAppearance } = useAppearance();
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);

  const signedIn = auth.status === "signed-in";
  const guest = signedIn && auth.guest;
  const email = signedIn && !guest ? auth.email : "";
  const name = guest ? "Guest" : email ? email.split("@")[0] : auth.status === "disabled" ? "Decko Creator" : "Guest";
  const initial = (name[0] ?? "D").toUpperCase();
  const plan = guest ? "Guest trial" : signedIn ? "Free plan" : auth.status === "disabled" ? "Local preview" : "Not signed in";

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => { if (!root.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("pointerdown", onDown);
    // Focus the first item when the menu opens.
    menu.current?.querySelector<HTMLElement>("[role^=menuitem]")?.focus();
    return () => document.removeEventListener("pointerdown", onDown);
  }, [open]);

  const close = (refocus = true) => {
    setOpen(false);
    if (refocus) button.current?.focus();
  };

  const onMenuKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const items = [...(menu.current?.querySelectorAll<HTMLElement>("[role^=menuitem]") ?? [])];
    const at = items.indexOf(document.activeElement as HTMLElement);
    if (e.key === "Escape") { e.preventDefault(); close(); }
    else if (e.key === "ArrowDown") { e.preventDefault(); items[(at + 1) % items.length]?.focus(); }
    else if (e.key === "ArrowUp") { e.preventDefault(); items[(at - 1 + items.length) % items.length]?.focus(); }
    else if (e.key === "Home") { e.preventDefault(); items[0]?.focus(); }
    else if (e.key === "End") { e.preventDefault(); items.at(-1)?.focus(); }
    else if (e.key === "Tab") setOpen(false);
  };

  const item = "flex w-full items-center gap-2.5 rounded-lg border-0 bg-transparent px-2.5 py-2 text-left text-[13px] text-[var(--ed-ink2)] no-underline outline-none hover:bg-[var(--ed-hover)] hover:text-[var(--ed-ink)] focus-visible:bg-[var(--ed-hover)] focus-visible:text-[var(--ed-ink)]";

  return (
    <div ref={root} className="profile-menu relative">
      <button ref={button} type="button" aria-haspopup="menu" aria-expanded={open} aria-controls="profile-menu" aria-label={`Account menu: ${name}`}
        onClick={() => setOpen((o) => !o)} onKeyDown={(e) => { if (e.key === "ArrowDown" && !open) { e.preventDefault(); setOpen(true); } }}
        className="profile-trigger">
        <span className="top-avatar" aria-hidden>{initial}</span>
        <span className="profile-trigger-text"><b>{name}</b><small>{plan}</small></span>
        <ChevronDown size={15} aria-hidden className={`profile-chevron${open ? " is-open" : ""}`} />
      </button>

      {open && (
        <div ref={menu} id="profile-menu" role="menu" aria-label="Account" onKeyDown={onMenuKey} className="profile-dropdown">
          <div className="flex items-center gap-3 border-b border-[var(--ed-line-soft)] px-3 pb-3 pt-2">
            <span className="top-avatar h-9 w-9 text-[14px]" aria-hidden>{initial}</span>
            <span className="min-w-0">
              <b className="block truncate text-[13px] text-[var(--ed-ink)]" title={email || undefined}>{email || name}</b>
              <small className="block text-[11.5px] text-[var(--ed-muted)]">{plan}</small>
            </span>
          </div>
          <div className="p-1.5">
            <Link role="menuitem" href="/settings" className={item} onClick={() => setOpen(false)}><Settings size={16} /> Settings</Link>
            {signedIn && <Link role="menuitem" href="/account" className={item} onClick={() => setOpen(false)}><UserRound size={16} /> Account &amp; usage</Link>}
            {signedIn && <Link role="menuitem" href="/#library-heading" className={item} onClick={() => setOpen(false)}><Clock3 size={16} /> My presentations</Link>}
            <a role="menuitem" href={FEEDBACK_URL} target="_blank" rel="noopener noreferrer" className={item} onClick={() => setOpen(false)}><CircleHelp size={16} /> Help &amp; feedback</a>
          </div>
          <div className="border-t border-[var(--ed-line-soft)] px-3 py-2.5">
            <p className="m-0 mb-1.5 text-[10.5px] font-bold tracking-wide text-[var(--ed-faint)]">APPEARANCE</p>
            <div role="group" aria-label="Appearance" className="grid grid-cols-3 gap-1 rounded-lg bg-[var(--ed-subtle)] p-1">
              {appearances.map(({ id, label, icon: Icon }) => (
                <button key={id} type="button" role="menuitemradio" aria-checked={appearance === id} onClick={() => setAppearance(id)}
                  className={`flex items-center justify-center gap-1.5 rounded-md border-0 px-2 py-1.5 text-[12px] font-semibold outline-none focus-visible:ring-2 focus-visible:ring-[var(--ed-focus)] ${appearance === id ? "bg-[var(--ed-surface)] text-[var(--ed-ink)] shadow-sm" : "bg-transparent text-[var(--ed-muted)] hover:text-[var(--ed-ink)]"}`}>
                  <Icon size={13} aria-hidden /> {label}
                </button>
              ))}
            </div>
          </div>
          <div className="border-t border-[var(--ed-line-soft)] p-1.5">
            {guest ? (
              <Link role="menuitem" href="/login?mode=sign-up" className={item} onClick={() => setOpen(false)}><UserPlus size={16} /> Save your work</Link>
            ) : signedIn ? (
              <button role="menuitem" type="button" className={item} onClick={() => { close(false); void signOut().then(() => router.refresh()); }}><LogOut size={16} /> Sign out</button>
            ) : auth.status === "signed-out" ? (
              <>
                <Link role="menuitem" href="/login" className={item} onClick={() => setOpen(false)}><LogIn size={16} /> Sign in</Link>
                <Link role="menuitem" href="/login?mode=sign-up" className={item} onClick={() => setOpen(false)}><UserPlus size={16} /> Create a free account</Link>
              </>
            ) : (
              <p className="m-0 px-2.5 py-2 text-[12px] text-[var(--ed-muted)]">Accounts are off in this copy of Decko.</p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
