/**
 * Code on slides (v4 Sprint 20C, ADR-048): a small syntax highlighter shared by the
 * renderer and the PowerPoint export. No dependency; good enough for the short,
 * readable snippets a slide holds (keywords, strings, comments, numbers, calls).
 */

export const codeLanguages = [
  "python", "javascript", "typescript", "java", "c", "cpp", "csharp", "go", "rust", "kotlin", "swift", "php", "ruby",
  "sql", "html", "css", "bash", "json", "yaml", "plain"
] as const;
export type CodeLanguage = (typeof codeLanguages)[number];

export type TokenKind = "keyword" | "string" | "comment" | "number" | "function" | "type" | "plain";
export type Token = { text: string; kind: TokenKind };

/** A dark editor palette, the same in every theme (readable: each colour ≥ 4.5:1 on the panel). */
export const CODE_COLORS: Record<TokenKind | "background" | "panelLine", string> = {
  background: "#1E1E2E",
  panelLine: "#313244",
  plain: "#E4E6F1",
  keyword: "#CBA6F7",
  string: "#A6E3A1",
  comment: "#9399B2",
  number: "#FAB387",
  function: "#89B4FA",
  type: "#F9E2AF"
};

const words = (s: string) => new Set(s.split(/\s+/).filter(Boolean));
const C_LIKE = "if else for while do switch case break continue return goto default sizeof struct union enum typedef static const volatile extern void true false null";
const KEYWORDS: Record<CodeLanguage, Set<string>> = {
  python: words("def class return if elif else for while in not and or is import from as with try except finally raise pass break continue lambda yield global nonlocal assert del True False None async await match case print self"),
  javascript: words("function const let var return if else for while do switch case break continue new class extends super this import export from default try catch finally throw typeof instanceof in of async await yield true false null undefined delete void"),
  typescript: words("function const let var return if else for while do switch case break continue new class extends implements interface type enum super this import export from default try catch finally throw typeof instanceof in of keyof as async await yield true false null undefined public private protected readonly abstract declare namespace"),
  java: words(`${C_LIKE} class interface extends implements new this super public private protected final abstract import package try catch finally throw throws instanceof synchronized`),
  c: words(`${C_LIKE} include define`),
  cpp: words(`${C_LIKE} class namespace using template typename public private protected virtual override new delete this try catch throw auto nullptr include define`),
  csharp: words(`${C_LIKE} class interface namespace using new this base public private protected internal virtual override abstract async await var try catch finally throw is as in out ref`),
  go: words("func package import return if else for range switch case break continue go defer select chan map struct interface type var const true false nil"),
  rust: words("fn let mut const static struct enum impl trait pub use mod crate self Self return if else match for while loop in break continue as ref move async await where true false None Some Ok Err"),
  kotlin: words("fun val var class object interface return if else when for while do in is as try catch finally throw import package true false null this super"),
  swift: words("func let var class struct enum protocol extension return if else guard switch case for while in import true false nil self init"),
  php: words("function return if else elseif foreach for while echo class new public private protected static use namespace try catch throw true false null array"),
  ruby: words("def end class module return if elsif else unless while until for in do yield begin rescue ensure raise require true false nil self puts"),
  sql: words("select from where and or not insert into values update set delete create table drop alter join inner left right outer on group by order having limit as distinct count sum avg min max null is in like between primary key foreign references index view union all case when then else end"),
  html: new Set(),
  css: new Set(),
  bash: words("if then else elif fi for while do done case esac function return in echo export local cd ls grep sudo"),
  json: words("true false null"),
  yaml: words("true false null yes no"),
  plain: new Set()
};

/** Which comment markers a language uses. */
function commentStyle(lang: CodeLanguage): { line?: string; block?: [string, string] } {
  switch (lang) {
    case "python": case "bash": case "ruby": case "yaml": return { line: "#" };
    case "sql": return { line: "--", block: ["/*", "*/"] };
    case "html": return { block: ["<!--", "-->"] };
    case "css": return { block: ["/*", "*/"] };
    case "json": case "plain": return {};
    case "php": return { line: "//", block: ["/*", "*/"] };
    default: return { line: "//", block: ["/*", "*/"] };
  }
}

