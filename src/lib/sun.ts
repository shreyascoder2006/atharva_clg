/**
 * Where the sun is overhead at a given moment (the subsolar point), from the NOAA
 * low-precision solar position formulas: about a tenth of a degree, far finer than a
 * pixel on the globe.
 */
export function subsolarPoint(date: Date): [lat: number, lon: number] {
  const rad = Math.PI / 180;
  const ms = date.getTime();
  // Fractional year, radians.
  const start = Date.UTC(date.getUTCFullYear(), 0, 1);
  const leap = (y: number) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
  const days = leap(date.getUTCFullYear()) ? 366 : 365;
  const hours = date.getUTCHours() + date.getUTCMinutes() / 60 + date.getUTCSeconds() / 3600;
  // NOAA's γ: 2π/days × (day of year − 1 + (hour − 12)/24), i.e. days since 1 January, less half a day.
  const g = ((2 * Math.PI) / days) * ((ms - start) / 86_400_000 - 0.5);
  // Equation of time (minutes) and declination (radians).
  const eot = 229.18 * (0.000075 + 0.001868 * Math.cos(g) - 0.032077 * Math.sin(g) - 0.014615 * Math.cos(2 * g) - 0.040849 * Math.sin(2 * g));
  const decl =
    0.006918 -
    0.399912 * Math.cos(g) +
    0.070257 * Math.sin(g) -
    0.006758 * Math.cos(2 * g) +
    0.000907 * Math.sin(2 * g) -
    0.002697 * Math.cos(3 * g) +
    0.00148 * Math.sin(3 * g);
  // The sun is overhead where local apparent solar time is noon.
  let lon = -15 * (hours - 12 + eot / 60);
  lon = ((((lon + 180) % 360) + 360) % 360) - 180;
  return [decl / rad, lon];
}
