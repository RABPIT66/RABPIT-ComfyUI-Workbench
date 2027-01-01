/* Folder sequencing uses value snapshots; never writes into editor tags. */
(function(root){'use strict';
function entries(rows,folders,folderId){const list=[];const scopes=folders.filter(f=>f.source==='scope'),ordered=scopes.length?scopes.flatMap(p=>folders.filter(f=>f.source!=='scope'&&(f.parent||'scope-'+f.source)===p.id)):folders;for(const f of ordered){if(f.source==='scope')continue;if(folderId!=='ALL'&&f.id!==folderId&&folderId!==(f.parent||'scope-'+f.source))continue;const parent=folders.find(p=>p.id===(f.parent||'scope-'+f.source)),children=rows.filter(r=>r.folder===f.id);children.forEach((r,i)=>list.push({row:r,folder:f,number:list.length+1,enabled:(parent?.enabled!==false)&&f.enabled&&r.enabled}));}return list;}
function pick(rows,folders,slot){const all=entries(rows,folders,slot.folderId);if(!all.some(e=>e.enabled))return null;const start=Math.max(1,Math.min(all.length,Math.trunc(Number(slot.seed))||1));for(let j=0;j<all.length;j++){const e=all[(start-1+j)%all.length];if(e.enabled)return e;}return null;}
function next(rows,folders,slot,random=Math.random){const all=entries(rows,folders,slot.folderId),enabled=all.filter(e=>e.enabled),current=pick(rows,folders,slot);if(!current||slot.mode==='F')return slot.seed;if(slot.mode==='R')return enabled[Math.floor(random()*enabled.length)].number;const i=enabled.findIndex(e=>e.number===current.number);return enabled[(i+1)%enabled.length].number;}
function expand(text,rows,folders,random=Math.random){
 if(!/__WILDCARD-|\{[^{}]*\|/i.test(text))return String(text||'');
 const norm=v=>String(v||'').trim().toUpperCase();
 const active=entries(rows,folders,'ALL').filter(e=>e.enabled);
 let calls=0;
 function visit(value,stack){
  return String(value||'').replace(/__WILDCARD-([^\r\n]+?)__|\{([^{}\r\n]*\|[^{}\r\n]*)\}/gi,(token,name,choices)=>{
   if(choices!==undefined){const options=choices.split('|').map(v=>v.trim()).filter(Boolean);return options.length?options[Math.floor(random()*options.length)]:token;}
   const key=norm(name);if(calls>=10||stack.has(key))return token;
   const exact=active.filter(e=>norm(e.row.name)===key),pool=exact.length?exact:active.filter(e=>norm(e.folder.name)===key||norm(e.folder.id)===key);
   if(!pool.length)return token;
   calls++;const row=pool[Math.floor(random()*pool.length)].row;
   return visit(row.tags.join(', '),new Set([...stack,key]));
  });
 }
 return visit(text,new Set());
}
const api={entries,pick,next,expand};if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.TaggerWildcardSequence=api;
})(typeof window!=='undefined'?window:globalThis);
