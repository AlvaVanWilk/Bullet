// The side list: three sheets lying on top of each other, the master list, the
// categories and the projects, with sticky-note tabs at the bottom. It slides
// in and out; switching tabs pulls the front sheet out and tucks it behind.

import { Fragment } from 'preact';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { categoryColor } from '../lib/colors';
import { allRows, entriesByTask, followUps, isOpenToday, liveCategories, masterEntries, masterRows, openSubtasks, type ListRow } from '../lib/logic';
import type { Project } from '../lib/model';
import { store } from '../store/store';
import { clickSuppressed, startDrag } from './drag';
import { FollowRows, FollowToggle, useFolds } from './Follow';
import { useGridRows } from './gridRows';
import { ClipMark, hasClip, NoteMark, PendingWho, TaskText } from './ink';
import { NewLine } from './NewLine';
import { Lead, ProjectLine, ProjectList } from './Projects';
import { CategorySymbol } from './ProjectIcon';
import { playPaperSlide, playStrike } from './sound';
import { SubtaskListRows } from './Subtasks';
import { HouseIcon, CleanDoodle } from './Household';
import { allClean, dueChores, isPlanned, planDone } from '../lib/chores';
import { device, ui, useDevice, useNow, useStore, useToday, useUi } from './state';
import { ParkedLine } from './Parked';
import { PickButton } from './Select';

const SWAP_MS = 640;
const BACK = 'translate(7px, 9px) rotate(0.9deg)';

type Tab = 'master' | 'categories' | 'projects';

