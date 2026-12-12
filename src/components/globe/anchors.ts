import { useCallback } from 'react';
import { useFrame } from '@react-three/fiber';
import { Vector3 } from 'three';

import { BAR_H, GAP, hudLayout } from '@/components/shell/hudLayout';
import { useShipment, type LabelDensity } from '@/store/shipment';

/**
 * 3D-anchored HTML without a React root per label.
 *
 * drei's <Html> mounts a separate React root for every label and unmounts it
 * synchronously in a layout-effect cleanup, which React 19 reports as an error (and
 * StrictMode triggers on every mount). Here the overlay elements live in the normal
 * DOM tree, register themselves by id, and a single projector inside the Canvas writes
 * their screen transform and opacity each frame.
 *
 * 3D layers own `position` and `opacity`; DOM components own the content.
 */
export interface Anchor {
  position: Vector3;
  opacity: number;
  el: HTMLElement | null;
  /** Last values written to the DOM, so unchanged frames cost nothing. */
  lastX: number;
  lastY: number;
  lastO: number;
  /** When set, `data-flip="1"` is written once the anchor is within this many px of the right edge. */
  flipWithin?: number;
  lastFlip?: boolean;
  /** When set, `data-far="1"` is written while the camera is beyond this distance from the globe centre. */
  farBeyond?: number;
  lastFar?: boolean;
  /**
   * Collision priority, lower wins: 0 the hero's telemetry pin (never hidden), 1 the
   * selected route's nodes, 2 alerting ports, 3 other places, 4 ULIP and the hub,
   * 5 diorama micro-labels, 6 ambient-lane endpoints. Writers may change it per frame.
   */
  priority: number;
  /** Measured box relative to the anchor point, refreshed every so often. */
  box: { dx: number; dy: number; w: number; h: number } | null;
  /** Collision verdict (1 shown, 0 yielded) and the eased fade toward it. */
  target: number;
  fade: number;
}

/** Default priority from the anchor's id; PlaceLabels refines `place:` anchors each frame. */
function defaultPriority(id: string): number {
  if (id === 'cargo') return 0;
  if (id.startsWith('port:') || id.startsWith('site:') || id.startsWith('live:')) return 2;
  if (id.startsWith('place:a:')) return 6;
  if (id.startsWith('place:')) return 3;
  if (id.startsWith('ulip:') || id === 'hub') return 4;
  if (id.startsWith('dio:')) return 5;
  return 3;
}

/** Labels allowed on screen at once, the telemetry pin aside. */
const CAP: Record<LabelDensity, number> = { quiet: 5, normal: 8, dense: 14 };
const PAD = 3;
const FADE_S = 0.15;

const registry = new Map<string, Anchor>();

export function anchor(id: string): Anchor {
  let a = registry.get(id);
  if (!a) {
    a = { position: new Vector3(), opacity: 0, el: null, lastX: NaN, lastY: NaN, lastO: NaN, priority: defaultPriority(id), box: null, target: 1, fade: 1 };
    registry.set(id, a);
  }
  return a;
}

/** Callback ref for a DOM overlay element anchored to `id`. */
export function useAnchorRef(id: string, flipWithin?: number, farBeyond?: number) {
  return useCallback(
    (el: HTMLElement | null) => {
      const a = anchor(id);
      a.el = el;
      a.flipWithin = flipWithin;
      a.farBeyond = farBeyond;
      a.lastFlip = undefined;
      a.lastFar = undefined;
      a.lastX = a.lastY = a.lastO = NaN;
      a.box = null;
      if (el) {
        el.style.position = 'absolute';
        el.style.left = '0';
        el.style.top = '0';
        el.style.willChange = 'transform, opacity';
        el.style.opacity = '0';
      }
    },
    [id, flipWithin, farBeyond],
  );
}

const ndc = new Vector3();

interface Candidate {
  a: Anchor;
  x: number;
  y: number;
  o: number;
}
let frameNo = 0;

/** Overlap test for two boxes, each padded by PAD. */
function hits(ax: number, ay: number, aw: number, ah: number, bx: number, by: number, bw: number, bh: number) {
  return ax - PAD < bx + bw && bx - PAD < ax + aw && ay - PAD < by + bh && by - PAD < ay + ah;
}

/**
 * Mount last in the Canvas: same-priority frame callbacks run in mount order, so this
 * sees the camera and every anchor after they have moved this frame. (A positive
 * priority would take over R3F's render loop, so ordering is by position instead.)
 *
 * Every third frame it also settles label collisions: candidates are placed greedily by
 * priority, a label that would overlap a placed one, or the HUD, yields and fades out
 * over 150ms, and no more than the Layers density cap are shown.
 */
