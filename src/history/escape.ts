const MARKERS = '(## (User|Assistant) · |> \\[!quote\\] Selection from|> \\[!tool\\])';
const NEEDS_ESCAPE = new RegExp(`^\\\\*${MARKERS}`);
const ESCAPED = new RegExp(`^\\\\+${MARKERS}`);

const MARK = '\u{2060}';
const MARK_RUN = /\u{2060}+/gu;
const BARE_END = '(?![ \\t]*(?:\\r?\\n|$))';
const FENCE_RUN = new RegExp(`(?<!\`)\`{3,}(?!\`)${BARE_END}|(?<!~)~{3,}(?!~)${BARE_END}`, 'g');
// Only Dataview's default inline prefixes ("=" and "$=") are handled.
const INLINE_QUERY = /(?<!`)`+(?!`)(?=[\s>]*\$?=)/g;
const TAG_OPEN = /<(?=[A-Za-z/%])/g;

const addMark = (run: string): string => run + MARK;

export function neutralize(s: string): string {
  return s
    .split(MARK)
    .join(MARK + MARK)
    .replace(FENCE_RUN, addMark)
    .replace(INLINE_QUERY, addMark)
    .replace(TAG_OPEN, addMark);
}

export function restore(s: string): string {
  return s.replace(MARK_RUN, (run) => MARK.repeat(Math.floor(run.length / 2)));
}

export function escapeBody(s: string): string {
  return neutralize(s)
    .split('\n')
    .map((line) => (NEEDS_ESCAPE.test(line) ? `\\${line}` : line))
    .join('\n');
}

export function unescapeBody(s: string): string {
  return restore(
    s
      .split('\n')
      .map((line) => (ESCAPED.test(line) ? line.slice(1) : line))
      .join('\n'),
  );
}
