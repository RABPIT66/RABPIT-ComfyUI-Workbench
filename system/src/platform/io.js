/* Explicit transport boundary. Does not monkey-patch the browser's fetch(). */
(()=>{'use strict';
 const ready=Promise.all([TaggerPlatform.ready,TaggerBrowserLibrary.ready,TaggerData.ready]);
 function response(data,status=200){return {ok:status>=200&&status<300,status,statusText:status===200?'OK':'Error',json:async()=>data,text:async()=>JSON.stringify(data),url:''};}
 async function request(url,init={}){await ready;const browserApi=TaggerPlatform.browser&&String(url).startsWith('/api/');const parsed=new URL(url,browserApi?'http://localhost/':location.href);if(!parsed.pathname.startsWith('/api/'))return fetch(url,init);if(!TaggerPlatform.browser)return fetch(parsed.href,init);try{const q={...Object.fromEntries(parsed.searchParams),...(init.body?JSON.parse(init.body):{})};return response(await TaggerBrowserLibrary.route(parsed.pathname,q,init.method==='POST'));}catch(e){return response({ok:false,error:e.message},400);}}
 async function json(url,body,init={}){const r=await request(url,body===undefined?init:{...init,method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}),data=await r.json();if(!r.ok||data.ok===false)throw Error(data.error||'요청 실패');return data;}
 window.TaggerIO={ready,fetch:request,json,files:TaggerFiles,preferences:TaggerStorage.preferences};
})();
