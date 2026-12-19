"use client";

import { useEffect, useState } from "react";
import { Users } from "lucide-react";

type Stats = { users: number; activeWeek: number };

const fmt = (n: number) => new Intl.NumberFormat("en").format(n);

/** "1,234 people use Decko · 87 active this week". Renders nothing until the numbers arrive, or if they can't. */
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
  if (!stats || stats.users < 1) return null;
  return (
    <p className="user-count" data-testid="user-count">
      <Users size={13} aria-hidden="true" />
      <span><b>{fmt(stats.users)}</b> {stats.users === 1 ? "person uses" : "people use"} Decko</span>
      {stats.activeWeek > 0 && <span className="user-count-week">· <b>{fmt(stats.activeWeek)}</b> active this week</span>}
    </p>
  );
}
