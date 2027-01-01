(()=>{if(!window.__taggerCoreReady)return;
 // Refresh the existing bridge state when the server disappears while the page remains focused.
 setInterval(()=>{if(!IS_STANDALONE_HTML&&!document.hidden)void checkComfyBridgeAvailability();},15000);
})();
