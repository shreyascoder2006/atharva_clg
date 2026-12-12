/**
 * Small motion pieces for the live views' overlay, in the spirit of React Bits (shiny text,
 * count-up, blur-in text, spotlight card) but written here on motion.dev. Free of three.js,
 * so the loading screen can use them before the 3D code has arrived.
 *
 * Everything animates transform, opacity or filter on small elements, and stops: nothing
 * here loops forever over the 3D canvas, so it costs the frame rate nothing once settled.
 */
import { useEffect, useRef, useState, type ImgHTMLAttributes, type ReactNode } from 'react';
import { animate, AnimatePresence, motion, useInView, useReducedMotion } from 'motion/react';
import { ChevronLeft, ChevronRight, ExternalLink, X } from 'lucide-react';

import { EASE_OUT } from './ease';
import { BACKDROP_WIDTH, photoPage, photoSrcSet, photoUrl, warmPhoto, type Place, type PlaceFact, type PlacePhoto } from '@/data/livePlaces';


/** A light sweep across text, a couple of times, then still. */
export function ShinyText({
  children,
  className = '',
  color = '#e8b54a',
  shine = '#fff6dc',
  repeat = 2,
  delay = 0.4,
}: {
  children: ReactNode;
  className?: string;
  color?: string;
  shine?: string;
  repeat?: number;
  delay?: number;
}) {
  const reduce = useReducedMotion();
  return (
    <motion.span
      className={`bg-clip-text ${className}`}
      style={{
        backgroundImage: `linear-gradient(110deg, ${color} 0%, ${color} 40%, ${shine} 50%, ${color} 60%, ${color} 100%)`,
        backgroundSize: '250% 100%',
        color,
        WebkitTextFillColor: 'transparent',
      }}
      initial={{ backgroundPositionX: '100%' }}
      animate={reduce ? undefined : { backgroundPositionX: '-100%' }}
      transition={{ duration: 1.8, delay, repeat: Math.max(0, repeat - 1), repeatDelay: 2.4, ease: 'easeInOut' }}
    >
      {children}
    </motion.span>
  );
}

/** Words that come into focus one after another. */
export function BlurText({ text, className = '', delay = 0, step = 0.045 }: { text: string; className?: string; delay?: number; step?: number }) {
  const reduce = useReducedMotion();
  const words = text.split(' ');
  return (
    <span className={className} aria-label={text}>
      {words.map((w, i) => (
        <motion.span
          key={`${w}-${i}`}
          aria-hidden
          className="inline-block whitespace-pre"
          initial={reduce ? false : { opacity: 0, filter: 'blur(8px)', y: 6 }}
          animate={{ opacity: 1, filter: 'blur(0px)', y: 0 }}
          transition={{ duration: 0.55, delay: delay + i * step, ease: EASE_OUT }}
        >
          {w}
          {i < words.length - 1 ? ' ' : ''}
        </motion.span>
      ))}
    </span>
  );
}

function format(n: number, decimals: number) {
  const fixed = n.toFixed(decimals);
  if (Math.abs(n) < 10000) return fixed;
  const [i, d] = fixed.split('.');
  return i.replace(/\B(?=(\d{3})+(?!\d))/g, ',') + (d ? `.${d}` : '');
}

