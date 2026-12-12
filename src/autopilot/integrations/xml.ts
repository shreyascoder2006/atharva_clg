/**
 * A small XML reader for the files the connectors import (Tally exports). Elements,
 * attributes, text, CDATA, comments and the five named entities plus numeric ones.
 * No DTDs, no namespaces beyond keeping prefixed names as written. Runs anywhere,
 * so tests need no DOM.
 */
export interface XmlNode {
  name: string;
  attrs: Record<string, string>;
  children: XmlNode[];
  text: string;
}

export class XmlError extends Error {}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };

export function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] === '#') {
      const code = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : m;
    }
    return ENTITIES[e.toLowerCase()] ?? m;
  });
}

/** Parse a document and return its root element. Throws XmlError on malformed input. */
export function parseXml(src: string): XmlNode {
  const s = src.replace(/^\uFEFF/, '');
  let i = 0;
  const root: XmlNode = { name: '#document', attrs: {}, children: [], text: '' };
  const stack: XmlNode[] = [root];
  while (i < s.length) {
    const lt = s.indexOf('<', i);
    const top = stack[stack.length - 1];
    if (lt === -1) {
      top.text += decodeEntities(s.slice(i));
      break;
    }
    if (lt > i) top.text += decodeEntities(s.slice(i, lt));
    if (s.startsWith('<!--', lt)) {
      const end = s.indexOf('-->', lt + 4);
      if (end === -1) throw new XmlError('Unclosed comment');
      i = end + 3;
    } else if (s.startsWith('<![CDATA[', lt)) {
      const end = s.indexOf(']]>', lt + 9);
      if (end === -1) throw new XmlError('Unclosed CDATA section');
      top.text += s.slice(lt + 9, end);
      i = end + 3;
    } else if (s.startsWith('<?', lt) || s.startsWith('<!', lt)) {
      const end = s.indexOf('>', lt);
      if (end === -1) throw new XmlError('Unclosed declaration');
      i = end + 1;
    } else if (s[lt + 1] === '/') {
      const end = s.indexOf('>', lt);
      if (end === -1) throw new XmlError('Unclosed end tag');
      const name = s.slice(lt + 2, end).trim();
      const open = stack.pop();
      if (!open || open.name !== name) throw new XmlError(`Mismatched </${name}>`);
      i = end + 1;
    } else {
      // Find the end of the tag, skipping quoted attribute values.
      let j = lt + 1;
      let quote: string | null = null;
      for (; j < s.length; j++) {
        const c = s[j];
        if (quote) {
          if (c === quote) quote = null;
        } else if (c === '"' || c === "'") quote = c;
        else if (c === '>') break;
      }
      if (j >= s.length) throw new XmlError('Unclosed start tag');
      const raw = s.slice(lt + 1, j);
      const selfClosing = raw.endsWith('/');
      const body = selfClosing ? raw.slice(0, -1) : raw;
      const name = body.match(/^\s*([^\s/>]+)/)?.[1];
      if (!name) throw new XmlError('Empty tag name');
      const attrs: Record<string, string> = {};
      for (const m of body.slice(body.indexOf(name) + name.length).matchAll(/([^\s=]+)\s*=\s*("([^"]*)"|'([^']*)')/g)) attrs[m[1]] = decodeEntities(m[3] ?? m[4] ?? '');
      const node: XmlNode = { name, attrs, children: [], text: '' };
      top.children.push(node);
      if (!selfClosing) stack.push(node);
      i = j + 1;
    }
  }
  if (stack.length !== 1) throw new XmlError(`Unclosed <${stack[stack.length - 1].name}>`);
  const el = root.children[0];
  if (!el) throw new XmlError('No root element');
  return el;
}

/** Every descendant element with this name, in document order. */
export function findAll(node: XmlNode, name: string): XmlNode[] {
  const out: XmlNode[] = [];
  const walk = (n: XmlNode) => {
    for (const c of n.children) {
      if (c.name === name) out.push(c);
      walk(c);
    }
  };
  walk(node);
  return out;
}

/** The trimmed text of the first descendant with any of these names (in that order of preference). */
export function textOf(node: XmlNode | undefined, ...names: string[]): string | null {
  if (!node) return null;
  for (const n of names) {
    const v = findAll(node, n)[0]?.text.trim();
    if (v) return v;
  }
  return null;
}

/** Text from bytes: UTF-16 (Tally's default export encoding) or UTF-8, by BOM. */
export function decodeBytes(buf: ArrayBuffer): string {
  const b = new Uint8Array(buf);
  if (b[0] === 0xff && b[1] === 0xfe) return new TextDecoder('utf-16le').decode(b);
  if (b[0] === 0xfe && b[1] === 0xff) return new TextDecoder('utf-16be').decode(b);
  return new TextDecoder('utf-8').decode(b);
}
