/**
 * Diagrams (v3 Sprint 12, ADR-029): timeline, process, cycle, flowchart,
 * org chart, comparison and SWOT. Boxes are HTML so text wraps; connectors are
 * SVG drawn in the element's own aspect ratio, so arrows never stretch.
 * Font sizes use cqw (1% of the slide's width), like the rest of the slide.
 */
import type { CSSProperties, ReactNode } from "react";
import type { DiagramElement } from "../schema";
import type { Theme } from "../themes";
import { mix, readableOn, seriesColors } from "./palette";

type Props = { element: DiagramElement; theme: Theme; animate?: boolean };
type Node = DiagramElement["nodes"][number];
type Box = { x: number; y: number; w: number; h: number }; // % of the element

const W = 1000;

const fit = (count: number, base: number, min: number) => `${Math.max(min, base - Math.max(0, count - 4) * 0.12)}cqw`;
const detailLines = (n: Node) => (n.detail ?? "").split(/\n|;\s*/).map((s) => s.trim()).filter(Boolean);

export function DiagramView({ element: el, theme, animate = false }: Props) {
  const H = (W * el.height * 9) / (el.width * 16);
  const common: CSSProperties = { position: "relative", width: "100%", height: "100%", fontFamily: "var(--deck-font-body)", color: theme.colors.text };
  const cls = animate ? "deck-diagram deck-diagram-animate" : "deck-diagram";
  const label = `${el.diagramType} diagram: ${el.nodes.map((n) => [n.label, n.detail].filter(Boolean).join(" ")).join(", ")}`;

  if (!el.nodes.length) {
    return <div role="img" aria-label="Empty diagram" style={{ ...common, display: "grid", placeItems: "center", border: `0.15cqw dashed ${theme.colors.muted}`, borderRadius: "1cqw", color: theme.colors.muted, fontSize: "1.4cqw" }}>Add steps to this diagram</div>;
  }

  let body: ReactNode;
  switch (el.diagramType) {
    case "swot": body = <Swot el={el} theme={theme} />; break;
    case "comparison": body = <Comparison el={el} theme={theme} />; break;
    case "timeline": body = <Timeline el={el} theme={theme} H={H} />; break;
    case "process": body = <Process el={el} theme={theme} />; break;
    case "cycle": body = <Cycle el={el} theme={theme} H={H} />; break;
    case "org": body = <Graph el={el} theme={theme} H={H} mode="org" />; break;
    case "flowchart": body = <Graph el={el} theme={theme} H={H} mode="flow" />; break;
  }
  return <div role="img" aria-label={label} className={cls} style={common}>{body}</div>;
}

type Part = { el: DiagramElement; theme: Theme };

function NodeCard({ node, color, box, index, size, align = "center" }: { node: Node; theme?: Theme; color: string; box?: Box; index: number; size: string; align?: "center" | "left" }) {
  const style: CSSProperties = {
    ...(box ? { position: "absolute", left: `${box.x}%`, top: `${box.y}%`, width: `${box.w}%`, height: `${box.h}%` } : null),
    display: "flex", flexDirection: "column", justifyContent: "center", alignItems: align === "center" ? "center" : "flex-start",
    textAlign: align, padding: "0.5cqw 0.8cqw", borderRadius: "0.9cqw", background: color, color: readableOn(color),
    fontSize: size, lineHeight: 1.25, overflow: "hidden", animationDelay: `${index * 90}ms`
  };
  return (
    <div className="deck-diagram-node" style={style}>
      <b style={{ fontWeight: 700 }}>{node.label}</b>
      {node.detail && <span style={{ fontSize: "0.82em", opacity: 0.85, marginTop: "0.2em" }}>{node.detail}</span>}
    </div>
  );
}

