import { useEffect, useState, type FormEvent } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Clock, ExternalLink, RotateCcw, Users, X } from 'lucide-react';

import { timeAgo } from '@/collab/files';
import { PERSONA_ORDER, PERSONAS, waitingOn, type CollabTask, type PersonaRole } from '@/collab/model';
import { act, resetWorkspace, signOut, useCollab } from '@/collab/store';
import { DocList, LinkDot, PersonaAvatar, StatusPill } from './parts';

const PARTNERS = PERSONA_ORDER.filter((r) => r !== 'exporter');

/** Open questions from partners: what the exporter owes a reply to. */
function useOpenQueries() {
  return useCollab((s) => s.tasks.reduce((n, t) => n + t.queries.filter((q) => !q.answer).length, 0));
}

/** The sidebar entry that opens the exporter's view of every partner's work. */
export function PartnerTasksButton({ expanded }: { expanded: boolean }) {
  const setDrawer = useCollab((s) => s.setDrawer);
  const open = useCollab((s) => s.drawerOpen);
  const link = useCollab((s) => s.link);
  const queries = useOpenQueries();
  return (
    <button
      onClick={() => setDrawer(!open)}
      aria-expanded={open}
      aria-label={`Partner tasks${queries ? `, ${queries} open question${queries > 1 ? 's' : ''}` : ''}`}
      title="Partner tasks"
      className="relative flex h-10 w-full items-center gap-2.5 rounded-xl px-[13px] text-left text-[13px] font-medium text-ink transition-colors hover:bg-slate-900/[0.04]"
    >
      <Users size={18} className="shrink-0 text-muted" />
      {expanded && <span className="flex-1 whitespace-nowrap">Partner tasks</span>}
      {queries > 0 ? (
        <span
          className={`num grid h-[18px] min-w-[18px] place-items-center rounded-full bg-amber px-1 text-[10.5px] font-bold text-gold-ink ${expanded ? '' : 'absolute top-0.5 left-6'}`}
        >
          {queries}
        </span>
      ) : (
        expanded && <span className={`h-2 w-2 rounded-full ${link === 'live' ? 'bg-emerald' : 'bg-amber'}`} aria-hidden />
      )}
    </button>
  );
}

/** The exporter's drawer: every task handed out, live, with questions to answer. */
export function PartnerTasksDrawer() {
  const open = useCollab((s) => s.drawerOpen);
  const setDrawer = useCollab((s) => s.setDrawer);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setDrawer(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, setDrawer]);

  return (
    <AnimatePresence>
      {open && (
        <motion.aside
          key="partner-tasks"
          role="dialog"
          aria-label="Partner tasks"
          initial={{ opacity: 0, x: -12 }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: -12 }}
          transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
          className="fixed top-3 bottom-[calc(12px+var(--navb))] left-[calc(var(--rail)+12px)] z-[55] flex w-[400px] max-w-[calc(100vw-var(--rail)-24px)] flex-col overflow-hidden rounded-2xl border border-hairline bg-paper shadow-[0_24px_60px_-24px_rgb(15_23_42/0.45)]"
        >
          <DrawerBody onClose={() => setDrawer(false)} />
        </motion.aside>
      )}
    </AnimatePresence>
  );
}

function DrawerBody({ onClose }: { onClose: () => void }) {
  const tasks = useCollab((s) => s.tasks);
  const link = useCollab((s) => s.link);
  const order: Record<string, number> = { assigned: 1, accepted: 2, in_progress: 2, declined: 0, done: 3 };
  const sorted = [...tasks].sort((a, b) => order[a.status] - order[b.status]);

  return (
    <>
      <div className="flex items-center gap-2 border-b border-hairline px-4 py-3">
        <div className="min-w-0 flex-1">
          <h2 className="text-[15px] font-semibold text-ink">Partner tasks</h2>
          <p className="text-[12px] text-muted">Live from each partner’s own login</p>
        </div>
        <LinkDot link={link} />
        <button onClick={onClose} aria-label="Close partner tasks" className="grid h-8 w-8 place-items-center rounded-lg text-muted hover:bg-slate-900/[0.05]">
          <X size={16} />
        </button>
      </div>

      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-3">
        <div className="rounded-xl bg-slate-900/[0.035] px-3 py-2.5">
          <div className="text-[12px] font-medium text-muted">Open a partner’s login in a new tab</div>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {PARTNERS.map((r) => (
              <a
                key={r}
                href={`/?as=${r}`}
                target="_blank"
                rel="noopener"
                className="inline-flex h-7 items-center gap-1.5 rounded-lg bg-paper px-2 text-[12px] font-medium text-ink shadow-[inset_0_0_0_1px_var(--color-hairline)] hover:bg-[var(--hud-raised-hover)]"
              >
                <PersonaAvatar role={r} size={18} />
                {PERSONAS[r].label}
                <ExternalLink size={11} className="text-subtle" />
              </a>
            ))}
          </div>
        </div>

        {link === 'offline' && (
          <p role="alert" className="text-[12.5px] text-[var(--tone-text-crimson)]">
            Can’t reach the workspace server. Partner tasks need the app running with `npm run dev` or `npm run preview`.
          </p>
        )}

        {sorted.map((t) => (
          <ExporterTask key={t.id} task={t} all={tasks} />
        ))}

        <AssignForm />
      </div>

      <div className="flex items-center justify-between gap-2 border-t border-hairline px-4 py-2.5">
        <button onClick={signOut} className="text-[12px] font-medium text-muted hover:text-ink">
          Switch company
        </button>
        <button onClick={() => void resetWorkspace()} className="inline-flex items-center gap-1 text-[12px] font-medium text-muted hover:text-ink">
          <RotateCcw size={12} /> Reset demo tasks
        </button>
      </div>
    </>
  );
}

