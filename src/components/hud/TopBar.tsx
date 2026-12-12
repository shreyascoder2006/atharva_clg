import { motion } from 'motion/react';

import { FLEET } from '@/data/fleet';
import { ROLE_ORDER, ROLES } from '@/data/shipment';
import { batonAt } from '@/lib/schedule';
import { useSelectedSchedule, useShipment } from '@/store/shipment';
import { Dot, RoleAvatar } from './ui';

/**
 * Shared header parts: the brand mark (the rail) and the role switcher the dashboards
 * show in their headers. The Control Tower has its own command bar (CommandBar.tsx).
 */
export function Logo() {
  return (
    <span className="relative grid h-8 w-8 shrink-0 place-items-center rounded-[10px] bg-gradient-to-br from-white to-[#e8eff9] shadow-[inset_0_0_0_1px_var(--hud-ring),0_2px_6px_rgb(15_23_42/0.06)]">
      <svg viewBox="0 0 32 32" width="22" height="22" aria-hidden>
        <circle cx="16" cy="16" r="10.5" fill="#dce8f5" stroke="#0f172a" strokeOpacity=".14" />
        <path d="M6.6 19c4.4-5.6 13.6-7.8 18.6-3.4" stroke="#2563eb" strokeWidth="2.2" fill="none" strokeLinecap="round" />
        <circle cx="6.6" cy="19" r="2.3" fill="#059669" />
        <circle cx="25.2" cy="15.6" r="2.3" fill="#2563eb" />
      </svg>
    </span>
  );
}

/* --- Role switcher (top-centre) --------------------------------------------------- */

/** `compact` shows the label for the active role only, for dashboard headers. */
export function RoleSwitcher({ compact = false }: { compact?: boolean }) {
  const role = useShipment((s) => s.role);
  const setRole = useShipment((s) => s.setRole);
  const selected = useShipment((s) => s.selected);
  const schedule = useSelectedSchedule();
  const nowH = useShipment((s) => s.nowH);
  const baton = batonAt(schedule, nowH, nowH);

  return (
    <div className="glass pointer-events-auto flex items-center gap-0.5 rounded-full p-1" role="tablist" aria-label="Stakeholder lens">
      {ROLE_ORDER.map((r, i) => {
        const active = r === role;
        const meta = ROLES[r];
        return (
          <button
            key={r}
            role="tab"
            aria-selected={active}
            onClick={() => setRole(r)}
            className="relative flex h-9 items-center gap-2 rounded-full px-3 text-[12px] font-semibold transition-colors"
            style={{ color: active ? 'var(--color-ink)' : 'var(--color-muted)' }}
            title={`${meta.label} · ${FLEET[selected].zones[r].label} (${i + 1})`}
          >
            {active && (
              <motion.span
                layoutId="role-pill"
                className="absolute inset-0 rounded-full bg-[var(--hud-raised-hover)] shadow-[0_1px_2px_rgb(15_23_42/0.08),0_6px_16px_-6px_rgb(15_23_42/0.18),inset_0_0_0_1px_var(--hud-ring)]"
                transition={{ type: 'spring', stiffness: 420, damping: 34 }}
              />
            )}
            <span className="relative flex items-center gap-2">
              <RoleAvatar role={r} size={20} />
              <span className={compact ? (active ? 'whitespace-nowrap max-sm:hidden' : 'hidden') : 'hidden whitespace-nowrap min-[1360px]:inline'}>{meta.label}</span>
              {baton.role === r && (
                <span className="flex items-center" title="Currently holds the shipment baton">
                  <Dot tone={meta.tone} pulse size={6} />
                </span>
              )}
            </span>
          </button>
        );
      })}
    </div>
  );
}