/** A number that counts up when it comes into view. Writes the DOM directly: no re-renders. */
export function CountUp({ fact, delay = 0, className = '' }: { fact: PlaceFact; delay?: number; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const inView = useInView(ref, { once: true });
  const reduce = useReducedMotion();
  const decimals = fact.decimals ?? 0;
  // Years count from close by, not from zero.
  const from = fact.value > 1900 && fact.value < 2100 && !fact.suffix ? fact.value - 40 : 0;
  useEffect(() => {
    const el = ref.current;
    if (!el || !inView) return;
    if (reduce) {
      el.textContent = format(fact.value, decimals);
      return;
    }
    const c = animate(from, fact.value, {
      duration: 1.4,
      delay,
      ease: EASE_OUT,
      onUpdate: (v) => {
        el.textContent = format(v, decimals);
      },
    });
    return () => c.stop();
  }, [inView, fact.value, decimals, delay, from, reduce]);
  return (
    <span className={className}>
      {fact.prefix}
      <span ref={ref}>{format(from, decimals)}</span>
      {fact.suffix}
    </span>
  );
}

/** A card with a soft light that follows the pointer. CSS variables only: no re-renders. */
export function SpotlightCard({ children, className = '', color = 'rgb(232 181 74 / 0.13)' }: { children: ReactNode; className?: string; color?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  return (
    <div
      ref={ref}
      className={`group/spot relative overflow-hidden ${className}`}
      onPointerMove={(e) => {
        const el = ref.current;
        if (!el) return;
        const r = el.getBoundingClientRect();
        el.style.setProperty('--mx', `${e.clientX - r.left}px`);
        el.style.setProperty('--my', `${e.clientY - r.top}px`);
      }}
    >
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 opacity-0 transition-opacity duration-300 group-hover/spot:opacity-100"
        style={{ background: `radial-gradient(260px circle at var(--mx, 50%) var(--my, 0%), ${color}, transparent 70%)` }}
      />
      <div className="relative">{children}</div>
    </div>
  );
}

/**
 * Full-bleed photographs of the real place, crossfading with a slow push-in (Ken Burns).
 * A photo only comes in once it has decoded, so nothing pops in half-loaded; one that fails
 * is skipped, and if none load the backdrop underneath simply stays.
 */
export function KenBurns({ photos, interval = 6500, className = '' }: { photos: PlacePhoto[]; interval?: number; className?: string }) {
  const reduce = useReducedMotion();
  const [shown, setShown] = useState<number | null>(null);
  useEffect(() => {
    let alive = true;
    let timer = 0;
    const bad = new Set<number>();
    const show = async (i: number, tries = 0): Promise<void> => {
      if (!alive || tries >= photos.length) return;
      const p = photos[i];
      const ok = !bad.has(i) && (await warmPhoto(p));
      if (!alive) return;
      if (!ok) {
        bad.add(i);
        return show((i + 1) % photos.length, tries + 1);
      }
      setShown(i);
      if (photos.length > 1 && !reduce) timer = window.setTimeout(() => void show((i + 1) % photos.length), interval);
    };
    void show(0);
    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
  }, [photos, interval, reduce]);

  return (
    <div className={`absolute inset-0 overflow-hidden ${className}`} aria-hidden>
      <AnimatePresence initial={false}>
        {shown !== null && (
          <motion.img
            key={shown}
            src={photoUrl(photos[shown], BACKDROP_WIDTH)}
            alt=""
            decoding="async"
            className="absolute inset-0 h-full w-full object-cover will-change-transform"
            // A whole `transform` (not scale / x) and opacity run on the compositor, so the
            // drift carries on even while the main thread is busy building the scene.
            initial={{ opacity: 0, transform: `scale(1.14) translateX(${shown % 2 ? -1.5 : 1.5}%)` }}
            animate={{ opacity: 1, transform: 'scale(1.02) translateX(0%)' }}
            exit={{ opacity: 0 }}
            transition={{ opacity: { duration: 1.4, ease: 'easeInOut' }, transform: { duration: interval / 1000 + 1.6, ease: 'linear' } }}
          />
        )}
      </AnimatePresence>
    </div>
  );
}

/** An image that fades in once it has loaded. */
function FadeImg(props: ImgHTMLAttributes<HTMLImageElement>) {
  const [loaded, setLoaded] = useState(false);
  return (
    <img
      {...props}
      decoding="async"
      onLoad={() => setLoaded(true)}
      style={{ opacity: loaded ? 1 : 0, transition: 'opacity 400ms ease-out' }}
      ref={(el) => {
        if (el?.complete && el.naturalWidth > 0 && !loaded) setLoaded(true);
      }}
    />
  );
}

/** "Photo: Author, CC BY-SA 4.0" with a link to the file's page on Commons. */
export function Credit({ photo, className = '' }: { photo: PlacePhoto; className?: string }) {
  return (
    <a href={photoPage(photo)} target="_blank" rel="noreferrer" className={`inline-flex items-center gap-1 hover:text-white/80 hover:underline ${className}`}>
      Photo: {photo.author} · {photo.license} · Wikimedia Commons <ExternalLink size={10} aria-hidden />
    </a>
  );
}

/**
 * The real place's photographs, full screen. Arrow keys step through them; Esc closes the
 * gallery and only the gallery (it gets the key before the app's "leave the live view").
 */
export function PhotoGallery({ name, place, start, onClose }: { name: string; place: Place; start: number; onClose: () => void }) {
  const [i, setI] = useState(start);
  const [dir, setDir] = useState(1);
  const n = place.photos.length;
  const go = (d: number) => {
    setDir(d);
    setI((x) => (x + d + n) % n);
  };
  useEffect(() => {
    const step = (d: number) => {
      setDir(d);
      setI((x) => (x + d + n) % n);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      else if (e.key === 'ArrowRight') step(1);
      else if (e.key === 'ArrowLeft') step(-1);
      else return;
      e.preventDefault();
      e.stopImmediatePropagation();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onClose, n]);
  const p = place.photos[i];
  return (
    <motion.div
      className="absolute inset-0 z-20 flex flex-col bg-[rgb(4_6_12/0.94)]"
      role="dialog"
      aria-label={`Photos of ${name}`}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.25 }}
      onClick={onClose}
    >
      <div className="flex items-center justify-between px-5 pt-4" onClick={(e) => e.stopPropagation()}>
        <div>
          <div className="font-mono text-[10px] tracking-[0.18em] text-[#e8b54a] uppercase">The real place · {i + 1} / {n}</div>
          <div className="text-[16px] font-semibold text-white">{name}</div>
        </div>
        <button onClick={onClose} className="flex h-9 items-center gap-1.5 rounded-lg border border-white/10 px-3 text-[12.5px] font-semibold text-white/85 hover:bg-white/10">
          <X size={14} aria-hidden /> Close <kbd className="rounded bg-white/10 px-1.5 font-mono text-[10px] text-white/60">Esc</kbd>
        </button>
      </div>
      <div className="relative min-h-0 flex-1 [container-type:size]" onClick={(e) => e.stopPropagation()}>
        <AnimatePresence initial={false} custom={dir} mode="popLayout">
          <motion.div
            key={i}
            custom={dir}
            className="absolute inset-0 m-auto overflow-hidden rounded-xl bg-white/5 shadow-2xl"
            // Sized from the photo's aspect before it loads, so nothing jumps.
            style={{ aspectRatio: p.aspect, width: `min(100cqw - 120px, 100cqh * ${p.aspect.toFixed(4)})`, height: 'auto' }}
            variants={{
              enter: (d: number) => ({ opacity: 0, x: d * 60, scale: 0.98 }),
              center: { opacity: 1, x: 0, scale: 1 },
              exit: (d: number) => ({ opacity: 0, x: d * -60, scale: 0.98 }),
            }}
            initial="enter"
            animate="center"
            exit="exit"
            transition={{ duration: 0.45, ease: EASE_OUT }}
          >
            {/* The thumbnail is already loaded: blurred, it holds the place until the full one arrives. */}
            <img src={photoUrl(p, 330)} alt="" aria-hidden className="absolute inset-0 h-full w-full scale-105 object-cover blur-lg" />
            <FadeImg src={photoUrl(p, 1280)} srcSet={photoSrcSet(p)} sizes="90vw" alt={p.caption} className="absolute inset-0 h-full w-full object-cover" />
          </motion.div>
        </AnimatePresence>
        {n > 1 && (
          <>
            <button onClick={() => go(-1)} aria-label="Previous photo" className="absolute top-1/2 left-4 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full border border-white/10 bg-black/40 text-white hover:bg-black/60">
              <ChevronLeft size={20} aria-hidden />
            </button>
            <button onClick={() => go(1)} aria-label="Next photo" className="absolute top-1/2 right-4 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full border border-white/10 bg-black/40 text-white hover:bg-black/60">
              <ChevronRight size={20} aria-hidden />
            </button>
          </>
        )}
      </div>
      <div className="flex flex-col items-center gap-3 px-5 pt-3 pb-5" onClick={(e) => e.stopPropagation()}>
        <div className="text-center">
          <div className="text-[13.5px] text-white/90">{p.caption}</div>
          <Credit photo={p} className="mt-0.5 font-mono text-[10.5px] text-white/45" />
        </div>
        <div className="flex gap-2">
          {place.photos.map((t, k) => (
            <button
              key={t.path}
              onClick={() => {
                setDir(k > i ? 1 : -1);
                setI(k);
              }}
              aria-label={`Photo ${k + 1}: ${t.caption}`}
              aria-current={k === i}
              className="relative h-12 w-[72px] overflow-hidden rounded-md"
            >
              <img src={photoUrl(t, 330)} alt="" loading="lazy" className={`h-full w-full object-cover transition-opacity ${k === i ? 'opacity-100' : 'opacity-45 hover:opacity-80'}`} />
              {k === i && <motion.span layoutId="gallery-thumb" layoutDependency={i} className="absolute inset-0 rounded-md ring-2 ring-[#e8b54a] ring-inset" transition={{ duration: 0.35, ease: EASE_OUT }} />}
            </button>
          ))}
        </div>
      </div>
    </motion.div>
  );
}
