import { SaxesParser } from 'saxes';
export interface XmlNode {
  name: string; attrs: Record<string, string>; children: XmlNode[]; text: string;
  start: number; openEnd: number; closeStart: number; end: number; line: number;
}
export function decodeXml(bytes: Buffer): { text: string; encoding: 'utf8' | 'utf16le' | 'utf16be' | 'unsupported'; bom: boolean } {
  let encoding: 'utf8' | 'utf16le' | 'utf16be' = 'utf8';
  let bom = false;
  if (bytes[0] === 255 && bytes[1] === 254) { encoding = 'utf16le'; bom = true; }
  else if (bytes[0] === 254 && bytes[1] === 255) { encoding = 'utf16be'; bom = true; }
  else if (bytes[0] === 239 && bytes[1] === 187 && bytes[2] === 191) bom = true;
  else if (bytes[0] === 60 && bytes[1] === 0) encoding = 'utf16le';
  else if (bytes[0] === 0 && bytes[1] === 60) encoding = 'utf16be';
  const text = new TextDecoder(encoding === 'utf8' ? 'utf-8' : encoding === 'utf16be' ? 'utf-16be' : 'utf-16le', { fatal: true }).decode(bytes);
  const declared = /<\?xml[^>]*encoding\s*=\s*["']([^"']+)["']/i.exec(text)?.[1].toLowerCase();
  if (declared && !['utf-8', 'utf8', 'utf-16', 'utf-16le', 'utf-16be', 'us-ascii'].includes(declared)) return { text, encoding: 'unsupported', bom };
  return { text, encoding, bom };
}
export function encodeXml(text: string, encoding: ReturnType<typeof decodeXml>['encoding'], bom: boolean): Buffer {
  if (encoding === 'unsupported') throw new Error('Nieobsługiwane kodowanie: zapis zablokowany.');
  let bytes = Buffer.from(text, encoding === 'utf8' ? 'utf8' : 'utf16le');
  if (encoding === 'utf16be') bytes = bytes.swap16();
  return bom ? Buffer.concat([encoding === 'utf8' ? Buffer.from([239,187,191]) : encoding === 'utf16be' ? Buffer.from([254,255]) : Buffer.from([255,254]), bytes]) : bytes;
}
export function parseXml(text: string): XmlNode {
  // Saxes never resolves external entities. Reject DTDs altogether before parsing.
  const parser = new SaxesParser({ xmlns: false, position: true });
  const lineStarts = [0];
  for (const match of text.matchAll(/\r\n|\r|\n/g)) lineStarts.push(match.index! + match[0].length);
  const lineAt = (offset: number) => {
    let low = 0,high = lineStarts.length;
    while (low < high) { const mid = Math.floor((low + high) / 2); if (lineStarts[mid] <= offset) low = mid + 1; else high = mid; }
    return low;
  };
  const stack: XmlNode[] = [];
  let root: XmlNode | undefined;
  let start = 0;
  parser.on('doctype', () => { throw new Error('DTD i encje zewnętrzne nie są obsługiwane.'); });
  parser.on('opentagstart', () => { start = text.lastIndexOf('<', parser.position - 1); });
  parser.on('opentag', tag => {
    const node: XmlNode = { name: tag.name, attrs: tag.attributes as Record<string,string>, children: [], text: '', start, openEnd: parser.position, closeStart: parser.position, end: parser.position, line: lineAt(start) };
    stack.at(-1)?.children.push(node);
    root ??= node;
    stack.push(node);
  });
  parser.on('text', value => { if (stack.length) stack.at(-1)!.text += value; });
  parser.on('cdata', value => { if (stack.length) stack.at(-1)!.text += value; });
  parser.on('closetag', tag => {
    const node = stack.pop()!;
    node.end = parser.position;
    node.closeStart = tag.isSelfClosing ? node.openEnd : text.lastIndexOf('</', parser.position - 1);
  });
  parser.on('error', error => { throw error; });
  parser.write(text).close();
  if (!root) throw new Error('Pusty dokument XML.');
  return root;
}
export function children(node: XmlNode | undefined, name: string): XmlNode[] { return node?.children.filter(child => child.name === name) ?? []; }
export function child(node: XmlNode | undefined, name: string): XmlNode | undefined { return children(node, name)[0]; }
export function descendants(node: XmlNode, name: string): XmlNode[] {
  const result: XmlNode[] = [];
  const visit = (item: XmlNode) => { if (item.name === name) result.push(item); item.children.forEach(visit); };
  visit(node); return result;
}
