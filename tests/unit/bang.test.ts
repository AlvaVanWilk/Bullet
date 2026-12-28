import { describe, expect, it } from 'vitest';
import { readBang } from '../../src/lib/bang';
import { Store } from '../../src/store/store';

describe('an "!" written with a task', () => {
  it('makes it important and is taken off the words', () => {
    expect(readBang('Zahnarzt anrufen !')).toEqual({ text: 'Zahnarzt anrufen', important: true });
    expect(readBang('Zahnarzt anrufen!!')).toEqual({ text: 'Zahnarzt anrufen', important: true });
    expect(readBang('! Steuer abschicken')).toEqual({ text: 'Steuer abschicken', important: true });
    expect(readBang('Steuer ! abschicken')).toEqual({ text: 'Steuer abschicken', important: true });
    expect(readBang('Ja!Nein klären')).toEqual({ text: 'Ja!Nein klären', important: false });
    expect(readBang('Brot')).toEqual({ text: 'Brot', important: false });
    expect(readBang('!!!').important).toBe(false);
  });
  it('does not take two spaces in a row for an "!"', () => {
    expect(readBang('Milch  kaufen')).toEqual({ text: 'Milch  kaufen', important: false });
    expect(readBang('Milch  kaufen !')).toEqual({ text: 'Milch kaufen', important: true });
  });
  it('works where tasks are written and renamed', () => {
    let t = 1000;
    const s = new Store(() => (t += 10));
    s.persist = false;
    const a = s.addTask('Kita-Formular abgeben!')!;
    expect(a).toMatchObject({ text: 'Kita-Formular abgeben', important: true });
    const b = s.addTask('Brot kaufen')!;
    s.updateTask(b.id, { text: 'Brot kaufen !' });
    expect(s.task(b.id)).toMatchObject({ text: 'Brot kaufen', important: true });
    // renamed without one: stays important
    s.updateTask(b.id, { text: 'Brot und Milch kaufen' });
    expect(s.task(b.id)!.important).toBe(true);
  });
});
