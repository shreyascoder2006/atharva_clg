import { ArrowRight } from 'lucide-react';

import { PERSONA_ORDER, PERSONAS } from '@/collab/model';
import { signIn } from '@/collab/store';
import { Logo } from '@/components/hud/TopBar';
import { PersonaAvatar } from './parts';

/** Pick a company to work as. Each browser tab remembers its own choice. */
export function LoginScreen() {
  return (
    <div className="h-full w-full overflow-y-auto bg-[radial-gradient(120%_95%_at_50%_8%,var(--color-porcelain)_0%,var(--color-studio-2)_60%,var(--color-studio)_100%)]">
      <main className="mx-auto flex min-h-full max-w-[880px] flex-col justify-center px-4 py-10 sm:px-6">
        <div className="flex items-center gap-3">
          <Logo />
          <div className="leading-tight">
            <div className="text-[15px] font-semibold tracking-tight text-ink">One Platform</div>
            <div className="text-[12px] text-muted">One shipment, every partner, one shared workspace</div>
          </div>
        </div>

        <h1 className="mt-8 text-[28px] leading-tight font-semibold tracking-tight text-ink sm:text-[32px]">Log in as</h1>
        <p className="mt-2 max-w-[60ch] text-[14.5px] text-muted">
          Every company on the shipment signs in to the same workspace and sees only its own part. Open a second tab as a partner to watch work pass between
          companies live.
        </p>

        <ul className="mt-6 grid gap-3 sm:grid-cols-2">
          {PERSONA_ORDER.map((role) => {
            const p = PERSONAS[role];
            const main = role === 'exporter';
            return (
              <li key={role} className={main ? 'sm:col-span-2' : undefined}>
                <button
                  onClick={() => signIn(role)}
                  className="group flex w-full items-center gap-3.5 rounded-2xl border border-hairline bg-paper px-4 py-3.5 text-left shadow-[0_1px_2px_rgb(15_23_42/0.04)] transition-[box-shadow,border-color] hover:border-[color-mix(in_oklab,var(--color-cobalt)_35%,transparent)] hover:shadow-[0_8px_24px_-14px_rgb(15_23_42/0.35)]"
                >
                  <PersonaAvatar role={role} size={main ? 44 : 38} />
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-baseline gap-x-2">
                      <span className="text-[14.5px] font-semibold text-ink">{p.label}</span>
                      <span className="text-[12.5px] text-muted">{p.org}</span>
                    </span>
                    <span className="mt-0.5 block text-[12.5px] text-subtle">
                      {p.person} · {p.does}
                    </span>
                  </span>
                  <ArrowRight size={17} className="shrink-0 text-subtle transition-transform group-hover:translate-x-0.5" />
                </button>
              </li>
            );
          })}
        </ul>

        <p className="mt-6 text-[12.5px] text-subtle">
          Demo login with fictional companies: no password needed. In production each person would sign in with a one-time code sent to their phone.
        </p>
      </main>
    </div>
  );
}
