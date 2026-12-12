import { describe, expect, it } from 'vitest';

import { GOLDEN_INTENT } from '../golden';
import { applyAnswers } from '../localParser';
import type { OutboundRequest } from '../store';
import type { Answers } from '../types';
import { extractOffline, isoFromText, spaceHoldEmail } from './booking';
import { ewayBill, ewayValidityDays, roadKm, vehicleChecks } from './roadChecks';
import { normaliseSchedules, sampleSailings } from './sailings';
import { PORT_CODE, shippingBillView } from './shippingBill';
import { parseTallyAmount, parseTallyQty, parseTallyXml, sampleTallyXml, TallyParseError } from './tally';
import { decodeBytes, parseXml, textOf } from './xml';

const NOW = Date.UTC(2026, 11, 12, 10, 0);
/** The demo's answers to the follow-up questions (as in components/autopilot/boot.ts). */
const DEMO_ANSWERS_FOR_TESTS: Answers = { cargoForm: 'container', containsExplosives: false, incoterm: 'CIF' };
const intent = applyAnswers(GOLDEN_INTENT, DEMO_ANSWERS_FOR_TESTS);
const general = applyAnswers({ ...GOLDEN_INTENT, cargoCategory: 'general', commodity: 'forged crankshafts' }, DEMO_ANSWERS_FOR_TESTS);

const record = (p: Partial<OutboundRequest>): OutboundRequest => ({ id: 'rq-1', gate: 'first_mile', providerId: 'tr-kathiawar', providerName: 'Kathiawar Haul Co.', category: 'transporter', units: 20, sentAt: NOW, status: 'accepted', simulated: true, ...p });

describe('xml reader', () => {
  it('reads elements, attributes, entities and CDATA', () => {
    const root = parseXml('<?xml version="1.0"?><A x="1 &amp; 2"><!-- c --><B>Tom &amp; Jerry &#8377;</B><C><![CDATA[<raw>]]></C><D/></A>');
    expect(root.name).toBe('A');
    expect(root.attrs.x).toBe('1 & 2');
    expect(textOf(root, 'B')).toBe('Tom & Jerry ₹');
    expect(textOf(root, 'C')).toBe('<raw>');
  });

  it('rejects mismatched tags', () => {
    expect(() => parseXml('<A><B></A>')).toThrow();
  });

  it('decodes the UTF-16 files Tally writes by default', () => {
    const s = '<A>₹</A>';
    const buf = new Uint8Array(2 + s.length * 2);
    buf.set([0xff, 0xfe]);
    for (let i = 0; i < s.length; i++) {
      buf[2 + i * 2] = s.charCodeAt(i) & 0xff;
      buf[3 + i * 2] = s.charCodeAt(i) >> 8;
    }
    expect(decodeBytes(buf.buffer)).toBe(s);
  });
});

describe('Tally import', () => {
  it('reads foreign-currency amounts, rates and quantities as Tally writes them', () => {
    expect(parseTallyAmount('$ 26,88,000.00 @ ₹ 84.10/$ = ₹ 22,60,60,800.00')).toEqual({ value: 2688000, currency: 'USD', fx: 84.1, inr: 226060800, per: null });
    expect(parseTallyAmount('-1240000.00')).toMatchObject({ value: 1240000, currency: 'INR' });
    expect(parseTallyAmount('$ 4,200.00/MT')).toMatchObject({ value: 4200, currency: 'USD', per: 'MT' });
    expect(parseTallyQty(' 640 MT')).toEqual({ quantity: 640, unit: 'MT' });
  });

  it('parses the demo export back into the invoice it describes', () => {
    const { xml, fileName } = sampleTallyXml(intent, DEMO_ANSWERS_FOR_TESTS, NOW);
    const inv = parseTallyXml(xml, fileName);
    expect(inv.voucherNo).toBe('SPS/EXP/26-27/0142');
    expect(inv.date).toBe('2026-12-12');
    expect(inv.buyer).toMatch(/\(demo\)$/);
    expect(inv.buyerCountry).toBe('France');
    expect(inv.currency).toBe('USD');
    expect(inv.lines.map((l) => l.quantity)).toEqual([640, 360]);
    expect(inv.lines.reduce((a, l) => a + l.quantity, 0)).toBe(1000);
    expect(inv.total).toBe(640 * 4200 + 360 * 2800);
    expect(inv.totalInr).toBe(Math.round(inv.total * 84.1));
    expect(inv.lines[0].name).toMatch(/controlled/);
    // The demo invoice leaves classification to the broker, and the preview says so.
    expect(inv.missing).toContain('HSN code on every line');
  });

  it('says what is wrong with a file that is not a Tally voucher', () => {
    expect(() => parseTallyXml('not xml <')).toThrow(TallyParseError);
    expect(() => parseTallyXml('<ENVELOPE><BODY/></ENVELOPE>')).toThrow(/No vouchers/);
    expect(() => parseTallyXml('<ENVELOPE><VOUCHER VCHTYPE="Sales"><DATE>20261212</DATE></VOUCHER></ENVELOPE>')).toThrow(/no item lines/);
  });
});

