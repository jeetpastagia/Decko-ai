/**
 * Renders a canonical Slide to HTML. Pure: no data fetching, no model-generated
 * markup (text is rendered as React text nodes, never as HTML).
 *
 * Sizing uses container query units: the slide root is a size container, so
 * 1cqw = 1% of slide width. Canonical font size is in 1/1000 of slide width,
 * so fontSize N renders at N * 0.1cqw at every zoom level.
 */
import { createElement, type CSSProperties, type ReactNode } from "react";
import type { AmbientKind, ColorToken, ElementBuild, ImageElement, MotionStyle, ShapeElement, Slide, SlideElement, TextElement } from "../schema";
import { buildDurationMs, EASE, hiddenStyle, revealSchedule, type MotionTier } from "@/features/motion/engine";
import type { Theme } from "../themes";
import { fonts } from "../fonts";
import { Ambient } from "./Ambient";
import { ModelBox } from "./ModelBox";
import { UploadedPhotoBox } from "./UploadedPhotoBox";
import { ChartView } from "../charts/ChartView";
import { DiagramView } from "../charts/DiagramView";
import { TableView } from "../charts/TableView";
import { isListStyle, isNumbered, listMarker } from "../lists";
import { authorLink, photoSrc, unsplashLink } from "../photos";
import { sourceLineBox, sourceLineText } from "../source-line";
import { CODE_COLORS, highlight } from "../code";
import { ICON_NODES } from "../icon-data";
import type { IconName } from "../icons";

const color = (token: ColorToken | undefined) => (token ? `var(--deck-${token})` : "transparent");

export function themeVariables(theme: Theme): CSSProperties {
  const vars: Record<string, string> = {};
  for (const [token, value] of Object.entries(theme.colors)) vars[`--deck-${token}`] = value;
  vars["--deck-font-heading"] = theme.fonts.heading.css;
  vars["--deck-font-body"] = theme.fonts.body.css;
  return vars as CSSProperties;
}

function boxStyle(element: SlideElement, index: number): CSSProperties {
  return {
    position: "absolute",
    left: `${element.x}%`,
    top: `${element.y}%`,
    width: `${element.width}%`,
    height: `${element.height}%`,
    zIndex: element.zIndex ?? index,
    transform: element.rotation ? `rotate(${element.rotation}deg)` : undefined
  };
}

const justify = { top: "flex-start", middle: "center", bottom: "flex-end" } as const;

/** CSS for a text element's style (shared with the editor's in-place text box). */
export function textCss(style: TextElement["style"]): CSSProperties {
  return {
    fontFamily: style.customFont ? fonts[style.customFont].css : `var(--deck-font-${style.fontFamilyToken})`,
    fontSize: `${style.fontSize * 0.1}cqw`,
    fontWeight: style.fontWeight,
    fontStyle: style.italic ? "italic" : undefined,
    textDecoration: style.underline ? "underline" : undefined,
    textTransform: style.textCase && style.textCase !== "none" ? style.textCase : undefined,
    letterSpacing: style.letterSpacing ? `${style.letterSpacing}em` : undefined,
    color: style.customColor ?? color(style.colorToken),
    textAlign: style.align,
    lineHeight: style.lineHeight ?? 1.3,
    margin: 0,
    overflowWrap: "anywhere"
  };
}

/** Visible/hidden style for a build, with a CSS transition so reveals animate (opacity/transform only). */
function revealCss(effect: ElementBuild["effect"], shown: boolean, durationMs: number): CSSProperties {
  const transition = `opacity ${durationMs}ms ease-out, transform ${durationMs}ms ${EASE}, clip-path ${durationMs}ms ${EASE}`;
  if (shown) return { opacity: 1, transform: "none", clipPath: "inset(0 0 0 0)", transition };
  return { ...hiddenStyle(effect), transition };
}

type ItemReveal = { clicks: number[]; step: number; effect: ElementBuild["effect"]; durationMs: number };

/** A text box with a link (e.g. a source) opens it in a new tab, without advancing the slide. */
function Linked({ href, children }: { href?: string; children: ReactNode }) {
  if (!href) return <>{children}</>;
  return (
    <a href={href} target="_blank" rel="noopener noreferrer nofollow" onClick={(e) => e.stopPropagation()} onPointerDown={(e) => e.stopPropagation()}
      style={{ color: "inherit", textDecoration: "inherit", display: "contents" }}>
      {children}
    </a>
  );
}

