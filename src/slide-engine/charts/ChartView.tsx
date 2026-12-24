/**
 * Editable charts drawn as SVG (v3 Sprint 12, ADR-029). Pure: the same element
 * draws the same picture in the editor, thumbnails, presenting and print. Text
 * is React text nodes. Colours come from the theme, so theme changes recolour.
 *
 * The SVG uses the element's own aspect ratio, so text never stretches; sizes
 * are in "slide units" (1 = 1% of the slide's width), like the rest of a slide.
 */
import type { ChartElement } from "../schema";
import type { Theme } from "../themes";
import { chartMatrix, formatValue, niceScale } from "./data";
import { readableOn, seriesColors } from "./palette";

type Props = { element: ChartElement; theme: Theme; animate?: boolean };

const W = 1000;

export function ChartView({ element: el, theme, animate = false }: Props) {
  const H = Math.max(120, (W * el.height * 9) / (el.width * 16));
  const su = W / el.width; // 1% of slide width, in SVG units
  const m = chartMatrix(el);
  const circular = el.chartType === "pie" || el.chartType === "donut";
  const colors = seriesColors(theme, circular ? m.categories.length : m.series.length);
  const showValues = el.showValues !== false;
  const legendItems = circular ? m.categories.map((c, i) => ({ label: c, color: colors[i] })) : m.series.map((s, i) => ({ label: s.label, color: colors[i] }));
  const showLegend = el.showLegend !== false && legendItems.length > 1;
  const font = { fontFamily: "var(--deck-font-body)" };
  const small = 1.25 * su;

  const titleH = el.title ? 2.6 * su : 0;
  const noteH = el.dataNote ? 1.9 * su : 0;
  const legendH = showLegend && !circular ? 2.2 * su : 0;
  const plot = { x: 0, y: titleH + legendH, w: W, h: H - titleH - legendH - noteH };

  if (!m.categories.length || !m.series.length) {
    return (
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" height="100%" role="img" aria-label={`${el.title || "Chart"}: no data yet`} style={font}>
        <rect x={1} y={1} width={W - 2} height={H - 2} rx={su} fill="none" stroke={theme.colors.muted} strokeDasharray={`${su} ${su}`} />
        <text x={W / 2} y={H / 2} textAnchor="middle" dominantBaseline="middle" fontSize={1.5 * su} fill={theme.colors.muted}>Add data to this chart</text>
      </svg>
    );
  }

  const kind = `${el.chartType[0].toUpperCase()}${el.chartType.slice(1)} chart`;
  const summary = `${el.title ? `${kind}: ${el.title}` : kind}. ${m.series.map((s) => `${s.label}: ${s.values.map((v, i) => `${m.categories[i]} ${formatValue(v, el.valueSuffix)}`).join(", ")}`).join(". ")}`;

  return (
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" height="100%" role="img" aria-label={summary} style={font} className={animate ? "deck-chart deck-chart-animate" : "deck-chart"}>
      {el.title && <text x={0} y={1.9 * su} fontSize={1.9 * su} fontWeight={700} fill={theme.colors.text}>{el.title}</text>}
      {showLegend && !circular && <Legend items={legendItems} x={0} y={titleH + 1.1 * su} size={small} textColor={theme.colors.muted} />}
      {circular
        ? <Pie m={m} el={el} plot={plot} colors={colors} su={su} showValues={showValues} showLegend={showLegend} theme={theme} />
        : <Cartesian m={m} el={el} plot={plot} colors={colors} su={su} showValues={showValues} theme={theme} />}
      {el.dataNote && <text x={0} y={H - 0.5 * su} fontSize={1.05 * su} fill={theme.colors.muted} fontStyle="italic">{el.dataNote}</text>}
    </svg>
  );
}

type Plot = { x: number; y: number; w: number; h: number };
type PartProps = { m: ReturnType<typeof chartMatrix>; el: ChartElement; plot: Plot; colors: string[]; su: number; showValues: boolean; theme: Theme };

function Legend({ items, x, y, size, textColor }: { items: { label: string; color: string }[]; x: number; y: number; size: number; textColor: string }) {
  const widths = items.map((it) => size * 1.6 + it.label.length * size * 0.55 + size * 1.4);
  const starts = widths.map((_, i) => x + widths.slice(0, i).reduce((a, b) => a + b, 0));
  return (
    <g>
      {items.map((it, i) => {
        const at = starts[i];
        return (
          <g key={i}>
            <rect x={at} y={y - size * 0.8} width={size} height={size} rx={size * 0.25} fill={it.color} />
            <text x={at + size * 1.5} y={y} fontSize={size} fill={textColor}>{it.label}</text>
          </g>
        );
      })}
    </g>
  );
}

