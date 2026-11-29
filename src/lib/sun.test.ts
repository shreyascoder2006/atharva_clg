import { describe, expect, it } from 'vitest';

import { subsolarPoint } from './sun';

describe('subsolar point', () => {
  it('sits on the Tropic of Cancer at the June solstice', () => {
    const [lat] = subsolarPoint(new Date(Date.UTC(2026, 5, 21, 12)));
    expect(lat).toBeGreaterThan(23.2);
    expect(lat).toBeLessThan(23.5);
  });

  it('sits on the Tropic of Capricorn at the December solstice', () => {
    const [lat] = subsolarPoint(new Date(Date.UTC(2026, 11, 21, 12)));
    expect(lat).toBeLessThan(-23.2);
    expect(lat).toBeGreaterThan(-23.5);
  });

  it('crosses the equator at the March equinox', () => {
    const [lat] = subsolarPoint(new Date(Date.UTC(2026, 2, 20, 15)));
    expect(Math.abs(lat)).toBeLessThan(0.5);
  });

  it('is over Greenwich near 12:00 UTC and moves west 15° an hour', () => {
    const noon = subsolarPoint(new Date(Date.UTC(2026, 3, 15, 12)))[1];
    const later = subsolarPoint(new Date(Date.UTC(2026, 3, 15, 15)))[1];
    expect(Math.abs(noon)).toBeLessThan(4.5); // equation of time: at most ±16 min
    expect(later - noon).toBeCloseTo(-45, 0);
  });

  it('keeps longitude in [-180, 180]', () => {
    for (let h = 0; h < 24; h++) {
      const lon = subsolarPoint(new Date(Date.UTC(2026, 10, 29, h)))[1];
      expect(lon).toBeGreaterThanOrEqual(-180);
      expect(lon).toBeLessThanOrEqual(180);
    }
  });
});
