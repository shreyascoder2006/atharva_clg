import type { GroundPainter } from '../textures';

/**
 * The container terminal's plan, in metres. x runs along the quay, -z is the water, +z
 * inland, y up. Dimensions follow real practice: 40′ boxes (12.19 × 2.44 × 2.59 m),
 * ship-to-shore cranes on a 30 m rail gauge, six-wide RTG blocks with a truck lane, a
 * service road behind the cranes' backreach, and the gate complex at one end.
 */
export const QUAY_Y = 3.2;
export const SEA_RAIL_Z = 6;
export const LAND_RAIL_Z = 36;
/** Truck lanes under the crane portal. */
export const APRON_LANES = [12.5, 17.5, 22.5, 28.5];
export const SERVICE_ROAD_Z = 66;

export const BOX = { l40: 12.19, l20: 6.06, w: 2.44, h: 2.59 };
/** Slot pitch in the yard and on deck. */
export const SLOT = { row: 2.9, bay40: 12.9 };

export const YARD_ROWS = 6;
/** Block centres along z, and the x extents of each block column. */
export const BLOCK_Z = [104, 140, 176, 212, 248];
export const BLOCK_X: [number, number][] = [
  [-372, -196],
  [-176, -12],
  [12, 176],
  [196, 372],
];
/** Cross roads between block columns. */
export const CROSS_X = [-186, 0, 186];
/** Yard truck lane beside each block (on its +z side). */
export const yardLaneZ = (blockZ: number) => blockZ + (YARD_ROWS * SLOT.row) / 2 + 4.5;

export const TERMINAL = { x0: -470, x1: 470, z0: 0, z1: 330 };
export const GATE = { x: 400, z0: 140, z1: 270 };
export const CFS = { z: 300 };

