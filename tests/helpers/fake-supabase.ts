/**
 * Tiny in-memory stand-in for the parts of the Supabase query builder the
 * repository uses. It also applies "row level security": a client created for
 * user A only sees rows whose owner_id (or profiles.id) is A.
 */
import type { SupabaseClient } from "@supabase/supabase-js";

type Row = Record<string, unknown>;
export type FakeDb = { presentations: Row[]; presentation_versions: Row[]; [table: string]: Row[] };

export function createFakeDb(): FakeDb {
  return { presentations: [], presentation_versions: [] };
}

type Filter = (row: Row) => boolean;

class Query {
  private filters: Filter[] = [];
  private orderBy: { col: string; asc: boolean } | null = null;
  private lim: number | null = null;
  private rangeFrom: number | null = null;
  private rangeTo: number | null = null;
  private action: "select" | "insert" | "update" | "delete" = "select";
  private payload: Row | Row[] | null = null;
  private returning = false;
  private mode: "many" | "single" | "maybe" = "many";

  constructor(private db: FakeDb, private table: string, private userId: string | null, private failWith: string | null) {}

  select() { if (this.action === "select") this.returning = true; else this.returning = true; return this; }
  insert(values: Row | Row[]) { this.action = "insert"; this.payload = values; return this; }
  update(values: Row) { this.action = "update"; this.payload = values; return this; }
  delete() { this.action = "delete"; return this; }
  eq(col: string, value: unknown) { this.filters.push((r) => r[col] === value); return this; }
  in(col: string, values: unknown[]) { this.filters.push((r) => values.includes(r[col])); return this; }
  order(col: string, opts?: { ascending?: boolean }) { this.orderBy = { col, asc: opts?.ascending ?? true }; return this; }
  limit(n: number) { this.lim = n; return this; }
  range(from: number, to: number) { this.rangeFrom = from; this.rangeTo = to; return this; }
  single() { this.mode = "single"; return this; }
  maybeSingle() { this.mode = "maybe"; return this; }

  private visible(row: Row) {
    if (!this.userId) return false;
    const owner = this.table === "profiles" ? row.id : row.owner_id;
    return owner === this.userId;
  }

  private run(): { data: unknown; error: { message: string } | null } {
    if (this.failWith) return { data: null, error: { message: this.failWith } };
    const rows = (this.db[this.table] ??= []);
    let result: Row[] = [];
    if (this.action === "insert") {
      const items = Array.isArray(this.payload) ? this.payload : [this.payload!];
      for (const item of items) {
        const row: Row = { id: crypto.randomUUID(), created_at: new Date().toISOString(), updated_at: new Date().toISOString(), ...item };
        if (!this.visible(row)) return { data: null, error: { message: "new row violates row-level security policy" } };
        if (this.table === "presentation_versions") {
          const parent = this.db.presentations.find((p) => p.id === row.presentation_id);
          if (!parent || parent.owner_id !== this.userId) return { data: null, error: { message: "new row violates row-level security policy" } };
          if (rows.some((r) => r.presentation_id === row.presentation_id && r.version_number === row.version_number)) return { data: null, error: { message: "duplicate key" } };
        }
        rows.push(row);
        result.push(row);
      }
    } else {
      const matched = rows.filter((r) => this.visible(r) && this.filters.every((f) => f(r)));
      if (this.action === "update") {
        for (const r of matched) Object.assign(r, this.payload, { updated_at: new Date().toISOString() });
        result = matched;
      } else if (this.action === "delete") {
        this.db[this.table] = rows.filter((r) => !matched.includes(r));
        if (this.table === "presentations") this.db.presentation_versions = this.db.presentation_versions.filter((v) => !matched.some((m) => m.id === v.presentation_id));
        result = matched;
      } else {
        result = [...matched];
      }
    }
    if (this.orderBy) {
      const { col, asc } = this.orderBy;
      result.sort((a, b) => ((a[col] as number) > (b[col] as number) ? 1 : (a[col] as number) < (b[col] as number) ? -1 : 0) * (asc ? 1 : -1));
    }
    if (this.rangeFrom !== null) result = result.slice(this.rangeFrom, (this.rangeTo ?? result.length) + 1);
    if (this.lim !== null) result = result.slice(0, this.lim);
    const copy = structuredClone(result);
    if (this.mode === "single") return copy.length === 1 ? { data: copy[0], error: null } : { data: null, error: { message: "expected one row" } };
    if (this.mode === "maybe") return { data: copy[0] ?? null, error: null };
    return { data: this.action === "select" || this.returning ? copy : null, error: null };
  }

  then<T>(resolve: (value: { data: unknown; error: { message: string } | null }) => T, reject?: (e: unknown) => T) {
    try {
      return Promise.resolve(resolve(this.run()));
    } catch (e) {
      return reject ? Promise.resolve(reject(e)) : Promise.reject(e);
    }
  }
}

/** A client signed in as `userId` (or signed out with null). `failWith` makes every query error. */
export function fakeClient(db: FakeDb, userId: string | null, failWith: string | null = null): SupabaseClient {
  return {
    from: (table: string) => new Query(db, table, userId, failWith),
    auth: { getClaims: async () => ({ data: userId ? { claims: { sub: userId } } : null, error: null }) }
  } as unknown as SupabaseClient;
}
