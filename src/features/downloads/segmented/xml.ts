/** Small XML reader and writer for DASH manifests; React Native has no DOMParser. */
export type XmlNode = {
  name: string;
  attrs: Record<string, string>;
  children: XmlNode[];
  text: string;
};

const TOKEN =
  /<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<!DOCTYPE[^>]*>|<!\[CDATA\[([\s\S]*?)\]\]>|<(\/?)([\w:.-]+)((?:\s+[\w:.-]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>|([^<]+)/g;
const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };

const decode = (s: string) =>
  s.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (all, e: string) => {
    if (e[0] !== '#') return ENTITIES[e] ?? all;
    const code = /^#x/i.test(e) ? Number.parseInt(e.slice(2), 16) : Number(e.slice(1));
    return code <= 0x10ffff ? String.fromCodePoint(code) : all;
  });
const encode = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export function parseXml(source: string): XmlNode {
  const root: XmlNode = { name: '', attrs: {}, children: [], text: '' };
  const stack = [root];
  for (const m of source.matchAll(TOKEN)) {
    const [, cdata, closing, name, rawAttrs, selfClosing, text] = m;
    const parent = stack[stack.length - 1]!;
    if (cdata !== undefined) parent.text += cdata;
    else if (text !== undefined) parent.text += decode(text);
    else if (name === undefined) continue;
    else if (closing) {
      if (stack.length === 1 || parent.name !== name) throw new Error(`Invalid XML near </${name}>`);
      stack.pop();
    } else {
      const node: XmlNode = { name, attrs: {}, children: [], text: '' };
      for (const a of rawAttrs!.matchAll(/([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) {
        node.attrs[a[1]!] = decode(a[2] ?? a[3] ?? '');
      }
      parent.children.push(node);
      if (!selfClosing) stack.push(node);
    }
  }
  if (stack.length !== 1 || !root.children[0]) throw new Error('Invalid XML: unexpected end');
  return root.children[0];
}

export function writeXml(node: XmlNode): string {
  const attrs = Object.entries(node.attrs).map(([k, v]) => ` ${k}="${encode(v)}"`).join('');
  const inner = encode(node.text.trim()) + node.children.map(writeXml).join('');
  return inner ? `<${node.name}${attrs}>${inner}</${node.name}>` : `<${node.name}${attrs}/>`;
}

export const childrenOf = (node: XmlNode, name: string) => node.children.filter((c) => c.name === name);
export const childOf = (node: XmlNode, name: string) => node.children.find((c) => c.name === name);
