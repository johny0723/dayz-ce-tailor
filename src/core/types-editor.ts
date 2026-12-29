import { children,decodeXml,encodeXml,parseXml,type XmlNode } from './xml';
import type { Snapshot } from './model';
import { isRuntimeFile } from './runtime-path';
import { relativePath } from './paths';

export interface Change {
  file:string;
  index:number;
  fields:Record<string,string>;
  name?:string;
  copy?:{file:string;index:number};
  remove?:boolean;
  register?:boolean;
}
export interface Entry {
  file:string;index:number;line:number;name:string;active:boolean;fields:Record<string,string>;
}
export const numbers=['nominal','min','lifetime','restock','cost','quantmin','quantmax'];
export const flags=['count_in_cargo','count_in_hoarder','count_in_map','count_in_player','crafted','deloot'];
export const lists=['category','usage','value','tag'];
export function fieldsOf(node:XmlNode){
  const fields:Record<string,string>={};
  for(const n of node.children){
    if(numbers.includes(n.name)) fields[n.name]=n.text.trim();
    if(n.name==='flags') for(const f of flags) if(n.attrs[f]!=null) fields[f]=n.attrs[f];
    if(lists.includes(n.name)){
      const value=n.attrs.user!=null?'user:'+n.attrs.user:n.attrs.name;
      if(value!=null) fields[n.name]=[fields[n.name],value].filter(Boolean).join('|');
    }
  }
  return fields;
}
export function typesIndex(snapshot:Snapshot){
  const entries:Entry[]=[], files:string[]=[], issues:string[]=[];
  const groups:Record<string,string[]>={};
  const options:Record<string,string[]>={category:[],usage:[],value:[],tag:[]};
  const order=new Map<string,number>([['db/types.xml',0]]);
  for(const [file,b] of snapshot.files){
    if(!/^cfg(economycore|limitsdefinition(user)?)\.xml$/i.test(file)) continue;
    try{
      const root=parseXml(decodeXml(b).text);
      for(const ce of children(root,'ce')) for(const f of children(ce,'file')){
        const key=[ce.attrs.folder,f.attrs.name].filter(Boolean).join('/').replaceAll('\\','/').toLowerCase();
        if(f.attrs.type==='types'){
          if(order.has(key))issues.push('Wielokrotna rejestracja · '+key);
          order.set(key,order.size);
        }else if(snapshot.files.has(key)&&decodeXml(snapshot.files.get(key)!).text.includes('<types>'))issues.push('Błędny typ rejestracji · '+key);
      }
      for(const group of root.children) for(const n of group.children){
        const key=n.name==='user'?group.name.replace(/flags$/,''):n.name;
        if(n.name==='user')groups[key+':'+n.attrs.name]=n.children.map(item=>item.attrs.name);
        if(lists.includes(key)&&n.attrs.name)options[key].push((n.name==='user'?'user:':'')+n.attrs.name);
      }
    }catch(e){issues.push(file+' '+String(e));}
  }
  for(const source of snapshot.report.sources){
    const file=source.path;
    if(isRuntimeFile(file)||source.scope==='package'||!file.toLowerCase().endsWith('.xml'))continue;
    const bytes=snapshot.files.get(file)!;
    if(source.kind!=='types'&&!bytes.subarray(0,8192).toString().replaceAll('\0','').includes('<types')&&source.status!=='inactive')continue;
    try{
      const root=parseXml(decodeXml(bytes).text);
      if(root.name!=='types')continue;
      files.push(file);
      const active=order.has(file.toLowerCase());
      if(!active) issues.push('Unlinked · '+file);
      children(root,'type').forEach((node,index)=>entries.push({file,index,line:node.line,name:node.attrs.name??'',active,fields:fieldsOf(node)}));
    }catch(e){issues.push(file+' '+String(e));}
  }
  entries.sort((a,b)=>(order.get(a.file.toLowerCase())??Infinity)-(order.get(b.file.toLowerCase())??Infinity));
  for(const key of lists){
    if(!options[key].length)issues.push('Brak słownika · '+key);
    options[key]=[...new Set(options[key])].sort();
  }
  return {entries,files,issues,options,groups};
}

