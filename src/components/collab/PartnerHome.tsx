import { useRef, useState, type FormEvent } from 'react';
import { Check, CircleHelp, Clock, LogOut, Play, Upload, X } from 'lucide-react';

import { fingerprint, timeAgo } from '@/collab/files';
import { PERSONAS, waitingOn, type CollabAction, type CollabTask, type PersonaRole } from '@/collab/model';
import { act, signOut, useCollab } from '@/collab/store';
import { DocList, LinkDot, PersonaAvatar, StatusPill } from './parts';

/** A partner company's home: the tasks handed to it, and the four things it can do with each. */
export default function PartnerHome({ role }: { role: PersonaRole }) {
  const p = PERSONAS[role];
  const tasks = useCollab((s) => s.tasks);
  const events = useCollab((s) => s.events);
  const link = useCollab((s) => s.link);
  const open = tasks.filter((t) => t.status !== 'done' && t.status !== 'declined');
  const closed = tasks.filter((t) => t.status === 'done' || t.status === 'declined');

  return (
    <div className="h-full w-full overflow-y-auto bg-[radial-gradient(120%_95%_at_50%_8%,var(--color-porcelain)_0%,var(--color-studio-2)_60%,var(--color-studio)_100%)]">
      <header className="sticky top-0 z-10 border-b border-hairline bg-[var(--hud-glass-strong)] backdrop-blur">
        <div className="mx-auto flex max-w-[1080px] items-center gap-3 px-4 py-3 sm:px-6">
          <PersonaAvatar role={role} size={36} />
          <div className="min-w-0 flex-1 leading-tight">
            <div className="truncate text-[14.5px] font-semibold text-ink">{p.org}</div>
            <div className="truncate text-[12px] text-muted">
              {p.person} · {p.label}
            </div>
          </div>
          <LinkDot link={link} />
          <button
            onClick={signOut}
            className="inline-flex h-9 items-center gap-1.5 rounded-xl px-3 text-[12.5px] font-semibold text-ink shadow-[inset_0_0_0_1px_var(--color-hairline)] hover:bg-slate-900/[0.04]"
          >
            <LogOut size={14} /> <span className="max-sm:hidden">Switch company</span>
          </button>
        </div>
      </header>

      <main className="mx-auto grid max-w-[1080px] gap-6 px-4 py-6 sm:px-6 lg:grid-cols-[1fr_300px]">
        <section aria-labelledby="my-tasks">
          <h1 id="my-tasks" className="text-[22px] font-semibold tracking-tight text-ink">
            My tasks
          </h1>
          <p className="mt-1 text-[13.5px] text-muted">Work the exporter has handed to {p.org}. Everything you do here shows up on their screen straight away.</p>

          <div className="mt-4 space-y-3">
            {open.length === 0 && (
              <p className="rounded-2xl border border-dashed border-hairline bg-paper/60 px-4 py-6 text-center text-[13.5px] text-muted">
                {link === 'offline' ? 'Can’t reach the workspace server. Start the app with `npm run dev`.' : 'Nothing waiting on you right now.'}
              </p>
            )}
            {open.map((t) => (
              <TaskCard key={t.id} task={t} all={tasks} />
            ))}
          </div>

          {closed.length > 0 && (
            <>
              <h2 className="mt-8 text-[14px] font-semibold text-ink">Finished</h2>
              <div className="mt-3 space-y-3">
                {closed.map((t) => (
                  <TaskCard key={t.id} task={t} all={tasks} />
                ))}
              </div>
            </>
          )}
        </section>

        <aside aria-labelledby="activity" className="lg:pt-1">
          <h2 id="activity" className="text-[14px] font-semibold text-ink">
            Activity
          </h2>
          <ol className="mt-3 space-y-2.5">
            {events.length === 0 && <li className="text-[12.5px] text-subtle">No activity yet.</li>}
            {[...events]
              .reverse()
              .slice(0, 12)
              .map((e) => (
                <li key={e.seq} className="flex gap-2.5 text-[12.5px]">
                  <PersonaAvatar role={e.actor} size={22} />
                  <span className="min-w-0">
                    <span className="block text-ink">{e.text}</span>
                    <span className="text-subtle">{timeAgo(e.at)}</span>
                  </span>
                </li>
              ))}
          </ol>
        </aside>
      </main>
    </div>
  );
}

