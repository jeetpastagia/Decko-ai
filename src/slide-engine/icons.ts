/**
 * Icons on slides (v4 Sprint 20C, ADR-048): a curated set of outline icons the AI may
 * choose for cards, drawn the same way in the app (SVG) and in PowerPoint (SVG picture).
 */
import { ICON_NODES } from "./icon-data";

export const iconNames = Object.keys(ICON_NODES) as (keyof typeof ICON_NODES)[];
export type IconName = keyof typeof ICON_NODES;
export const isIconName = (name: unknown): name is IconName => typeof name === "string" && Object.prototype.hasOwnProperty.call(ICON_NODES, name);

const escape = (v: string | number) => String(v).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");

/** The icon as a standalone SVG document (24×24 view box, round strokes) in `color` (#RRGGBB). */
export function iconSvg(name: IconName, color: string, size = 96): string {
  const parts = ICON_NODES[name].map(([tag, attrs]) => `<${tag} ${Object.entries(attrs).map(([k, v]) => `${k}="${escape(v)}"`).join(" ")}/>`).join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="${escape(color)}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${parts}</svg>`;
}

/** Words that suggest an icon, checked in order (first match wins). English only. */
const HINTS: [RegExp, IconName][] = [
  [/\b(secur|privacy|protect|safe|threat|risk)/i, "shield"], [/\b(password|encrypt|lock|access control)/i, "lock"], [/\b(team|people|communit|collaborat|social|audience|customers?)\b/i, "users"],
  [/\b(global|world|international|internet|web)\b/i, "globe"], [/\b(growth|grow|increase|trend|rise)/i, "trending-up"], [/\b(data|analytic|metric|statistic|report)/i, "bar-chart"],
  [/\b(time|schedul|deadline|speed|fast)/i, "clock"], [/\b(learn|study|course|student|education|teach)/i, "graduation-cap"], [/\b(book|read|research|literature)/i, "book"],
  [/\b(health|medic|doctor|patient|hospital|care)\b/i, "stethoscope"], [/\b(environment|climate|green|sustainab|nature|plant)/i, "leaf"], [/\b(energy|power|electric)/i, "zap"],
  [/\b(ai|artificial intelligence|machine learning|neural|model)\b/i, "brain"], [/\b(robot|automat|bot)\b/i, "bot"], [/\b(chip|processor|hardware|computer)/i, "cpu"],
  [/\b(database|storage|sql)\b/i, "database"], [/\b(cloud|server|hosting)\b/i, "cloud"], [/\b(code|program|software|develop|api)/i, "code"], [/\b(mobile|phone|app)\b/i, "smartphone"],
  [/\b(search|discover|explor|find)/i, "search"], [/\b(tool|fix|repair|maintenance)/i, "wrench"], [/\b(setting|config|process|system)/i, "settings"],
  [/\b(money|cost|price|revenue|profit|budget|financ|fund)/i, "dollar"], [/\b(shop|retail|sale|buy|purchase|e-?commerce)/i, "cart"], [/\b(ship|deliver|logistic|supply)/i, "truck"],
  [/\b(manufactur|industr|production|factory)/i, "factory"], [/\b(business|company|office|organi[sz]ation)/i, "building"], [/\b(location|place|local|region)/i, "map-pin"],
  [/\b(goal|target|aim|objective|focus)/i, "target"], [/\b(idea|innovat|creativ|insight)/i, "lightbulb"], [/\b(launch|start|begin|startup)/i, "rocket"],
  [/\b(award|achiev|success|win|best)/i, "award"], [/\b(communicat|message|chat|feedback|talk)/i, "message"], [/\b(email|mail|newsletter)/i, "mail"],
  [/\b(design|art|colou?r|visual)/i, "palette"], [/\b(write|writing|draft|edit)/i, "pen"], [/\b(document|file|paper|record)/i, "file"], [/\b(connect|link|network|integrat)/i, "network"],
  [/\b(layer|stack|structure|architecture)/i, "layers"], [/\b(problem|challenge|puzzle|solve)/i, "puzzle"], [/\b(direction|strategy|navigat|plan)/i, "compass"],
  [/\b(science|chemi|experiment|lab)/i, "flask"], [/\b(biolog|gene|dna)/i, "dna"], [/\b(physics|atom|quantum)/i, "atom"], [/\b(fitness|exercise|heart rate|activity)/i, "activity"],
  [/\b(water|ocean|rain)/i, "droplet"], [/\b(fire|heat|hot)/i, "flame"], [/\b(law|legal|court|justice|rule|regulat|policy)/i, "scale"], [/\b(partner|deal|agreement|trust)/i, "handshake"],
  [/\b(career|job|work|professional|employ)/i, "briefcase"], [/\b(food|meal|restaurant|cook)/i, "utensils"], [/\b(coffee|cafe|drink)/i, "coffee"], [/\b(travel|flight|trip|tourism)/i, "plane"],
  [/\b(car|vehicle|drive|transport)/i, "car"], [/\b(battery|charg)/i, "battery"], [/\b(watch|see|vision|view|monitor)/i, "eye"], [/\b(change|cycle|update|iterat|recycl)/i, "refresh"],
  [/\b(market|promot|advertis|campaign|brand)/i, "megaphone"], [/\b(perform|efficien|measure)/i, "gauge"], [/\b(save|saving)/i, "piggy-bank"], [/\b(government|bank|institution)/i, "landmark"],
  [/\b(news|media|press)/i, "newspaper"], [/\b(music|sound|audio)/i, "music"], [/\b(video|film|movie)/i, "film"], [/\b(photo|camera|image)/i, "camera"], [/\b(game|play)/i, "gamepad"],
  [/\b(check|quality|review|test|verify)/i, "clipboard-check"], [/\b(support|help|assist)/i, "life-buoy"], [/\b(space|satellite|orbit|nasa)/i, "satellite"], [/\b(home|house|family)/i, "home"]
];

/** An icon that fits `text`, or undefined when nothing clearly does. */
export function guessIcon(text: string): IconName | undefined {
  return HINTS.find(([re]) => re.test(text))?.[1];
}

/**
 * Icons for a set of cards: the model's choice where it is a known icon, otherwise a guess from
 * the card's words for the few it missed. All or nothing — if any card is left without one, the cards keep numbers.
 * The same icon is never used twice on one slide.
 */
export function iconsFor(items: { label?: string; text?: string; icon?: string }[]): IconName[] | undefined {
  // Guesses only fill gaps: the model must have chosen icons for at least half the cards (real-deck
  // check: guessing every icon put a factory on a slide about sleep).
  const chosen = items.filter((it) => isIconName(it.icon?.trim().toLowerCase())).length;
  if (!items.length || chosen < Math.ceil(items.length / 2)) return undefined;
  const used = new Set<IconName>();
  const out: IconName[] = [];
  for (const it of items) {
    const asked = it.icon?.trim().toLowerCase();
    const choice = isIconName(asked) && !used.has(asked) ? asked : guessIcon(`${it.label ?? ""} ${it.text ?? ""}`);
    if (!choice || used.has(choice)) return undefined;
    used.add(choice);
    out.push(choice);
  }
  return out.length ? out : undefined;
}
