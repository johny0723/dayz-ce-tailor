import { createHash } from 'node:crypto';
import type { MissionReport, Reference } from './model';
import { children, descendants, decodeXml, type XmlNode } from './xml';
const id = (value: string) => createHash('sha256').update(value).digest('hex').slice(0,24);
export function buildReferences(report: MissionReport, trees: Map<string,XmlNode>, files: Map<string,Buffer>): Reference[] {
  const definitions = new Map<string,string[]>();
  const key = (kind: string,name: string) => kind + ':' + name.toLowerCase();
  const define = (kind: string,name: string,target: string) => { if (name) definitions.set(key(kind,name),[...(definitions.get(key(kind,name)) ?? []),target]); };
  for (const type of report.types) define('class',type.name,type.id);
  for (const item of report.catalog ?? []) if (!definitions.has(key('class',item.name))) define('class',item.name,`catalog:${item.packageId}:${item.name}`);
  for (const source of report.sources.filter(s => s.status === 'active')) {
    const root = trees.get(source.path); if (!root) continue;
    const target = (node: XmlNode) => `${source.path}:${node.line}:${node.start}`;
    if (source.kind === 'prototypes') for (const node of children(root,'group')) define('prototype',node.attrs.name,target(node));
    if (source.kind === 'events') for (const node of children(root,'event')) define('event',node.attrs.name,target(node));
    if (source.kind === 'eventgroups') for (const node of children(root,'group')) define('eventgroup',node.attrs.name,target(node));
    if (source.kind === 'randompresets') for (const node of root.children) if (['cargo','attachments'].includes(node.name)) define('preset',node.name + '/' + node.attrs.name,target(node));
    if (source.kind === 'limits') for (const kind of ['category','tag','usage','value']) for (const node of descendants(root,kind)) define(kind,node.attrs.name,target(node));
    if (source.kind === 'userlimits') for (const [section,kind] of [['usageflags','usage'],['valueflags','value']]) for (const node of children(root.children.find(n => n.name === section),'user')) define(kind,'user/' + node.attrs.name,target(node));
  }
  const references: Reference[] = [];
  for (const source of report.sources.filter(s => s.status === 'active')) {
    const root = trees.get(source.path); if (!root) continue;
    const text = decodeXml(files.get(source.path)!).text;
    const add = (node: XmlNode,attribute: string,kind: Reference['kind'],route: Reference['route'],owner: string,target = node.attrs[attribute]) => {
      if (!target) return;
      const raw = text.slice(node.start,node.openEnd);
      const match = new RegExp(`\\b${attribute}\\s*=\\s*("[^"]*"|'[^']*')`).exec(raw);
      if (!match) return;
      const start = node.start + match.index + match[0].indexOf(match[1]) + 1;
      const targets = definitions.get(key(kind,target)) ?? [];
      references.push({ id: id(source.path + ':' + start),origin: { path: source.path,line: node.line },owner,target,kind,route,status: targets.length === 1 ? 'resolved' : targets.length > 1 ? 'ambiguous' : 'unresolved',targets,attribute,start,end: start + match[1].length - 2 });
    };
    const walk = (node: XmlNode,owner = source.path,route: Reference['route'] = 'loot') => {
      if (['type','group','event'].includes(node.name) && node.attrs.name) owner = node.attrs.name;
      if (node.name === 'cargo') route = 'cargo';
      if (node.name === 'attachments') route = 'attachments';
      if (node.name === 'dispatch') route = 'dispatch';
      if (['events','eventgroups','eventspawns'].includes(source.kind)) route = 'event';
      if (node.name === 'item') add(node,'name','class',route,owner);
      if (node.name === 'child' && route === 'event') add(node,'type','class',route,owner);
      if (node.name === 'proxy' && node.attrs.type) add(node,'type','class',route === 'dispatch' ? 'dispatch' : 'proxy',owner);
      if (node.name === 'proxy' && node.attrs.name) add(node,'name','prototype','proxy',owner);
      if (node.attrs.preset) add(node,'preset','preset',route,owner,node.name + '/' + node.attrs.preset);
      if (source.kind === 'spawnabletypes' && node.name === 'type') add(node,'name','class','loot',owner);
      if (source.kind === 'eventspawns' && node.name === 'event') add(node,'name','event','event',owner);
      if (source.kind === 'eventspawns' && node.attrs.group) add(node,'group','eventgroup','event',owner);
      if (source.kind === 'groups' && node.name === 'group') add(node,'name','prototype','loot',owner);
      if (['types','prototypes','userlimits'].includes(source.kind) && ['category','tag','usage','value'].includes(node.name)) {
        const kind = node.name as 'category' | 'tag' | 'usage' | 'value';
        if (node.attrs.name) add(node,'name',kind,'filter',owner);
        if (node.attrs.user) add(node,'user',kind,'filter',owner,'user/' + node.attrs.user);
      }
      for (const child of node.children) walk(child,owner,route);
    };
    walk(root);
    if (['spawnabletypes','randompresets','prototypes'].includes(source.kind)) {
      for (const node of descendants(root,'item').concat(descendants(root,'attachments'),descendants(root,'cargo'),descendants(root,'dispatch'),descendants(root,'proxy'))) {
        for (const attr of ['chance','dechance']) if (node.attrs[attr] !== undefined && (!node.attrs[attr].trim() || !Number.isFinite(Number(node.attrs[attr])) || Number(node.attrs[attr]) < 0 || Number(node.attrs[attr]) > 1)) report.problems.push({ severity: 'warning',code: 'CHANCE_RANGE',path: source.path,line: node.line,message: `${attr} musi mieścić się w zakresie 0–1. To parametr konkretnego losowania, nie globalna szansa spawnu.` });
      }
    }
  }
  const unresolved = new Map<string,Reference[]>();
  for (const ref of references) if (ref.status !== 'resolved') {
    const code = ref.kind + ':' + ref.target.toLowerCase(); unresolved.set(code,[...(unresolved.get(code) ?? []),ref]);
  }
  for (const refs of unresolved.values()) {
    const ref = refs[0];
    if (ref.kind === 'class') continue; // Class absence in CE is not evidence that the game class does not exist.
    report.problems.push({ severity: ref.status === 'ambiguous' ? 'warning' : 'info',code: ref.status === 'ambiguous' ? 'REFERENCE_AMBIGUOUS' : 'REFERENCE_UNRESOLVED',path: ref.origin.path,line: ref.origin.line,message: `${ref.kind} „${ref.target}”: ${refs.length} odwołań bez jednoznacznego celu w dostarczonych danych.` });
  }
  const missingClasses = new Set(references.filter(r => r.kind === 'class' && r.status === 'unresolved').map(r => r.target.toLowerCase()));
  if (missingClasses.size) report.problems.push({ severity: 'info',code: 'CLASS_CATALOG_INCOMPLETE',message: `${missingClasses.size} klas odwołań nie występuje w types ani dołączonych katalogach. Nie oznacza to nieistnienia klas w grze.` });
  return references;
}
