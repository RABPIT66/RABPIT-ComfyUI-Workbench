/* Workflow packages are data; adapters are registered application code. */
(()=>{'use strict';
 const clone=value=>JSON.parse(JSON.stringify(value));
 function check(config,graph){
  if(config.schemaVersion!==1||!config.id||!graph||!Object.keys(graph).length)throw Error('잘못된 워크플로 패키지입니다.');
  for(const [id,node]of Object.entries(graph)){
   if(!node?.class_type||!node.inputs)throw Error(config.id+': 노드 '+id+' 형식 오류');
   for(const value of Object.values(node.inputs))if(Array.isArray(value)&&value.length===2&&typeof value[0]==='string'&&Number.isInteger(value[1])&&!graph[value[0]])throw Error(config.id+': 없는 연결 '+value[0]);
  }
  for(const list of Object.values(config.bindings||{}))for(const b of list){const n=graph[b.node];if(!n||(b.input&&!Object.hasOwn(n.inputs,b.input))||(b.expectedClass&&n.class_type!==b.expectedClass))throw Error(config.id+': 잘못된 노드 연결 '+b.node);}
 }
 const catalog=window.TaggerWorkflowCatalog={packages:new Map(),check,
  profile(id){const p=this.packages.get(id);if(!p)throw Error('워크플로가 없습니다: '+id);return clone(p);},
  profiles(){return [...this.packages.values()].filter(p=>p.enabled!==false&&p.workspace!=='inpaint').map(clone);}
 };
 async function json(url){const r=await fetch(url,{cache:'no-store'});if(!r.ok)throw Error('워크플로 파일을 읽지 못했습니다: '+url);return r.json();}
 catalog.ready=(async()=>{
  let rows;
  if(location.protocol==='file:'){
   await new Promise((resolve,reject)=>{const s=document.createElement('script');s.src='workflow/browser-bundle.js';s.onload=resolve;s.onerror=reject;document.head.append(s);});rows=window.TaggerWorkflowBundle;
  }else{
   const registry=await json('workflow/registry.json');if(registry.schemaVersion!==1)throw Error('지원하지 않는 워크플로 목록 형식입니다.');
   rows=await Promise.all(registry.packages.map(async entry=>{
    if(!/^[a-z0-9-]+\/config\.json$/.test(entry.path))throw Error('잘못된 워크플로 경로입니다.');
    const base='workflow/'+entry.path.slice(0,entry.path.lastIndexOf('/')+1),config=await json('workflow/'+entry.path);
    for(const file of [config.graph,config.uiGraph].filter(Boolean))if(!/^[a-zA-Z0-9_.-]+\.json$/.test(file))throw Error('잘못된 그래프 경로입니다.');
    const graph=await json(base+config.graph),ui=config.uiGraph?await json(base+config.uiGraph):null;
    return {...config,enabled:entry.enabled!==false&&config.enabled!==false,graph,ui};
   }));
  }
  for(const p of rows){check(p,p.graph);if(catalog.packages.has(p.id))throw Error('중복 워크플로 ID: '+p.id);catalog.packages.set(p.id,p);}
  window.TaggerInpaintWorkflow=catalog.profile('anima-inpaint').graph;
 })();
})();
