// Lists of tasks: the lines of one task stand a little closer than the tasks
// do, and every task still starts on a row of dots. The text of a row gets
// its height from the CSS (a tighter line); here each row is rounded up to
// whole rows of the paper.

import { useEffect, useLayoutEffect } from 'preact/hooks';
import { GRID } from './baseline';

export function snapRows(list: HTMLElement | null) {
  if (!list) return;
  const rows = Array.from(list.querySelectorAll<HTMLElement>(':scope > .row'));
  const want = rows.map((row) => {
    const text = row.querySelector<HTMLElement>('.tt');
    if (!text) return null;
    const height = text.offsetTop + text.offsetHeight - (text.offsetParent === row ? 0 : row.offsetTop);
    return `${Math.max(1, Math.ceil((height - 1) / GRID)) * GRID}px`;
  });
  rows.forEach((row, i) => { if (want[i] && row.style.minHeight !== want[i]) row.style.minHeight = want[i]!; });
}

/** Keeps the rows of a list on the paper after every change, when the window changes, and once a font is there. */
export function useGridRows(ref: { current: HTMLElement | null }) {
  useLayoutEffect(() => snapRows(ref.current));
  useEffect(() => {
    const again = () => snapRows(ref.current);
    addEventListener('resize', again);
    document.fonts?.addEventListener?.('loadingdone', again);
    return () => {
      removeEventListener('resize', again);
      document.fonts?.removeEventListener?.('loadingdone', again);
    };
  }, []);
}
