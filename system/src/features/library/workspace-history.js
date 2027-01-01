(()=>{
 'use strict';if(!window.__taggerCoreReady)return;
 const LIMIT=20;let loaded=false,timer=0,lastSignature='',pendingSignature='',chain=Promise.resolve(),restoredView=false;
 const state={get restoredView(){return restoredView},ready:null,flush:async()=>{await state.ready;return save();}};window.__history=state;
 function entries(){return generationPreviewItems.filter(item=>item.url&&!item._libraryOnly&&!item.cancelled&&(!item.status||item.status==='done')).sort(generationCommandNewest).slice(0,LIMIT);}
 const signature=()=>entries().map(item=>[item.id,item.originalUrl||item.url,item.owner?.key||item.snapshot?.owner?.key].join('|')).join('\n');
 function record(item){return JSON.parse(JSON.stringify({...item,url:item.originalUrl||item.url,controller:undefined}));}
 async function save(){if(!loaded)return;clearTimeout(timer);timer=0;const next=signature();if(next===lastSignature||next===pendingSignature)return chain;pendingSignature=next;const records=entries().map(record);chain=chain.catch(()=>{}).then(async()=>{try{await TaggerStorage.set('generation-history',records);lastSignature=next;}finally{if(pendingSignature===next)pendingSignature='';}});return chain;}
 function queue(){if(!loaded)return;clearTimeout(timer);timer=setTimeout(()=>void save().catch(()=>{}),100);}
 const render=renderGenerationPreview;renderGenerationPreview=function(){const result=render.apply(this,arguments);queue();return result;};
 const capture=window.__workspaceCommands.captureGeneration;window.__workspaceCommands.captureGeneration=function(){restoredView=false;return capture.apply(this,arguments);};
 state.ready=(async()=>{try{const rows=await TaggerStorage.get('generation-history')||[];
  const wasEmpty=!generationPreviewItems.length,existing=new Set(generationPreviewItems.map(item=>item.id)),restored=[];
  for(const saved of rows.filter(row=>row?.url&&!row._libraryOnly).sort(generationCommandNewest).slice(0,LIMIT)){if(existing.has(saved.id))continue;restored.push({...saved,restoredIndex:true});}
  generationPreviewItems.unshift(...restored);restoredView=wasEmpty&&restored.length>0;
  const previous=wasEmpty&&restored.find(item=>item.snapshot?.owner&&item.snapshot?.tags);
  if(previous)window.__workspaceCommands.acceptGeneration(previous.snapshot);

 }catch(error){}finally{loaded=true;lastSignature=restoredView?signature():'';renderGenerationPreview();}})();
 window.addEventListener('pagehide',()=>{void save().catch(()=>{});});
})();
