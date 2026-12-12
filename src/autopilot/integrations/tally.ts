/**
 * TallyPrime → One Platform: read a sales voucher exported from Tally as XML, so the
 * invoice never has to be typed again (PS 1, asks 8.1 and 8.4: the exporter's own
 * accounting system, by controlled file import).
 *
 * TallyPrime exports vouchers as an <ENVELOPE> of <TALLYMESSAGE><VOUCHER> elements, with
 * each line under <ALLINVENTORYENTRIES.LIST> (some exports use <INVENTORYENTRIES.LIST>).
 * The same XML is what Tally's own HTTP interface returns, so a live connector can reuse
 * this parser. Pure: it uses the small XML reader in xml.ts, so it runs in tests too.
 *
 * The demo file (`sampleTallyXml`) is generated for the brief and is fictional: buyer,
 * values and voucher numbers are visibly demo data.
 */
import type { Answers, ShipmentIntent } from '../types';
import { DEMO_EXPORTER } from '../compliance/rules';
import { findAll, parseXml, textOf, XmlError, type XmlNode } from './xml';

export interface InvoiceLine {
  name: string;
  hsn: string | null;
  quantity: number;
  unit: string;
  /** Rate per unit in the invoice currency. */
  rate: number;
  amount: number;
}

export interface ImportedInvoice {
  source: 'tally';
  fileName: string;
  company: string | null;
  voucherType: string;
  voucherNo: string;
  /** ISO date, YYYY-MM-DD. */
  date: string;
  buyer: string;
  buyerCountry: string | null;
  /** ISO 4217, e.g. "USD", or "INR" when the voucher has no foreign amounts. */
  currency: string;
  /** Rate of exchange to INR, when the voucher carries one. */
  fxToInr: number | null;
  lines: InvoiceLine[];
  total: number;
  totalInr: number | null;
  /** Fields the parser expected but did not find, for the preview. */
  missing: string[];
}

export class TallyParseError extends Error {}

const SYMBOL_CURRENCY: Record<string, string> = { $: 'USD', '€': 'EUR', '£': 'GBP', '¥': 'JPY', '₹': 'INR', 'Rs.': 'INR', AED: 'AED', USD: 'USD', EUR: 'EUR' };

/** "4,200.00" → 4200. Tally writes Indian grouping ("43,73,200.00") as well. */
const num = (s: string) => Number(s.replace(/[^\d.-]/g, '')) || 0;

/**
 * A Tally amount or rate: "-1240000.00", "$ 4,200.00/MT", or a foreign amount with its
 * conversion, "$ 26,88,000.00 @ ₹ 84.10/$ = ₹ 22,60,60,800.00".
 */
export function parseTallyAmount(raw: string | null | undefined): { value: number; currency: string; fx: number | null; inr: number | null; per: string | null } {
  const s = (raw ?? '').trim();
  if (!s) return { value: 0, currency: 'INR', fx: null, inr: null, per: null };
  const [left, right] = s.split('=');
  const [amountPart, fxPart] = left.split('@');
  const sym = amountPart.match(/^\s*-?\s*([^\d\s.,-]+)/)?.[1]?.trim() ?? '';
  const per = amountPart.match(/\/\s*([A-Za-z.]+)\s*$/)?.[1] ?? null;
  const value = Math.abs(num(amountPart.replace(/\/.*$/, '')));
  const fx = fxPart ? num(fxPart.replace(/\/.*$/, '')) || null : null;
  const inr = right ? Math.abs(num(right)) : null;
  return { value, currency: SYMBOL_CURRENCY[sym] ?? (sym ? sym : 'INR'), fx, inr, per };
}

/** " 640 MT" → { quantity: 640, unit: "MT" }. */
export function parseTallyQty(raw: string | null | undefined): { quantity: number; unit: string } {
  const m = (raw ?? '').trim().match(/^(-?[\d,.]+)\s*(.*)$/);
  return m ? { quantity: Math.abs(num(m[1])), unit: m[2].trim() || 'nos' } : { quantity: 0, unit: 'nos' };
}

const text = (el: XmlNode | undefined, ...tags: string[]) => textOf(el, ...tags);

/** "20261210" → "2026-12-10". */
function tallyDate(s: string | null): string {
  const m = s?.match(/^(\d{4})(\d{2})(\d{2})$/);
  return m ? `${m[1]}-${m[2]}-${m[3]}` : (s ?? '');
}

