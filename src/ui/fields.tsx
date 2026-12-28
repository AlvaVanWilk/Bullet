// Fields one writes in, the same everywhere: nothing written gets lost (a note closed, a page
// left, the app closed by iOS in the background), nothing written on another device meanwhile
// is undone, and a field is as high as its text.

import { options, type JSX } from 'preact';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { dayKey, type DayKey } from '../lib/dates';
import { readDraft, writeDraft } from '../store/local';

// --- what is open and not in the journal yet ---------------------------------------------

const unsaved = new Set<() => void>();
/** the lines with their keys (see useLine) */
const begun = new Map<() => void, string>();

// The app goes into the background (iOS may close it there). This listener stands before the one
// of the sync (server.ts), which then keeps and sends what was written here.
if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') for (const save of [...unsaved]) save();
  });
}

/** Called when the app goes into the background, and by writeAll; returns how to stop that. */
export function beforeHiding(save: () => void): () => void {
  unsaved.add(save);
  return () => { unsaved.delete(save); };
}

/** Everything written in an open field or on a line goes into the journal now (before signing out). */
export function writeAll() {
  for (const save of [...unsaved, ...begun.keys()]) save();
}

/** What stands on these lines is entered now (what they belong to is finished with the same tap). */
export function writeLines(...keys: string[]) {
  for (const [submit, key] of [...begun]) if (keys.includes(key)) submit();
}

// --- hooks and fields -----------------------------------------------------------------------

/**
 * The text of a record while it is edited. It is written back when the field is left, its note
 * closes or the app goes into the background (with `after`: also so many ms after the last
 * letter) – and only if it was changed here. What comes from another device meanwhile shows up
 * in a field left alone. `save` says false when it does not take the text (a name left empty):
 * the field then shows the record's again.
 */
export function useField(value: string, save: (text: string) => boolean | void, after = 0) {
  const [text, show] = useState(value);
  // base: what the field said when it was last taken from the record or written back
  const now = useRef({ text: value, base: value, value, save }).current;
  now.value = value;
  now.save = save;
  const set = (t: string) => { now.text = t; show(t); };
  const flush = () => {
    if (now.text === now.base) return;
    now.base = now.text;
    // (a blank more or less at the end is no change)
    if (now.text.trim() === now.value.trim()) return;
    if (now.save(now.text) === false) { now.base = now.value; set(now.value); }
  };
  useEffect(() => {
    // its own words come back (maybe without the blanks around them): nothing new
    if (value === now.text || value.trim() === now.text.trim() || now.text !== now.base) return;
    now.base = value;
    set(value);
  }, [value]);
  useEffect(() => {
    if (!after || now.text === now.base) return;
    const timer = setTimeout(flush, after);
    return () => clearTimeout(timer);
  }, [text]);
  useEffect(() => {
    const stop = beforeHiding(flush);
    return () => { stop(); flush(); };
  }, []);
  return {
    text, set, flush,
    /** what the field itself needs */
    on: {
      value: text,
      onInput: (e: Event) => set((e.currentTarget as HTMLInputElement | HTMLTextAreaElement).value),
      onBlur: flush,
    },
  };
}

/**
 * What was begun on a line and not entered: kept on this device, so it still stands there after
 * a look at another page, after midnight, or when iOS closed the app meanwhile.
 */
export function useDraft(key: string): [string, (text: string) => void] {
  const [text, show] = useState(() => readDraft(key));
  return [text, (t) => { writeDraft(key, t); show(t); }];
}

/**
 * A line on which something new is written (a task, a category …). Entered, it becomes what the
 * line is for – and also when the line goes away with something on it (the page left, the note
 * closed): what is written is written. Only Esc takes it back. If the app is closed while
 * something stands there, it is on the line again the next time (`key`: which line this is).
 * With `stays`, it just stays on the line until one comes back to it (nothing gets into a day
 * without being entered).
 */
export function useLine(key: string, enter: (text: string) => void, stays = false) {
  const [text, keep] = useDraft(key);
  const now = useRef({ text, enter }).current;
  now.enter = enter;
  const set = (t: string) => { now.text = t; keep(t); };
  const submit = () => {
    const t = now.text;
    if (!t.trim()) return false;
    // (off the line first: it must not be written twice)
    set('');
    now.enter(t);
    return true;
  };
  useEffect(() => {
    begun.set(submit, key);
    return () => { begun.delete(submit); if (!stays) submit(); };
  }, []);
  return { text, set, submit, empty: () => !now.text.trim() };
}

