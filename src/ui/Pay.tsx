// Paying an invoice from a task: payee, IBAN, amount and purpose on the
// post-it (read from the photo if wanted), and the GiroCode to scan with the
// banking app.

import type { JSX } from 'preact';
import { useRef, useState } from 'preact/hooks';
import { renderSVG } from 'uqr';
import type { Payment, Task } from '../lib/model';
import { cleanIban, formatAmount, formatIban, girocode, parseAmount, readInvoice, validIban } from '../lib/payment';
import { photoBlob } from '../photos';
import { store } from '../store/store';
import { atOnce, useField, useFocusFirst } from './fields';
import { ui, useEsc, useStore, useUi } from './state';

const EMPTY: Payment = { name: '', iban: '', amount: '', purpose: '' };

/** Writes what was changed into the transfer of a task (nothing left in it: none). */
function savePay(taskId: string, patch: Partial<Payment>) {
  const task = store.task(taskId);
  if (!task) return;
  const p = { ...EMPTY, ...task.pay, ...patch };
  const cents = parseAmount(p.amount);
  const clean: Payment = {
    name: p.name.trim(), iban: formatIban(p.iban), amount: cents == null ? p.amount.trim() : formatAmount(cents), purpose: p.purpose.trim(),
  };
  const next = Object.values(clean).some(Boolean) ? clean : undefined;
  if (JSON.stringify(next) !== JSON.stringify(task.pay)) store.updateTask(taskId, { pay: next });
}

export function PaySection(props: { task: Task }) {
  const task = props.task;
  const photos = task.photos ?? [];
  // (emptied field by field while one writes, it stays open)
  const [opened, setOpened] = useState(!!task.pay);
  const [reading, setReading] = useState<number | null>(null);
  const [said, setSaid] = useState<string | null>(null);
  const field = (key: keyof Payment) => useField(task.pay?.[key] ?? '', (v) => savePay(task.id, { [key]: v }));
  const name = field('name');
  const iban = field('iban');
  const amount = field('amount');
  const purpose = field('purpose');
  const p: Payment = { name: name.text, iban: iban.text, amount: amount.text, purpose: purpose.text };
  const latest = useRef(p);
  latest.current = p;

  if (!opened && !task.pay) {
    return <button type="button" class="pay-open" onClick={() => atOnce(() => setOpened(true))}>€ Überweisung</button>;
  }

  const ibanState = !p.iban.trim() ? '' : validIban(p.iban) ? 'ok' : 'bad';
  const code = girocode(p);

  const readPhotos = async () => {
    setReading(0);
    setSaid(null);
    try {
      const { readText } = await import('./ocr');
      let guess = {} as ReturnType<typeof readInvoice>;
      for (const id of photos) {
        const blob = await photoBlob(id);
        if (!blob) continue;
        guess = readInvoice(await readText(blob, setReading));
        if (guess.iban) break;
      }
      // only what is still empty is filled in
      const found: Partial<Payment> = {};
      for (const key of ['name', 'iban', 'amount', 'purpose'] as const) {
        if (guess[key] && !latest.current[key].trim()) found[key] = guess[key];
      }
      savePay(task.id, found);
      const got = [guess.iban && 'IBAN', guess.amount && 'Betrag', guess.name && 'Empfänger', guess.purpose && 'Rechnungsnummer'].filter(Boolean);
      setSaid(got.length
        ? `Gefunden: ${got.join(', ')}. Bitte kurz prüfen.`
        : 'Auf dem Foto war nichts Passendes zu lesen. Bitte von Hand eintragen.');
    } catch {
      setSaid('Die Texterkennung ließ sich gerade nicht laden.');
    } finally {
      setReading(null);
    }
  };

  return (
    <div class="pay">
      <div class="note-label">Überweisung</div>
      <label class="pay-field">
        <span>Empfänger</span>
        <PayInput {...name.on} focus={opened && !photos.length} />
      </label>
      <label class={`pay-field iban ${ibanState}`}>
        <span>IBAN</span>
        <PayInput {...iban.on} autoCapitalize="characters" spellcheck={false} />
        <i aria-hidden="true">{ibanState === 'ok' ? '✓' : ibanState === 'bad' ? '?' : ''}</i>
      </label>
      <label class="pay-field">
        <span>Betrag €</span>
        <PayInput {...amount.on} inputMode="decimal" />
      </label>
      <label class="pay-field">
        <span>Zweck</span>
        <PayInput {...purpose.on} />
      </label>
      {ibanState === 'bad' && <p class="note-hint warn">Die Prüfziffer der IBAN passt nicht. Bitte vergleichen.</p>}
      {p.amount.trim() && parseAmount(p.amount) == null && <p class="note-hint warn">Der Betrag ist so nicht lesbar. Bitte wie 49,00 schreiben.</p>}
      <div class="note-actions">
        {photos.length > 0 && (
          <button type="button" class="note-btn" disabled={reading != null} onClick={() => void readPhotos()}>
            {reading == null ? 'aus dem Foto lesen' : `lese … ${Math.round(reading * 100)} %`}
          </button>
        )}
        <button
          type="button"
          class="note-btn save"
          disabled={!code}
          onClick={() => { for (const f of [name, iban, amount, purpose]) f.flush(); ui.set({ qr: task.id }); }}
        >QR-Code zum Überweisen</button>
      </div>
      {said && <p class="note-hint">{said}</p>}
    </div>
  );
}

