import { useCallback, useEffect, useId, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type ReactNode, type Ref } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import clsx from 'clsx';

export interface TriggerProps {
  ref: Ref<HTMLButtonElement>;
  onClick: () => void;
  'aria-expanded': boolean;
  'aria-haspopup': 'menu' | 'dialog';
  'aria-controls': string;
}

interface PopoverProps {
  /** Accessible name of the open panel. */
  label: string;
  /** `menu` gets arrow-key navigation between its items; `dialog` holds free-form controls. */
  kind: 'menu' | 'dialog';
  trigger: (props: TriggerProps, open: boolean) => ReactNode;
  children: (close: () => void) => ReactNode;
  side?: 'bottom' | 'top';
  align?: 'start' | 'end';
  className?: string;
  /** Controlled open state, for keyboard shortcuts that open the popover from elsewhere. */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}

const ITEMS = '[role^="menuitem"]:not([aria-disabled="true"])';
const FOCUSABLE = 'button:not(:disabled), [href], input, select, [tabindex]:not([tabindex="-1"])';

/**
 * A small anchored popover. It closes on an outside press, on `Esc` (returning focus to
 * its trigger), and when focus leaves it. Menus move between items with the arrow keys.
 */
export function Popover({ label, kind, trigger, children, side = 'bottom', align = 'start', className, open: openProp, onOpenChange }: PopoverProps) {
  const [openState, setOpenState] = useState(false);
  const open = openProp ?? openState;
  const setOpen = useCallback(
    (v: boolean) => {
      setOpenState(v);
      onOpenChange?.(v);
    },
    [onOpenChange],
  );
  const id = useId();
  const root = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);

  const close = useCallback(
    (refocus = true) => {
      setOpen(false);
      // Back to the trigger, found by the panel it controls.
      if (refocus) document.querySelector<HTMLElement>(`[aria-controls="${CSS.escape(id)}"]`)?.focus();
    },
    [setOpen, id],
  );

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) close(false);
    };
    window.addEventListener('pointerdown', onDown);
    // Move focus in once the panel has mounted.
    const t = window.setTimeout(() => {
      const first = panel.current?.querySelector<HTMLElement>(kind === 'menu' ? ITEMS : FOCUSABLE);
      (first ?? panel.current)?.focus();
    }, 0);
    return () => {
      window.removeEventListener('pointerdown', onDown);
      window.clearTimeout(t);
    };
  }, [open, kind, close]);

  const onKeyDown = (e: ReactKeyboardEvent) => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      e.nativeEvent.stopImmediatePropagation();
      close();
      return;
    }
    if (kind !== 'menu') return;
    const items = [...(panel.current?.querySelectorAll<HTMLElement>(ITEMS) ?? [])];
    if (!items.length) return;
    const i = items.indexOf(document.activeElement as HTMLElement);
    let next = -1;
    if (e.key === 'ArrowDown') next = (i + 1) % items.length;
    else if (e.key === 'ArrowUp') next = (i - 1 + items.length) % items.length;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = items.length - 1;
    else if (e.key === 'Tab') {
      close(false);
      return;
    }
    if (next >= 0) {
      e.preventDefault();
      items[next].focus();
    }
  };

  return (
    <div ref={root} className="relative" onKeyDown={open ? onKeyDown : undefined}>
      {trigger(
        {
          ref: button,
          onClick: () => (open ? close(false) : setOpen(true)),
          'aria-expanded': open,
          'aria-haspopup': kind,
          'aria-controls': id,
        },
        open,
      )}
      <AnimatePresence>
        {open && (
          <motion.div
            ref={panel}
            id={id}
            role={kind}
            aria-label={label}
            tabIndex={-1}
            initial={{ opacity: 0, y: side === 'bottom' ? -4 : 4, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: side === 'bottom' ? -4 : 4, scale: 0.98 }}
            transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
            className={clsx(
              'glass-strong absolute z-50 rounded-2xl p-1.5 outline-none',
              side === 'bottom' ? 'top-[calc(100%+8px)]' : 'bottom-[calc(100%+8px)]',
              align === 'start' ? 'left-0 origin-top-left' : 'right-0 origin-top-right',
              className,
            )}
          >
            {children(() => close())}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

interface MenuItemProps {
  icon?: ReactNode;
  label: ReactNode;
  /** Secondary line: what happens, or why it can't. */
  hint?: ReactNode;
  /** Keyboard shortcut shown on the right. */
  kbd?: string;
  onSelect: () => void;
  disabled?: boolean;
  /** Makes this a menuitemcheckbox. */
  checked?: boolean;
  tone?: 'default' | 'danger';
}

export function MenuItem({ icon, label, hint, kbd, onSelect, disabled, checked, tone = 'default' }: MenuItemProps) {
  return (
    <button
      type="button"
      role={checked === undefined ? 'menuitem' : 'menuitemcheckbox'}
      aria-checked={checked}
      aria-disabled={disabled || undefined}
      tabIndex={-1}
      onClick={() => !disabled && onSelect()}
      className={clsx(
        'flex w-full items-start gap-2.5 rounded-xl px-2.5 py-2 text-left outline-none transition-colors',
        disabled ? 'cursor-not-allowed opacity-55' : 'hud-hover focus-visible:bg-[var(--hud-raised-hover)]',
      )}
    >
      {icon && (
        <span className={clsx('mt-px grid h-6 w-6 shrink-0 place-items-center rounded-lg', tone === 'danger' ? 'bg-crimson/10 text-[var(--tone-text-crimson)]' : 'hud-sunken text-muted')}>
          {icon}
        </span>
      )}
      <span className="min-w-0 flex-1">
        <span className="block text-[12.5px] leading-tight font-semibold text-ink">{label}</span>
        {hint && <span className="mt-0.5 block text-[11.5px] leading-snug text-muted">{hint}</span>}
      </span>
      {checked !== undefined && (
        <span
          aria-hidden
          className={clsx('mt-0.5 h-4 w-7 shrink-0 rounded-full p-0.5 transition-colors', checked ? 'bg-cobalt' : 'bg-[var(--hud-track)]')}
        >
          <span className={clsx('block h-3 w-3 rounded-full bg-white shadow transition-transform', checked && 'translate-x-3')} />
        </span>
      )}
      {kbd && <kbd className="num mt-0.5 shrink-0 rounded-md px-1.5 py-px text-[11px] text-subtle hud-sunken">{kbd}</kbd>}
    </button>
  );
}

export function MenuSeparator() {
  return <div role="separator" className="mx-2 my-1 h-px bg-[var(--color-hairline)]" />;
}