/** Code (v4 Sprint 20C): monospace, the editor palette's colours, spaces and line breaks kept. */
function CodeBox({ element }: { element: TextElement }) {
  const lines = highlight(element.content, element.code?.language ?? "plain");
  return (
    <pre data-code={element.code?.language} style={{ ...textCss(element.style), margin: 0, color: CODE_COLORS.plain, whiteSpace: "pre-wrap", overflowWrap: "anywhere", tabSize: 4, height: "100%" }}>
      {lines.map((row, i) => (
        <span key={i}>
          {row.map((t, j) => (
            <span key={j} style={{ color: CODE_COLORS[t.kind], fontStyle: t.kind === "comment" ? "italic" : undefined }}>{t.text}</span>
          ))}
          {i < lines.length - 1 ? "\n" : null}
        </span>
      ))}
    </pre>
  );
}

function TextBox({ element, items, links }: { element: TextElement; items?: ItemReveal; links?: boolean }) {
  if (element.code) return <CodeBox element={element} />;
  const { style } = element;
  const textStyle = textCss(style);
  const listStyle = style.listStyle;
  const markerColor = style.listAccent ? "var(--deck-accent)" : undefined;
  const numbered = isNumbered(listStyle);
  const List = numbered ? "ol" : "ul";
  return (
    <div data-text-box style={{ display: "flex", flexDirection: "column", justifyContent: justify[style.verticalAlign], height: "100%" }}>
      <Linked href={links ? element.href : undefined}>
      {isListStyle(listStyle) ? (
        <List style={{ ...textStyle, listStyle: "none", padding: 0 }}>
          {element.content.split("\n").filter((line) => line.trim()).map((line, i) => (
            <li key={i} data-build-item={items ? items.clicks[i] : undefined}
              style={{ display: "flex", gap: "0.45em", marginBottom: "0.35em", ...(items ? revealCss(items.effect, (items.clicks[i] ?? 0) <= items.step, items.durationMs) : null) }}>
              <span aria-hidden style={{ flexShrink: 0, minWidth: numbered ? "1.3em" : "0.8em", color: markerColor, fontWeight: numbered ? undefined : 700, textAlign: numbered ? "right" : "center" }}>
                {listMarker(listStyle, i)}
              </span>
              <span style={{ minWidth: 0, flex: 1 }}>{line}</span>
            </li>
          ))}
        </List>
      ) : (
        <p style={{ ...textStyle, whiteSpace: "pre-wrap" }}>{element.content}</p>
      )}
      </Linked>
    </div>
  );
}

/** Polygon outlines in a 0..100 box, stretched to the element. */
const polygons: Partial<Record<ShapeElement["shape"], string>> = {
  triangle: "50,0 100,100 0,100",
  diamond: "50,0 100,50 50,100 0,50",
  pentagon: "50,0 100,38 81,100 19,100 0,38",
  hexagon: "25,0 75,0 100,50 75,100 25,100 0,50",
  star: "50,0 61,35 98,35 68,57 79,91 50,70 21,91 32,57 2,35 39,35"
};

function ShapeBox({ element }: { element: ShapeElement }) {
  const strokeColor = element.customStroke ?? (element.strokeToken ? color(element.strokeToken) : undefined);
  const fillColor = element.customFill ?? color(element.fillToken);
  const stroke = strokeColor ? `${(element.strokeWidth ?? 1) * 0.1}cqw solid ${strokeColor}` : undefined;
  const lineColor = element.customStroke ?? element.customFill ?? color(element.strokeToken ?? element.fillToken ?? "accent");
  const opacity = element.opacity;
  if (element.shape === "line" || element.shape === "arrow") {
    return (
      <svg width="100%" height="100%" viewBox="0 0 100 10" preserveAspectRatio="none" aria-hidden style={{ opacity }}>
        <line x1="0" y1="5" x2={element.shape === "arrow" ? 94 : 100} y2="5" stroke={lineColor} strokeWidth={element.strokeWidth ?? 2} vectorEffect="non-scaling-stroke" />
        {element.shape === "arrow" && <polygon points="92,0 100,5 92,10" fill={lineColor} />}
      </svg>
    );
  }
  const points = polygons[element.shape];
  if (points) {
    return (
      <svg width="100%" height="100%" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden style={{ overflow: "visible", opacity }}>
        <polygon points={points} fill={fillColor} stroke={strokeColor ?? "none"} strokeWidth={strokeColor ? element.strokeWidth ?? 2 : 0} strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
      </svg>
    );
  }
  const radius = element.shape === "ellipse" ? "50%" : element.shape === "roundedRectangle" ? "1.6cqw" : 0;
  return (
    <div style={{ width: "100%", height: "100%", background: fillColor, border: stroke, borderRadius: radius, opacity, display: "grid", placeItems: "center" }}>
      {element.icon && <ShapeIcon name={element.icon} color={color(element.iconToken ?? "onAccent")} />}
    </div>
  );
}

