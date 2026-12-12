/**
 * Form controls that double as autopilot targets. Each registers itself under an id so
 * the engine can type into it, choose an option or press it, through the same setter
 * a person's keystroke or click would use.
 */
import type { ButtonHTMLAttributes, ReactNode } from 'react';
import clsx from 'clsx';

import { useAutopilotTarget } from '@/autopilot/registry';

export function TargetInput({
  target,
  label,
  value,
  onChange,
  placeholder,
  inputMode,
  hint,
  className,
  mono,
}: {
  target: string | null;
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  inputMode?: 'numeric' | 'text' | 'decimal';
  hint?: ReactNode;
  className?: string;
  mono?: boolean;
}) {
  const ref = useAutopilotTarget<HTMLInputElement>(target, { setValue: onChange, focus: () => undefined });
  return (
    <label className={clsx('block min-w-0', className)}>
      <span className="eyebrow mb-1 block text-[10px] text-subtle">{label}</span>
      <input
        ref={ref}
        value={value}
        inputMode={inputMode}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className={clsx(
          'h-10 w-full rounded-xl bg-paper px-3 text-[13px] text-ink shadow-[inset_0_0_0_1px_var(--hud-ring)] outline-none placeholder:text-subtle focus:shadow-[inset_0_0_0_1.5px_var(--color-cobalt)]',
          mono && 'num',
        )}
      />
      {hint && <span className="mt-1 block text-[10.5px] text-subtle">{hint}</span>}
    </label>
  );
}

export function TargetSelect<V extends string>({
  target,
  label,
  value,
  options,
  onChange,
  className,
}: {
  target: string | null;
  label: string;
  value: V;
  options: { value: V; label: string }[];
  onChange: (v: V) => void;
  className?: string;
}) {
  const ref = useAutopilotTarget<HTMLSelectElement>(target, {
    select: (v) => {
      if (options.some((o) => o.value === v)) onChange(v as V);
    },
  });
  return (
    <label className={clsx('block min-w-0', className)}>
      <span className="eyebrow mb-1 block text-[10px] text-subtle">{label}</span>
      <select
        ref={ref}
        value={value}
        onChange={(e) => onChange(e.target.value as V)}
        className="h-10 w-full rounded-xl bg-paper px-2.5 text-[13px] text-ink shadow-[inset_0_0_0_1px_var(--hud-ring)] outline-none focus:shadow-[inset_0_0_0_1.5px_var(--color-cobalt)]"
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
}

export function TargetButton({
  target,
  onPress,
  className,
  children,
  ...rest
}: { target: string | null; onPress: () => void } & Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'onClick'>) {
  // The engine calls the same function a click would, and only while the button is enabled.
  const ref = useAutopilotTarget<HTMLButtonElement>(target, { click: () => !rest.disabled && onPress() });
  return (
    <button ref={ref} onClick={onPress} className={className} {...rest}>
      {children}
    </button>
  );
}

export const primaryBtn =
  'inline-flex h-10 items-center justify-center gap-1.5 rounded-xl bg-gold px-4 text-[12.5px] font-semibold text-gold-ink shadow-[0_8px_20px_-10px_rgb(232_181_74/0.55)] transition-all hover:brightness-110 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-45 disabled:hover:brightness-100';
export const ghostBtn =
  'inline-flex h-10 items-center justify-center gap-1.5 rounded-xl px-3.5 text-[12.5px] font-semibold text-muted shadow-[inset_0_0_0_1px_var(--hud-ring)] transition-colors hover:bg-slate-900/5 hover:text-ink disabled:cursor-not-allowed disabled:opacity-45';
