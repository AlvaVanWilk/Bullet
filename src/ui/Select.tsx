// Choosing several tasks at once (in the list, on a project or a category page,
// in subtasks and follow-ups, in the archive): "auswählen", then tapping rows
// marks them; a strip at the foot of the screen then does something with all:
// done, into today, to a project / area / category, delete. Every row of a task
// carries data-row (its id); while choosing, a tap on such a row only marks it
// (caught before the row's own tap) and nothing is dragged (drag.ts asks).

import { useEffect, useState } from 'preact/hooks';
import { projectInk } from '../lib/colors';
import { liveCategories, liveProjects, projectAreas } from '../lib/logic';
import { deleteTask } from '../photos';
import { store } from '../store/store';
import { ProjectIcon } from './ProjectIcon';
import { currentDay, observable, ui, useEsc, useStore } from './state';
import { playPaperSlide } from './sound';

/** The tasks chosen (null: not choosing). */
export const picking = observable<{ ids: string[] | null }>({ ids: null });

export const isPicking = () => picking.get().ids !== null;

export function startPicking(first?: string) {
  picking.set({ ids: first ? [first] : [] });
  ui.set({ postIt: null });
}

export function stopPicking() {
  picking.set({ ids: null });
}

function usePicking() {
  const [ids, setIds] = useState(picking.get().ids);
  useEffect(() => picking.subscribe(() => setIds(picking.get().ids)), []);
  return ids;
}

/** The sign for choosing several: a dashed frame with a pointer. */
function PickIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 22 22" aria-hidden="true">
      <rect x="3" y="4" width="15" height="13" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.5" stroke-dasharray="3 2.4" />
      <path d="M6.5 10.5 L9 13 L14 7.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" />
    </svg>
  );
}

/** "auswählen", in the head of a list: tapped again, it stops. */
export function PickButton(props: { class?: string }) {
  const ids = usePicking();
  const on = ids !== null;
  return (
    <button
      type="button"
      class={`pick-btn ${on ? 'on' : ''} ${props.class ?? ''}`}
      aria-pressed={on}
      aria-label={on ? 'Auswählen beenden' : 'mehrere Aufgaben auswählen'}
      title={on ? 'Auswählen beenden' : 'mehrere auswählen (löschen, verschieben, erledigt …)'}
      onClick={(e) => { e.stopPropagation(); on ? stopPicking() : startPicking(); }}
    >
      <PickIcon />
    </button>
  );
}

/**
 * The strip at the foot while choosing: how many, and what to do with them.
 * It also catches the taps on rows and marks the chosen ones.
 */