/** An outline icon in the middle of a shape (v4 Sprint 20C), 58% of its size. */
function ShapeIcon({ name, color: stroke }: { name: IconName; color: string }) {
  return (
    <svg data-icon={name} viewBox="0 0 24 24" width="58%" height="58%" fill="none" stroke={stroke} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      {ICON_NODES[name].map(([tag, attrs], i) => createElement(tag, { key: i, ...attrs }))}
    </svg>
  );
}

/** A stock photo filling its frame, with the photographer credit Unsplash requires. */
function PhotoBox({ element }: { element: ImageElement }) {
  const photo = element.photo!;
  return (
    <div style={{ position: "relative", width: "100%", height: "100%", overflow: "hidden", background: photo.color ?? "var(--deck-surface)" }}>
      {/* eslint-disable-next-line @next/next/no-img-element -- hotlinked from Unsplash's CDN, as their API terms require */}
      <img src={photoSrc(photo, 1600)} alt={element.altText} loading="lazy" decoding="async" draggable={false}
        style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: element.fit, display: "block" }} />
      <span className="deck-photo-credit" style={{ position: "absolute", right: "0.8cqw", bottom: "0.8cqw", maxWidth: "calc(100% - 1.6cqw)", padding: "0.25cqw 0.7cqw", borderRadius: "0.6cqw", background: "#0008", color: "#fff", fontSize: "0.85cqw", lineHeight: 1.3, fontFamily: "var(--deck-font-body)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
        Photo: <a href={authorLink(photo)} target="_blank" rel="noopener noreferrer" style={{ color: "inherit" }}>{photo.author}</a> / <a href={unsplashLink} target="_blank" rel="noopener noreferrer" style={{ color: "inherit" }}>Unsplash</a>
      </span>
    </div>
  );
}

/** Placeholder for element types whose renderer lands in a later sprint. */
function PendingElement({ label }: { label: string }) {
  return (
    <div style={{ width: "100%", height: "100%", border: "0.2cqw dashed var(--deck-muted)", borderRadius: "1cqw", display: "grid", placeItems: "center", color: "var(--deck-muted)", fontSize: "1.6cqw", fontFamily: "var(--deck-font-body)", textAlign: "center", padding: "1cqw" }}>
      {label}
    </div>
  );
}

function ElementView({ element, items, theme, animate = false, links }: { element: SlideElement; items?: ItemReveal; theme: Theme; /** Presenting: charts, diagrams and tables draw themselves in. */ animate?: boolean; links?: boolean }) {
  switch (element.type) {
    case "text":
      return <TextBox element={element} items={items} links={links} />;
    case "shape":
      return <ShapeBox element={element} />;
    case "image":
      return element.upload ? <UploadedPhotoBox element={element} /> : element.photo ? <PhotoBox element={element} /> : <PendingElement label="Empty photo frame" />;
    case "chart":
      return <ChartView element={element} theme={theme} animate={animate} />;
    case "diagram":
      return <DiagramView element={element} theme={theme} animate={animate} />;
    case "table":
      return <TableView element={element} theme={theme} animate={animate} />;
    case "model":
      return <ModelBox element={element} colors={theme.colors} />;
  }
}

export type SlideRendererProps = {
  slide: Slide;
  theme: Theme;
  /** Accessible label, e.g. "Slide 2 of 7". */
  label?: string;
  className?: string;
  /**
   * Presenting only (v2 motion): how many build clicks have happened. Elements
   * with a later build are hidden and animate in when `step` reaches them.
   * Omitted (editor, thumbnails, print, export) = everything visible.
   */
  build?: { step: number; style: MotionStyle; tier?: MotionTier };
  /** Presenting only (Sprint 8): living background behind the content. */
  ambient?: { kind: AmbientKind; tier: MotionTier };
  /** Presenting, share links and print: text with a link (e.g. a source) can be clicked. Off in the editor. */
  links?: boolean;
};

