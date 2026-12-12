/**
 * The ghost cursor: a large pointer the autopilot moves on a curved path, with an action
 * pill and a click ripple. Purely visual: rendered in a portal, fixed, pointer-events none.
 */
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';

import { useAutopilot } from '@/autopilot/store';
import { bezierPath } from './cursorPath';

const SIZE = 52;

export function GhostCursor() {
  const cursor = useAutopilot((s) => s.cursor);
  const reduced = useReducedMotion();
  const prev = useRef({ x: cursor.x, y: cursor.y });
  const [path, setPath] = useState<{ xs: number[]; ys: number[] }>({ xs: [cursor.x], ys: [cursor.y] });

  useEffect(() => {
    const from = prev.current;
    prev.current = { x: cursor.x, y: cursor.y };
    setPath(reduced ? { xs: [cursor.x], ys: [cursor.y] } : bezierPath(from, { x: cursor.x, y: cursor.y }));
  }, [cursor.x, cursor.y, reduced]);

  return createPortal(
    <AnimatePresence>
      {cursor.visible && (
        <motion.div
          key="ghost"
          aria-hidden
          className="pointer-events-none fixed top-0 left-0 z-[90]"
          initial={{ opacity: 0, x: path.xs[0], y: path.ys[0] }}
          animate={{ opacity: 1, x: path.xs, y: path.ys }}
          exit={{ opacity: 0 }}
          transition={{
            x: { duration: reduced ? 0 : cursor.moveMs / 1000, ease: [0.45, 0, 0.2, 1] },
            y: { duration: reduced ? 0 : cursor.moveMs / 1000, ease: [0.45, 0, 0.2, 1] },
            opacity: { duration: 0.2 },
          }}
        >
          <Ripple n={cursor.clicks} reduced={!!reduced} />
          <svg width={SIZE} height={SIZE} viewBox="0 0 32 32" className="-translate-x-[6px] -translate-y-[4px] drop-shadow-[0_6px_14px_rgb(15_23_42/0.35)]">
            <path d="M6 3.5 L26 15.2 L16.6 17.4 L12.4 27 Z" fill="#E8B54A" stroke="#1A1406" strokeWidth="1.6" strokeLinejoin="round" />
            <path d="M8.6 7.6 L21.4 15 L15.3 16.4" fill="none" stroke="#fff" strokeOpacity="0.55" strokeWidth="1.1" strokeLinecap="round" />
          </svg>
          {cursor.label && (
            <motion.span
              key={cursor.label}
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              className="absolute top-[38px] left-[30px] max-w-[260px] truncate rounded-full bg-[#1A1406] px-2.5 py-1 text-[11.5px] font-semibold whitespace-nowrap text-[#F7E3B5] shadow-[0_6px_16px_-6px_rgb(0_0_0/0.5)]"
            >
              {cursor.label}
            </motion.span>
          )}
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}

function Ripple({ n, reduced }: { n: number; reduced: boolean }) {
  if (!n) return null;
  return (
    <motion.span
      key={n}
      className="absolute -top-[22px] -left-[22px] h-11 w-11 rounded-full border-2 border-gold"
      initial={{ scale: 0.3, opacity: 0.9 }}
      animate={{ scale: reduced ? 1 : 1.5, opacity: 0 }}
      transition={{ duration: reduced ? 0.15 : 0.5, ease: 'easeOut' }}
    />
  );
}