export function Sidebar() {
  const dev = useDevice();
  const snap = useStore();
  const asideRef = useRef<HTMLElement>(null);
  const sheets = useRef<Record<Tab, HTMLElement | null>>({ master: null, categories: null, projects: null });
  const [swapping, setSwapping] = useState(false);
  // the sheet being tucked away while switching; the third one stays hidden behind
  const [leaving, setLeaving] = useState<Tab | null>(null);
  const [settled, setSettled] = useState(dev.sidebarOpen);
  const [moved, setMoved] = useState(false);
  const front = dev.sidebarTab;

  // A ticked box makes the list glow and swell for a moment.
  useEffect(() => store.onEffect((e) => {
    if (e.kind !== 'done') return;
    const el = asideRef.current;
    if (!el) return;
    el.classList.remove('glow');
    void el.offsetWidth;
    el.classList.add('glow');
  }), []);

  useEffect(() => {
    if (!dev.sidebarOpen) {
      setSettled(false);
      return;
    }
    const t = setTimeout(() => setSettled(true), 520);
    return () => clearTimeout(t);
  }, [dev.sidebarOpen]);

  function switchTo(tab: Tab) {
    if (tab === front) return;
    const out = sheets.current[front];
    const into = sheets.current[tab];
    if (swapping || !out || !into || matchMedia('(prefers-reduced-motion: reduce)').matches) {
      device.set({ sidebarTab: tab });
      return;
    }
    setSwapping(true);
    setLeaving(front);
    playPaperSlide();
    const opts: KeyframeAnimationOptions = { duration: SWAP_MS, easing: 'cubic-bezier(.45,.05,.2,1)' };
    out.animate([
      { transform: 'none', zIndex: 3, boxShadow: 'var(--sheet-shadow)' },
      { transform: 'translate(74%, -2%) rotate(5.5deg)', zIndex: 3, boxShadow: 'var(--sheet-shadow-lifted)', offset: 0.46 },
      { transform: 'translate(74%, -2%) rotate(5.5deg)', zIndex: 1, offset: 0.4601 },
      { transform: BACK, zIndex: 1, boxShadow: 'var(--sheet-shadow)' },
    ], opts);
    into.animate([
      { transform: BACK, zIndex: 2 },
      { transform: 'translate(-3%, 0.5%) rotate(-0.6deg)', zIndex: 2, offset: 0.46 },
      { transform: 'none', zIndex: 2 },
    ], opts);
    device.set({ sidebarTab: tab });
    setTimeout(() => { setSwapping(false); setLeaving(null); }, SWAP_MS);
  }

  const sheetClass = (tab: Tab) => `sheet paper ${front === tab ? 'front' : 'back'} ${front !== tab && leaving !== tab ? 'idle' : ''}`;

  function toggle() {
    setMoved(true);
    // The list always opens with the master list in front.
    device.set(dev.sidebarOpen ? { sidebarOpen: false } : { sidebarOpen: true, sidebarTab: 'master' });
  }

  // what is left to do: not the household (it is never done itself), not what lies in a finished project
  const finished = new Set(snap.projects.filter((p) => !p.deleted && p.doneAt != null).map((p) => p.id));
  const openCount = allRows(snap, Date.now())
    .filter((r) => r.task.doneAt == null && !r.task.smart && !(r.task.projectId && finished.has(r.task.projectId))).length;

  return (
    <>
      <aside ref={asideRef} class={`sidebar ${dev.sidebarOpen ? 'open' : 'closed'} ${moved ? 'moved' : ''}`} onAnimationEnd={(e) => {
        const name = (e as AnimationEvent).animationName;
        if (name === 'list-shine' || name === 'spine-twitch') asideRef.current?.classList.remove('glow');
      }}>
        <div class={`sheets ${swapping ? 'swapping' : ''}`}>
          <section
            ref={(el) => { sheets.current.master = el; }}
            class={sheetClass('master')}
            data-paper={snap.settings.paperSidebar}
            aria-hidden={front !== 'master'}
          >
            <MasterList active={dev.sidebarOpen && settled && front === 'master' && !swapping} />
          </section>
          <section
            ref={(el) => { sheets.current.categories = el; }}
            class={sheetClass('categories')}
            data-paper={snap.settings.paperSidebar}
            aria-hidden={front !== 'categories'}
          >
            <CategoryList />
          </section>
          <section
            ref={(el) => { sheets.current.projects = el; }}
            class={sheetClass('projects')}
            data-paper={snap.settings.paperSidebar}
            aria-hidden={front !== 'projects'}
          >
            <ProjectList />
          </section>
        </div>
        <div class="tabs" role="tablist">
          <button
            type="button" role="tab" aria-selected={front === 'master'}
            class={`tab tab-master ${front === 'master' ? 'on' : ''}`}
            // the master list goes with the planner: its tab brings the page of the week too
            onClick={() => {
              if (justLongPressed()) return;
              switchTo('master');
              if (ui.get().view.kind !== 'week') ui.set({ view: { kind: 'week' } });
            }}
            onContextMenu={(e) => { e.preventDefault(); ui.set({ view: { kind: 'archive' } }); }}
            {...longPress(() => ui.set({ view: { kind: 'archive' } }))}
          >
            Master
          </button>
          <button
            type="button" role="tab" aria-selected={front === 'categories'}
            class={`tab tab-categories ${front === 'categories' ? 'on' : ''}`}
            onClick={() => switchTo('categories')}
          >
            Kategorien
          </button>
          <button
            type="button" role="tab" aria-selected={front === 'projects'}
            class={`tab tab-projects ${front === 'projects' ? 'on' : ''}`}
            onClick={() => switchTo('projects')}
          >
            Projekte
          </button>
        </div>
        <button type="button" class="spine" onClick={toggle} aria-label={dev.sidebarOpen ? 'Liste einfahren' : 'Liste ausfahren'}>
          <span class="spine-tab">Liste{openCount ? <small> {openCount}</small> : null}</span>
        </button>
      </aside>
      {/* Where the list lies over the page (phone), a tap on the page folds it away
          and does nothing else; only shown there (screens.css). */}
      {dev.sidebarOpen && <div class="sidebar-scrim" aria-hidden="true" onClick={toggle} />}
    </>
  );
}

/** When a long press last fired: the click that follows letting go must not do the tap's job too. */
let longPressedAt = 0;
const justLongPressed = () => Date.now() - longPressedAt < 1500;

// outside the drawing: a list drawn anew between down and up still stops it
let timer: ReturnType<typeof setTimeout> | null = null;
/** Hidden way into the archive: hold the "Master" tab. */
function longPress(fn: () => void) {
  const stop = () => { if (timer) clearTimeout(timer); timer = null; };
  return {
    onPointerDown: () => { stop(); timer = setTimeout(() => { longPressedAt = Date.now(); fn(); }, 900); },
    onPointerUp: stop,
    onPointerLeave: stop,
    onPointerCancel: stop,
  };
}

// --- the master list ---------------------------------------------------------------

const STRIKE_START_MS = 380;
const STRIKE_STEP_MS = 430;
const STRIKE_SETTLE_MS = 1300;

