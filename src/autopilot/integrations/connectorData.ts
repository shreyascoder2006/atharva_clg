/**
 * What each connector shows for one request record, worked out the same way by the
 * engine (for its log lines) and by the connector window (for the screen), so the two
 * always agree. Pure.
 */
import { PROVIDER_BY_ID } from '@/data/providers';
import { oceanView, partnerIdentity } from '../portals';
import type { GateRequest } from '../script';
import type { OutboundRequest } from '../store';
import { hashSeed } from '../transport';
import type { ShipmentIntent } from '../types';
import { spaceHoldEmail, type Email } from './booking';
import { ewayBill, vehicleChecks, type EwayBill, type VehicleCheck } from './roadChecks';
import type { ImportedInvoice } from './tally';

/** The transporter's trucks checked on VAHAN, and the e-way bill drafted for them. */
export function roadChecksFor(record: OutboundRequest, intent: ShipmentIntent, invoice: ImportedInvoice | null, licenceHeld: boolean): { vehicles: VehicleCheck[]; eway: EwayBill } {
  const vehicles = vehicleChecks(record, record.reply?.at ?? record.sentAt);
  return { vehicles, eway: ewayBill({ intent, invoice, record, vehicles, licenceHeld }) };
}

/** The carrier's space-hold email for a quoted ocean request: what their sales desk would send. */
export function carrierEmailFor(record: OutboundRequest, request: GateRequest | null, intent: ShipmentIntent): Email {
  const provider = PROVIDER_BY_ID[record.providerId];
  const v = oceanView(record, request, intent, 'reply');
  const who = partnerIdentity(provider, 'ocean', record.providerName);
  const prefix = (who.wordmark.replace(/[^A-Za-z]/g, '').slice(0, 3) || 'BKG').toUpperCase();
  return spaceHoldEmail({
    carrier: provider?.name ?? record.providerName,
    host: who.host,
    ourRef: v.ref,
    bookingRef: `${prefix}-${v.licenceFlag ? 'HOLD' : 'BKG'}-${10_000 + (hashSeed(`${record.id}:booking`) % 90_000)}`,
    vessel: v.vessel,
    voyage: v.voyage,
    pol: { code: v.pol.locode, name: v.pol.name },
    pod: { code: v.pod.locode, name: v.pod.name },
    etd: v.etd,
    eta: v.eta,
    equipment: v.equipment ? `${v.equipment.count} × ${v.equipment.label} (${v.equipment.iso})` : 'Break-bulk, as quoted',
    rate: v.quote ? `USD ${v.quote.priceUsd.toLocaleString('en-US')} per ${v.quote.per}` : null,
    licenceHeld: v.licenceFlag,
    receivedAt: record.reply?.at ?? record.sentAt,
  });
}