/** Splits code into lines of coloured tokens. Unknown languages come back plain. */
export function highlight(code: string, language: string): Token[][] {
  const lang = (codeLanguages as readonly string[]).includes(language) ? (language as CodeLanguage) : "plain";
  const keys = KEYWORDS[lang];
  const caseless = lang === "sql";
  const { line: lineComment, block } = commentStyle(lang);
  const lines: Token[][] = [[]];
  const push = (text: string, kind: TokenKind) => {
    text.split("\n").forEach((part, i) => {
      if (i > 0) lines.push([]);
      if (!part) return;
      const row = lines[lines.length - 1];
      const last = row[row.length - 1];
      if (last && last.kind === kind) last.text += part;
      else row.push({ text: part, kind });
    });
  };
  if (lang === "plain") {
    push(code, "plain");
    return lines;
  }
  let i = 0;
  while (i < code.length) {
    const rest = code.slice(i);
    if (block && rest.startsWith(block[0])) {
      const end = code.indexOf(block[1], i + block[0].length);
      const stop = end < 0 ? code.length : end + block[1].length;
      push(code.slice(i, stop), "comment");
      i = stop;
      continue;
    }
    if (lineComment && rest.startsWith(lineComment) && !(lang === "bash" && /^#!/.test(rest) && i > 0)) {
      const end = code.indexOf("\n", i);
      const stop = end < 0 ? code.length : end;
      push(code.slice(i, stop), "comment");
      i = stop;
      continue;
    }
    if (lang === "html" && rest[0] === "<") {
      const tag = /^<\/?[A-Za-z][\w-]*/.exec(rest);
      if (tag) {
        push(tag[0], "keyword");
        i += tag[0].length;
        continue;
      }
    }
    const quote = rest[0];
    if (quote === '"' || quote === "'" || quote === "`") {
      // Python triple quotes, otherwise to the matching quote on the same line (backticks may span lines).
      const triple = lang === "python" && rest.startsWith(quote.repeat(3));
      let j = i + (triple ? 3 : 1);
      while (j < code.length) {
        if (code[j] === "\\") { j += 2; continue; }
        if (triple ? code.startsWith(quote.repeat(3), j) : code[j] === quote) { j += triple ? 3 : 1; break; }
        if (code[j] === "\n" && !triple && quote !== "`") break;
        j++;
      }
      const s = code.slice(i, j);
      // A JSON key is a string followed by ":".
      push(s, lang === "json" && /^\s*:/.test(code.slice(j)) ? "function" : "string");
      i = j;
      continue;
    }
    const num = /^(?:0x[\da-fA-F]+|\d+(?:\.\d+)?(?:e[+-]?\d+)?)\b/.exec(rest);
    if (num && !/[\w$]/.test(code[i - 1] ?? "")) {
      push(num[0], "number");
      i += num[0].length;
      continue;
    }
    const word = /^[A-Za-z_$][\w$]*/.exec(rest);
    if (word) {
      const w = word[0];
      const after = code.slice(i + w.length);
      const kind: TokenKind = keys.has(caseless ? w.toLowerCase() : w)
        ? "keyword"
        : /^\s*\(/.test(after)
          ? "function"
          : lang !== "css" && /^[A-Z][a-z]/.test(w) && lang !== "sql"
            ? "type"
            : lang === "css" && /^\s*:/.test(after)
              ? "function"
              : "plain";
      push(w, kind);
      i += w.length;
      continue;
    }
    if (lang === "css" && rest[0] === "#" && /^#[\da-fA-F]{3,8}\b/.test(rest)) {
      const hex = /^#[\da-fA-F]{3,8}/.exec(rest)![0];
      push(hex, "number");
      i += hex.length;
      continue;
    }
    push(rest[0], "plain");
    i++;
  }
  return lines;
}

/** Normalises a language name the model or a user wrote ("JS", "C++", "py") to one Decko knows. */
export function toLanguage(name: string | undefined): CodeLanguage {
  const n = (name ?? "").trim().toLowerCase().replace(/\s+/g, "");
  const alias: Record<string, CodeLanguage> = {
    js: "javascript", node: "javascript", nodejs: "javascript", jsx: "javascript", ts: "typescript", tsx: "typescript", py: "python", python3: "python",
    "c++": "cpp", "c#": "csharp", cs: "csharp", golang: "go", rs: "rust", kt: "kotlin", sh: "bash", shell: "bash", zsh: "bash", console: "bash", terminal: "bash",
    postgres: "sql", postgresql: "sql", mysql: "sql", sqlite: "sql", yml: "yaml", htm: "html", text: "plain", txt: "plain", pseudocode: "plain"
  };
  return alias[n] ?? ((codeLanguages as readonly string[]).includes(n) ? (n as CodeLanguage) : "plain");
}

/**
 * Font size (1/1000 of the slide width, like other text) at which `code` fits a box
 * `width`% × `height`% without wrapping, between `min` and `max`. Monospace letters are
 * about 0.6 em wide. Below `min` the code wraps instead (never cut).
 */
export function codeFontSize(code: string, width: number, height: number, lineHeight = 1.4, min = 12, max = 22): number {
  const rows = code.split("\n");
  const longest = Math.max(8, ...rows.map((r) => r.replace(/\t/g, "    ").length));
  // 0.62 em per letter with 8% to spare (real-deck check: 0.6 wrapped a line that should fit).
  const byWidth = (width * 10 * 0.92) / (0.62 * longest);
  const byHeight = (height * 10 * (9 / 16)) / (rows.length * lineHeight);
  return Math.round(Math.max(min, Math.min(max, byWidth, byHeight)) * 2) / 2;
}

/** Height (% of the slide) that `rows` lines of code take at `fontSize` (1/1000 of the slide width). */
export const codeHeight = (rows: number, fontSize: number, lineHeight = 1.4) => rows * fontSize * lineHeight * 0.1 * (16 / 9);
