// The idea sheet to share: a picture of it (cut to what is written), "als Bild" or "als PDF".
// Over everything, like the window for lists (Share.tsx): a tap beside it only closes it.

import { useEffect, useRef, useState } from 'preact/hooks';
import type { Project } from '../lib/model';
import { store } from '../store/store';
import { exportIdeaSheet, type IdeaExport } from './ideaExport';
import { send } from './Share';
import { ui, useEsc, useUi } from './state';

export function IdeaShareSheet() {
  const { share } = useUi();
  const project = share?.kind === 'ideas' ? store.project(share.id) : undefined;
  return project ? <IdeaShare key={project.id} project={project} /> : null;
}

function IdeaShare(props: { project: Project }) {
  const { project } = props;
  const [dots, setDots] = useState(true);
  const [made, setMade] = useState<IdeaExport | null>(null);
  const [state, setState] = useState<'busy' | 'ready' | 'failed'>('busy');
  const [tries, setTries] = useState(0);
  const shown = useRef('');
  const show = (m: IdeaExport | null) => {
    if (shown.current) URL.revokeObjectURL(shown.current);
    shown.current = m?.preview ?? '';
    setMade(m);
  };
  useEffect(() => () => show(null), []);
  useEffect(() => {
    let stale = false;
    setState('busy');
    // after the chosen marks and menus are gone from the sheet
    const timer = setTimeout(() => {
      const sheet = document.querySelector<HTMLElement>('.idea-canvas');
      if (!sheet) { close(); return; }
      exportIdeaSheet(sheet, project.name, { dots })
        .then((m) => {
          if (stale) { URL.revokeObjectURL(m.preview); return; }
          show(m);
          setState('ready');
        })
        .catch(() => { if (!stale) setState('failed'); });
    }, 120);
    return () => { stale = true; clearTimeout(timer); };
  }, [dots, tries]);
  const close = () => ui.set({ share: null });
  useEsc(close);
  const ready = state === 'ready' && made;
  return (
    // (closed on letting go: the tap does not go on to the sheet beneath)
    <div class="share-layer" onClick={(e) => { if (e.target === e.currentTarget) close(); }}>
      <div class="share-window" role="dialog" aria-label="Ideen teilen">
        <header class="share-head">
          <h2>Ideen teilen</h2>
          <button type="button" class="ghost-btn close-x" onClick={close} aria-label="schließen">✕</button>
        </header>
        <div class="share-options">
          <button type="button" class={`chip ${dots ? 'on' : ''}`} aria-pressed={dots} onClick={() => setDots(!dots)}>mit Punkten</button>
        </div>
        <div class={`share-preview ${state === 'busy' ? 'busy' : ''}`} data-scroll>
          {state !== 'failed' && made && <img src={made.preview} alt="Vorschau" />}
          {state === 'busy' && !made && <p class="share-wait">wird gezeichnet …</p>}
          {state === 'failed' && (
            <p class="share-wait">Das ließ sich nicht zeichnen. <button type="button" class="link" onClick={() => setTries(tries + 1)}>noch einmal</button></p>
          )}
        </div>
        <footer class="share-foot">
          <span class="share-count">{project.name}</span>
          <button type="button" class="note-btn" disabled={!ready} onClick={() => made && send([made.image], project.name)}>als Bild</button>
          <button type="button" class="note-btn save" disabled={!ready} onClick={() => made && send([made.pdf], project.name)}>als PDF</button>
        </footer>
      </div>
    </div>
  );
}
