
(function(){
  "use strict";
  if (!window.__taggerCoreReady) return;
  function ensureComfyCommandNotice() {
    let dialog=document.getElementById("comfyCommandNotice");
    if(dialog)return dialog;
    dialog=document.createElement("dialog");
    dialog.id="comfyCommandNotice";
    dialog.className="comfy-command-notice-workbench";
    dialog.innerHTML=`
      <div class="notice-dialog-head">
        <div class="notice-dialog-title"></div>
        <button type="button" class="notice-dialog-close" aria-label="알림 닫기">×</button>
      </div>
      <div class="notice-dialog-body"><div class="notice-dialog-lines"></div></div>
      <div class="notice-dialog-actions"><button type="button" class="notice-dialog-ok">확인</button></div>`;
    document.body.appendChild(dialog);
    const close=()=>{if(dialog.open)dialog.close();};
    dialog.querySelector(".notice-dialog-close")?.addEventListener("click",close);
    dialog.querySelector(".notice-dialog-ok")?.addEventListener("click",close);
    dialog.addEventListener("click",(event)=>{if(event.target===dialog)close();});
    return dialog;
  }

  window.showComfyCommandNotice=({title="",lines=[],type="success"}={})=>{
    const dialog=ensureComfyCommandNotice();
    dialog.dataset.noticeType=type==="error"?"error":"success";
    const titleEl=dialog.querySelector(".notice-dialog-title");
    const linesEl=dialog.querySelector(".notice-dialog-lines");
    if(titleEl)titleEl.textContent=String(title||"");
    if(linesEl){
      const items=(Array.isArray(lines)?lines:[lines]).filter((line)=>String(line||"").trim());
      linesEl.replaceChildren(...items.map((line)=>{
        const row=document.createElement("div");
        row.className="notice-dialog-line";
        row.textContent=String(line);
        return row;
      }));
    }
    if(typeof dialog.showModal==="function"){
      if(dialog.open)dialog.close();
      dialog.showModal();
    }else{
      alert([title,...(Array.isArray(lines)?lines:[lines])].filter(Boolean).join("\n"));
    }
  };
})();
