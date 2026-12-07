const MARKERS = '(## (User|Assistant) · |> \\[!quote\\] Selection from|> \\[!tool\\])';
const NEEDS_ESCAPE = new RegExp(`^\\\\*${MARKERS}`);
const ESCAPED = new RegExp(`^\\\\+${MARKERS}`);

const MARK = '\u{2060}';
const MARK_RUN = /\u{2060}+/gu;
const FENCE_WITH_INFO = /(?<!`)`{3,}(?!`)(?=[ \t]*\S)|(?<!~)~{3,}(?!~)(?=[ \t]*\S)/g;
const INLINE_QUERY = /(?<!`)`+(?!`)(?=[\s>]*\$?=)/g;

function escapeMarkers(s: string): string {
  return s
    .split('\n')
    .map((line) => (NEEDS_ESCAPE.test(line) ? `\\${line}` : line))
    .join('\n');
}

export function escapeBody(s: string): string {
  return escapeMarkers(s.split(MARK).join(MARK + MARK))
    .replace(FENCE_WITH_INFO, (run) => run + MARK)
    .replace(INLINE_QUERY, (run) => run + MARK);
}

export function unescapeBody(s: string): string {
  const lines = s
    .split('\n')
    .map((line) => (ESCAPED.test(line) ? line.slice(1) : line))
    .join('\n');
  return lines.replace(MARK_RUN, (run) => MARK.repeat(Math.floor(run.length / 2)));
}