function MasterList(props: { active: boolean }) {
  const snap = useStore();
  const today = useToday();
  const now = useNow();
  const dev = useDevice();
  const uiState = useUi();
  const listRef = useRef<HTMLUListElement>(null);
  useGridRows(listRef);
  const [striking, setStriking] = useState<Set<string>>(new Set());
  const struckRef = useRef<Set<string>>(new Set());
  useGlide(listRef);
  const listNow = Math.max(now, Date.now());
  const seen = dev.strikeSeenAt;
  const entries = masterEntries(snap, listNow, seen);
  // the tasks of the list, the next steps standing in for their projects, and the steps gone down
  const taskRows = [
    ...masterRows(snap, listNow),
    ...entries.flatMap((e) => (e.kind === 'project' ? e.rows : e.kind === 'step' ? [e.row] : [])),
  ];
  const tasks = taskRows.map((r) => r.task);
  const index = entriesByTask(snap.entries);
  const follow = followUps(snap);
  const folds = useFolds();
  const [sweeping, setSweeping] = useState(false);

  // Struck through one after the other, in the order they were done.
  const pending = tasks
    .filter((t) => t.doneAt != null && t.doneAt > seen)
    .sort((a, b) => a.doneAt! - b.doneAt!);
  const pendingKey = pending.map((t) => t.id).join(',');

  useEffect(() => {
    if (!props.active || !pending.length) return;
    const timers = pending.map((t, i) =>
      setTimeout(() => {
        if (struckRef.current.has(t.id)) return;
        struckRef.current.add(t.id);
        setStriking(new Set(struckRef.current));
        playStrike(0.4);
      }, STRIKE_START_MS + i * STRIKE_STEP_MS),
    );
    const last = Math.max(...pending.map((t) => t.doneAt!));
    // a moment to see it struck (and what comes next written under it): then a
    // next step done goes down from its project to the tasks
    timers.push(setTimeout(() => {
      device.set({ strikeSeenAt: Math.max(device.get().strikeSeenAt, last) });
      struckRef.current = new Set();
      setStriking(new Set());
    }, STRIKE_START_MS + pending.length * STRIKE_STEP_MS + STRIKE_SETTLE_MS));
    return () => timers.forEach(clearTimeout);
  }, [props.active, pendingKey]);

  const mode = snap.settings.colorMode;
  const openPostIt = (taskId: string, el: HTMLElement) => {
    if (clickSuppressed()) return;
    ui.set({ postIt: { kind: 'task', id: taskId, rect: el.getBoundingClientRect() } });
  };

  // A task that waited appears below its mother only once she is struck through on
  // screen, and is then written in.
  const unstruck = new Set(pending.filter((t) => !striking.has(t.id)).map((t) => t.id));
  const held = new Set<string>();
  const rows = taskRows.filter((r) => {
    if (r.anchor && (unstruck.has(r.anchor) || held.has(r.anchor))) {
      held.add(r.task.id);
      return false;
    }
    return true;
  });
  const struckRows = rows.filter((r) => r.task.doneAt != null && (r.task.doneAt <= seen || striking.has(r.task.id)));
  // a finished project's line is struck too: the broom takes it along
  const struckProjects = entries.flatMap((e) => (e.kind === 'project' && e.project.doneAt != null ? [e.project.doneAt] : []));
  const struckTimes = [...struckRows.map((r) => r.task.doneAt!), ...struckProjects];
  const shown = new Map(rows.map((r) => [r.task.id, r]));

  // "Aufräumen": the struck tasks are swept off the list (the archive keeps them).
  const sweep = () => {
    if (!struckTimes.length || sweeping) return;
    setSweeping(true);
    playPaperSlide(0.3);
    setTimeout(() => {
      store.updateSettings({ listClearedAt: Math.max(...struckTimes) });
      setSweeping(false);
    }, 520);
  };

  const openSlip = (project: Project, el: HTMLElement) => {
    if (clickSuppressed()) return;
    const line = el.closest('li') ?? el;
    ui.set({ postIt: { kind: 'project', id: project.id, rect: line.getBoundingClientRect() } });
  };

  /**
   * A line of the list: a task, or the next step of a project (its icon in front
   * opens the project), on top with its project or, done, gone down to the tasks.
   */
  const taskRow = ({ task: t, anchor }: ListRow, project?: Project, place?: 'block' | 'below') => {
    const cat = store.category(t.categoryId);
    const color = cat ? categoryColor(cat.color) : null;
    const isStruck = t.doneAt != null && (t.doneAt <= seen || striking.has(t.id));
    const editing = (uiState.postIt?.kind === 'task' && uiState.postIt.id === t.id)
      || (!!project && uiState.postIt?.kind === 'project' && uiState.postIt.id === project.id);
    const waiting = follow(t.id);
    const folded = !folds.isOpen(t.id);
    const subs = t.doneAt == null ? openSubtasks(snap, t.id) : [];
    const subsOpen = folds.isOpen(`sub|${t.id}`);
    return (
      <Fragment key={t.id}>
        <li
          class={`row ${editing ? 'editing' : ''} ${sweeping && isStruck ? 'swept' : ''} ${t.pending && t.doneAt == null ? 'pending' : ''}`}
          data-note={t.note ? t.id : undefined}
          data-row={t.smart ? undefined : t.id}
          // a task dragged onto a next step goes into its project
          data-drop={project ? 'project' : undefined}
          data-project={project?.id}
          data-glide={place ? t.id : undefined}
          data-place={place}
          onPointerDown={(e) => t.doneAt == null && startDrag(e, e.currentTarget as HTMLElement, {
            taskId: t.id, text: t.text, from: 'master', color: color?.ink,
          })}
          onClick={(e) => openPostIt(t.id, e.currentTarget as HTMLElement)}
        >
          <Lead
            dot={isOpenToday(t, today, index) && !(t.smart && planDone(store.choreDay(today)))}
            bang={t.important}
            struck={isStruck}
            icon={t.smart === 'haushalt' ? <HouseIcon size={22} /> : undefined}
            project={project}
            onIcon={project ? (el) => openSlip(project, el) : undefined}
            pending={!!t.pending && t.doneAt == null}
          />
          <TaskText
            text={t.text}
            color={color && mode === 'text' ? color.ink : undefined}
            marker={color && mode === 'marker' ? color.marker : null}
            struck={isStruck}
            animate={striking.has(t.id)}
            fresh={store.isFresh(t.id) || (!!anchor && striking.has(anchor))}
          />
          {t.pending && t.doneAt == null && <PendingWho who={t.pending.who} />}
          {t.note && <NoteMark />}
          {hasClip(t) && <ClipMark />}
          {t.smart === 'haushalt' && choresClean(today) && <CleanDoodle />}
          {subs.length > 0 && (
            <FollowToggle count={subs.length} showCount mark="triangle" open={subsOpen} seed={`sub${t.id}`} what="Unteraufgaben" onToggle={() => folds.toggle(`sub|${t.id}`)} />
          )}
          {waiting.length > 0 && <FollowToggle count={waiting.length} open={!folded} seed={t.id} onToggle={() => folds.toggle(t.id)} />}
        </li>
        {subsOpen && subs.length > 0 && <SubtaskListRows parentId={t.id} colorMode={mode} today={today} />}
        {!folded && <FollowRows motherId={t.id} path={t.id} depth={1} follow={follow} folds={folds} colorMode={mode} />}
      </Fragment>
    );
  };

  return (
    <div class="sheet-inner">
      <h2 class="sheet-title">
        <span class="sheet-title-text">Masterliste</span>
        <button
          type="button"
          class="broom"
          disabled={!struckTimes.length}
          onClick={sweep}
          aria-label="Aufräumen: Durchgestrichenes wegräumen"
          title="Aufräumen: Durchgestrichenes wegräumen (bleibt im Archiv)"
        >
          <BroomIcon />
        </button>
        <PickButton />
      </h2>
      <ul class="task-list" ref={listRef} data-scroll>
        {entries.map((entry) => {
          if (entry.kind === 'project') {
            // A project shows its next step (with its icon); without one, the project
            // itself, once the step done last is struck through.
            const last = entry.rows[entry.rows.length - 1]?.task.id;
            // (a project with nothing open has no line of its own)
            const bare = !entry.next && !entry.empty && !(last && unstruck.has(last));
            return (
              <Fragment key={entry.project.id}>
                {entry.rows.map((r) => (shown.has(r.task.id) ? taskRow(shown.get(r.task.id)!, entry.project, 'block') : null))}
                {bare && <ProjectLine project={entry.project} today={today} index={index} fresh={!!last && striking.has(last)} />}
              </Fragment>
            );
          }
          const row = shown.get(entry.row.task.id);
          if (!row) return null;
          return entry.kind === 'step' ? taskRow(row, entry.project, 'below') : taskRow(row);
        })}
        {!entries.length && <li class="empty-hint">Hier entsteht deine Liste. Schreib unten los und drück Enter.</li>}
      </ul>
      <ParkedLine />
      <NewLine
        line="master"
        placeholder="Neue Aufgabe …"
        onEnter={(text) => {
          store.addTask(text);
          requestAnimationFrame(() => listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: 'smooth' }));
        }}
      />
    </div>
  );
}

