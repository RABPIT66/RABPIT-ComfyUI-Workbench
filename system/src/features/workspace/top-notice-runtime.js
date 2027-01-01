(()=>{
  const topbar=document.querySelector('.topbar');
  if(!topbar)return;

  const notices=document.createElement('div');
  notices.id='topNotices';
  notices.setAttribute('role','status');
  const zoomWarning=document.createElement('span');
  const compatWarning=document.createElement('span');
  compatWarning.id='topSamplerCompatWarning';
  compatWarning.className='top-notice-error';
  const generationWarning=document.createElement('span');
  notices.append(zoomWarning,compatWarning,generationWarning);
  topbar.append(notices);

  const desktopChromium=/\b(?:Chrome|Edg)\//.test(navigator.userAgent)&&!/Mobile|Android/.test(navigator.userAgent);
  function checkZoom(){
    const {outerWidth,innerWidth,outerHeight,innerHeight}=window;
    // Device pixel ratio also changes with OS scaling. Compare window geometry instead.
    const ratio=outerWidth/innerWidth;
    const fits=innerHeight*ratio<=outerHeight+16;
    const zoomed=desktopChromium&&innerWidth>0&&outerWidth>0&&fits&&Math.abs(outerWidth-innerWidth)>Math.max(16,innerWidth*.02);
    zoomWarning.textContent=zoomed?'브라우저 확대/축소를 100%로 맞춰주세요.':'';
  }
  for(const event of ['resize','pageshow','focus'])window.addEventListener(event,checkZoom);
  checkZoom();

  let timer;
  window.__topNotice={
    warn(message){
      clearTimeout(timer);
      generationWarning.textContent=message;
      timer=setTimeout(()=>{generationWarning.textContent='';},6500);
    },
    setSamplerWarning(message){
      compatWarning.textContent=message||'';
    }
  };
  window.__workflow?.checkSamplerCompatibility?.();
})();
