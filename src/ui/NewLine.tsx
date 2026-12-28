// A line to write something new on (a task, a category, a project): Enter adds it (so does
// leaving the page with something on it), Esc leaves the line and the text goes.

import { useFocusFirst, useLine } from './fields';

export function NewLine(props: {
  placeholder: string;
  /** which line this is: what was begun on it is found again (see useLine) */
  line: string;
  /** left without Enter, the text stays on the line instead of being added */
  stays?: boolean;
  onEnter: (text: string) => void;
  /** opened on purpose: the keyboard comes right away */
  autoFocus?: boolean;
  /** left with Esc or by tapping elsewhere while empty */
  onLeave?: () => void;
}) {
  const { text, set, submit, empty } = useLine(props.line, props.onEnter, props.stays);
  const input = useFocusFirst<HTMLInputElement>(!!props.autoFocus);
  return (
    <form class="new-line" onSubmit={(e) => { e.preventDefault(); submit(); }}>
      <span class="new-line-mark" aria-hidden="true">+</span>
      <input
        ref={input}
        value={text}
        onInput={(e) => set(e.currentTarget.value)}
        onKeyDown={(e) => {
          if (e.key !== 'Escape') return;
          e.preventDefault();
          set('');
          e.currentTarget.blur();
        }}
        onBlur={() => { if (empty()) props.onLeave?.(); }}
        placeholder={props.placeholder}
        aria-label={props.placeholder}
        enterKeyHint="enter"
        autoComplete="off"
        autoCorrect="on"
        spellcheck={true}
      />
    </form>
  );
}