/**
 * A field for longer texts, as high as what is in it (`rows` at the least; from a max-height in
 * the styles on it scrolls). With `enterEnds`, Enter leaves it, Shift+Enter starts a new line.
 */
export function TextArea({ enterEnds, ...props }: JSX.IntrinsicElements['textarea'] & { value: string; enterEnds?: boolean }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => fit(ref.current), [props.value]);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    void document.fonts?.ready.then(() => fit(el));
    // turned, or beside a list folded out: the lines break elsewhere
    let width = el.clientWidth;
    const watch = new ResizeObserver(() => {
      if (el.clientWidth === width) return;
      width = el.clientWidth;
      fit(el);
    });
    watch.observe(el);
    return () => watch.disconnect();
  }, []);
  return (
    <textarea
      onKeyDown={enterEnds ? (e) => {
        if (e.key !== 'Enter' || e.shiftKey || e.isComposing) return;
        e.preventDefault();
        e.currentTarget.blur();
      } : undefined}
      {...props}
      ref={ref}
    />
  );
}

function fit(el: HTMLTextAreaElement | null) {
  if (!el) return;
  // measured small first, so it can shrink; what it lies in must not scroll away meanwhile
  const box = el.closest<HTMLElement>('[data-scroll]');
  const top = box?.scrollTop ?? 0;
  el.style.height = '';
  if (el.scrollHeight > el.clientHeight) el.style.height = `${el.scrollHeight + el.offsetHeight - el.clientHeight}px`;
  if (box && box.scrollTop !== top) box.scrollTop = top;
}

/** The day of a record on its note (it always has one): like every field it is written back by itself. */
export function DayField(props: { label: string; value: DayKey; max?: DayKey; save: (day: DayKey) => void }) {
  const field = useField(props.value, (day) => {
    if (!isDay(day) || (props.max && day > props.max)) return false;
    props.save(day);
  });
  return (
    <label class="note-row note-date">
      <span class="note-label">{props.label}</span>
      <input type="date" max={props.max} {...field.on} />
    </label>
  );
}

/** (while a year is being typed, the field says one of long ago) */
const isDay = (day: string) => day >= '1900-01-01';

/**
 * A day to pick for something that happens at once (written into that day, begun, closed): with
 * the button that appears beside it, or when its note is closed. Safari puts today into an empty
 * date field as soon as it is opened: that one only counts with the button.
 */
export function DatePick(props: {
  label: string;
  /** the name for screen readers, if the label alone does not say it */
  name?: string;
  value?: DayKey | null;
  min?: DayKey;
  max?: DayKey;
  class?: string;
  onPick: (day: DayKey) => void;
}) {
  const [day, setDay] = useState(props.value ?? '');
  const [given, setGiven] = useState('');
  const open = !!day && day !== props.value && day !== given;
  const fits = isDay(day) && (!props.min || day >= props.min) && (!props.max || day <= props.max);
  const field = useRef<HTMLSpanElement>(null);
  const now = useRef({ take: () => {} }).current;
  now.take = () => { if (open && fits && (props.value || day !== dayKey(new Date()))) props.onPick(day); };
  // another day chosen elsewhere on the note: the one picked here is dropped
  useLayoutEffect(() => setDay(props.value ?? ''), [props.value]);
  useEffect(() => {
    const note = field.current?.closest('.postit');
    // (only when the whole note goes, not when this field alone is folded up)
    return () => queueMicrotask(() => { if (note && !note.isConnected) now.take(); });
  }, []);
  return (
    <span ref={field} class={`date-pick ${props.class ?? ''}`}>
      <label>
        <span>{props.label}</span>
        <input
          type="date"
          min={props.min}
          max={props.max}
          value={day}
          aria-label={props.name}
          onInput={(e) => setDay(e.currentTarget.value)}
        />
      </label>
      {open && (
        <button
          type="button"
          class="chip"
          disabled={!fits}
          onClick={() => {
            now.take = () => {};
            setGiven(day);
            props.onPick(day);
          }}
        >ok</button>
      )}
    </span>
  );
}

/**
 * Draws what a tap changes at once, still within the tap: a field that opens with it can take
 * the focus (the iPad shows its keyboard only for a focus given during a tap).
 */
export function atOnce(change: () => void) {
  const before = options.debounceRendering;
  options.debounceRendering = (render) => render();
  try {
    change();
  } finally {
    options.debounceRendering = before;
  }
}

/** Takes the focus when it appears (see atOnce for the keyboard of the iPad). */
export function useFocusFirst<T extends HTMLElement>(wanted = true) {
  const ref = useRef<T>(null);
  useLayoutEffect(() => { if (wanted) ref.current?.focus(); }, []);
  return ref;
}