function Cartesian({ m, el, plot, colors, su, showValues, theme }: PartProps) {
  const horizontal = el.chartType === "bar";
  const scale = niceScale(m.min, m.max);
  const label = 1.2 * su;
  const longest = Math.max(...m.categories.map((c) => c.length), 1);
  // Room for axis labels: tick numbers on the value axis, category names on the other.
  const valueLabelW = Math.max(...scale.ticks.map((t) => formatValue(t, el.valueSuffix).length)) * label * 0.6 + su;
  const catLabelW = horizontal ? Math.min(plot.w * 0.32, longest * label * 0.58 + su) : 0;
  const left = plot.x + (horizontal ? catLabelW : valueLabelW);
  const bottomPad = horizontal ? label * 1.8 : label * 2;
  const area = { x: left, y: plot.y + su * 0.6, w: plot.x + plot.w - left - (horizontal ? valueLabelW : su * 0.5), h: plot.h - bottomPad - su * 0.6 };
  const n = m.categories.length;
  const k = m.series.length;
  const span = scale.hi - scale.lo || 1;
  const pos = (v: number) => (horizontal ? area.x + ((v - scale.lo) / span) * area.w : area.y + area.h - ((v - scale.lo) / span) * area.h);
  const zero = pos(0);
  const grid = theme.colors.muted;
  const band = (horizontal ? area.h : area.w) / n;
  const maxLabelChars = Math.max(3, Math.floor((band / (label * 0.55)) - 1));

  const gridLines = scale.ticks.map((t) => {
    const p = pos(t);
    return (
      <g key={t}>
        {horizontal
          ? <line x1={p} x2={p} y1={area.y} y2={area.y + area.h} stroke={grid} strokeOpacity={t === 0 ? 0.6 : 0.18} strokeWidth={su * 0.08} />
          : <line x1={area.x} x2={area.x + area.w} y1={p} y2={p} stroke={grid} strokeOpacity={t === 0 ? 0.6 : 0.18} strokeWidth={su * 0.08} />}
        {horizontal
          ? <text x={p} y={area.y + area.h + label * 1.3} textAnchor="middle" fontSize={label} fill={theme.colors.muted}>{formatValue(t, el.valueSuffix)}</text>
          : <text x={area.x - su * 0.6} y={p} textAnchor="end" dominantBaseline="middle" fontSize={label} fill={theme.colors.muted}>{formatValue(t, el.valueSuffix)}</text>}
      </g>
    );
  });

  const catLabels = m.categories.map((c, i) => {
    const mid = (horizontal ? area.y : area.x) + band * (i + 0.5);
    const text = c.length > maxLabelChars && !horizontal ? `${c.slice(0, maxLabelChars - 1)}…` : c;
    return horizontal
      ? <text key={i} x={area.x - su * 0.6} y={mid} textAnchor="end" dominantBaseline="middle" fontSize={label} fill={theme.colors.text}>{c}</text>
      : <text key={i} x={mid} y={area.y + area.h + label * 1.4} textAnchor="middle" fontSize={label} fill={theme.colors.text}>{text}</text>;
  });

  let marks: React.ReactNode;
  if (el.chartType === "column" || el.chartType === "bar") {
    const inner = band * 0.72;
    const barW = inner / k;
    marks = m.series.map((s, si) => (
      <g key={s.key} className="deck-chart-series" style={{ animationDelay: `${si * 90}ms` }}>
        {s.values.map((v, i) => {
          const start = (horizontal ? area.y : area.x) + band * i + (band - inner) / 2 + barW * si;
          const p = pos(v);
          const a = Math.min(p, zero);
          const len = Math.abs(p - zero);
          const r = Math.min(barW * 0.18, su * 0.5);
          const valueText = formatValue(v, el.valueSuffix);
          return (
            <g key={i}>
              {horizontal
                ? <rect className="deck-bar-h" x={a} y={start} width={Math.max(len, 0.01)} height={barW * 0.92} rx={r} fill={colors[si]} style={{ transformOrigin: `${zero}px 0px` }} />
                : <rect className="deck-bar-v" x={start} y={a} width={barW * 0.92} height={Math.max(len, 0.01)} rx={r} fill={colors[si]} style={{ transformOrigin: `0px ${zero}px` }} />}
              {showValues && (horizontal
                ? <text className="deck-chart-value" x={p + (v < 0 ? -su * 0.5 : su * 0.5)} y={start + barW * 0.46} textAnchor={v < 0 ? "end" : "start"} dominantBaseline="middle" fontSize={label * 0.95} fontWeight={600} fill={theme.colors.text}>{valueText}</text>
                : <text className="deck-chart-value" x={start + barW * 0.46} y={v < 0 ? p + label * 1.1 : p - su * 0.45} textAnchor="middle" fontSize={label * 0.95} fontWeight={600} fill={theme.colors.text}>{valueText}</text>)}
            </g>
          );
        })}
      </g>
    ));
  } else {
    const x = (i: number) => area.x + band * (i + 0.5);
    marks = m.series.map((s, si) => {
      const pts = s.values.map((v, i) => [x(i), pos(v)] as const);
      const line = pts.map(([px, py], i) => `${i ? "L" : "M"}${px.toFixed(1)},${py.toFixed(1)}`).join(" ");
      const fill = `${line} L${pts[pts.length - 1][0].toFixed(1)},${zero.toFixed(1)} L${pts[0][0].toFixed(1)},${zero.toFixed(1)} Z`;
      return (
        <g key={s.key} className="deck-chart-series" style={{ animationDelay: `${si * 120}ms` }}>
          {el.chartType === "area" && <path className="deck-area" d={fill} fill={colors[si]} fillOpacity={0.22} />}
          <path className="deck-line" d={line} fill="none" stroke={colors[si]} strokeWidth={su * 0.32} strokeLinejoin="round" strokeLinecap="round" pathLength={1} />
          {pts.map(([px, py], i) => (
            <g key={i}>
              <circle className="deck-chart-value" cx={px} cy={py} r={su * 0.42} fill={theme.colors.background} stroke={colors[si]} strokeWidth={su * 0.22} />
              {showValues && <text className="deck-chart-value" x={px} y={py - su * 0.9} textAnchor="middle" fontSize={label * 0.95} fontWeight={600} fill={theme.colors.text}>{formatValue(s.values[i], el.valueSuffix)}</text>}
            </g>
          ))}
        </g>
      );
    });
  }

  return <g>{gridLines}{catLabels}{marks}</g>;
}

