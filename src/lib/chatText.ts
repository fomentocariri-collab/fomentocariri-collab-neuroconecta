/** Converte a marcação que a IA devolve (#, -, **) em linhas prontas para exibir no chat. */
export interface ChatSpan {
  text: string;
  bold: boolean;
}

export interface ChatLine {
  kind: "text" | "title" | "item" | "blank";
  /** Só em "item": "•" ou o número, como "1.". */
  marker?: string;
  /** Só em "item": nível de recuo, a partir de 0. */
  level?: number;
  spans: ChatSpan[];
}

const BOLD = "\u0001";
// Sem lookbehind: versões antigas do Safari não abrem o app quando ele aparece no código.
const STAR_EMPHASIS = /(^|[^\p{L}\p{N}*])\*([^\s*](?:[^*]*[^\s*])?)\*(?![\p{L}\p{N}*])/gu;
const UNDERSCORE_BOLD = /(^|[^\p{L}\p{N}_])__([^\s_](?:.*?[^\s_])?)__(?![\p{L}\p{N}_])/gu;
const UNDERSCORE_EMPHASIS = /(^|[^\p{L}\p{N}_])_([^\s_](?:[^_]*[^\s_])?)_(?![\p{L}\p{N}_])/gu;

function parseSpans(raw: string): ChatSpan[] {
  const marked = raw
    .replace(/`([^`]+)`/g, "$1")
    .replace(/\[([^\]]+)\]\((https?:[^)\s]+)\)/g, (_, label, url) => (label === url ? url : `${label} (${url})`))
    .replace(/\*\*/g, BOLD)
    .replace(UNDERSCORE_BOLD, `$1${BOLD}$2${BOLD}`)
    .replace(STAR_EMPHASIS, "$1$2")
    .replace(UNDERSCORE_EMPHASIS, "$1$2")
    .replace(/\\([*_#`-])/g, "$1");

  const parts = marked.split(BOLD);
  // Um ** sem par não vira negrito até o fim da linha.
  const lastPaired = parts.length % 2 === 1 ? parts.length : parts.length - 1;
  return parts
    .map((text, i) => ({ text, bold: i % 2 === 1 && i < lastPaired }))
    .filter((span) => span.text !== "");
}

const asTitle = (raw: string): ChatLine => ({
  kind: "title",
  spans: parseSpans(raw).map((span) => ({ ...span, bold: true })),
});

export function parseChatText(content: string): ChatLine[] {
  const lines: ChatLine[] = [];
  const addBlank = () => {
    if (lines.length > 0 && lines[lines.length - 1].kind !== "blank") lines.push({ kind: "blank", spans: [] });
  };

  for (const original of content.replace(/\r\n?/g, "\n").trim().split("\n")) {
    const line = original.replace(/^\s*(?:>\s?)+/, "").trimEnd();
    const text = line.trim();

    // Linha vazia, divisória (---) ou cerca de código (```).
    if (!text || /^([-*_])(?:\s*\1){2,}$/.test(text) || /^```/.test(text)) {
      addBlank();
      continue;
    }

    const heading = text.match(/^(?:#{2,6}\s*|#\s+)(.+?)\s*#*$/);
    if (heading) {
      lines.push(asTitle(heading[1]));
      continue;
    }

    // As respostas prontas começam com o tema entre colchetes.
    const topic = lines.length === 0 && text.match(/^\[([^\]]+)\]$/);
    if (topic) {
      lines.push(asTitle(topic[1]));
      continue;
    }

    if (/^\|.*\|$/.test(text)) {
      if (/^[|\s:-]+$/.test(text)) continue;
      const cells = text.slice(1, -1).split("|").map((cell) => cell.trim()).filter(Boolean);
      lines.push({ kind: "text", spans: parseSpans(cells.join(" · ")) });
      continue;
    }

    const item = line.match(/^(\s*)([-*+•]|\d{1,3}[.)])\s+(.+)$/);
    if (item) {
      const indent = item[1].replace(/\t/g, "    ").length;
      lines.push({
        kind: "item",
        marker: /\d/.test(item[2]) ? item[2] : "•",
        level: Math.min(2, Math.ceil(indent / 4)),
        spans: parseSpans(item[3]),
      });
      continue;
    }

    lines.push({ kind: "text", spans: parseSpans(text) });
  }
  if (lines.length > 0 && lines[lines.length - 1].kind === "blank") lines.pop();
  return lines;
}

/** Texto limpo para o botão Copiar. */
export function chatTextToPlain(content: string): string {
  return parseChatText(content)
    .map((line) => {
      const text = line.spans.map((span) => span.text).join("");
      return line.kind === "item" ? `${"  ".repeat(line.level ?? 0)}${line.marker} ${text}` : text;
    })
    .join("\n");
}
