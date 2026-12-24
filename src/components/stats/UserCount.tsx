"use client";

import { useEffect, useState } from "react";
import { Users } from "lucide-react";

type Stats = { users: number; activeWeek: number };

const fmt = (n: number) => new Intl.NumberFormat("en").format(n);

/** Small numbers lower trust rather than raise it (owner review, item 04), so they stay hidden. */
export const MIN_USERS_SHOWN = 100;
export const MIN_ACTIVE_SHOWN = 10;

/** "1,234 people use Decko · 87 active this week". Renders nothing until the numbers arrive, if they can't, or while they're small. */
export function UserCount() {
  const [stats, setStats] = useState<Stats | null>(null);
  useEffect(() => {
    let alive = true;
    fetch("/api/stats")
      .then((res) => (res.status === 200 ? res.json() : null))
      .then((data: unknown) => {
        const s = data as Partial<Stats> | null;
        if (alive && s && Number.isInteger(s.users) && Number.isInteger(s.activeWeek)) setStats(s as Stats);
      })
      .catch(() => {});
    return () => { alive = false; };
  }, []);
  if (!stats || stats.users < MIN_USERS_SHOWN) return null;
  return (
    <p className="user-count" data-testid="user-count">
      <Users size={13} aria-hidden="true" />
      <span><b>{fmt(stats.users)}</b> people use Decko</span>
      {stats.activeWeek >= MIN_ACTIVE_SHOWN && <span className="user-count-week">· <b>{fmt(stats.activeWeek)}</b> active this week</span>}
    </p>
  );
}