function Swot({ el, theme }: Part) {
  const names = ["Strengths", "Weaknesses", "Opportunities", "Threats"];
  const c = seriesColors(theme, 4);
  const tints = [c[0], mix(c[1], theme.colors.background, 0.15), c[2], mix(c[3], theme.colors.background, 0.15)];
  return (
    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gridTemplateRows: "1fr 1fr", gap: "0.8cqw", height: "100%" }}>
      {names.map((name, i) => {
        const node = el.nodes[i];
        const lines = node ? detailLines(node) : [];
        const fg = readableOn(tints[i]);
        return (
          <div key={name} className="deck-diagram-node" style={{ background: tints[i], color: fg, borderRadius: "1cqw", padding: "1cqw 1.2cqw", overflow: "hidden", animationDelay: `${i * 90}ms` }}>
            <b style={{ display: "block", fontSize: "1.5cqw", marginBottom: "0.4cqw" }}>{node?.label || name}</b>
            <ul style={{ margin: 0, paddingLeft: "1.3em", listStyle: "disc", fontSize: "1.2cqw", lineHeight: 1.35 }}>{lines.map((l, j) => <li key={j}>{l}</li>)}</ul>
          </div>
        );
      })}
    </div>
  );
}

function Comparison({ el, theme }: Part) {
  const cols = el.nodes.slice(0, 4);
  const colors = seriesColors(theme, cols.length);
  // Short columns read at a normal slide size; only long ones shrink (v4 Sprint 22: two
  // columns of three lines were tiny text in big empty boxes).
  const words = Math.max(...cols.map((n) => detailLines(n).join(" ").split(/\s+/).length * (cols.length / 2)));
  const size = words <= 40 ? 1.8 : words <= 70 ? 1.55 : 1.25;
  return (
    <div style={{ display: "grid", gridTemplateColumns: `repeat(${cols.length}, 1fr)`, gap: "1cqw", height: "100%" }}>
      {cols.map((n, i) => (
        <div key={n.id} className="deck-diagram-node" style={{ display: "flex", flexDirection: "column", borderRadius: "1cqw", overflow: "hidden", background: theme.colors.surface, animationDelay: `${i * 110}ms` }}>
          <b style={{ background: colors[i], color: readableOn(colors[i]), padding: "0.8cqw 1cqw", fontSize: `${Math.max(1.5, size + 0.2)}cqw` }}>{n.label}</b>
          <ul style={{ margin: 0, padding: "0.8cqw 1cqw 0.8cqw 2.2cqw", fontSize: `${size}cqw`, lineHeight: 1.4, display: "flex", flexDirection: "column", gap: "0.5em" }}>{detailLines(n).map((l, j) => <li key={j}>{l}</li>)}</ul>
        </div>
      ))}
    </div>
  );
}

/**
 * Process: one chevron per step. Steps with a sentence keep only their name in the
 * chevron and the sentence below it as readable text (v4 Sprint 19C): a sentence
 * squeezed inside a chevron broke words and was cut off.
 */