/** A field of it; the first one takes the focus when the transfer is opened. */
function PayInput({ focus, ...props }: JSX.IntrinsicElements['input'] & { focus?: boolean }) {
  const ref = useFocusFirst<HTMLInputElement>(!!focus);
  return <input autoComplete="off" {...props} ref={ref} />;
}

/** The GiroCode, large, with what it holds, to scan from the screen. */
export function QrSheet() {
  const state = useUi();
  useStore();
  const task = state.qr ? store.task(state.qr) : undefined;
  const pay = task?.pay;
  const code = pay ? girocode(pay) : null;
  const close = () => ui.set({ qr: null });
  useEsc(close, !!code);
  if (!task || !pay || !code) return null;
  const cents = parseAmount(pay.amount);

  return (
    // (on letting go, so the tap does not go on to the post-it underneath)
    <div class="overlay qr-overlay" onClick={(e) => { if (e.target === e.currentTarget) close(); }}>
      <div class="sheet-card qr-card paper" data-paper="grid" role="dialog" aria-label="Überweisen">
        <header class="card-head">
          <h2>Überweisen</h2>
          <button type="button" class="ghost-btn close-x" onClick={close} aria-label="Schließen">✕</button>
        </header>
        <div class="card-body">
          <div class="qr-code" dangerouslySetInnerHTML={{ __html: renderSVG(code, { ecc: 'M', border: 3 }) }} />
          <dl class="qr-data">
            <dt>an</dt><dd><Copy text={pay.name} /></dd>
            <dt>IBAN</dt><dd class="mono"><Copy text={formatIban(cleanIban(pay.iban))} copy={cleanIban(pay.iban)} /></dd>
            {cents != null && <><dt>Betrag</dt><dd><Copy text={`${formatAmount(cents)} €`} copy={formatAmount(cents)} /></dd></>}
            {pay.purpose && <><dt>Zweck</dt><dd><Copy text={pay.purpose} /></dd></>}
          </dl>
          <p class="set-note">
            Mit der Banking-App scannen (dort, wo sie QR-Codes für Überweisungen liest, oft „GiroCode“
            genannt). Die App zeigt alles noch einmal zum Prüfen, bevor du die Überweisung freigibst.
            Auf demselben Handy geht Scannen nicht: Dann die Angaben antippen, sie werden kopiert, und
            in der Banking-App einfügen.
          </p>
        </div>
      </div>
    </div>
  );
}

/** A value that is copied when tapped (for pasting into the banking app). */
function Copy(props: { text: string; copy?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      class={`copy-value ${done ? 'copied' : ''}`}
      onClick={() => {
        navigator.clipboard.writeText(props.copy ?? props.text).then(() => {
          setDone(true);
          setTimeout(() => setDone(false), 1500);
        }).catch(() => { /* still readable on screen */ });
      }}
    >
      {props.text}
      <small>{done ? ' kopiert ✓' : ''}</small>
    </button>
  );
}