function ExporterTask({ task, all }: { task: CollabTask; all: CollabTask[] }) {
  const p = PERSONAS[task.role];
  const blocker = waitingOn(all, task);
  return (
    <article className="rounded-xl border border-hairline p-3" aria-label={`${p.org}: ${task.title}`}>
      <div className="flex items-start gap-2.5">
        <PersonaAvatar role={task.role} size={28} />
        <div className="min-w-0 flex-1">
          <div className="truncate text-[11.5px] text-muted">{p.org}</div>
          <h3 className="text-[13.5px] leading-snug font-semibold text-ink">{task.title}</h3>
        </div>
        <StatusPill status={task.status} />
      </div>
      <div className="mt-1.5 flex flex-wrap gap-x-3 text-[11.5px] text-subtle">
        <span>Updated {timeAgo(task.updatedAt)}</span>
        {blocker && task.status !== 'done' && task.status !== 'declined' && (
          <span className="inline-flex items-center gap-1 text-[var(--tone-text-amber)]">
            <Clock size={11} /> Waiting on {PERSONAS[blocker.role].label.toLowerCase()}
          </span>
        )}
      </div>
      {task.declineReason && <p className="mt-1.5 text-[12px] text-[var(--tone-text-crimson)]">Declined: {task.declineReason}</p>}
      <DocList docs={task.docs} />
      {task.queries.map((q) => (
        <QueryRow key={q.id} taskId={task.id} queryId={q.id} by={task.role} text={q.text} answer={q.answer} />
      ))}
    </article>
  );
}

function QueryRow({ taskId, queryId, by, text, answer }: { taskId: string; queryId: string; by: PersonaRole; text: string; answer?: string }) {
  const [reply, setReply] = useState('');
  const [error, setError] = useState<string | null>(null);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const err = await act(taskId, { kind: 'answer', queryId, text: reply });
    setError(err);
    if (!err) setReply('');
  };
  return (
    <div className="mt-2.5 rounded-lg bg-amber-soft/60 px-2.5 py-2 text-[12.5px]">
      <div className="text-ink">
        <span className="font-semibold">{PERSONAS[by].label}:</span> {text}
      </div>
      {answer ? (
        <div className="mt-0.5 text-muted">You: {answer}</div>
      ) : (
        <form onSubmit={submit} className="mt-1.5 flex gap-1.5">
          <input
            value={reply}
            onChange={(e) => setReply(e.target.value)}
            maxLength={500}
            placeholder="Reply"
            aria-label="Reply to the question"
            className="h-8 min-w-0 flex-1 rounded-lg bg-paper px-2.5 text-[12.5px] shadow-[inset_0_0_0_1px_var(--color-hairline)] outline-none focus:shadow-[inset_0_0_0_1.5px_var(--color-cobalt)]"
          />
          <button type="submit" disabled={!reply.trim()} className="h-8 rounded-lg bg-gold px-3 text-[12px] font-semibold text-gold-ink disabled:opacity-50">
            Send
          </button>
        </form>
      )}
      {error && <div className="mt-1 text-[var(--tone-text-crimson)]">{error}</div>}
    </div>
  );
}

function AssignForm() {
  const [role, setRole] = useState<PersonaRole>('transporter');
  const [title, setTitle] = useState('');
  const [error, setError] = useState<string | null>(null);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const err = await act(null, { kind: 'assign', role, title });
    setError(err);
    if (!err) setTitle('');
  };
  return (
    <form onSubmit={submit} className="rounded-xl border border-dashed border-hairline p-3">
      <div className="text-[12.5px] font-semibold text-ink">Hand out a new task</div>
      <div className="mt-2 flex gap-1.5">
        <select
          value={role}
          onChange={(e) => setRole(e.target.value as PersonaRole)}
          aria-label="Partner"
          className="h-8 rounded-lg bg-paper px-2 text-[12.5px] shadow-[inset_0_0_0_1px_var(--color-hairline)]"
        >
          {PARTNERS.map((r) => (
            <option key={r} value={r}>
              {PERSONAS[r].label}
            </option>
          ))}
        </select>
        <input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          maxLength={120}
          placeholder="What needs doing?"
          aria-label="Task title"
          className="h-8 min-w-0 flex-1 rounded-lg bg-paper px-2.5 text-[12.5px] shadow-[inset_0_0_0_1px_var(--color-hairline)] outline-none focus:shadow-[inset_0_0_0_1.5px_var(--color-cobalt)]"
        />
      </div>
      <button type="submit" disabled={!title.trim()} className="mt-2 h-8 rounded-lg bg-gold px-3 text-[12px] font-semibold text-gold-ink disabled:opacity-50">
        Assign
      </button>
      {error && <p className="mt-1.5 text-[12px] text-[var(--tone-text-crimson)]">{error}</p>}
    </form>
  );
}