/**
 * A next step done and seen struck through goes down from its project to the
 * tasks: the lines on top glide to their new places instead of jumping.
 */
function useGlide(list: { current: HTMLElement | null }) {
  const last = useRef(new Map<string, { top: number; place: string }>());
  useLayoutEffect(() => {
    const root = list.current;
    if (!root) return;
    const els = Array.from(root.querySelectorAll<HTMLElement>('[data-glide]'));
    const here = new Map(els.map((el) => [el.dataset.glide!, { top: el.offsetTop, place: el.dataset.place ?? '' }]));
    const moved = [...here].some(([key, h]) => {
      const before = last.current.get(key);
      return !!before && before.place !== h.place;
    });
    if (moved) {
      for (const el of els) {
        const before = last.current.get(el.dataset.glide!);
        const top = here.get(el.dataset.glide!)!.top;
        if (!before || before.top === top || typeof el.animate !== 'function') continue;
        el.animate([{ transform: `translateY(${before.top - top}px)` }, { transform: 'none' }], { duration: 420, easing: 'cubic-bezier(0.3, 0.7, 0.2, 1)' });
      }
    }
    last.current = here;
  });
}

/** A small hand-drawn broom. */
function BroomIcon() {
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M19.6 3.2 12.4 11.6" />
      <path d="M11.2 10.4c1.9.4 3.3 1.6 3.9 3.4-1.4 3.4-4.4 6.2-8.8 7.4-1.6-.2-2.9-.7-3.8-1.5 2-1.2 3.4-2.7 4.4-4.6.9-2.1 2.3-3.9 4.3-4.7z" />
      <path d="M6.7 16.5c-.7 1.2-1.6 2.3-2.6 3.2M9.3 17.4c-.9 1.3-2 2.4-3.2 3.3M11.9 17.9c-.9 1.2-2 2.3-3.2 3.1" />
    </svg>
  );
}

