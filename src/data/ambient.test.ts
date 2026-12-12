import { describe, expect, it } from 'vitest';
import { geoBounds, geoContains } from 'd3-geo';
import { feature } from 'topojson-client';
import type { Feature, MultiPolygon, Polygon } from 'geojson';
import type { GeometryCollection, Topology } from 'topojson-specification';
import land50 from 'world-atlas/land-50m.json';

import { AMBIENT_ROUTES } from '@/data/fleet';
import { WATCHLIST } from '@/data/portfolio';
import { PLACES, ROUTES, type PlaceId, type RouteDef, type RouteId } from '@/data/shipment';
import { haversineKm, slerpLatLon, type LatLon } from '@/lib/geo';
import { getRoute } from '@/lib/route';

/** The ten corridors added in redesign Part 3, with the brief's endpoints and path lengths. */
const NEW_LANES: { id: RouteId; from: PlaceId; to: PlaceId; km: number }[] = [
  { id: 'ambShanghaiLongBeach', from: 'shanghai', to: 'longBeach', km: 10850 },
  { id: 'ambChancayShanghai', from: 'chancay', to: 'shanghai', km: 17747 },
  { id: 'ambMundraSantos', from: 'mundra', to: 'santos', km: 15481 },
  { id: 'ambNewcastleKrishnapatnam', from: 'newcastleAu', to: 'krishnapatnam', km: 10521 },
  { id: 'ambSanAntonioPhiladelphia', from: 'sanAntonio', to: 'philadelphia', km: 9378 },
  { id: 'ambAirHydOrd', from: 'hyd', to: 'ord', km: 13282 },
  { id: 'ambAirNboAms', from: 'nbo', to: 'schiphol', km: 6677 },
  { id: 'ambAirBogMia', from: 'bog', to: 'mia', km: 2435 },
  { id: 'ambAirBomLos', from: 'bom', to: 'los', km: 7623 },
  { id: 'ambRailChongqingDuisburg', from: 'chongqing', to: 'duisburg', km: 8835 },
];

/** The twelve corridors added with the live views: endpoints only (no brief lengths). */
const MORE_LANES: { id: RouteId; from: PlaceId; to: PlaceId }[] = [
  { id: 'ambChennaiPortKlang', from: 'chennai', to: 'portKlang' },
  { id: 'ambCochinDurban', from: 'cochin', to: 'durban' },
  { id: 'ambVizagChittagong', from: 'vizag', to: 'chittagong' },
  { id: 'ambSingaporeFremantle', from: 'singapore', to: 'fremantle' },
  { id: 'ambSantosRotterdam', from: 'santos', to: 'rotterdam' },
  { id: 'ambJnptDurban', from: 'jnpt', to: 'durban' },
  { id: 'ambAirDelDxb', from: 'del', to: 'dxb' },
  { id: 'ambAirBlrSin', from: 'blr', to: 'sin' },
  { id: 'ambAirMaaLhr', from: 'maa', to: 'lhr' },
  { id: 'ambAirCcuHkg', from: 'ccu', to: 'hkg' },
  { id: 'ambAirGruMad', from: 'gru', to: 'mad' },
  { id: 'ambRailJnptDadri', from: 'jnpt', to: 'dadri' },
];
const ALL_LANES = [...NEW_LANES, ...MORE_LANES];

const def = (id: RouteId) => (ROUTES as Record<string, RouteDef>)[id];