export function SlideRenderer({ slide, theme, label, className, build, ambient, links }: SlideRendererProps) {
  const schedule = build ? revealSchedule(slide, build.style) : null;
  const durationMs = build ? buildDurationMs(build.style, build.tier ?? "full") : 0;
  // Charts animate in while presenting, unless motion is off or reduced (v3 Sprint 12).
  const playing = Boolean(build && build.style !== "off" && build.tier !== "reduced");
  return (
    <div
      role="group"
      aria-roledescription="slide"
      aria-label={label ?? "Slide"}
      className={className}
      style={{
        ...themeVariables(theme),
        position: "relative",
        width: "100%",
        aspectRatio: "16 / 9",
        containerType: "inline-size",
        overflow: "hidden",
        // Own stacking layer: element z-indexes stay inside the slide, so a thumbnail's shapes
        // can never paint over the page around it (e.g. the sticky header on phones).
        isolation: "isolate",
        background: "var(--deck-background)",
        color: "var(--deck-text)"
      }}
    >
      {ambient && ambient.kind !== "none" && <Ambient kind={ambient.kind} tier={ambient.tier} />}
      {slide.elements.map((element, index) => {
        const click = schedule?.element.get(element.id);
        const itemClicks = schedule?.items.get(element.id);
        const effect = element.build?.effect ?? "fade";
        if (!build || click === undefined) {
          return (
            <div key={element.id} data-element-id={element.id} style={boxStyle(element, index)}>
              <ElementView element={element} theme={theme} animate={playing} links={links} />
            </div>
          );
        }
        // List built line by line: the box is there; each line reveals itself.
        if (itemClicks) {
          return (
            <div key={element.id} data-element-id={element.id} style={boxStyle(element, index)}>
              <ElementView element={element} theme={theme} items={{ clicks: itemClicks, step: build.step, effect, durationMs }} links={links} />
            </div>
          );
        }
        return (
          <div key={element.id} data-element-id={element.id} data-build-step={click} style={boxStyle(element, index)}>
            <div style={{ width: "100%", height: "100%", ...revealCss(effect, click <= build.step, durationMs) }}>
              <ElementView element={element} theme={theme} animate={playing && click <= build.step} links={links} />
            </div>
          </div>
        );
      })}
      {theme.brand && <BrandMarks brand={theme.brand} />}
      <SourceLine slide={slide} hasLogo={Boolean(theme.brand?.logo)} />
    </div>
  );
}

/** The slide's sources in one small line, bottom right (v4 Sprint 20B). */
function SourceLine({ slide, hasLogo }: { slide: Slide; hasLogo: boolean }) {
  const text = sourceLineText(slide);
  if (!text) return null;
  const box = sourceLineBox(hasLogo);
  return (
    <div data-source-line style={{ position: "absolute", right: `${box.right}%`, bottom: `${box.bottom}%`, maxWidth: `${box.width}%`, zIndex: 5000, color: "var(--deck-muted)", fontFamily: "var(--deck-font-body)", fontSize: "1.05cqw", lineHeight: 1.2, textAlign: "right", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", pointerEvents: "none" }}>
      {text}
    </div>
  );
}

/** Brand Kit logo (bottom right) and footer (bottom left), above the slide's content (v3 Sprint 14). */
function BrandMarks({ brand }: { brand: NonNullable<Theme["brand"]> }) {
  return (
    <>
      {brand.footer && (
        <div data-brand="footer" style={{ position: "absolute", left: "4%", bottom: "2.4%", maxWidth: "60%", zIndex: 5000, color: "var(--deck-muted)", fontFamily: "var(--deck-font-body)", fontSize: "1.15cqw", lineHeight: 1.2, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", pointerEvents: "none" }}>
          {brand.footer}
        </div>
      )}
      {brand.logo && (
        // eslint-disable-next-line @next/next/no-img-element -- a small data URL from the Brand Kit
        <img data-brand="logo" src={brand.logo} alt="" draggable={false}
          style={{ position: "absolute", right: "3%", bottom: "2%", height: "5%", maxWidth: "16%", objectFit: "contain", objectPosition: "right bottom", zIndex: 5000, pointerEvents: "none" }} />
      )}
    </>
  );
}
