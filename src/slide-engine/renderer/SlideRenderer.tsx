/**
 * Renders a canonical Slide to HTML. Pure: no data fetching, no model-generated
 * markup (text is rendered as React text nodes, never as HTML).
 *
 * Sizing uses container query units: the slide root is a size container, so
 * 1cqw = 1% of slide width. Canonical font size is in 1/1000 of slide width,
 * so fontSize N renders at N * 0.1cqw at every zoom level.
 */
import type { CSSProperties } from "react";
import type { ColorToken, ShapeElement, Slide, SlideElement, TextElement } from "../schema";
import type { Theme } from "../themes";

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

function TextBox({ element }: { element: TextElement }) {
  const { style } = element;
  const lines = element.content.split("\n").filter((line) => line.trim());
  const textStyle: CSSProperties = {
    fontFamily: `var(--deck-font-${style.fontFamilyToken})`,
    fontSize: `${style.fontSize * 0.1}cqw`,
    fontWeight: style.fontWeight,
    color: style.customColor ?? color(style.colorToken),
    textAlign: style.align,
    lineHeight: style.lineHeight ?? 1.3,
    margin: 0,
    overflowWrap: "anywhere"
  };
  const List = style.listStyle === "number" ? "ol" : "ul";
  return (
    <div style={{ display: "flex", flexDirection: "column", justifyContent: justify[style.verticalAlign], height: "100%" }}>
      {style.listStyle === "bullet" || style.listStyle === "number" ? (
        <List style={{ ...textStyle, paddingLeft: "1.1em", listStyleType: style.listStyle === "number" ? "decimal" : "disc" }}>
          {lines.map((line, i) => (
            <li key={i} style={{ marginBottom: "0.35em" }}>{line}</li>
          ))}
        </List>
      ) : (
        <p style={{ ...textStyle, whiteSpace: "pre-wrap" }}>{element.content}</p>
      )}
    </div>
  );
}

function ShapeBox({ element }: { element: ShapeElement }) {
  const strokeColor = element.customStroke ?? (element.strokeToken ? color(element.strokeToken) : undefined);
  const fillColor = element.customFill ?? color(element.fillToken);
  const stroke = strokeColor ? `${(element.strokeWidth ?? 1) * 0.1}cqw solid ${strokeColor}` : undefined;
  const lineColor = element.customStroke ?? element.customFill ?? color(element.strokeToken ?? element.fillToken ?? "accent");
  if (element.shape === "line" || element.shape === "arrow") {
    return (
      <svg width="100%" height="100%" viewBox="0 0 100 10" preserveAspectRatio="none" aria-hidden>
        <line x1="0" y1="5" x2={element.shape === "arrow" ? 94 : 100} y2="5" stroke={lineColor} strokeWidth={element.strokeWidth ?? 2} vectorEffect="non-scaling-stroke" />
        {element.shape === "arrow" && <polygon points="92,0 100,5 92,10" fill={lineColor} />}
      </svg>
    );
  }
  const radius = element.shape === "ellipse" ? "50%" : element.shape === "roundedRectangle" ? "1.6cqw" : 0;
  return <div style={{ width: "100%", height: "100%", background: fillColor, border: stroke, borderRadius: radius }} />;
}

/** Placeholder for element types whose renderer lands in a later sprint. */
function PendingElement({ label }: { label: string }) {
  return (
    <div style={{ width: "100%", height: "100%", border: "0.2cqw dashed var(--deck-muted)", borderRadius: "1cqw", display: "grid", placeItems: "center", color: "var(--deck-muted)", fontSize: "1.6cqw", fontFamily: "var(--deck-font-body)", textAlign: "center", padding: "1cqw" }}>
      {label}
    </div>
  );
}

function ElementView({ element }: { element: SlideElement }) {
  switch (element.type) {
    case "text":
      return <TextBox element={element} />;
    case "shape":
      return <ShapeBox element={element} />;
    case "image":
      return <PendingElement label={`Image: ${element.altText || "no description"}`} />;
    case "chart":
      return <PendingElement label={`Chart: ${element.title}`} />;
    case "diagram":
      return <PendingElement label={`Diagram (${element.diagramType})`} />;
  }
}

export type SlideRendererProps = {
  slide: Slide;
  theme: Theme;
  /** Accessible label, e.g. "Slide 2 of 7". */
  label?: string;
  className?: string;
};

export function SlideRenderer({ slide, theme, label, className }: SlideRendererProps) {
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
        background: "var(--deck-background)",
        color: "var(--deck-text)"
      }}
    >
      {slide.elements.map((element, index) => (
        <div key={element.id} data-element-id={element.id} style={boxStyle(element, index)}>
          <ElementView element={element} />
        </div>
      ))}
    </div>
  );
}