const escapeXml=(s:string)=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('"','&quot;').replaceAll("'",'&apos;');
export function patchTypes(bytes:Buffer,changes:Change[],files=new Map<string,Buffer>()){
  const {text,encoding,bom}=decodeXml(bytes);
  const root=parseXml(text);
  const edits:{start:number;end:number;value:string}[]=[];
  function edit(start:number,end:number,value:string){edits.push({start,end,value});}
  const indent=(pos:number)=>text.slice(text.lastIndexOf('\n',pos-1)+1,pos).match(/^[ \t]*/)![0];
  const nl=text.includes('\r\n')?'\r\n':'\n';
  const expanded=new Map<XmlNode,string[]>();
  function append(node:XmlNode,xml:string){
    const last=node.children.at(-1);
    const prefix=nl+(last?indent(last.start):indent(node.start)+'    ');
    if(text.slice(node.start,node.openEnd).endsWith('/>')){
      if(!expanded.has(node))expanded.set(node,[]);
      expanded.get(node)!.push(prefix+xml);
      return;
    }
    const at=last?.end??node.openEnd;
    edit(at,at,prefix+xml+(last?'':nl+indent(node.start)));
  }
  function remove(n:XmlNode){
    const before=text.slice(0,n.start).match(/(?:^|\n)[ \t]*$/)?.[0];
    const after=text.slice(n.end).match(/^[ \t]*\r?\n/)?.[0];
    if(before&&after)edit(n.start-before.replace('\n','').length,n.end+after.length,'');
    else edit(n.start,n.end,'');
  }
  function attr(n:XmlNode,key:string,value:string){
    const raw=text.slice(n.start,n.openEnd);
    for(const m of raw.matchAll(/([:\w.-]+)\s*=\s*(["'])(.*?)\2/gs)){
      if(m[1]!==key)continue;
      const end=n.start+m.index!+m[0].length-1;
      edit(end-m[3].length,end,escapeXml(value));
      return;
    }
    const at=n.openEnd-(raw.endsWith('/>')?2:1);
    edit(at,at,' '+key+'="'+escapeXml(value)+'"');
  }
  const blocks=new Map<XmlNode,Record<string,string>>();
  const nodes=children(root,'type');
  for(const c of changes){
    if(c.register){
      if(root.name!=='economycore')throw Error('Niepoprawny core');
      const parts=relativePath(c.file).split('/');
      const file='<file name="'+escapeXml(parts.pop()!)+'" type="types" />';
      const folder=parts.join('/');
      const ce=children(root,'ce').find(n=>(n.attrs.folder??'')===folder);
      if(ce)append(ce,file);
      else append(root,'<ce folder="'+escapeXml(folder)+'">'+nl+indent(root.start)+'        '+file+nl+indent(root.start)+'    </ce>');
      continue;
    }
    if(root.name!=='types')throw Error('Niepoprawny dokument Types');
    if(c.index<0){
      if(c.remove)continue;
      if(!c.name||!/^[\w.-]+$/.test(c.name))throw Error('Niepoprawna nazwa klasy');
      let raw='<type name="'+c.name+'"></type>';
      if(c.copy){
        const src=decodeXml(files.get(c.copy.file)!).text;
        const n=children(parseXml(src),'type')[c.copy.index];
        raw=src.slice(n.start,n.end).replace(/^(<type\s+(?:[\w:.-]+\s*=\s*(?:"[^"]*"|'[^']*')\s+)*?name\s*=\s*["'])[^"']*/, '$1'+c.name);
        if(parseXml(raw).attrs.name!==c.name)throw Error('Nie udało się zmienić nazwy');
      }
      if(nodes.some(n=>n.attrs.name?.toLowerCase()===c.name!.toLowerCase())||changes.some(other=>other!==c&&other.name?.toLowerCase()===c.name!.toLowerCase()))throw Error('Powtórzona klasa '+c.name);
      if(Object.keys(c.fields).length){
        const wrapped=patchTypes(Buffer.from('<types>'+raw+'</types>'),[{...c,index:0}]).toString();
        raw=wrapped.slice(7,-8);
      }
      append(root,raw);
      continue;
    }
    const node=nodes[c.index];
    if(!node)throw Error('Brak wystąpienia');
    if(c.remove){remove(node);continue;}
    const current=fieldsOf(node);
    if(flags.some(f=>f in c.fields)&&!children(node,'flags').length&&!flags.every(f=>f in c.fields))throw Error('Uzupełnij wszystkie flagi');
    for(const [key,value] of Object.entries(c.fields)){
      if(current[key]===value||numbers.includes(key)&&current[key]!=null&&+value===+current[key])continue;
      const matches=children(node,key);
      const n=matches[0];
      if(numbers.includes(key)){
        if(matches.length>1||! /^-?\d+$/.test(value)||!Number.isSafeInteger(+value)||+value<(key.startsWith('quant')?-1:0))throw Error('Sprawdź '+key);
        if(!n)append(node,'<'+key+'>'+value+'</'+key+'>');
        else{
          const raw=text.slice(n.openEnd,n.closeStart);
          if(!/^\s*-?\d+\s*$/.test(raw))throw Error('Niejednoznaczne pole '+key);
          const at=n.openEnd+raw.search(/\S/);
          edit(at,at+raw.trim().length,value);
        }
      }else if(flags.includes(key)){
        const block=children(node,'flags')[0];
        if(!['0','1'].includes(value)||children(node,'flags').length>1)throw Error('Sprawdź flags');
        if(block)attr(block,key,value);
        else{
          if(!blocks.has(node))blocks.set(node,Object.fromEntries(flags.map(f=>[f,'0'])));
          blocks.get(node)![key]=value;
        }
      }else if(lists.includes(key)){
        const wanted=new Set(value.split('|').filter(Boolean));
        for(const m of matches){
          if(!m.attrs.user&&!m.attrs.name)continue;
          const token=m.attrs.user?'user:'+m.attrs.user:m.attrs.name;
          if(!value.split('|').includes(token))remove(m);
          wanted.delete(token);
        }
        for(const item of wanted)append(node,'<'+key+' '+(item.startsWith('user:')?'user="'+escapeXml(item.slice(5)):'name="'+escapeXml(item))+'" />');
      }else throw Error('Nieznane pole');
    }
  }
  for(const [node,values] of blocks)append(node,'<flags '+flags.map(f=>f+'="'+values[f]+'"').join(' ')+' />');
  for(const [node,parts] of expanded){
    edit(node.openEnd-2,node.openEnd,'>'+parts.join('')+nl+indent(node.start)+'</'+node.name+'>');
  }
  let end=text.length;
  const parts:string[]=[];
  for(const e of edits.sort((a,b)=>a.start-b.start||a.end-b.end).reverse()){
    if(e.end>end)throw Error('Nakładające się zmiany');
    parts.push(text.slice(e.end,end),e.value);
    end=e.start;
  }
  const result=text.slice(0,end)+parts.reverse().join('');
  parseXml(result);
  return encodeXml(result,encoding,bom);
}