// --- the categories ------------------------------------------------------------------

function CategoryList() {
  const snap = useStore();
  const uiState = useUi();
  const now = useNow();
  const cats = liveCategories(snap);
  const open = new Map<string, number>();
  for (const { task: t } of allRows(snap, now)) {
    if (t.categoryId && t.doneAt == null) open.set(t.categoryId, (open.get(t.categoryId) ?? 0) + 1);
  }
  return (
    <div class="sheet-inner">
      <h2 class="sheet-title">Kategorien</h2>
      <ul class="cat-list" data-scroll>
        {cats.map((c) => {
          const color = categoryColor(c.color);
          const current = uiState.view.kind === 'category' && uiState.view.id === c.id;
          return (
            <li key={c.id} class={`cat-row ${current ? 'current' : ''} ${store.isFresh(c.id) ? 'ink-in' : ''}`}>
              <button
                type="button"
                class="cat-blob"
                style={{ '--blob': color.marker }}
                aria-label={`Farbe und Symbol von ${c.name}`}
                onClick={(e) => ui.set({ postIt: { kind: 'category', id: c.id, rect: (e.currentTarget as HTMLElement).getBoundingClientRect() } })}
              >
                {c.icon && <CategorySymbol icon={c.icon} seed={c.id} />}
              </button>
              {/* the name in ink; the colour is the blot's */}
              <button
                type="button"
                class="cat-name"
                onClick={() => ui.set({ view: current ? { kind: 'week' } : { kind: 'category', id: c.id } })}
              >
                {c.name}
              </button>
              {open.get(c.id) ? <span class="cat-count">{open.get(c.id)}</span> : null}
            </li>
          );
        })}
        {!cats.length && <li class="empty-hint">Zum Beispiel „Familie“ oder „Arbeit“. Tipp auf den Farbklecks, um die Farbe zu ändern.</li>}
      </ul>
      <NewLine line="categories" placeholder="Neue Kategorie …" onEnter={(name) => store.addCategory(name)} />
    </div>
  );
}

/** Nothing of the household to do today: planned with nothing in it, or nothing due at all. */
function choresClean(today: string): boolean {
  const cd = store.choreDay(today);
  if (isPlanned(cd)) return allClean(cd);
  return dueChores(store.snapshot().chores, today).length === 0;
}