function Process({ el, theme }: Part) {
  const nodes = el.nodes.slice(0, 8);
  const colors = seriesColors(theme, 2);
  const captions = nodes.some((n) => n.detail);
  const chevrons = (
    <div style={{ display: "flex", alignItems: "center", gap: "0.4cqw", height: captions ? "auto" : "100%", flex: "none" }}>
      {nodes.map((n, i) => {
        const fill = mix(colors[0], colors[1], nodes.length > 1 ? i / (nodes.length - 1) : 0);
        const first = i === 0;
        const clip = first
          ? "polygon(0 0, calc(100% - 1.6cqw) 0, 100% 50%, calc(100% - 1.6cqw) 100%, 0 100%)"
          : "polygon(0 0, calc(100% - 1.6cqw) 0, 100% 50%, calc(100% - 1.6cqw) 100%, 0 100%, 1.6cqw 50%)";
        return (
          <div key={n.id} className="deck-diagram-node" style={{ flex: 1, height: captions ? processBand(nodes.length) : "min(100%, 15cqw)", display: "flex", flexDirection: "column", justifyContent: "center", alignItems: "center", textAlign: "center", padding: `0.6cqw ${first ? "1.8cqw" : "2.4cqw"} 0.6cqw ${first ? "1cqw" : "2.4cqw"}`, background: fill, color: readableOn(fill), clipPath: clip, fontSize: fit(nodes.length, 1.5, 1.1), lineHeight: 1.2, animationDelay: `${i * 100}ms`, minWidth: 0, overflowWrap: "normal", wordBreak: "keep-all", hyphens: "manual" }}>
            <b>{n.label}</b>
            {!captions && n.detail && <span style={{ fontSize: "0.82em", opacity: 0.85, marginTop: "0.2em" }}>{n.detail}</span>}
          </div>
        );
      })}
    </div>
  );
  if (!captions) return chevrons;
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "1.2cqw", height: "100%", justifyContent: "center" }}>
      {chevrons}
      <div style={{ display: "flex", gap: "0.4cqw" }}>
        {nodes.map((n, i) => (
          <p key={n.id} className="deck-diagram-node" style={{ flex: 1, minWidth: 0, margin: 0, padding: "0 0.8cqw", fontSize: processCaptionSize(nodes.length), lineHeight: 1.35, color: theme.colors.text, animationDelay: `${i * 100 + 60}ms` }}>
            {n.detail}
          </p>
        ))}
      </div>
    </div>
  );
}

/** Chevron height when captions sit below (cqw). */
export const processBand = (n: number) => (n <= 4 ? "7cqw" : "6cqw");
/** Caption size below a process (cqw): never under the readable minimum of 1.4cqw for up to 4 steps. */
export const processCaptionSize = (n: number) => (n <= 4 ? "1.5cqw" : n <= 6 ? "1.3cqw" : "1.15cqw");

/**
 * A timeline point's second line (v4 Sprint 20A): "1983 · ARPANET switched to TCP/IP"
 * is a date and a caption; a short line alone ("1983") is the date; a long one a caption.
 */
export function timelineParts(detail: string | undefined): { date?: string; caption?: string } {
  const d = (detail ?? "").trim();
  if (!d) return {};
  const m = /^(.{1,24}?) · ([\s\S]+)$/.exec(d);
  if (m) return { date: m[1], caption: m[2] };
  return d.length <= 24 ? { date: d } : { caption: d };
}

function Timeline({ el, theme, H }: Part & { H: number }) {
  const nodes = el.nodes.slice(0, 10);
  const accent = theme.colors.accent;
  const n = nodes.length;
  const lineY = H / 2;
  const xs = nodes.map((_, i) => (W * (i + 0.5)) / n);
  return (
    <>
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" height="100%" style={{ position: "absolute", inset: 0 }} aria-hidden>
        <line className="deck-timeline-line" x1={xs[0]} x2={xs[n - 1]} y1={lineY} y2={lineY} stroke={theme.colors.muted} strokeOpacity={0.6} strokeWidth={W * 0.004} pathLength={1} />
        {xs.map((x, i) => <circle key={i} className="deck-diagram-node" cx={x} cy={lineY} r={W * 0.011} fill={accent} stroke={theme.colors.background} strokeWidth={W * 0.004} style={{ animationDelay: `${i * 90}ms` }} />)}
      </svg>
      {nodes.map((node, i) => {
        const up = i % 2 === 0;
        const w = Math.min(28, 100 / n + 6);
        return (
          <div key={node.id} className="deck-diagram-node" style={{ position: "absolute", left: `${(100 * (i + 0.5)) / n - w / 2}%`, width: `${w}%`, ...(up ? { bottom: "56%" } : { top: "56%" }), textAlign: "center", fontSize: fit(n, 1.3, 0.9), lineHeight: 1.25, animationDelay: `${i * 90}ms` }}>
            {timelineParts(node.detail).date && <span style={{ display: "block", color: accent, fontWeight: 700, fontSize: "0.9em" }}>{timelineParts(node.detail).date}</span>}
            <span style={{ display: "block", fontWeight: 600 }}>{node.label}</span>
            {timelineParts(node.detail).caption && <span style={{ display: "block", fontWeight: 400, fontSize: "0.78em", lineHeight: 1.3, marginTop: "0.3em", opacity: 0.85 }}>{timelineParts(node.detail).caption}</span>}
          </div>
        );
      })}
    </>
  );
}

