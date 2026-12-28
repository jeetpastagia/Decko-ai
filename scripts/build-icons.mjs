// Run: node scripts/build-icons.mjs — builds src/slide-engine/icon-data.ts from lucide-react's icon files (ISC licence).
import { readFileSync, writeFileSync } from "node:fs";
const root = process.argv[2] ?? process.cwd();
const pick = {
  rocket: "rocket", lightbulb: "lightbulb", target: "target", shield: "shield-check", lock: "lock", key: "key-round", users: "users", user: "user",
  globe: "globe", "bar-chart": "chart-column", "trending-up": "trending-up", "pie-chart": "chart-pie", clock: "clock", calendar: "calendar", timer: "timer",
  book: "book-open", "graduation-cap": "graduation-cap", school: "school", heart: "heart", leaf: "leaf", zap: "zap", cpu: "cpu", database: "database",
  cloud: "cloud", code: "code-xml", terminal: "square-terminal", wifi: "wifi", smartphone: "smartphone", monitor: "monitor", server: "server", bot: "bot",
  brain: "brain", search: "search", settings: "settings", wrench: "wrench", dollar: "circle-dollar-sign", wallet: "wallet", "credit-card": "credit-card",
  cart: "shopping-cart", store: "store", truck: "truck", factory: "factory", building: "building-2", home: "house", "map-pin": "map-pin", map: "map",
  flag: "flag", award: "award", trophy: "trophy", star: "star", check: "circle-check", alert: "triangle-alert", message: "message-circle", mail: "mail",
  phone: "phone", camera: "camera", music: "music", film: "film", palette: "palette", pen: "pen-line", file: "file-text", folder: "folder", link: "link",
  layers: "layers", puzzle: "puzzle", compass: "compass", flask: "flask-conical", microscope: "microscope", atom: "atom", dna: "dna", stethoscope: "stethoscope",
  pill: "pill", activity: "activity", sun: "sun", droplet: "droplet", flame: "flame", mountain: "mountain", tree: "tree-pine", recycle: "recycle",
  scale: "scale", gavel: "gavel", handshake: "handshake", briefcase: "briefcase", coffee: "coffee", utensils: "utensils", plane: "plane", car: "car",
  bike: "bike", battery: "battery-charging", plug: "plug", eye: "eye", refresh: "refresh-cw", gift: "gift", smile: "smile", megaphone: "megaphone",
  network: "network", gauge: "gauge", sprout: "sprout", "piggy-bank": "piggy-bank", landmark: "landmark", newspaper: "newspaper", headphones: "headphones",
  gamepad: "gamepad-2", "clipboard-check": "clipboard-check", sparkles: "sparkles", "life-buoy": "life-buoy", wind: "wind", satellite: "satellite"
};
const out = {};
for (const [name, file] of Object.entries(pick)) {
  const src = readFileSync(`${root}/node_modules/lucide-react/dist/esm/icons/${file}.js`, "utf8");
  const m = /createLucideIcon\("[^"]+",\s*(\[[\s\S]*\])\);/.exec(src);
  if (!m) throw new Error(`no icon data in ${file}`);
  const nodes = Function(`return ${m[1]}`)();
  out[name] = nodes.map(([tag, attrs]) => [tag, Object.fromEntries(Object.entries(attrs).filter(([k]) => k !== "key"))]);
}
const body = `/**
 * Icon shapes for slides (v4 Sprint 20C, ADR-048), generated from Lucide (https://lucide.dev,
 * ISC licence, Copyright (c) Lucide Contributors) by scripts/build-icons.mjs: 24×24 outline
 * icons, stroke 2. Kept as data so the app and the PowerPoint export draw the same SVG.
 */
export const ICON_NODES = ${JSON.stringify(out)} as const satisfies Record<string, ReadonlyArray<readonly [string, Readonly<Record<string, string | number>>]>>;
`;
writeFileSync(`${root}/src/slide-engine/icon-data.ts`, body);
console.log(Object.keys(out).length, "icons", body.length, "bytes");
