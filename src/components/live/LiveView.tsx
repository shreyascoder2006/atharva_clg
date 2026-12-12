import { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { CameraControls } from '@react-three/drei';
import { motion } from 'motion/react';
import { ArrowLeft, CloudRain, Flame, Moon, Sun, Sunset, Video } from 'lucide-react';
import { Vector3 } from 'three';

import { LIVE_BY_ID, type LiveView as LiveViewDef } from '@/data/liveViews';
import { CONTAINER } from '@/data/shipment';
import { formatDuration } from '@/lib/format';
import { containerId } from '@/lib/iso6346';
import { useScheduleFor, useShipment } from '@/store/shipment';
import { Atmosphere, LiveEffects, lookAt, Rain, sunPose, type TimeOfDay } from './environment';
import { GroundRings, LabelLayer, LabelProjector, type LiveLabel } from './labels';
import { buildPort, portLabels, PortScene, type PortContext } from './port/PortScene';
import { buildRoad, roadLabels, RoadScene } from './road/RoadScene';

/**
 * A live view: one place on the network at street level, full screen over the globe.
 * Opened from the globe (zoom in over a port or a road leg, or click its Live view tag)
 * or from the command bar; Esc or "Globe" goes back to exactly where you were.
 */
export function LiveView() {
  const id = useShipment((s) => s.live);
  const view = id ? LIVE_BY_ID[id] : null;
  if (!view) return null;
  return <LiveStage key={view.id} view={view} />;
}

const SMALL = typeof window !== 'undefined' && Math.min(window.innerWidth, window.innerHeight) < 700;

interface CamPose {
  label: string;
  pos: [number, number, number];
  target: [number, number, number];
  /** Ride along with the shipment's truck. */
  follow?: boolean;
}

function LiveStage({ view }: { view: LiveViewDef }) {
  const exit = useShipment((s) => s.exitLive);
  const backLabel = useShipment((s) => (s.view === 'tower' ? 'Globe' : 'Back'));
  const [tod, setTod] = useState<TimeOfDay>('day');
  const [rain, setRain] = useState(false);
  const [heat, setHeat] = useState(false);
  const [minute, setMinute] = useState(0);
  useEffect(() => {
    const t = window.setInterval(() => setMinute((m) => m + 1), 60_000);
    return () => window.clearInterval(t);
  }, []);
  const sun = useMemo(() => sunPose(tod, view.at), [tod, view.at, minute]); // eslint-disable-line react-hooks/exhaustive-deps
  const look = useMemo(() => lookAt(sun.elev, rain), [sun, rain]);

  const port = useMemo(() => (view.kind === 'port' ? buildPort(view) : null), [view]);
  const road = useMemo(() => (view.kind === 'road' ? buildRoad(view) : null), [view]);
  const ctx = usePortContext(view);
  const highway = useShipment((s) => s.highway);
  const gatedIn = useShipment((s) => s.actuals.gateIn !== undefined);
  // The Pune-bound pile-up in the ghat holds traffic on the expressway until the box is through.
  const incident = view.id === 'expressway' && highway !== 'none' && !gatedIn;
  // The shipment's own truck is on this road until it gates in (or takes the old highway).
  const hero = view.kind === 'road' && (view.id !== 'expressway' || (!gatedIn && (highway === 'none' || highway === 'active')));
  const labels: LiveLabel[] = useMemo(() => {
    if (port) return portLabels(view, port, ctx);
    if (road) return roadLabels(view, road, { incident, hero, boxId: ctx.boxId, heroStatus: ctx.boxStatus });
    return [];
  }, [view, port, road, ctx, incident, hero]);

  const poses: CamPose[] = useMemo(() => {
    if (port) {
      const z = port.plan.z;
      return [
        { label: 'Overview', pos: [-300, 120, -250], target: [10, 14, 40] },
        { label: 'Crane', pos: [port.jobs[1].x - 60, 62, z - 48], target: [port.jobs[1].x, 26, 6] },
        { label: 'Yard', pos: [140, 70, 40], target: [-40, 6, 170] },
        { label: 'Gate', pos: [300, 40, 400], target: [400, 4, 270] },
      ];
    }
    const r = road!;
    const [tx, ty, tz] = r.camTarget;
    const out: CamPose[] = [
      { label: 'Overview', pos: r.camPos, target: r.camTarget },
      { label: 'Low', pos: [tx - 110, ty + 16, tz + 70], target: [tx + 40, ty, tz] },
      { label: 'Top', pos: [tx, ty + 520, tz + 60], target: r.camTarget },
    ];
    if (hero) out.splice(1, 0, { label: 'Follow truck', pos: r.camPos, target: r.camTarget, follow: true });
    if (incident) out.push({ label: 'Incident', pos: [r.holdPos[0] - 160, r.holdPos[1] + 70, r.holdPos[2] - 150], target: [r.holdPos[0] + 60, r.holdPos[1], r.holdPos[2]] });
    return out;
  }, [port, road, hero, incident]);

  const controls = useRef<CameraControls>(null);
  const target = useMemo(() => new Vector3(...poses[0].target), [poses]);
  const [follow, setFollow] = useState(false);
  const fly = (p: CamPose, smooth = true) => {
    setFollow(!!p.follow);
    if (p.follow && road) {
      const h = road.hero;
      const back = road.heroSide === 1 ? 1 : -1;
      void controls.current?.setLookAt(h.x + back * 70, h.y + 26, h.z - 46, h.x, h.y + 2, h.z, smooth);
      return;
    }
    void controls.current?.setLookAt(...p.pos, ...p.target, smooth);
    target.set(...p.target);
  };
  const intro = () => {
    const p = poses[0];
    const c = controls.current;
    if (!c) return;
    void c.setLookAt(p.pos[0] * 3.2, p.pos[1] * 6, p.pos[2] * 3.2, ...p.target, false);
    window.setTimeout(() => fly(p, true), 60);
  };

  const local = useLocalTime(view.tz, minute);

  return (
    <motion.div
      className="fixed inset-y-0 right-0 left-[var(--rail)] z-[60] bg-[#05070d] transition-[left] duration-300"
      initial={{ opacity: 0, scale: 1.02 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
      role="dialog"
      aria-label={`Live view: ${view.name}`}
    >
      <Canvas
        shadows
        flat
        dpr={SMALL ? [1, 1.25] : [1, 1.6]}
        gl={{ antialias: false, stencil: false }}
        camera={{ fov: 42, near: 1, far: 12000, position: [-900, 700, -800] }}
        onCreated={() => intro()}
      >
        <Atmosphere look={look} sun={sun} shadowExtent={port ? 440 : 360} shadowCenter={port ? [0, 0, 70] : road!.camTarget} />
        <Suspense fallback={null}>
          {port && <PortScene view={view} build={port} lamps={look.lamps} wet={look.wet} />}
          {road && <RoadScene view={view} build={road} lamps={look.lamps} wet={look.wet} heat={heat} incident={incident} hero={hero} />}
        </Suspense>
        <Rain on={rain} center={target} />
        <GroundRings labels={labels} />
        <LabelProjector labels={labels} />
        {road && <Follow active={follow} at={road.hero} controls={controls} target={target} />}
        <CameraControls ref={controls} makeDefault minDistance={18} maxDistance={2600} maxPolarAngle={Math.PI * 0.47} smoothTime={0.6} draggingSmoothTime={0.15} />
        <LiveEffects quality={SMALL ? 'low' : 'high'} />
      </Canvas>
      <LabelLayer labels={labels} />

      {/* Header: back to the globe, the place, local time. */}
      <div className="pointer-events-none absolute top-4 right-4 left-4 flex items-start justify-between gap-3">
        <div className="pointer-events-auto flex items-center gap-2">
          <button
            onClick={exit}
            className="flex h-10 items-center gap-2 rounded-xl border border-white/10 bg-[rgb(10_14_26/0.78)] px-3 text-[13px] font-semibold text-white backdrop-blur-md transition-colors hover:bg-[rgb(20_26_42/0.9)]"
          >
            <ArrowLeft size={15} aria-hidden /> {backLabel} <kbd className="ml-1 rounded-md bg-white/10 px-1.5 py-px font-mono text-[10.5px] text-white/60">Esc</kbd>
          </button>
          <div className="rounded-xl border border-white/10 bg-[rgb(10_14_26/0.78)] px-3.5 py-1.5 backdrop-blur-md">
            <div className="flex items-center gap-2 font-mono text-[10px] tracking-[0.18em] text-[#e8b54a] uppercase">
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#e8b54a]" /> Live view {view.code && <span className="text-white/45">· {view.code}</span>}
            </div>
            <div className="text-[15px] leading-tight font-semibold text-white">
              {view.name} <span className="font-normal text-white/55">· {view.sub}</span>
            </div>
          </div>
        </div>
        <InfoCard view={view} local={local} rain={rain} ctx={ctx} cranes={port?.jobs.length} />
      </div>

      {/* Camera presets. */}
      <div className="absolute top-[86px] left-4 flex flex-col gap-1.5 max-md:hidden">
        {poses.map((p) => (
          <button
            key={p.label}
            onClick={() => fly(p)}
            className="flex h-8 items-center gap-1.5 rounded-lg border border-white/10 bg-[rgb(10_14_26/0.7)] px-2.5 text-[12px] font-medium text-white/80 backdrop-blur-md transition-colors hover:bg-[rgb(20_26_42/0.9)] hover:text-white"
          >
            <Video size={12} className={p.follow && follow ? 'text-[#e8b54a]' : 'text-white/45'} aria-hidden /> {p.label}
          </button>
        ))}
      </div>

      {/* Time of day and weather, like a scene director's strip. */}
      <div className="absolute bottom-7 left-1/2 flex -translate-x-1/2 items-center gap-2 max-md:bottom-4">
        <div className="flex items-center rounded-xl border border-white/10 bg-[rgb(10_14_26/0.8)] p-1 backdrop-blur-md">
          {(
            [
              ['day', 'Day', Sun],
              ['dusk', 'Dusk', Sunset],
              ['night', 'Night', Moon],
            ] as const
          ).map(([k, label, Icon]) => (
            <button
              key={k}
              onClick={() => setTod(k)}
              aria-pressed={tod === k}
              className={`flex h-8 items-center gap-1.5 rounded-lg px-3 text-[12.5px] font-semibold whitespace-nowrap transition-colors ${tod === k ? 'bg-[#e8b54a] text-[#1a1406]' : 'text-white/75 hover:text-white'}`}
            >
              <Icon size={13} aria-hidden /> {label}
            </button>
          ))}
          <button
            onClick={() => setTod('live')}
            aria-pressed={tod === 'live'}
            className={`flex h-8 items-center gap-1.5 rounded-lg px-3 text-[12.5px] font-semibold whitespace-nowrap transition-colors ${tod === 'live' ? 'bg-[#e8b54a] text-[#1a1406]' : 'text-white/75 hover:text-white'}`}
            title={`The real sun over ${view.name} right now`}
          >
            <span className={`h-1.5 w-1.5 rounded-full ${tod === 'live' ? 'bg-[#1a1406]' : 'bg-sky-400'}`} /> Live {local.time}
          </button>
        </div>
        <Toggle on={rain} onClick={() => setRain((r) => !r)} icon={<CloudRain size={13} aria-hidden />} label="Monsoon rain" />
        {road && <Toggle on={heat} onClick={() => setHeat((h) => !h)} icon={<Flame size={13} aria-hidden />} label="Congestion heat" />}
      </div>

      <div className="pointer-events-none absolute bottom-2 left-4 font-mono text-[10px] text-white/40">
        {port ? 'Terminal layout, vessel, cranes and traffic are generated, not surveyed.' : 'Road geometry, traffic and hazards are generated, not surveyed.'} Lighting follows the real sun over {view.at[0].toFixed(2)}°, {view.at[1].toFixed(2)}° in Live.
      </div>
    </motion.div>
  );
}

/** Keeps the camera on the shipment's truck, orbiting with it, once it has flown there. */
function Follow({ active, at, controls, target }: { active: boolean; at: Vector3; controls: React.RefObject<CameraControls | null>; target: Vector3 }) {
  const since = useRef(0);
  useFrame((_, dt) => {
    if (!active) {
      since.current = 0;
      return;
    }
    since.current += dt;
    const c = controls.current;
    if (!c || since.current < 0.9) return;
    void c.moveTo(at.x, at.y + 2, at.z, false);
    target.copy(at);
  });
  return null;
}

function Toggle({ on, onClick, icon, label }: { on: boolean; onClick: () => void; icon: React.ReactNode; label: string }) {
  return (
    <button
      onClick={onClick}
      aria-pressed={on}
      className={`flex h-10 items-center gap-2 rounded-xl border px-3 text-[12.5px] font-semibold whitespace-nowrap backdrop-blur-md transition-colors ${on ? 'border-[#e8b54a]/60 bg-[#e8b54a]/15 text-[#f3d08a]' : 'border-white/10 bg-[rgb(10_14_26/0.8)] text-white/75 hover:text-white'}`}
    >
      <span className={`relative h-4 w-7 rounded-full transition-colors ${on ? 'bg-[#e8b54a]' : 'bg-white/15'}`}>
        <span className={`absolute top-0.5 h-3 w-3 rounded-full bg-white transition-all ${on ? 'left-3.5' : 'left-0.5'}`} />
      </span>
      {icon}
      {label}
    </button>
  );
}

function useLocalTime(tz: string, minute: number) {
  return useMemo(() => {
    const d = new Date();
    const time = new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', minute: '2-digit' }).format(d);
    const zone = new Intl.DateTimeFormat('en-GB', { timeZone: tz, timeZoneName: 'short' }).formatToParts(d).find((p) => p.type === 'timeZoneName')?.value ?? '';
    return { time, zone };
  }, [tz, minute]); // eslint-disable-line react-hooks/exhaustive-deps
}

/** What the scene should say about the shipment that belongs to this place. */
function usePortContext(view: LiveViewDef): PortContext {
  const actuals = useShipment((s) => s.actuals);
  const nowH = useShipment((s) => s.nowH);
  const customs = useShipment((s) => s.customs);
  const hold = useShipment((s) => s.hold0494);
  const schedule = useScheduleFor('SHP-2611-0482');
  return useMemo(() => {
    const ctx: PortContext = { gateQueue: view.id === 'jnpt' ? 14 : 6 + (view.id.length % 5) };
    if (view.shipment === 'SHP-2611-0482') {
      ctx.boxId = CONTAINER;
      if (view.kind === 'road' || view.id === 'jnpt') {
        if (actuals.gateIn === undefined) {
          ctx.boxStatus = `On the expressway · gate-in in ${formatDuration(Math.max(0, schedule.gateInH - nowH))}`;
          ctx.boxTone = 'cobalt';
        } else if (actuals.leo === undefined) {
          ctx.boxStatus = 'Gated in · stacked in B2, awaiting customs LEO';
          ctx.boxTone = 'amber';
        } else {
          ctx.boxStatus = 'LEO granted · loads on STS 2 this shift';
          ctx.boxTone = 'emerald';
        }
        if (customs === 'active' && view.id === 'jnpt') ctx.customsAlert = 'Customs hold on SHP-2611-0482 · examination ordered';
      } else {
        ctx.boxStatus = `Arrives on the Konkan Meridian 047W · ${formatDuration(Math.max(0, schedule.deliveredH - nowH - 30))}`;
        ctx.boxTone = 'cobalt';
      }
    }
    if (view.shipment === 'SHP-2611-0494') {
      ctx.boxId = containerId('OSP', 'U', '491207');
      if (view.id === 'mundra') {
        ctx.boxStatus = hold === 'active' ? 'Held for RMS examination' : 'Released · loads on the 112E feeder';
        ctx.boxTone = hold === 'active' ? 'crimson' : 'emerald';
        if (hold === 'active') ctx.customsAlert = 'RMS query open on SHP-2611-0494 · answer it to release';
      } else if (view.kind === 'road') {
        ctx.boxId = containerId('OSP', 'U', '491215');
        ctx.boxStatus = hold === 'active' ? 'Second load, Surat → Mundra · first box still held' : 'Second load, Surat → Mundra · makes the 112E cutoff';
        ctx.boxTone = 'gold';
      } else ctx.boxStatus = hold === 'active' ? 'Waiting on the Mundra release' : 'On the 112E feeder from Mundra';
    }
    return ctx;
  }, [view, actuals, nowH, customs, hold, schedule]);
}

function InfoCard({ view, local, rain, ctx, cranes }: { view: LiveViewDef; local: { time: string; zone: string }; rain: boolean; ctx: PortContext; cranes?: number }) {
  const stats: [string, string][] =
    view.kind === 'port'
      ? [
          ['Cranes working', String(cranes ?? 0)],
          ['Moves / hour', String((cranes ?? 0) * 29)],
          ['Yard utilisation', `${68 + (view.id.length * 3) % 14}%`],
          ['Gate queue', `${ctx.gateQueue} trucks`],
        ]
      : [
          ['Traffic', rain ? 'Slow · 38 km/h' : 'Moderate · 61 km/h'],
          ['Driver-app reports', '3 open'],
          ['Next toll', view.toll ?? '—'],
          ['Road surface', rain ? 'Wet · standing water' : 'Dry'],
        ];
  return (
    <div className="pointer-events-auto w-[300px] rounded-2xl border border-white/10 bg-[rgb(10_14_26/0.8)] p-3.5 backdrop-blur-md max-lg:hidden">
      <div className="flex items-center justify-between">
        <span className="font-mono text-[10px] tracking-[0.18em] text-white/50 uppercase">Now at {view.name.split('·')[0].trim()}</span>
        <span className="font-mono text-[12px] text-white">
          {local.time} <span className="text-white/45">{local.zone}</span>
        </span>
      </div>
      <p className="mt-1.5 text-[12.5px] leading-snug text-white/85">{view.activity}</p>
      {ctx.boxId && (
        <div className="mt-2.5 rounded-xl border border-white/10 bg-white/[0.04] px-2.5 py-2">
          <div className="font-mono text-[11.5px] text-[#e8b54a]">{ctx.boxId}</div>
          <div className="text-[12px] text-white/75">{ctx.boxStatus}</div>
        </div>
      )}
      <dl className="mt-2.5 grid grid-cols-2 gap-x-3 gap-y-2">
        {stats.map(([k, v]) => (
          <div key={k}>
            <dt className="text-[10.5px] text-white/45">{k}</dt>
            <dd className="font-mono text-[12.5px] text-white">{v}</dd>
          </div>
        ))}
      </dl>
      <div className="mt-2.5 flex items-center gap-1.5 border-t border-white/10 pt-2 text-[11.5px] text-white/55">
        {rain ? <CloudRain size={12} aria-hidden /> : <Sun size={12} aria-hidden />}
        {rain ? 'Monsoon showers · visibility 1.2 km' : 'Clear · visibility 10 km'}
      </div>
    </div>
  );
}
