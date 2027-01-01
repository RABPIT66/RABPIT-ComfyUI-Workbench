/* Workflow-scoped model installation notes; imported Markdown is rendered as text and safe links. */
(()=>{'use strict';if(!window.__taggerCoreReady)return;
const $=id=>document.getElementById(id),api=window.__workflow,make=(tag,text)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;return n;};
const button=make('button','모델 다운로드');button.id='wfModelDownloads';button.type='button';button.className='wf-export';$('wfExport').before(button);
const dialog=make('dialog');dialog.id='workflowModelDownloads';dialog.className='wf-model-download-dialog';dialog.setAttribute('aria-labelledby','wfModelDownloadTitle');
const header=make('header'),heading=make('div'),title=make('b','모델 다운로드');title.id='wfModelDownloadTitle';const profile=make('small');profile.id='wfModelDownloadProfile';heading.append(title,profile);const close=make('button','×');close.type='button';close.id='wfModelDownloadClose';close.setAttribute('aria-label','모델 다운로드 안내 닫기');header.append(heading,close);
const body=make('article');body.id='wfModelDownloadNote';body.className='wf-markdown-note';dialog.append(header,body);document.body.append(dialog);close.onclick=()=>dialog.close();dialog.addEventListener('keydown',event=>{if(event.key==='Escape')event.stopPropagation();});
const fields={UNETLoader:[['unet_name','diffusion_models']],UnetLoaderGGUF:[['unet_name','diffusion_models']],UnetLoaderGGUFAdvanced:[['unet_name','diffusion_models']],CLIPLoader:[['clip_name','text_encoders']],CLIPLoaderGGUF:[['clip_name','text_encoders']],DualCLIPLoader:[['clip_name1','text_encoders'],['clip_name2','text_encoders']],DualCLIPLoaderGGUF:[['clip_name1','text_encoders'],['clip_name2','text_encoders']],VAELoader:[['vae_name','vae']],CheckpointLoaderSimple:[['ckpt_name','checkpoints']],LoraLoader:[['lora_name','loras']],LoraLoaderModelOnly:[['lora_name','loras']],SnapRefSimple:[['adapter','loras']],ModelPatchLoader:[['name','model_patches']],ControlNetLoader:[['control_net_name','controlnet']],UpscaleModelLoader:[['model_name','upscale_models']]};
function modelFiles(p){const rows=new Map();for(const n of Object.values(p.graph||{}))for(const [field,folder]of fields[n.class_type]||[]){const value=n.inputs?.[field];if(typeof value==='string'&&value.trim()&&!['none','undefined'].includes(value.toLowerCase())){const name=value.replace(/\\/g,'/');rows.set(folder+'/'+name,{folder,name});}}return [...rows.values()];}
function modelTree(rows){const folders=new Map();for(const row of rows){if(!folders.has(row.folder))folders.set(row.folder,[]);folders.get(row.folder).push(row.name);}const lines=['ComfyUI/','└── models/'];[...folders].forEach(([folder,names],i)=>{const last=i===folders.size-1;lines.push('    '+(last?'└── ':'├── ')+folder+'/');names.forEach((name,j)=>lines.push('    '+(last?'    ':'│   ')+(j===names.length-1?'└── ':'├── ')+name));});return lines.join('\n');}
function importedNotes(p){return (p.ui?.nodes||[]).filter(n=>['MarkdownNote','Note'].includes(n.type)).map(n=>{const value=n.widgets_values_named?.text??n.widgets_values?.[0];return typeof value==='string'&&value.trim()?(n.title?'### '+n.title+'\n\n':'')+value:'';}).filter(Boolean).join('\n\n---\n\n');}
function noteFor(p){
 const packageId=p.id==='inpaint-default'?'anima-inpaint':p.id,catalog=window.TaggerWorkflowCatalog?.packages.get(packageId);
 if(p.builtin&&catalog?.modelNote)return catalog.modelNote;
 if(typeof p.modelNote==='string'&&p.modelNote.trim())return p.modelNote;
 const notes=importedNotes(p);if(notes)return notes;
 const files=modelFiles(p);return '## '+p.name+'\n\n'+(files.length?'### 모델 파일\n\n'+files.map(row=>'- \x60'+row.name+'\x60 → \x60ComfyUI/models/'+row.folder+'/\x60').join('\n')+'\n\n### 모델 저장 위치\n\n\x60\x60\x60text\n'+modelTree(files)+'\n\x60\x60\x60\n\n이 워크플로에는 다운로드 링크가 포함된 노트가 없습니다. 모델 제작자의 배포 페이지에서 해당 파일을 받아 주세요.':'이 워크플로에는 모델 다운로드 노트가 없습니다.');
}
function inline(host,text){
 const pattern=/\[([^\]]+)\]\(([^)\s]+)\)|\x60([^\x60]+)\x60|\*\*([^*]+)\*\*/g;let last=0;
 for(const match of text.matchAll(pattern)){host.append(document.createTextNode(text.slice(last,match.index)));if(match[1]!==undefined){if(/^https?:\/\//i.test(match[2])){const a=make('a',match[1]);a.href=match[2];a.target='_blank';a.rel='noopener noreferrer';host.append(a);}else host.append(document.createTextNode(match[1]));}else host.append(make(match[3]!==undefined?'code':'strong',match[3]??match[4]));last=match.index+match[0].length;}host.append(document.createTextNode(text.slice(last)));
}
function renderMarkdown(host,markdown){
 host.replaceChildren();const lines=String(markdown||'').slice(0,200000).replace(/\r\n?/g,'\n').split('\n');let list=null;
 for(let i=0;i<lines.length;i++){const line=lines[i];if(!line.trim()){list=null;continue;}if(/^\s*\x60\x60\x60/.test(line)){const text=[];while(++i<lines.length&&!/^\s*\x60\x60\x60/.test(lines[i]))text.push(lines[i]);const pre=make('pre');pre.append(make('code',text.join('\n')));host.append(pre);list=null;continue;}
 const heading=line.match(/^(#{1,6})\s+(.+)$/);if(heading){const h=make('h'+Math.min(6,heading[1].length));inline(h,heading[2]);host.append(h);list=null;continue;}
 if(/^\s*(---+|\*\*\*+)\s*$/.test(line)){host.append(make('hr'));list=null;continue;}
 const item=line.match(/^\s*(?:[-*+]|\d+\.)\s+(.+)$/);if(item){if(!list){list=make('ul');host.append(list);}const li=make('li');inline(li,item[1]);list.append(li);continue;}
 if(line.includes('|')&&i+1<lines.length&&lines[i+1].includes('---')&&!lines[i+1].replace(/[ |:\-]/g,'')){const table=make('table'),cells=value=>value.trim().replace(/^\||\|$/g,'').split('|');const head=make('tr');for(const value of cells(line)){const cell=make('th');inline(cell,value.trim());head.append(cell);}const thead=make('thead');thead.append(head);table.append(thead);const tbody=make('tbody');i++;while(i+1<lines.length&&lines[i+1].trim()&&lines[i+1].includes('|')){const row=make('tr');for(const value of cells(lines[++i])){const cell=make('td');inline(cell,value.trim());row.append(cell);}tbody.append(row);}table.append(tbody);host.append(table);list=null;continue;}
 const p=make('p');inline(p,line);host.append(p);list=null;
 }
}
function refresh(){const p=api.current();profile.textContent=p.name;renderMarkdown(body,noteFor(p));}
button.onclick=()=>{refresh();body.scrollTop=0;if(!dialog.open)dialog.showModal();};
window.addEventListener('workflow-profile-updated',()=>{if(dialog.open)refresh();});
window.__workflowModelDownloads={noteFor,modelFiles,renderMarkdown,refresh};
})();