export function AnchorProjector() {
  useFrame(({ camera, size }, dt) => {
    camera.updateMatrixWorld();
    const camDist = camera.position.length();
    frameNo++;
    const settle = frameNo % 3 === 0;
    const remeasure = frameNo % 30 === 0;
    const candidates: Candidate[] = [];

    for (const a of registry.values()) {
      const el = a.el;
      if (!el) continue;
      // Measure before this frame's writes, so reading layout never forces a reflow mid-update.
      // A yielded label is invisible but still laid out, so it can be measured too.
      if ((remeasure || !a.box) && !Number.isNaN(a.lastX)) {
        const r = (el.firstElementChild ?? el).getBoundingClientRect();
        const host = el.offsetParent?.getBoundingClientRect();
        if (r.width > 0 && host) a.box = { dx: r.left - host.left - a.lastX, dy: r.top - host.top - a.lastY, w: r.width, h: r.height };
      }
      ndc.copy(a.position).project(camera);
      const behind = ndc.z > 1;
      const o = behind ? 0 : a.opacity;
      const x = Math.round(((ndc.x + 1) / 2) * size.width * 2) / 2;
      const y = Math.round(((1 - ndc.y) / 2) * size.height * 2) / 2;
      if (o > 0.01) candidates.push({ a, x, y, o });
      else {
        // Gone: when it comes back it waits for the next verdict instead of flashing in.
        a.target = a.priority === 0 ? 1 : 0;
        a.fade = a.target;
      }
      if (a.flipWithin !== undefined) {
        const flip = x > size.width - a.flipWithin;
        if (flip !== a.lastFlip) {
          el.dataset.flip = flip ? '1' : '0';
          a.lastFlip = flip;
        }
      }
      if (a.farBeyond !== undefined) {
        const far = camDist > a.farBeyond;
        if (far !== a.lastFar) {
          el.dataset.far = far ? '1' : '0';
          a.lastFar = far;
          a.box = null; // Compact and full pins differ in size.
        }
      }
      if (o > 0.01 && (x !== a.lastX || y !== a.lastY)) {
        el.style.transform = `translate3d(${x}px, ${y}px, 0)`;
        a.lastX = x;
        a.lastY = y;
      }
    }

    if (settle) {
      const st = useShipment.getState();
      const L = hudLayout({ width: size.width, height: size.height, navCollapsed: st.navCollapsed, panelOpen: st.panelOpen, timelineOpen: st.timelineOpen, focusMode: st.focusMode });
      // The HUD's own rectangles are obstacles: no label hides under a panel.
      const hud: [number, number, number, number][] = [
        [0, 0, size.width, BAR_H + GAP],
        [0, 0, L.insets.left, size.height],
        [0, size.height - L.insets.bottom, size.width, L.insets.bottom],
      ];
      if (L.insets.right > 0) hud.push([size.width - L.insets.right, 0, L.insets.right, size.height]);
      const placed: [number, number, number, number][] = [];
      let shown = 0;
      const cap = CAP[st.layers.labelDensity];
      candidates.sort((p, q) => p.a.priority - q.a.priority || q.o - p.o);
      for (const c of candidates) {
        const b = c.a.box;
        if (!b) {
          c.a.target = c.a.priority === 0 ? 1 : 0;
          continue;
        }
        const bx = c.x + b.dx;
        const by = c.y + b.dy;
        const offscreen = bx + b.w < 0 || by + b.h < 0 || bx > size.width || by > size.height;
        if (offscreen) {
          c.a.target = 0;
          continue;
        }
        if (c.a.priority === 0) {
          c.a.target = 1;
          placed.push([bx, by, b.w, b.h]);
          continue;
        }
        const blocked = shown >= cap || placed.some((r) => hits(bx, by, b.w, b.h, ...r)) || hud.some((r) => hits(bx, by, b.w, b.h, ...r));
        c.a.target = blocked ? 0 : 1;
        if (!blocked) {
          placed.push([bx, by, b.w, b.h]);
          shown++;
        }
      }
    }

    // Ease each label toward its verdict, then write the opacity that results.
    const step = Math.min(1, dt / FADE_S);
    for (const a of registry.values()) {
      const el = a.el;
      if (!el) continue;
      a.fade += Math.sign(a.target - a.fade) * Math.min(step, Math.abs(a.target - a.fade));
      ndc.copy(a.position).project(camera);
      const o = ndc.z > 1 ? 0 : Math.round(a.opacity * a.fade * 100) / 100;
      if (o !== a.lastO) {
        el.style.opacity = String(o);
        el.style.visibility = o <= 0.01 ? 'hidden' : 'visible';
        a.lastO = o;
      }
    }
  });
  return null;
}