/** Paints the terminal's ground: rails, lanes, yard slots, roads, crossings, berth marks. */
export function terminalPainter(berth: string): GroundPainter {
  return {
    x0: -560,
    x1: 560,
    z0: 0,
    z1: 400,
    ppm: 2.6,
    draw(ctx, m, s) {
      const rect = (x0: number, z0: number, x1: number, z1: number, fill: string) => {
        const [a, b] = m(x0, z0);
        const [c, d] = m(x1, z1);
        ctx.fillStyle = fill;
        ctx.fillRect(a, b, c - a, d - b);
      };
      const line = (x0: number, z0: number, x1: number, z1: number, color: string, w: number, dash?: number[]) => {
        const [a, b] = m(x0, z0);
        const [c, d] = m(x1, z1);
        ctx.strokeStyle = color;
        ctx.lineWidth = w * s;
        ctx.setLineDash(dash ? dash.map((v) => v * s) : []);
        ctx.beginPath();
        ctx.moveTo(a, b);
        ctx.lineTo(c, d);
        ctx.stroke();
      };
      const text = (t: string, x: number, z: number, size: number, color: string, rot = 0) => {
        const [a, b] = m(x, z);
        ctx.save();
        ctx.translate(a, b);
        ctx.rotate(rot);
        ctx.fillStyle = color;
        ctx.font = `700 ${size * s}px Inter, Arial, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(t, 0, 0);
        ctx.restore();
      };

      // Asphalt everywhere trucks run (darker than the concrete apron).
      rect(TERMINAL.x0, SERVICE_ROAD_Z - 9, TERMINAL.x1, SERVICE_ROAD_Z + 9, 'rgba(58,60,62,0.85)');
      for (const z of BLOCK_Z) rect(TERMINAL.x0, z - 14, TERMINAL.x1, yardLaneZ(z) + 4, 'rgba(78,80,82,0.7)');
      for (const x of CROSS_X) rect(x - 8, SERVICE_ROAD_Z, x + 8, TERMINAL.z1, 'rgba(58,60,62,0.85)');
      rect(TERMINAL.x0, TERMINAL.z1 - 12, TERMINAL.x1, TERMINAL.z1 + 6, 'rgba(58,60,62,0.85)');

      // Quay edge safety strip and crane rails in their pits.
      rect(TERMINAL.x0 - 40, 0, TERMINAL.x1 + 40, 1.2, '#d8c25a');
      for (const z of [SEA_RAIL_Z, LAND_RAIL_Z]) {
        rect(TERMINAL.x0 - 40, z - 0.6, TERMINAL.x1 + 40, z + 0.6, 'rgba(40,40,40,0.9)');
        line(TERMINAL.x0 - 40, z, TERMINAL.x1 + 40, z, '#9a9fa4', 0.18);
      }
      // Apron truck lanes (yellow), hatch-cover laydown hatching in the backreach.
      for (const z of [10, 15, 20, 25.5, 31.5]) line(TERMINAL.x0, z, TERMINAL.x1, z, '#e2c044', 0.16, z === 10 || z === 31.5 ? undefined : [3, 3]);
      for (let x = TERMINAL.x0; x < TERMINAL.x1; x += 120) {
        rect(x + 20, 40, x + 70, 56, 'rgba(226,192,68,0.12)');
        for (let k = 0; k < 50; k += 3) line(x + 20 + k, 40, x + 20 + k + 6, 56, 'rgba(226,192,68,0.5)', 0.18);
      }
      // Bollard / berth chainage marks along the quay edge.
      for (let x = -540; x <= 540; x += 30) {
        line(x, 1.4, x, 4.5, '#f2f2ee', 0.25);
        text(String(Math.round((x + 540) / 10)), x + 4, 3.2, 1.6, '#f2f2ee');
      }
      text(berth.toUpperCase(), -260, 47, 9, 'rgba(245,245,240,0.85)');

      // Service road: centre line and edge lines.
      line(TERMINAL.x0, SERVICE_ROAD_Z, TERMINAL.x1, SERVICE_ROAD_Z, '#f2f2ee', 0.2, [6, 6]);
      line(TERMINAL.x0, SERVICE_ROAD_Z - 8.5, TERMINAL.x1, SERVICE_ROAD_Z - 8.5, '#f2f2ee', 0.18);
      line(TERMINAL.x0, SERVICE_ROAD_Z + 8.5, TERMINAL.x1, SERVICE_ROAD_Z + 8.5, '#f2f2ee', 0.18);

      // Yard slots: white ground slots for 40′ boxes, block letters and row numbers.
      BLOCK_Z.forEach((bz, bi) => {
        const z0 = bz - (YARD_ROWS * SLOT.row) / 2;
        BLOCK_X.forEach(([x0, x1], ci) => {
          for (let r = 0; r <= YARD_ROWS; r++) line(x0, z0 + r * SLOT.row, x1, z0 + r * SLOT.row, 'rgba(240,240,236,0.75)', 0.12);
          for (let x = x0; x <= x1 + 0.1; x += SLOT.bay40) line(x, z0, x, z0 + YARD_ROWS * SLOT.row, 'rgba(240,240,236,0.75)', 0.12);
          text(`${String.fromCharCode(65 + ci)}${bi + 1}`, x0 - 5, bz, 4, 'rgba(240,240,236,0.85)', -Math.PI / 2);
          // RTG runway lines either side.
          line(x0, z0 - 2.2, x1, z0 - 2.2, '#e2c044', 0.2);
          line(x0, z0 + YARD_ROWS * SLOT.row + 2.2, x1, z0 + YARD_ROWS * SLOT.row + 2.2, '#e2c044', 0.2);
        });
        line(TERMINAL.x0, yardLaneZ(bz), TERMINAL.x1, yardLaneZ(bz), '#f2f2ee', 0.16, [4, 8]);
      });
      // Cross roads: centre lines, zebra crossings and arrows.
      for (const x of CROSS_X) {
        line(x, SERVICE_ROAD_Z + 9, x, TERMINAL.z1, '#f2f2ee', 0.2, [6, 6]);
        for (let k = -6; k <= 6; k += 1.6) rect(x + k - 0.4, SERVICE_ROAD_Z + 10, x + k + 0.4, SERVICE_ROAD_Z + 14, '#f2f2ee');
      }
      // Gate lanes.
      for (let k = 0; k < 10; k++) line(GATE.x - 30 + k * 6, GATE.z0, GATE.x - 30 + k * 6, GATE.z1, '#f2f2ee', 0.18, k % 9 === 0 ? undefined : [5, 3]);
    },
  };
}