describe('road checks', () => {
  it('checks the assigned trucks on demo plates, with one PUC near expiry', () => {
    const checks = vehicleChecks(record({}), NOW);
    expect(checks).toHaveLength(3);
    checks.forEach((c) => expect(c.plate).toMatch(/^[A-Z]{2} \d{2} DEMO \d{4}$/));
    expect(checks.at(-1)!.checks.find((x) => x.label === 'PUC')!.state).toBe('warn');
    expect(vehicleChecks(record({}), NOW)).toEqual(checks);
  });

  it('works out e-way bill validity at one day per 200 km', () => {
    expect(roadKm('INRAJ', 'INNSA')).toBe(850);
    expect(ewayValidityDays(850)).toBe(5);
    expect(ewayValidityDays(200)).toBe(1);
    expect(ewayValidityDays(201)).toBe(2);
  });

  it('prepares Part A from the invoice and holds Part B while the licence is open', () => {
    const inv = parseTallyXml(sampleTallyXml(intent, DEMO_ANSWERS_FOR_TESTS, NOW).xml);
    const r = record({});
    const bill = ewayBill({ intent, invoice: inv, record: r, vehicles: vehicleChecks(r, NOW), licenceHeld: true });
    expect(bill.status).toBe('part_a_ready');
    expect(bill.number).toBeNull();
    expect(bill.partA.find((f) => f.label === 'Document')!.value).toContain(inv.voucherNo);
    expect(bill.partA.find((f) => f.label === 'To (GSTIN)')!.value).toMatch(/^URP/);
    expect(bill.partB[0].value).toMatch(/after the export licence/);
    expect(bill.validityDays).toBe(5);
  });

  it('generates a labelled simulated number once nothing is held', () => {
    const inv = parseTallyXml(sampleTallyXml(general, DEMO_ANSWERS_FOR_TESTS, NOW).xml);
    const r = record({});
    const bill = ewayBill({ intent: general, invoice: inv, record: r, vehicles: vehicleChecks(r, NOW), licenceHeld: false });
    expect(bill.status).toBe('generated');
    expect(bill.number).toMatch(/^SIM-\d{12}$/);
  });
});

describe('shipping bill draft for the broker', () => {
  const inv = parseTallyXml(sampleTallyXml(intent, DEMO_ANSWERS_FOR_TESTS, NOW).xml);
  const cb = record({ id: 'rq-cb', gate: 'export_customs', providerId: 'cb-arvind', providerName: 'Arvind Clearing House', category: 'customs_broker', units: undefined });
  const request = { withheld: ['Invoice value (shared once appointed)'], licenceFlag: true } as never;

  it('uses the ICEGATE port code and the imported invoice, and keeps the value back', () => {
    const v = shippingBillView({ record: cb, request, intent, answers: DEMO_ANSWERS_FOR_TESTS, invoice: inv, phase: 'detail', now: NOW });
    expect(v.portCode).toBe(PORT_CODE.INNSA);
    const invoice = v.sections.find((s) => s.title === 'Invoice')!;
    expect(invoice.fields.find((f) => f.label === 'Number and date')!.value).toContain(inv.voucherNo);
    expect(invoice.fields.find((f) => f.label === 'Value')!.state).toBe('withheld');
    expect(invoice.fields.find((f) => f.label === 'Consignee')!.state).toBe('withheld');
    expect(v.sections.find((s) => s.title === 'Items')!.fields).toHaveLength(2);
    expect(v.brokerLicence).toMatch(/^DEMO-CB-\d{4}$/);
  });

  it('attaches the invoice and packing list, and holds filing on the licence documents', () => {
    const v = shippingBillView({ record: cb, request, intent, answers: DEMO_ANSWERS_FOR_TESTS, invoice: inv, phase: 'reply', now: NOW });
    expect(v.documents.filter((d) => d.state === 'attached').map((d) => d.name)).toEqual(['Commercial invoice', 'Packing list']);
    expect(v.documents.some((d) => d.state === 'pending' && /SCOMET/.test(d.name))).toBe(true);
    expect(v.filing).toBe('held');
    expect(v.sbNumber).toBeNull();
    expect(v.steps.find((s) => s.label === 'Sign and file on ICEGATE')!.state).toBe('locked');
  });

  it('files (simulated) when no licence blocks the shipment', () => {
    const v = shippingBillView({ record: cb, request: { withheld: [], licenceFlag: false } as never, intent: general, answers: DEMO_ANSWERS_FOR_TESTS, invoice: inv, phase: 'reply', now: NOW });
    expect(v.filing).toBe('filed');
    expect(v.sbNumber).toMatch(/^SIM-SB-\d{7}$/);
    expect(v.sections.find((s) => s.title === 'Invoice')!.fields.find((f) => f.label === 'Value')!.state).toBe('shared');
  });
});

