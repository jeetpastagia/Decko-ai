/** Tables (v3 Sprint 12, ADR-029): a real <table>, styled by the theme. */
import type { TableElement } from "../schema";
import type { Theme } from "../themes";
import { mix, readableOn } from "./palette";

/** Auto text size: smaller as the table gets bigger, in 1/1000 of slide width. */
export function tableFontSize(el: Pick<TableElement, "rows" | "fontSize" | "height" | "width">): number {
  if (el.fontSize) return el.fontSize;
  const rows = el.rows.length;
  const cols = Math.max(...el.rows.map((r) => r.length));
  const byRows = (el.height * 9) / 16 / rows * 4.2; // fit rows into the box height
  const byCols = el.width / cols * 1.6;
  return Math.max(9, Math.min(18, byRows, byCols));
}

export function TableView({ element: el, theme, animate = false }: { element: TableElement; theme: Theme; animate?: boolean }) {
  const header = el.headerRow !== false;
  const cols = Math.max(...el.rows.map((r) => r.length));
  const size = tableFontSize(el);
  const head = theme.colors.accent;
  const stripe = mix(theme.colors.surface, theme.colors.background, 0.5);
  const [first, ...rest] = el.rows;
  const pad = (row: string[]) => [...row, ...Array(cols - row.length).fill("")];
  return (
    <div className={animate ? "deck-table deck-table-animate" : "deck-table"} style={{ width: "100%", height: "100%", overflow: "hidden", borderRadius: "0.8cqw", fontFamily: "var(--deck-font-body)" }}>
      <table style={{ width: "100%", height: "100%", borderCollapse: "collapse", tableLayout: "fixed", fontSize: `${size * 0.1}cqw`, lineHeight: 1.3, color: theme.colors.text }}>
        {header && (
          <thead>
            <tr>{pad(first).map((c, i) => <th key={i} scope="col" style={{ background: head, color: readableOn(head), textAlign: "left", padding: "0.5em 0.8em", fontWeight: 700 }}>{c}</th>)}</tr>
          </thead>
        )}
        <tbody>
          {(header ? rest : el.rows).map((row, r) => (
            <tr key={r} className="deck-table-row" style={{ background: r % 2 ? stripe : theme.colors.surface, animationDelay: `${r * 60}ms` }}>
              {pad(row).map((c, i) => <td key={i} style={{ padding: "0.45em 0.8em", borderTop: `0.08cqw solid ${mix(theme.colors.muted, theme.colors.surface, 0.6)}`, overflowWrap: "anywhere", fontWeight: i === 0 ? 600 : 400 }}>{c}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