function TaskCard({ task, all }: { task: CollabTask; all: CollabTask[] }) {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [mode, setMode] = useState<'none' | 'decline' | 'ask'>('none');
  const [text, setText] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);
  const blocker = waitingOn(all, task);
  const active = task.status === 'accepted' || task.status === 'in_progress';

  const run = async (action: CollabAction) => {
    setBusy(true);
    setError(null);
    const err = await act(task.id, action);
    setBusy(false);
    setError(err);
    if (!err) {
      setMode('none');
      setText('');
    }
  };

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true);
    const fp = await fingerprint(file);
    setBusy(false);
    if (fileRef.current) fileRef.current.value = '';
    if ('error' in fp) return setError(fp.error);
    await run({ kind: 'document', ...fp });
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (mode === 'decline') void run({ kind: 'decline', reason: text });
    if (mode === 'ask') void run({ kind: 'query', text });
  };

  return (
    <article className="rounded-2xl border border-hairline bg-paper p-4 shadow-[0_1px_2px_rgb(15_23_42/0.04)]" aria-label={task.title}>
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <div className="text-[11.5px] font-medium text-subtle">{task.shipment}</div>
          <h3 className="mt-0.5 text-[15px] leading-snug font-semibold text-ink">{task.title}</h3>
          {task.detail && <p className="mt-1 text-[13px] text-muted">{task.detail}</p>}
        </div>
        <StatusPill status={task.status} />
      </div>

      <div className="mt-2.5 flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-muted">
        {task.needsDoc && (
          <span>
            Needs: <span className="font-medium text-ink">{task.needsDoc}</span>
          </span>
        )}
        {blocker && task.status !== 'done' && (
          <span className="inline-flex items-center gap-1 text-[var(--tone-text-amber)]">
            <Clock size={12} /> Waiting on {PERSONAS[blocker.role].org}
          </span>
        )}
        {task.declineReason && <span>Reason: {task.declineReason}</span>}
      </div>

      <DocList docs={task.docs} />

      {task.queries.length > 0 && (
        <ul className="mt-3 space-y-2">
          {task.queries.map((q) => (
            <li key={q.id} className="rounded-lg bg-amber-soft/60 px-3 py-2 text-[12.5px]">
              <div className="text-ink">
                <span className="font-semibold">You asked:</span> {q.text}
              </div>
              <div className="mt-0.5 text-muted">{q.answer ? <>Exporter: {q.answer}</> : 'Waiting for the exporter’s answer'}</div>
            </li>
          ))}
        </ul>
      )}

      {task.status !== 'done' && task.status !== 'declined' && (
        <div className="mt-3.5 flex flex-wrap gap-2">
          {task.status === 'assigned' && (
            <>
              <Btn primary disabled={busy} onClick={() => void run({ kind: 'accept' })} icon={<Check size={14} />}>
                Accept
              </Btn>
              <Btn disabled={busy} onClick={() => setMode(mode === 'decline' ? 'none' : 'decline')} icon={<X size={14} />}>
                Decline
              </Btn>
            </>
          )}
          {task.status === 'accepted' && (
            <Btn disabled={busy} onClick={() => void run({ kind: 'start' })} icon={<Play size={14} />}>
              Start work
            </Btn>
          )}
          {active && (
            <>
              <Btn primary disabled={busy} onClick={() => void run({ kind: 'done' })} icon={<Check size={14} />}>
                Mark done
              </Btn>
              <Btn disabled={busy} onClick={() => fileRef.current?.click()} icon={<Upload size={14} />}>
                Upload document
              </Btn>
              <input ref={fileRef} type="file" className="sr-only" tabIndex={-1} aria-label="Choose a document to upload" onChange={(e) => void onFile(e.target.files?.[0])} />
              <Btn disabled={busy} onClick={() => setMode(mode === 'ask' ? 'none' : 'ask')} icon={<CircleHelp size={14} />}>
                Ask a question
              </Btn>
            </>
          )}
        </div>
      )}

      {mode !== 'none' && (
        <form onSubmit={submit} className="mt-3 flex gap-2">
          <input
            autoFocus
            value={text}
            onChange={(e) => setText(e.target.value)}
            maxLength={mode === 'ask' ? 500 : 300}
            placeholder={mode === 'decline' ? 'Why are you declining?' : 'Your question for the exporter'}
            aria-label={mode === 'decline' ? 'Reason for declining' : 'Question for the exporter'}
            className="h-9 min-w-0 flex-1 rounded-xl bg-paper px-3 text-[13px] text-ink shadow-[inset_0_0_0_1px_var(--color-hairline)] outline-none focus:shadow-[inset_0_0_0_1.5px_var(--color-cobalt)]"
          />
          <Btn primary disabled={busy || !text.trim()} type="submit">
            {mode === 'decline' ? 'Decline task' : 'Send'}
          </Btn>
        </form>
      )}

      {error && (
        <p role="alert" className="mt-2.5 text-[12.5px] font-medium text-[var(--tone-text-crimson)]">
          {error}
        </p>
      )}
    </article>
  );
}

function Btn({
  children,
  onClick,
  primary,
  disabled,
  icon,
  type = 'button',
}: {
  children: React.ReactNode;
  onClick?: () => void;
  primary?: boolean;
  disabled?: boolean;
  icon?: React.ReactNode;
  type?: 'button' | 'submit';
}) {
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      className={`inline-flex h-9 items-center gap-1.5 rounded-xl px-3.5 text-[12.5px] font-semibold transition-[filter,background-color] disabled:opacity-50 ${
        primary ? 'bg-gold text-gold-ink hover:brightness-110' : 'text-ink shadow-[inset_0_0_0_1px_var(--color-hairline)] hover:bg-slate-900/[0.04]'
      }`}
    >
      {icon}
      {children}
    </button>
  );
}
