// Tasks that already exist, offered under a line being written (in a category,
// a project, under "Vorbereiten", in today): the first choice writes the text
// as a new task, tapping an offer takes the existing one instead.

import { useState, type Dispatch, type StateUpdater } from 'preact/hooks';
import { categoryColor } from '../lib/colors';
import type { Task } from '../lib/model';
import { store } from '../store/store';
import { useFocusFirst, useLine } from './fields';

export function SuggestList(props: {
  text: string;
  found: Task[];
  /** -1: the new task is chosen, otherwise the index of the offer */
  pick: number;
  head: string;
  class?: string;
  onNew: () => void;
  onTake: (task: Task) => void;
}) {
  if (!props.found.length) return null;
  return (
    <ul class={`suggest-list ${props.class ?? ''}`} role="listbox">
      {/* a tap that keeps the keyboard open for the next line (a finger set down to scroll does nothing) */}
      <li class={`suggest-new ${props.pick === -1 ? 'on' : ''}`} {...tapKeepingKeyboard(props.onNew)}>
        <span class="suggest-plus">+</span> „{props.text.trim()}“ neu anlegen <kbd>Enter</kbd>
      </li>
      <li class="suggest-head">{props.head}</li>
      {props.found.map((t, i) => {
        const cat = store.category(t.categoryId);
        return (
          <li
            key={t.id}
            role="option"
            aria-selected={props.pick === i}
            class={`suggest-item ${props.pick === i ? 'on' : ''}`}
            {...tapKeepingKeyboard(() => props.onTake(t))}
          >
            <span style={cat ? { color: categoryColor(cat.color).ink } : undefined}>
              {t.important && <span class="bang">!</span>}{t.text}
            </span>
            <small>{whereFrom(t)}</small>
          </li>
        );
      })}
    </ul>
  );
}

let downAt: { x: number; y: number } | null = null;

/**
 * Acts on a tap: pressed and let go at nearly the same place. Pressing does not
 * take the focus from the line, so the keyboard stays open.
 */
function tapKeepingKeyboard(act: () => void) {
  return {
    onPointerDown: (e: PointerEvent) => {
      e.preventDefault();
      downAt = { x: e.clientX, y: e.clientY };
    },
    onPointerUp: (e: PointerEvent) => {
      const start = downAt;
      downAt = null;
      if (start && Math.hypot(e.clientX - start.x, e.clientY - start.y) < 10) act();
    },
    onPointerCancel: () => { downAt = null; },
  };
}

/** Where an offered task stands now: for an appointment, in a project, in a category, or just in the list. */
export function whereFrom(t: Task): string {
  if (t.link) return `für: ${t.link.title}`;
  const project = store.project(t.projectId);
  if (project) return `Projekt ${project.name}`;
  return store.category(t.categoryId)?.name ?? 'Masterliste';
}

interface Line {
  /** which line this is: what was begun on it is found again (see useLine) */
  line: string;
  /** left without Enter, the text stays on the line instead of being added */
  stays?: boolean;
  onAdd: (text: string) => void;
  /** existing tasks that match what is typed, and what a tap on one does */
  find?: (text: string) => Task[];
  onTake?: (task: Task) => void;
  /** opened on purpose: the keyboard comes right away */
  autoFocus?: boolean;
}

/**
 * A line to write a task on, with matching tasks offered while typing: Enter adds the text (or
 * takes the offer the arrow keys are on), a tap takes an offer, Esc leaves the line and the text goes.
 */
export function useOffers(p: Line) {
  const { text, set, submit } = useLine(p.line, p.onAdd, p.stays);
  const [pick, setPick] = useState(-1);
  const input = useFocusFirst<HTMLInputElement>(!!p.autoFocus);
  const found = p.find?.(text) ?? [];
  const write = (t: string) => { set(t); setPick(-1); };
  const take = (task: Task) => { write(''); p.onTake?.(task); input.current?.focus(); };
  const create = () => { submit(); setPick(-1); };
  const enter = () => { if (pick >= 0 && found[pick]) take(found[pick]); else create(); };
  return {
    /** for the input */
    on: {
      ref: input,
      value: text,
      enterKeyHint: 'enter' as const,
      autoComplete: 'off',
      autoCorrect: 'on',
      spellcheck: true,
      onInput: (e: Event) => write((e.currentTarget as HTMLInputElement).value),
      onKeyDown: (e: KeyboardEvent) => {
        if (movePick(e, found.length, setPick) || e.key !== 'Escape') return;
        e.preventDefault();
        write('');
        (e.currentTarget as HTMLInputElement).blur();
      },
    },
    /** for the form around it: Enter (not the key itself: the iPad's keyboard first puts its correction in) */
    onSubmit: (e: Event) => { e.preventDefault(); enter(); },
    /** for the list of offers below it */
    offers: { text, found, pick, onNew: create, onTake: take },
  };
}

/** A line on a page (category, project): while typing, matching tasks are offered, a tap takes one there instead. */
export function AddLine(props: Line & { placeholder: string; head: string }) {
  const { on, offers, onSubmit } = useOffers(props);
  return (
    <div class="suggest">
      <form class="new-line" onSubmit={onSubmit}>
        <span class="new-line-mark" aria-hidden="true">+</span>
        <input {...on} placeholder={props.placeholder} aria-label={props.placeholder} />
      </form>
      <SuggestList {...offers} head={props.head} />
    </div>
  );
}

/** The same on a post-it (parts of a task, what comes after it, what prepares an appointment). */
export function NoteLine(props: Line & { placeholder: string; label: string; head?: string }) {
  const { on, offers, onSubmit } = useOffers(props);
  return (
    <>
      <form class="prep-line" onSubmit={onSubmit}>
        <input class="prep-new" {...on} placeholder={props.placeholder} aria-label={props.label} />
      </form>
      <SuggestList {...offers} head={props.head ?? ''} />
    </>
  );
}

/** Arrow keys move through the offers; true when the key was used. */
export function movePick(e: KeyboardEvent, count: number, setPick: Dispatch<StateUpdater<number>>): boolean {
  if (e.key === 'ArrowDown') setPick((p) => Math.min(count - 1, p + 1));
  else if (e.key === 'ArrowUp') setPick((p) => Math.max(-1, p - 1));
  else return false;
  e.preventDefault();
  return true;
}
