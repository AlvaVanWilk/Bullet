// An exclamation mark written with a task means: important. It is taken off the
// words (the task then carries the red "!" in the list, a red box in the day).
// Counted: one or more "!" at the start, at the end, or standing on their own.
// One inside a word ("Ja!Nein") is left as written.

export function readBang(text: string): { text: string; important: boolean } {
  const t = text.trim();
  const without = t
    .replace(/^[!！]+\s*/u, '')
    .replace(/\s*[!！]+$/u, '')
    .replace(/(^|\s)[!！]+(?=\s|$)/gu, '$1');
  const cleaned = without.replace(/\s{2,}/g, ' ').trim();
  // only a mark taken off counts (two spaces in a row are no "!")
  const important = without !== t && cleaned.length > 0;
  return { text: important ? cleaned : t, important };
}