function Pie({ m, el, plot, colors, su, showValues, theme, showLegend }: PartProps & { showLegend: boolean }) {
  const values = (m.series[0]?.values ?? []).map((v) => Math.max(0, v));
  const total = values.reduce((a, b) => a + b, 0) || 1;
  const legendW = showLegend ? Math.min(plot.w * 0.42, Math.max(...m.categories.map((c) => c.length)) * su * 0.7 + su * 4) : 0;
  const r = Math.max(su, Math.min((plot.w - legendW) / 2, plot.h / 2) - su * 0.6);
  const cx = plot.x + (plot.w - legendW) / 2;
  const cy = plot.y + plot.h / 2;
  const hole = el.chartType === "donut" ? r * 0.58 : 0;
  const before = values.map((_, i) => values.slice(0, i).reduce((a, b) => a + b, 0));
  const slices = values.map((v, i) => {
    const a0 = -Math.PI / 2 + (before[i] / total) * Math.PI * 2;
    const a1 = a0 + (v / total) * Math.PI * 2;
    const large = a1 - a0 > Math.PI ? 1 : 0;
    const p = (a: number, rr: number) => `${(cx + Math.cos(a) * rr).toFixed(2)},${(cy + Math.sin(a) * rr).toFixed(2)}`;
    const full = v / total > 0.9999;
    const d = full
      ? `M${cx - r},${cy} a${r},${r} 0 1,0 ${2 * r},0 a${r},${r} 0 1,0 ${-2 * r},0${hole ? ` M${cx - hole},${cy} a${hole},${hole} 0 1,1 ${2 * hole},0 a${hole},${hole} 0 1,1 ${-2 * hole},0` : ""}`
      : hole
        ? `M${p(a0, r)} A${r},${r} 0 ${large} 1 ${p(a1, r)} L${p(a1, hole)} A${hole},${hole} 0 ${large} 0 ${p(a0, hole)} Z`
        : `M${cx},${cy} L${p(a0, r)} A${r},${r} 0 ${large} 1 ${p(a1, r)} Z`;
    const mid = (a0 + a1) / 2;
    const lr = hole ? (r + hole) / 2 : r * 0.64;
    const share = v / total;
    return (
      <g key={i} className="deck-chart-series" style={{ animationDelay: `${i * 70}ms` }}>
        <path className="deck-slice" d={d} fill={colors[i]} stroke={theme.colors.background} strokeWidth={su * 0.18} fillRule="evenodd" style={{ transformOrigin: `${cx}px ${cy}px` }} />
        {showValues && share >= 0.06 && (
          <text className="deck-chart-value" x={cx + Math.cos(mid) * lr} y={cy + Math.sin(mid) * lr} textAnchor="middle" dominantBaseline="middle" fontSize={su * 1.2} fontWeight={700} fill={readableOn(colors[i])}>
            {el.valueSuffix ? formatValue(v, el.valueSuffix) : `${Math.round(share * 100)}%`}
          </text>
        )}
      </g>
    );
  });
  const lx = plot.x + plot.w - legendW + su;
  const rowH = su * 2;
  const top = cy - (m.categories.length * rowH) / 2 + su;
  return (
    <g>
      {slices}
      {showLegend && m.categories.map((c, i) => (
        <g key={i}>
          <rect x={lx} y={top + i * rowH - su * 0.95} width={su * 1.2} height={su * 1.2} rx={su * 0.3} fill={colors[i]} />
          <text x={lx + su * 1.9} y={top + i * rowH} fontSize={su * 1.25} fill={theme.colors.text}>{c}</text>
        </g>
      ))}
    </g>
  );
}