/**
 * Parse the first sales voucher in a Tally XML export. Throws TallyParseError with a
 * message a person can act on when the file is not a Tally voucher export.
 */
export function parseTallyXml(xml: string, fileName = 'tally-export.xml'): ImportedInvoice {
  let doc: XmlNode;
  try {
    doc = parseXml(xml);
  } catch (e) {
    throw new TallyParseError(`This file is not valid XML${e instanceof XmlError ? ` (${e.message})` : ''}. Export the voucher from Tally as XML (Data Interchange).`);
  }
  const vouchers = findAll(doc, 'VOUCHER');
  if (!vouchers.length) throw new TallyParseError('No vouchers found. In Tally, export the sales invoice as XML.');
  const v = vouchers.find((x) => /sales|export/i.test(x.attrs.VCHTYPE ?? text(x, 'VOUCHERTYPENAME') ?? '')) ?? vouchers[0];

  const lineEls = [...findAll(v, 'ALLINVENTORYENTRIES.LIST'), ...findAll(v, 'INVENTORYENTRIES.LIST')];
  let currency = 'INR';
  let fx: number | null = null;
  let totalInr = 0;
  let haveInr = false;
  const lines: InvoiceLine[] = lineEls.map((le) => {
    const amount = parseTallyAmount(text(le, 'AMOUNT'));
    const rate = parseTallyAmount(text(le, 'RATE'));
    const qty = parseTallyQty(text(le, 'BILLEDQTY', 'ACTUALQTY'));
    if (amount.currency !== 'INR') currency = amount.currency;
    if (amount.fx) fx = amount.fx;
    if (amount.inr != null) {
      totalInr += amount.inr;
      haveInr = true;
    }
    return {
      name: text(le, 'STOCKITEMNAME') ?? 'Item',
      hsn: text(le, 'GSTHSNCODE', 'HSNCODE', 'GSTHSNNAME'),
      quantity: qty.quantity,
      unit: rate.per ?? qty.unit,
      rate: rate.value,
      amount: amount.value,
    };
  });
  if (!lines.length) throw new TallyParseError('The voucher has no item lines. Export an item invoice, not an accounting voucher.');

  const total = lines.reduce((a, l) => a + l.amount, 0);
  const buyer = text(v, 'BASICBUYERNAME', 'PARTYNAME', 'PARTYLEDGERNAME') ?? '';
  const voucherNo = text(v, 'VOUCHERNUMBER') ?? '';
  const date = tallyDate(text(v, 'DATE'));
  const missing = [!voucherNo && 'Voucher number', !date && 'Date', !buyer && 'Buyer', lines.some((l) => !l.hsn) && 'HSN code on every line'].filter(Boolean) as string[];
  return {
    source: 'tally',
    fileName,
    company: text(doc, 'SVCURRENTCOMPANY'),
    voucherType: v.attrs.VCHTYPE ?? text(v, 'VOUCHERTYPENAME') ?? 'Sales',
    voucherNo,
    date,
    buyer,
    buyerCountry: text(v, 'COUNTRYOFRESIDENCE', 'BASICBUYERCOUNTRY'),
    currency,
    fxToInr: fx,
    lines,
    total,
    totalInr: haveInr ? totalInr : fx ? Math.round(total * fx) : currency === 'INR' ? total : null,
    missing,
  };
}

/* --- The demo file ------------------------------------------------------------------- */

const INR = (n: number) => n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const USD = (n: number) => n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** The demo's exchange rate. A demo value, not a published rate. */
export const DEMO_FX = 84.1;

/**
 * A fictional Tally XML export of this brief's commercial invoice, in TallyPrime's
 * voucher-export shape. Two lines, split 64/36 by weight; demo prices; demo buyer.
 */
