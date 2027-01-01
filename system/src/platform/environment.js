/* Runtime choice: no Python dependency for file:// or a plain static host. */
(()=>{'use strict';
 const platform=window.TaggerPlatform={mode:'browser',bridgeBase:'',reason:'브라우저 모드'};
 platform.ready=(async()=>{
  if(location.protocol==='file:'||new URLSearchParams(location.search).get('mode')==='browser')return platform;
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),8000);
  try{const response=await fetch('/api/bridge/status',{cache:'no-store',signal:controller.signal});const data=await response.json();if(response.ok&&data.ok!==false&&data.available){platform.mode='bridge';platform.reason='브릿지 연결';}}
  catch{}finally{clearTimeout(timer);}return platform;
 })();
 Object.defineProperty(platform,'browser',{get:()=>platform.mode==='browser'});
})();
