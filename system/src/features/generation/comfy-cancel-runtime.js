
(function(){
  "use strict";
  if (!window.__taggerCoreReady) return;
  document.addEventListener("click",(ev)=>{
    const btn=ev.target?.closest?.("[data-cancel-preview-id]");
    if(!btn)return;
    const id=btn.dataset.cancelPreviewId||"";
    const item=(generationPreviewItems||[]).find((candidate)=>candidate?.id===id);
    if(!item||item.status!=="pending"||!item.promptId)return;
    if(IS_STANDALONE_HTML)return;

    TaggerIO.fetch("/api/comfy/cancel",{
      method:"POST",
      headers:{"Content-Type":"application/json"},
      body:JSON.stringify({prompt_id:item.promptId,comfyui_address:item.baseUrl}),
      keepalive:true
    }).then(async(res)=>{
      if(res.ok)return;
      const detail=await res.text().catch(()=>"");
      console.warn("ComfyUI 작업 취소 요청 실패:",detail||res.status);
    }).catch((err)=>{
      console.warn("ComfyUI 작업 취소 브리지 요청 실패:",err);
    });
  },true);
})();
