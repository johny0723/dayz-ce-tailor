import type { XmlNode } from './xml';

interface Patch { start: number; end: number; value: string }
const fields = ['flags','category','tag','usage','value'];
const signature = (node: XmlNode): string => JSON.stringify([node.name,Object.entries(node.attrs).sort(([a],[b]) => a.localeCompare(b)),node.text,node.children.map(signature)]);
const lineStart = (text: string,offset: number) => Math.max(text.lastIndexOf('\n',offset-1),text.lastIndexOf('\r',offset-1))+1;

/** Preserve unchanged nodes and the target's layout; remove a whole line only when it contains just the removed node. */
export function profilePatches(text: string,target: XmlNode,baseText: string,base: XmlNode): Patch[] {
  const edits: Patch[] = [];
  const eol = /\r\n|\n|\r/.exec(text)?.[0] ?? '\n';
  const prefix = (node: XmlNode) => text.slice(lineStart(text,node.start),node.start);
  const indent = target.children.map(prefix).find(s => /^[\t ]+$/.test(s)) ?? prefix(target)+'  ';
  const render = (node: XmlNode) => {
    const raw = baseText.slice(node.start,node.end);
    const baseIndent = baseText.slice(lineStart(baseText,node.start),node.start);
    return raw.replace(/\r\n|\r|\n/g,'\n').split('\n').map((line,i) => i && /^[\t ]*$/.test(baseIndent) && line.startsWith(baseIndent) ? indent+line.slice(baseIndent.length) : line).join(eol);
  };
  for (const field of fields) {
    const current = target.children.filter(n => n.name===field);
    const desired = base.children.filter(n => n.name===field);
    const remaining = [...desired];
    const obsolete: XmlNode[] = [];
    for (const node of current) {
      const match = remaining.findIndex(n => signature(n)===signature(node));
      if (match>=0) remaining.splice(match,1); else obsolete.push(node);
    }
    for (const node of obsolete) {
      const next = remaining.shift();
      if (next) edits.push({start:node.start,end:node.end,value:render(next)});
      else {
        const trailing = /^[\t ]*(?:\r\n|\n|\r)/.exec(text.slice(node.end));
        const standalone = /^[\t ]*$/.test(prefix(node)) && trailing;
        edits.push({start:standalone ? lineStart(text,node.start) : node.start,end:standalone ? node.end+trailing![0].length : node.end,value:''});
      }
    }
    if (!remaining.length) continue;
    const last = current.at(-1);
    if (last) {
      const multiline = /^[\t ]*$/.test(prefix(last));
      edits.push({start:last.end,end:last.end,value:(multiline ? eol+indent : '')+remaining.map(render).join(multiline ? eol+indent : '')});
    } else {
      const start = lineStart(text,target.closeStart);
      const multiline = /^[\t ]*$/.test(text.slice(start,target.closeStart));
      edits.push({start:multiline ? start : target.closeStart,end:multiline ? start : target.closeStart,value:multiline ? indent+remaining.map(render).join(eol+indent)+eol : remaining.map(render).join('')});
    }
  }
  // Several missing field groups can share an insertion point. Keep their intended order.
  const inserts = new Map<number,Patch>();
  return edits.filter(edit => {
    if (edit.start!==edit.end) return true;
    const previous = inserts.get(edit.start);
    if (previous) { previous.value+=edit.value;return false; }
    inserts.set(edit.start,edit);return true;
  });
}