export function sampleTallyXml(intent: ShipmentIntent, answers: Answers = {}, issuedAt = Date.now()): { fileName: string; xml: string } {
  const tonnes = intent.quantity?.value ?? 20;
  const controlled = intent.cargoCategory === 'defence_military';
  const what = intent.commodity.replace(/^\w/, (c) => c.toUpperCase());
  const a = Math.round(tonnes * 0.64);
  const b = Math.max(0, tonnes - a);
  const lines = [
    { name: `${what}, assemblies${controlled ? ' (controlled)' : ''}`, qty: a, rate: 4200 },
    { name: `${what}, spares and tooling${controlled ? ' (controlled)' : ''}`, qty: b, rate: 2800 },
  ].filter((l) => l.qty > 0);
  const d = new Date(issuedAt);
  const ymd = `${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, '0')}${String(d.getUTCDate()).padStart(2, '0')}`;
  const fy = d.getUTCMonth() >= 3 ? d.getUTCFullYear() : d.getUTCFullYear() - 1;
  const voucherNo = `SPS/EXP/${String(fy).slice(2)}-${String(fy + 1).slice(2)}/0142`;
  const buyer = intent.destination?.country === 'FR' ? 'Ateliers Lutèce Industrie SAS (demo)' : 'Overseas Buyer Ltd (demo)';
  const country = intent.destination?.country === 'FR' ? 'France' : (intent.destination?.name ?? 'Overseas');
  const amt = (usd: number) => `$ ${USD(usd)} @ ₹ ${DEMO_FX.toFixed(2)}/$ = ₹ ${INR(usd * DEMO_FX)}`;
  const total = lines.reduce((s, l) => s + l.qty * l.rate, 0);
  const items = lines
    .map(
      (l) => `      <ALLINVENTORYENTRIES.LIST>
       <STOCKITEMNAME>${l.name}</STOCKITEMNAME>
       <ISDEEMEDPOSITIVE>No</ISDEEMEDPOSITIVE>
       <RATE>$ ${USD(l.rate)}/MT</RATE>
       <AMOUNT>${amt(l.qty * l.rate)}</AMOUNT>
       <ACTUALQTY> ${l.qty} MT</ACTUALQTY>
       <BILLEDQTY> ${l.qty} MT</BILLEDQTY>
      </ALLINVENTORYENTRIES.LIST>`,
    )
    .join('\n');
  const xml = `<ENVELOPE>
 <HEADER>
  <TALLYREQUEST>Import Data</TALLYREQUEST>
 </HEADER>
 <BODY>
  <IMPORTDATA>
   <REQUESTDESC>
    <REPORTNAME>Vouchers</REPORTNAME>
    <STATICVARIABLES>
     <SVCURRENTCOMPANY>${DEMO_EXPORTER.name}</SVCURRENTCOMPANY>
    </STATICVARIABLES>
   </REQUESTDESC>
   <REQUESTDATA>
    <TALLYMESSAGE xmlns:UDF="TallyUDF">
     <VOUCHER VCHTYPE="Sales" ACTION="Create">
      <DATE>${ymd}</DATE>
      <VOUCHERTYPENAME>Sales</VOUCHERTYPENAME>
      <VOUCHERNUMBER>${voucherNo}</VOUCHERNUMBER>
      <PARTYLEDGERNAME>${buyer}</PARTYLEDGERNAME>
      <BASICBUYERNAME>${buyer}</BASICBUYERNAME>
      <COUNTRYOFRESIDENCE>${country}</COUNTRYOFRESIDENCE>
      <BASICFINALDESTINATION>${intent.destination?.name ?? ''}</BASICFINALDESTINATION>
      <NARRATION>Incoterm ${answers.incoterm ?? 'to be agreed'}. Demo invoice, fictional values.</NARRATION>
${items}
      <LEDGERENTRIES.LIST>
       <LEDGERNAME>${buyer}</LEDGERNAME>
       <ISDEEMEDPOSITIVE>Yes</ISDEEMEDPOSITIVE>
       <AMOUNT>-${amt(total)}</AMOUNT>
      </LEDGERENTRIES.LIST>
     </VOUCHER>
    </TALLYMESSAGE>
   </REQUESTDATA>
  </IMPORTDATA>
 </BODY>
</ENVELOPE>
`;
  return { fileName: `Tally_${voucherNo.replace(/\//g, '-')}.xml`, xml };
}

/** "USD 36,96,000" style, in the invoice's own currency. */
export function invoiceMoney(inv: Pick<ImportedInvoice, 'currency'>, n: number): string {
  const sym = inv.currency === 'USD' ? '$' : inv.currency === 'EUR' ? '€' : inv.currency === 'INR' ? '₹' : `${inv.currency} `;
  return `${sym}${n.toLocaleString(inv.currency === 'INR' ? 'en-IN' : 'en-US', { maximumFractionDigits: 0 })}`;
}