describe('ambient corridors', () => {
  it('reference real, unique routes, each with a mode, a story and codes', () => {
    const ids = AMBIENT_ROUTES.map((r) => r.routeId);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toHaveLength(26);
    for (const r of AMBIENT_ROUTES) {
      expect(def(r.routeId), r.routeId).toBeDefined();
      expect(['sea', 'air', 'rail']).toContain(r.mode);
      expect(r.mode).toBe(def(r.routeId).mode);
      expect(r.cargo.length).toBeGreaterThan(10);
      expect(r.codes).toMatch(/→/);
    }
  });

  it('start and end exactly at their places', () => {
    for (const lane of ALL_LANES) {
      const w = def(lane.id).waypoints;
      expect(w[0], lane.id).toEqual(PLACES[lane.from].at);
      expect(w[w.length - 1], lane.id).toEqual(PLACES[lane.to].at);
    }
  });

  it('have touchdowns that start at 0, end at the last waypoint and strictly increase', () => {
    for (const lane of ALL_LANES) {
      const d = def(lane.id);
      if (!d.touchdowns) continue;
      const t = d.touchdowns;
      expect(t[0], lane.id).toBe(0);
      expect(t[t.length - 1], lane.id).toBe(d.waypoints.length - 1);
      for (let i = 1; i < t.length; i++) expect(t[i], lane.id).toBeGreaterThan(t[i - 1]);
    }
  });

  it('match the brief’s path lengths', () => {
    for (const lane of NEW_LANES) {
      const g = getRoute(lane.id);
      expect(Math.abs(g.rawKm / lane.km - 1), `${lane.id}: ${Math.round(g.rawKm)} km`).toBeLessThan(0.03);
      if (g.mode === 'air') {
        const gc = haversineKm(PLACES[lane.from].at, PLACES[lane.to].at);
        expect(Math.abs(g.rawKm / gc - 1), lane.id).toBeLessThan(0.005);
      }
    }
  });

  it('keep the long rail lines to a sensible number of samples', () => {
    expect(getRoute('ambRailChongqingDuisburg').points.length).toBeLessThan(600);
    expect(getRoute('ambRailJnptDadri').points.length).toBeLessThan(300);
  });

  it('fly the new air lanes on great circles', () => {
    for (const lane of MORE_LANES.filter((l) => def(l.id).mode === 'air')) {
      const gc = haversineKm(PLACES[lane.from].at, PLACES[lane.to].at);
      expect(Math.abs(getRoute(lane.id).rawKm / gc - 1), lane.id).toBeLessThan(0.005);
    }
  });

  it('carry the three new watch-list shipments', () => {
    for (const id of ['ambMundraSantos', 'ambNewcastleKrishnapatnam', 'ambAirHydOrd'] as RouteId[]) {
      expect(WATCHLIST.some((w) => w.routeId === id), id).toBe(true);
    }
  });
});

describe('sea lanes stay at sea', () => {
  // Natural Earth 50m land, split into polygons with bounding boxes so each sample only
  // tests the few polygons that could contain it.
  const topo = land50 as unknown as Topology<{ land: GeometryCollection }>;
  const land = feature(topo, topo.objects.land) as unknown as { features: Feature<Polygon | MultiPolygon>[] };
  const polygons: { f: Feature<Polygon>; b: [[number, number], [number, number]] }[] = [];
  for (const f of land.features) {
    const parts = f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates;
    for (const coordinates of parts) {
      const p: Feature<Polygon> = { type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates } };
      polygons.push({ f: p, b: geoBounds(p) as [[number, number], [number, number]] });
    }
  }
  const onLand = (lat: number, lon: number) =>
    polygons.some(({ f, b: [[x0, y0], [x1, y1]] }) => {
      if (lat < y0 || lat > y1) return false;
      // A box that crosses the antimeridian has x0 > x1.
      if (x0 <= x1 ? lon < x0 || lon > x1 : lon < x0 && lon > x1) return false;
      return geoContains(f, [lon, lat]);
    });

  const SEA = ALL_LANES.filter((l) => def(l.id).mode === 'sea');
  /** Balboa → Panama Canal → Colón harbour: the canal itself crosses land by design. */
  const CANAL: Partial<Record<RouteId, [number, number]>> = { ambSanAntonioPhiladelphia: [9, 13] };

  it.each(SEA.map((l) => l.id))('%s crosses no land at 10 km steps', (id) => {
    const w = def(id).waypoints;
    const total = w.slice(1).reduce((s, p, i) => s + haversineKm(w[i], p), 0);
    const skip = CANAL[id];
    const ashore: string[] = [];
    let km = 0;
    for (let i = 0; i < w.length - 1; i++) {
      const d = haversineKm(w[i], w[i + 1]);
      const n = Math.max(1, Math.ceil(d / 10));
      for (let j = 0; j <= n; j++) {
        const at = km + (d * j) / n;
        if (at < 25 || at > total - 25) continue; // port approaches
        if (skip && i >= skip[0] && i <= skip[1]) continue;
        const [lat, lon] = slerpLatLon(w[i] as LatLon, w[i + 1] as LatLon, j / n);
        if (onLand(lat, lon)) ashore.push(`segment ${i} at ${lat.toFixed(2)}, ${lon.toFixed(2)}`);
      }
      km += d;
    }
    expect(ashore, `${id} touches land`).toEqual([]);
  });
});