export function PickBar() {
  useStore();
  const ids = usePicking();
  const [panel, setPanel] = useState<null | 'move'>(null);
  const [projectFor, setProjectFor] = useState<string | null>(null);
  const [sure, setSure] = useState(false);

  // a tap on a row of a task while choosing: it is chosen (or not any more), and nothing else happens
  useEffect(() => {
    if (ids === null) return;
    const tap = (e: MouseEvent) => {
      const row = (e.target as Element | null)?.closest?.<HTMLElement>('[data-row]');
      if (!row || row.closest('.pick-bar')) return;
      e.preventDefault();
      e.stopPropagation();
      const id = row.dataset.row!;
      const now = picking.get().ids ?? [];
      picking.set({ ids: now.includes(id) ? now.filter((x) => x !== id) : [...now, id] });
    };
    document.addEventListener('click', tap, true);
    document.body.classList.add('picking');
    return () => {
      document.removeEventListener('click', tap, true);
      document.body.classList.remove('picking');
    };
  }, [ids === null]);
  useEsc(stopPicking, ids !== null);
  useEffect(() => { setSure(false); }, [ids?.length]);
  useEffect(() => { if (ids === null) { setPanel(null); setProjectFor(null); } }, [ids === null]);

  if (ids === null) return null;
  const tasks = ids.map((id) => store.task(id)).filter((t): t is NonNullable<typeof t> => !!t);
  const n = tasks.length;
  const today = currentDay();
  const done = () => { stopPicking(); playPaperSlide(0.2); };
  // the parts of a task go where it goes; one moved without its task stands on its own
  const movable = tasks.filter((t) => !t.parentId || !ids.includes(t.parentId));
  const toProject = (projectId: string | null, areaId: string | null = null) => {
    for (const t of movable) store.updateTask(t.id, { projectId, areaId, parentId: null });
    done();
  };
  const toCategory = (categoryId: string | null) => {
    for (const t of movable) store.updateTask(t.id, { categoryId, parentId: null });
    done();
  };
  // the parts first: a task done with all of its parts asks nothing about them
  const finish = () => {
    const open = tasks.filter((t) => t.doneAt == null && !t.smart).sort((a, b) => Number(!a.parentId) - Number(!b.parentId));
    for (const t of open) store.setDone(t.id, true, today);
  };
  const projects = liveProjects(store.snapshot()).filter((p) => p.doneAt == null);
  const categories = liveCategories(store.snapshot());
  const areasOf = projectFor ? projectAreas(store.snapshot(), projectFor) : [];
  const selector = tasks.map((t) => `[data-row="${CSS.escape(t.id)}"]`).join(',');

  return (
    <div class="pick-bar" role="toolbar" aria-label="Mehrere Aufgaben">
      {/* the chosen rows, marked as with a highlighter */}
      {selector && <style>{`${selector} { background: color-mix(in srgb, var(--postit, #f6e7a1) 70%, transparent) !important; border-radius: 6px; box-shadow: inset 3px 0 0 var(--ink-soft); }`}</style>}
      {panel === 'move' && (
        <div class="pick-panel">
          {projectFor ? (
            <>
              <div class="note-label">Bereich in {store.project(projectFor)?.name}</div>
              <div class="chips">
                {areasOf.map((a) => <button key={a.id} type="button" class="chip" onClick={() => toProject(projectFor, a.id)}>{a.name}</button>)}
                <button type="button" class="chip" onClick={() => toProject(projectFor, null)}>ohne Bereich</button>
                <button type="button" class="chip ghost" onClick={() => setProjectFor(null)}>‹ zurück</button>
              </div>
            </>
          ) : (
            <>
              <div class="note-label">In ein Projekt</div>
              <div class="chips">
                {projects.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    class="chip pick-project"
                    style={{ '--proj-ink': projectInk(p.color) }}
                    onClick={() => (projectAreas(store.snapshot(), p.id).length ? setProjectFor(p.id) : toProject(p.id))}
                  >
                    <ProjectIcon project={p} size={18} />
                    {p.name}
                  </button>
                ))}
                <button type="button" class="chip" onClick={() => toProject(null)}>ohne Projekt</button>
              </div>
              <div class="note-label">In eine Kategorie</div>
              <div class="chips">
                {categories.map((c) => <button key={c.id} type="button" class="chip" onClick={() => toCategory(c.id)}>{c.name}</button>)}
                <button type="button" class="chip" onClick={() => toCategory(null)}>ohne Kategorie</button>
              </div>
            </>
          )}
        </div>
      )}
      <div class="pick-row">
        <span class="pick-count">{n === 0 ? 'Aufgaben antippen' : n === 1 ? '1 ausgewählt' : `${n} ausgewählt`}</span>
        <button type="button" class="chip" disabled={!n} onClick={() => { finish(); done(); }}>✓ erledigt</button>
        <button type="button" class="chip" disabled={!n} onClick={() => { for (const t of tasks) if (t.doneAt == null) store.addEntry(t.id, today); done(); }}>in heute</button>
        {tasks.length > 0 && tasks.every((t) => t.parked) ? (
          <button type="button" class="chip" onClick={() => { store.park(tasks.map((t) => t.id), false); done(); }}>↩ zurück in die Liste</button>
        ) : (
          <button type="button" class="chip" disabled={!n} onClick={() => { store.park(tasks.map((t) => t.id), true); done(); }}>⛱ Strandkorb</button>
        )}
        <button type="button" class={`chip ${panel === 'move' ? 'on' : ''}`} disabled={!n} onClick={() => { setPanel(panel === 'move' ? null : 'move'); setProjectFor(null); }}>verschieben …</button>
        <button
          type="button"
          class={`chip danger ${sure ? 'sure' : ''}`}
          disabled={!n}
          onClick={() => {
            if (!sure) { setSure(true); return; }
            for (const t of tasks) if (!t.smart) deleteTask(t.id);
            done();
          }}
        >{sure ? `${n} wirklich löschen?` : 'löschen'}</button>
        <button type="button" class="chip" onClick={stopPicking}>fertig</button>
      </div>
    </div>
  );
}
