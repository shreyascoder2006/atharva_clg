/**
 * A soft ring around the control the autopilot is about to use. Outline only, no dimming
 * and pointer-events none, so it never covers or blocks anything, the autopilot UI included.
 */
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';

import { registry } from '@/autopilot/registry';
import { useAutopilot } from '@/autopilot/store';

export function Spotlight() {
  const target = useAutopilot((s) => (s.cursor.visible ? s.cursor.target : null));
  const [rect, setRect] = useState<DOMRect | null>(null);

  useEffect(() => {
    if (!target) return;
    let raf = 0;
    const loop = () => {
      const el = registry.get(target)?.el;
      const r = el?.isConnected ? el.getBoundingClientRect() : null;
      setRect((prev) => (r && prev && prev.x === r.x && prev.y === r.y && prev.width === r.width && prev.height === r.height ? prev : r));
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf);
      setRect(null);
    };
  }, [target]);

  const shown = target && rect && rect.width > 0;
  return createPortal(
    <AnimatePresence>
      {shown && (
        <motion.div
          key="spot"
          aria-hidden
          className="pointer-events-none fixed z-[85] rounded-xl"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1, left: rect.left - 5, top: rect.top - 5, width: rect.width + 10, height: rect.height + 10 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
          style={{ boxShadow: '0 0 0 2px rgb(232 181 74 / 0.95), 0 0 0 6px rgb(232 181 74 / 0.22), 0 0 28px 4px rgb(232 181 74 / 0.25)' }}
        />
      )}
    </AnimatePresence>,
    document.body,
  );
}
