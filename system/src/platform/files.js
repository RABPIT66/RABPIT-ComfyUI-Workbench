/* The tagging core asks for a save, never assumes a Python endpoint. */
(()=>{'use strict';
 const paths=new WeakMap();let selected=null,selectedFiles=[],output=null;
 const skip=new Set(['_Delete-Image','_Favorites-Image','log','.tagger-cache']);
 async function scan(dir,prefix=''){const result=[];for await(const [name,handle]of dir.entries()){if(handle.kind==='directory'){if(!skip.has(name))result.push(...await scan(handle,prefix+name+'/'));}else{if(/_mask\.png$/i.test(name))continue;try{const file=await handle.getFile();paths.set(file,prefix+name);result.push(file);}catch{}}}return result;}
 function pathOf(file){return paths.get(file)||file.webkitRelativePath||file.name;}
 function validPath(path){const parts=String(path).replaceAll('\\','/').split('/');if(!parts.length||parts.some(p=>!p||p==='..'||p==='.'||p.includes(':')))throw Error('유효하지 않은 상대경로');return parts;}
 async function parent(root,path,create=false){const parts=validPath(path),name=parts.pop();let dir=root;for(const p of parts)dir=await dir.getDirectoryHandle(p,{create});return {dir,name};}
 async function read(root,path){const {dir,name}=await parent(root,path);return (await dir.getFileHandle(name)).getFile();}
 async function write(root,path,content,exclusive=false){const {dir,name}=await parent(root,path,true);if(exclusive){try{await dir.getFileHandle(name);throw Error('같은 이름의 파일이 있습니다.');}catch(e){if(e.name!=='NotFoundError')throw e;}}const h=await dir.getFileHandle(name,{create:true}),w=await h.createWritable();try{await w.write(content);}finally{await w.close();}const file=await h.getFile();paths.set(file,path);return {file,handle:h};}
 async function remove(root,path){const {dir,name}=await parent(root,path);await dir.removeEntry(name);}
 function download(name,text){const blob=new Blob([text],{type:'text/plain;charset=utf-8'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.download=name;a.href=url;a.click();setTimeout(()=>URL.revokeObjectURL(url),30000);}
 async function saveTag(file,text,ctx){if(ctx.bridge){const data=await TaggerIO.json('/api/workdir/save-tag',{image_path:ctx.path,content:ctx.format(text),overwrite_existing:ctx.overwrite,directory:ctx.workdir,...(ctx.expectedTagFile?{expected_tag_file:ctx.expectedTagFile}:{})}, {signal:AbortSignal.timeout(15000)});return {path:data.path,file:ctx.bridgeFile(data.file),handle:null};}
  if(!ctx.directory){const path=ctx.path.replace(/\.[^/.]+$/,'')+'_tag.txt';download(path.split('/').pop(),ctx.format(text));const saved=new File([ctx.format(text)],path.split('/').pop(),{type:'text/plain'});paths.set(saved,path);return {path,file:saved,download:true};}
  if(!await ctx.permission(ctx.directory))throw Error('선택한 폴더의 파일 수정 권한이 필요합니다.');const dir=(await parent(ctx.directory,ctx.path)).dir,base=file.name.replace(/\.[^/.]+$/,''),name=/\.prompt\.txt$/i.test(file.name)?file.name:await ctx.txtName(dir,base,ctx.overwrite),prefix=ctx.path.includes('/')?ctx.path.slice(0,ctx.path.lastIndexOf('/')+1):'';
  if(ctx.expectedTagFile){let existing=null;try{existing=await(await dir.getFileHandle(name)).getFile();}catch(error){if(error.name!=='NotFoundError')throw error;}if(!!existing!==ctx.expectedTagFile.exists||(existing&&await existing.text()!==ctx.expectedTagFile.content))throw Error('태그 파일이 변경되었습니다. 목록을 새로고침하고 다시 분석하세요.');}
  return {path:prefix+name,...await write(ctx.directory,prefix+name,ctx.format(text))};
 }
 async function persistableHandle(handle){try{const root=await navigator.storage.getDirectory();if(await root.resolve(handle)!==null)return false;}catch{}return true;}
 window.TaggerFiles={persistableHandle,scan,pathOf,parent,read,write,remove,download,saveTag,paths,validPath,get selected(){return selected;},get selectedFiles(){return selectedFiles;},setSelected(handle,files){selected=handle;selectedFiles=files;},get output(){return output;},async chooseOutput(){output=await showDirectoryPicker({mode:'readwrite',id:'tagger-output'});await TaggerStorage.set('output-handle',await persistableHandle(output)?output:null);document.dispatchEvent(new Event('tagger:output-ready'));return output;},async restoreOutput(){output=await TaggerStorage.get('output-handle')||null;}};
})();
