(() => {
  'use strict';
  if (!/^\/dots(?:\/|$)/.test(location.pathname) || window !== window.top) return;
  const pin = document.createElement('div');
  pin.style.cssText = 'position:fixed;right:18px;bottom:20px;z-index:2147483640';
  const root = pin.attachShadow({mode:'closed'});
  const btn = document.createElement('button');
  btn.type = 'button';btn.textContent = '🎙';btn.setAttribute('aria-label','Dotの音声入力');
  btn.style.cssText = 'font:20px system-ui;width:44px;height:44px;border-radius:50%;border:1px solid #7e8da8;background:#eef3ff;color:#18213c;cursor:pointer;touch-action:none';
  const status = document.createElement('span');status.setAttribute('role','status');
  status.style.cssText = 'position:absolute;right:44px;bottom:100%;width:max-content;max-width:15rem;pointer-events:none;background:#202435;color:white;font:14px/1.5 system-ui;margin-bottom:6px;border-radius:6px';
  const row=document.createElement('div');row.style.cssText='position:relative;display:flex;gap:4px;justify-content:flex-end;align-items:center';
  const grip=document.createElement('span');grip.textContent='⠿';grip.title='ドラッグでマイクを移動';
  grip.style.cssText='cursor:grab;touch-action:none;user-select:none;background:#202435;color:#fff;border-radius:7px;padding:6px;font:16px system-ui';
  const abortBtn=document.createElement('button');
  abortBtn.type='button';abortBtn.textContent='×';abortBtn.hidden=true;
  abortBtn.setAttribute('aria-label','録音を中止');
  abortBtn.style.cssText='position:absolute;right:6px;bottom:calc(100% + 4px);width:32px;height:32px;border:1px solid #7e8da8;border-radius:50%;background:#fff;color:#18213c;font:22px system-ui;cursor:pointer';
  row.append(grip,btn,abortBtn);root.append(status,row);
  const placeCancel=top=>{
    abortBtn.style.bottom=top>=36?'calc(100% + 4px)':'auto';
    abortBtn.style.top=top>=36?'auto':'calc(100% + 4px)';
  };
  let drag=null;
  grip.addEventListener('pointerdown',e=>{
    if(!e.isTrusted || e.button!==0 || !e.isPrimary || drag)return;
    const box=pin.getBoundingClientRect();
    drag={id:e.pointerId,x:e.clientX-box.left,y:e.clientY-box.top};
    grip.setPointerCapture(e.pointerId);e.preventDefault();
  });
  grip.addEventListener('pointermove',e=>{
    if(!e.isTrusted || !drag || e.pointerId!==drag.id)return;
    const box=pin.getBoundingClientRect(),clamp=(n,max)=>Math.max(0,Math.min(n,Math.max(0,max)));
    pin.style.right='auto';pin.style.bottom='auto';
    pin.style.left=clamp(e.clientX-drag.x,window.innerWidth-box.width)+'px';
    const top=clamp(e.clientY-drag.y,window.innerHeight-box.height);
    pin.style.top=top+'px';
    placeCancel(top);
  });
  for(const name of ['pointerup','pointercancel','lostpointercapture'])
    grip.addEventListener(name,e=>{if(drag?.id===e.pointerId)drag=null;});

  const page = location.href;
  let phase='idle',armed=false,cooldownUntil=0;
  const bridge = globalThis.DotMascotDictation({
    getState: () => phase,
    isAuthorized: () => location.href === page && pin.isConnected,
    onInstruction: message => {
      status.textContent=message.includes('録音開始を指定')?'この画面の純正マイクを特定できません。':message.replaceAll('マスコット','右下ボタン');
    },
    setState: value => {
      phase=value;
      if(value==='recording')placeCancel(pin.getBoundingClientRect().top);
      abortBtn.hidden=value!=='recording';
      btn.setAttribute('aria-pressed',String(value==='recording'));
      btn.setAttribute('aria-label',value==='recording'?'録音を終了':'Dotの音声入力');
      if (value==='recording') status.textContent='録音中';
      else if(value==='cancelling') status.textContent='';
      else if (value==='transcribing') status.textContent='文字起こし中';
      else if (value==='error' || value==='idle') armed=false;
      else if (value==='draft') queueMicrotask(()=>{
        if(!armed || phase!=='draft')return;
        armed=false;
        if(location.href!==page || document.visibilityState!=='visible' || !document.hasFocus()){
          status.textContent='画面が切り替わったため、自動送信しませんでした。';
          return;
        }
        if(bridge.send()){
          phase='idle';
          cooldownUntil=performance.now()+3000;
          status.textContent='';
        }
      });
    }
  });
  const cancel=()=>{
    armed=false;status.textContent='';
    bridge.cancel();
  };
  btn.addEventListener('click',e=>{
    if(!e.isTrusted)return;
    if(phase==='recording'){
      const duration=bridge.recordingFor();
      if(duration===null || duration<3000){cancel();return;}
      armed=true;bridge.stop();return;
    }
    if(performance.now()<cooldownUntil||!['idle','error'].includes(phase))return;
    armed=false;bridge.start();
  });
  abortBtn.addEventListener('click',e=>{if(e.isTrusted&&phase==='recording')cancel();});
  btn.addEventListener('contextmenu',e=>{if(phase==='recording'||armed){e.preventDefault();cancel();}});
  window.addEventListener('pagehide',()=>{armed=false;bridge.close()},{once:true});
  document.body.append(pin);
})();