describe('booking email', () => {
  const email = spaceHoldEmail({
    carrier: 'Orion Meridional Line',
    host: 'book.orion-line.example',
    ourRef: 'RFQ-8406',
    bookingRef: 'ORN-HOLD-48213',
    vessel: 'Orion Vega',
    voyage: '28E',
    pol: { code: 'INNSA', name: 'Nhava Sheva' },
    pod: { code: 'FRLEH', name: 'Le Havre' },
    etd: Date.UTC(2026, 11, 25),
    eta: Date.UTC(2027, 0, 18),
    equipment: '50 × 20′ dry (22G1)',
    rate: 'USD 1,670 per container',
    licenceHeld: true,
    receivedAt: NOW,
  });

  it('reads dates as people write them', () => {
    expect(isoFromText('22 Dec 2026, 12:00 IST')).toBe('2026-12-22T12:00');
    expect(isoFromText('Fri 25 Dec 2026')).toBe('2026-12-25');
    expect(isoFromText('soon')).toBeNull();
  });

  it('pulls the booking, sailing, cut-offs and the licence condition out of the email', () => {
    const b = extractOffline(email.body, 'Orion Meridional Line');
    expect(b).toMatchObject({ kind: 'space_hold', bookingRef: 'ORN-HOLD-48213', vessel: 'Orion Vega', voyage: '28E', portOfLoading: 'INNSA', portOfDischarge: 'FRLEH', etd: '2026-12-25', eta: '2027-01-18', rate: 'USD 1,670 per container' });
    expect(b.cutoffs.map((c) => [c.kind, c.at])).toEqual([
      ['documentation', '2026-12-22T12:00'],
      ['vgm', '2026-12-23T18:00'],
      ['port', '2026-12-23T23:59'],
    ]);
    expect(b.conditions.join(' ')).toMatch(/export licence/);
    expect(email.from).toMatch(/\.example$/);
    expect(email.body).toMatch(/simulated email from a fictional company/);
  });
});

describe('sailings', () => {
  it('normalises Maersk ocean-products schedules', () => {
    const json = {
      oceanProducts: [
        {
          transportSchedules: [
            {
              departureDateTime: '2026-12-26T10:00:00',
              arrivalDateTime: '2027-01-20T06:00:00',
              transitTime: '36000',
              firstDepartureVessel: { vesselName: 'VESSEL TWO' },
              transportLegs: [{ transport: { carrierDepartureVoyageNumber: '252W', carrierServiceName: 'ME11' } }, { facilities: { startLocation: { UNLocationCode: 'MAPTM' } } }],
            },
            { departureDateTime: '2026-12-19T10:00:00', arrivalDateTime: '2027-01-12T06:00:00', firstDepartureVessel: { vesselName: 'VESSEL ONE' }, transportLegs: [] },
            { departureDateTime: '2026-12-20T10:00:00' },
          ],
        },
      ],
    };
    const s = normaliseSchedules(json);
    expect(s.map((x) => x.vessel)).toEqual(['VESSEL ONE', 'VESSEL TWO']);
    expect(s[1]).toMatchObject({ voyage: '252W', service: 'ME11', transitDays: 25, transshipments: ['MAPTM'] });
    expect(s[0].transitDays).toBe(24);
  });

  it('normalises DCSA point-to-point routes', () => {
    const json = [{ placeOfReceipt: { dateTime: '2026-12-19T00:00:00Z' }, placeOfDelivery: { dateTime: '2027-01-14T00:00:00Z' }, transitTime: 26, legs: [{ transport: { vesselName: 'DCSA SHIP', servicePartners: [{ carrierExportVoyageNumber: '001E' }] } }] }];
    expect(normaliseSchedules(json)).toEqual([{ vessel: 'DCSA SHIP', voyage: '001E', service: null, etd: '2026-12-19T00:00:00Z', eta: '2027-01-14T00:00:00Z', transitDays: 26, transshipments: [] }]);
  });

  it('labels samples as samples, with sample vessel names', () => {
    const r = sampleSailings('INNSA', 'FRLEH', NOW, 'No Maersk key on the server');
    expect(r.source).toBe('sample');
    expect(r.sailings.every((s) => s.vessel.startsWith('Sample vessel'))).toBe(true);
    expect(new Date(r.sailings[0].etd).getUTCDay()).toBe(5);
  });
});
