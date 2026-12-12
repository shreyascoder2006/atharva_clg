/**
 * Shipment Autopilot: the shapes everything else agrees on.
 *
 * The intent schema is zod so the same definition validates the server's structured
 * output, the client's response check and the offline parser's result. Keep it free of
 * anything browser- or SDK-specific: `server/parseRequirement.ts` imports it too.
 */
import { z } from 'zod';

export const CARGO_CATEGORIES = ['general', 'defence_military', 'explosives', 'hazardous', 'perishable', 'pharma'] as const;
export type CargoCategory = (typeof CARGO_CATEGORIES)[number];

export const SERVICES = [
  'first_mile_transport',
  'export_customs',
  'ocean_freight',
  'air_freight',
  'import_customs',
  'on_carriage',
  'destination_warehousing',
] as const;
export type Service = (typeof SERVICES)[number];

export const MISSING_FIELDS = [
  'commodity',
  'quantity',
  'origin',
  'destination',
  'mainMode',
  'equipmentType_or_HS',
  'containerisable',
  'containsExplosives',
  'readyDate',
  'incoterm',
  'buyerAndEndUser',
  'warehouseDuration',
] as const;
export type MissingField = (typeof MISSING_FIELDS)[number];

export const PLACE_KINDS = ['warehouse', 'factory', 'city', 'port', 'airport'] as const;
export const MODES = ['sea', 'air', 'road', 'rail'] as const;
export const ON_CARRIAGE = ['inland_waterway_seine', 'road', 'rail'] as const;
export type OnCarriageMode = (typeof ON_CARRIAGE)[number];

export const PlaceSchema = z.object({
  name: z.string().describe('Place name as a person would write it, e.g. "Rajkot" or "Nhava Sheva (JNPT)"'),
  region: z.string().nullable().describe('State, province or region, e.g. "Gujarat"'),
  country: z.string().describe('ISO 3166-1 alpha-2 country code, e.g. "IN"'),
  kind: z.enum(PLACE_KINDS),
  locode: z.string().nullable().describe('UN/LOCODE without the space, e.g. "INNSA", when known'),
  assumed: z.boolean().describe('True when inferred rather than stated by the user'),
});
export type Place = z.infer<typeof PlaceSchema>;

export const PortSchema = PlaceSchema.extend({
  alternatives: z.array(z.string()).describe('Other UN/LOCODEs the user might have meant'),
});
export type Port = z.infer<typeof PortSchema>;

export const ShipmentIntentSchema = z.object({
  commodity: z.string().describe('What is shipped, singular and lower case, e.g. "defence equipment"'),
  cargoCategory: z.enum(CARGO_CATEGORIES),
  quantity: z
    .object({ value: z.number().describe('Quantity in metric tonnes'), unit: z.enum(['t']) })
    .nullable(),
  origin: PlaceSchema.nullable(),
  exportPort: PortSchema.nullable(),
  mainMode: z.enum(MODES).nullable(),
  destination: PlaceSchema.nullable(),
  importPort: PortSchema.nullable(),
  onCarriage: z
    .object({ options: z.array(z.enum(ON_CARRIAGE)), chosen: z.enum(ON_CARRIAGE).nullable() })
    .nullable(),
  services: z.array(z.enum(SERVICES)),
  warehousing: z
    .object({
      region: z.string(),
      nearFactory: z.boolean(),
      durationDays: z.number().nullable(),
    })
    .nullable(),
  missing: z.array(z.enum(MISSING_FIELDS)),
  notes: z.array(z.string()).describe('Short notes on assumptions and ambiguities, for the user'),
});
export type ShipmentIntent = z.infer<typeof ShipmentIntentSchema>;

export const EQUIPMENT_TYPES = ['vehicles', 'electronics', 'spares', 'ammunition'] as const;
export type EquipmentType = (typeof EQUIPMENT_TYPES)[number];
export const INCOTERMS = ['FOB', 'CIF', 'DAP'] as const;
export type Incoterm = (typeof INCOTERMS)[number];

/** Answers to the follow-up chips. Every field is optional: a question can be skipped. */
export const AnswersSchema = z.object({
  equipmentType: z.enum(EQUIPMENT_TYPES).nullable().optional(),
  cargoForm: z.enum(['container', 'out_of_gauge']).nullable().optional(),
  containsExplosives: z.boolean().nullable().optional(),
  readyDate: z.string().nullable().optional(),
  incoterm: z.enum(INCOTERMS).nullable().optional(),
  onCarriage: z.enum(ON_CARRIAGE).nullable().optional(),
  warehouseDays: z.number().nullable().optional(),
});
export type Answers = z.infer<typeof AnswersSchema>;

export const ParseRequestSchema = z.object({ text: z.string().min(1).max(4000), answers: AnswersSchema.optional() });
export type ParseRequest = z.infer<typeof ParseRequestSchema>;

/** What the server route returns. Errors are typed so the client can say what happened. */
export type ParseResponse =
  | { ok: true; intent: ShipmentIntent; source: 'claude' }
  | { ok: false; error: 'no_credentials' | 'refusal' | 'max_tokens' | 'invalid_output' | 'rate_limited' | 'api_error' | 'bad_request'; message: string };

/* --- Plan ----------------------------------------------------------------------------- */

export const STAGE_IDS = ['understand', 'consignment', 'compliance', 'first_mile', 'export_customs', 'ocean', 'destination', 'warehousing', 'wrap_up'] as const;
export type StageId = (typeof STAGE_IDS)[number];

/** One approval gate per party type: every outside send needs its own click. */
export const GATE_IDS = ['first_mile', 'export_customs', 'ocean', 'import_customs', 'on_carriage', 'warehousing'] as const;
export type GateId = (typeof GATE_IDS)[number];

export type ProviderCategory = 'transporter' | 'customs_broker' | 'forwarder' | 'shipping_line' | 'warehouse' | 'barge';

export type Units = { kind: 'container20'; count: number; perUnitT: number } | { kind: 'breakbulk'; count: null; perUnitT: null };

export interface Stage {
  id: StageId;
  title: string;
  /** Whether anything leaves the platform in this stage. */
  gates: GateId[];
}

export interface Plan {
  tonnes: number;
  units: Units;
  stages: Stage[];
  /** Controlled cargo: can be quoted, never booked while blocking items are open. */
  controlled: boolean;
  onCarriage: OnCarriageMode | null;
}
