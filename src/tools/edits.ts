export type EditResult = { ok: true; after: string } | { ok: false; error: string };

export function applyEdits(before: string, edits: { find: string; replace: string }[]): EditResult {
  let text = before;
  for (const [index, edit] of edits.entries()) {
    const label = 'Edit ' + String(index + 1);
    const first = text.indexOf(edit.find);
    if (first < 0) return { ok: false, error: label + ': text not found.' };
    const second = text.indexOf(edit.find, first + 1);
    if (second >= 0) {
      let count = 0;
      for (let at = first; at >= 0; at = text.indexOf(edit.find, at + 1)) count += 1;
      return {
        ok: false,
        error: label + ': text matches ' + String(count) + ' places; include more surrounding text.',
      };
    }
    text = text.slice(0, first) + edit.replace + text.slice(first + edit.find.length);
  }
  return { ok: true, after: text };
}