function Cycle({ el, theme, H }: Part & { H: number }) {
  const nodes = el.nodes.slice(0, 8);
  const n = nodes.length;
  const colors = seriesColors(theme, n);
  const r = Math.min(W, H) * 0.34;
  const cx = W / 2;
  const cy = H / 2;
  const at = (i: number) => {
    const a = -Math.PI / 2 + (i / n) * Math.PI * 2;
    return [cx + Math.cos(a) * rx, cy + Math.sin(a) * r] as const;
  };
  // Wider than tall, so boxes on the sides don't crowd each other on a 16:9 slide.
  const rx = Math.min(W * 0.36, r * 1.7);
  const bw = Math.min(W * 0.26, (Math.PI * (rx + r)) / n * 0.8);
  const bh = Math.min(H * 0.24, bw * 0.55);
  return (
    <>
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" height="100%" style={{ position: "absolute", inset: 0 }} aria-hidden>
        <defs><marker id={`cyc-${el.id}`} viewBox="0 0 10 10" refX="7" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill={theme.colors.muted} /></marker></defs>
        {nodes.map((_, i) => {
          const a0 = -Math.PI / 2 + ((i + 0.28) / n) * Math.PI * 2;
          const a1 = -Math.PI / 2 + ((i + 0.72) / n) * Math.PI * 2;
          const p0 = [cx + Math.cos(a0) * r, cy + Math.sin(a0) * r];
          const p1 = [cx + Math.cos(a1) * r, cy + Math.sin(a1) * r];
          return <path key={i} d={`M${p0[0]},${p0[1]} A${r},${r} 0 0 1 ${p1[0]},${p1[1]}`} fill="none" stroke={theme.colors.muted} strokeWidth={W * 0.004} markerEnd={`url(#cyc-${el.id})`} />;
        })}
      </svg>
      {nodes.map((node, i) => {
        const [x, y] = at(i);
        const box = { x: ((x - bw / 2) / W) * 100, y: ((y - bh / 2) / H) * 100, w: (bw / W) * 100, h: (bh / H) * 100 };
        return <NodeCard key={node.id} node={node} theme={theme} color={colors[i]} box={box} index={i} size={fit(n, 1.25, 0.9)} />;
      })}
    </>
  );
}

/** Flowchart (left → right) and org chart (top → bottom): nodes placed in levels by their edges. */
export function graphLevels(el: Pick<DiagramElement, "nodes" | "edges">): string[][] {
  const ids = new Set(el.nodes.map((n) => n.id));
  const edges = el.edges.filter((e) => ids.has(e.from) && ids.has(e.to) && e.from !== e.to);
  const incoming = new Map<string, number>(el.nodes.map((n) => [n.id, 0]));
  for (const e of edges) incoming.set(e.to, (incoming.get(e.to) ?? 0) + 1);
  const level = new Map<string, number>();
  const queue = el.nodes.filter((n) => !incoming.get(n.id)).map((n) => n.id);
  if (!queue.length && el.nodes.length) queue.push(el.nodes[0].id); // a loop: start anywhere
  for (const id of queue) level.set(id, 0);
  // Longest-path levels, capped so loops can't spin forever.
  for (let pass = 0; pass < el.nodes.length; pass++) {
    let changed = false;
    for (const e of edges) {
      const from = level.get(e.from);
      if (from === undefined) continue;
      if ((level.get(e.to) ?? -1) < from + 1 && from + 1 < el.nodes.length) { level.set(e.to, from + 1); changed = true; }
    }
    if (!changed) break;
  }
  for (const n of el.nodes) if (!level.has(n.id)) level.set(n.id, 0);
  const out: string[][] = [];
  for (const n of el.nodes) (out[level.get(n.id)!] ??= []).push(n.id);
  return out.filter(Boolean);
}

function Graph({ el, theme, H, mode }: Part & { H: number; mode: "org" | "flow" }) {
  const levels = graphLevels(el);
  const colors = seriesColors(theme, 2);
  const across = mode === "flow"; // flow: levels are columns; org: levels are rows
  const L = levels.length;
  const widest = Math.max(...levels.map((l) => l.length));
  const pos = new Map<string, { cx: number; cy: number; w: number; h: number }>();
  levels.forEach((ids, li) => {
    ids.forEach((id, k) => {
      if (across) {
        const w = Math.min(W * 0.22, (W / L) * 0.7);
        const h = Math.min(H * 0.3, (H / Math.max(widest, 1)) * 0.7);
        pos.set(id, { cx: (W * (li + 0.5)) / L, cy: (H * (k + 0.5)) / ids.length, w, h });
      } else {
        const w = Math.min(W * 0.24, (W / Math.max(widest, 1)) * 0.82);
        const h = Math.min(H * 0.24, (H / L) * 0.62);
        pos.set(id, { cx: (W * (k + 0.5)) / ids.length, cy: (H * (li + 0.5)) / L, w, h });
      }
    });
  });
  const ids = new Set(el.nodes.map((n) => n.id));
  const edges = el.edges.filter((e) => ids.has(e.from) && ids.has(e.to) && e.from !== e.to);
  const sw = W * 0.0035;
  return (
    <>
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" height="100%" style={{ position: "absolute", inset: 0 }} aria-hidden>
        <defs><marker id={`arr-${el.id}`} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill={theme.colors.muted} /></marker></defs>
        {edges.map((e, i) => {
          const a = pos.get(e.from)!;
          const b = pos.get(e.to)!;
          let d: string;
          let mid: [number, number];
          if (across) {
            const x1 = a.cx + a.w / 2, x2 = b.cx - b.w / 2, xm = (x1 + x2) / 2;
            d = x2 > x1 ? `M${x1},${a.cy} C${xm},${a.cy} ${xm},${b.cy} ${x2},${b.cy}` : `M${a.cx},${a.cy + a.h / 2} C${a.cx},${a.cy + a.h} ${b.cx},${b.cy + b.h} ${b.cx},${b.cy + b.h / 2}`;
            mid = [xm, (a.cy + b.cy) / 2];
          } else {
            const y1 = a.cy + a.h / 2, y2 = b.cy - b.h / 2, ym = (y1 + y2) / 2;
            d = `M${a.cx},${y1} L${a.cx},${ym} L${b.cx},${ym} L${b.cx},${y2}`;
            mid = [(a.cx + b.cx) / 2, ym];
          }
          return (
            <g key={i}>
              <path className="deck-diagram-edge" d={d} fill="none" stroke={theme.colors.muted} strokeWidth={sw} markerEnd={mode === "flow" ? `url(#arr-${el.id})` : undefined} />
              {e.label && <text x={mid[0]} y={mid[1] - W * 0.008} textAnchor="middle" fontSize={W * 0.022} fill={theme.colors.muted} style={{ fontFamily: "var(--deck-font-body)" }}>{e.label}</text>}
            </g>
          );
        })}
      </svg>
      {el.nodes.map((node, i) => {
        const p = pos.get(node.id)!;
        const li = levels.findIndex((l) => l.includes(node.id));
        const color = mode === "org" && li === 0 ? colors[0] : mix(colors[0], colors[1], L > 1 ? li / (L - 1) : 0);
        const box = { x: ((p.cx - p.w / 2) / W) * 100, y: ((p.cy - p.h / 2) / H) * 100, w: (p.w / W) * 100, h: (p.h / H) * 100 };
        return <NodeCard key={node.id} node={node} theme={theme} color={color} box={box} index={i} size={fit(el.nodes.length, 1.25, 0.85)} />;
      })}
    </>
  );
}
