(() => {
  'use strict';
  const EDIT = 'textarea:not([readonly]),[contenteditable="true"][role="textbox"],#prompt-textarea[contenteditable="true"]';
  const BUTTON = 'button,[role="button"]';
  const ATTRS = ['data-testid','aria-label','title','id'];
  const EN = {
    start: /^(dictate|dictation|voice dictation|start dictation|start recording|start (voice|audio) recording|voice input|transcribe audio|composer-mic-button|dictation-button|dictate-button|dictation-start-button|start-dictation-button|voice-input-button)$/i,
    stop: /^(stop dictation|finish dictation|complete dictation|stop recording|finish recording|confirm recording|confirm dictation|transcribe (audio|recording)|dictation-stop-button|stop-dictation-button|dictation-done-button)$/i,
    send: /^(send|send message|send prompt|composer-send-button|send-button)$/i,
    cancel: /^(cancel dictation|cancel recording|discard recording|discard dictation|dictation-cancel-button|cancel-dictation-button)$/i
  };
  const JA = {
    start: /^(音声入力|音声入力を開始|音声入力を開始する|ディクテーション|ディクテーションを開始|録音を開始|録音開始)$/,
    stop: /^(音声入力を停止|音声入力を終了|ディクテーションを停止|ディクテーションを終了|録音を停止|録音停止|録音を終了|録音を確定|録音を確定する|録音を終了する|音声入力を終了する|ディクテーションを終了する|文字起こし|文字起こしする)$/,
    send: /^(送信|メッセージを送信|プロンプトを送信|メッセージ送信)$/,
    cancel: /^(音声入力をキャンセル|ディクテーションをキャンセル|録音をキャンセル|録音を破棄)$/
  };
  const CAPTIONS = {start:'録音開始',stop:'録音確定（送信しない）',send:'メッセージ送信',cancel:'録音取消'};
  const LIVE = /(?:start|join|open|enter|launch|leave|end|begin)[ _-]*(?:a[ _-]*)?(?:live[ _-]*)?(?:voice|video)[ _-]*(?:mode|chat|call|conversation)?|(?:voice[-_ ]*(?:mode|call|chat|conversation)|advanced[ _-]*voice|realtime|phone[-_]*button)|通話|ボイスモード|音声会話|音声チャット/i;
  const normalize = s => String(s ?? '').replace(/\s+/g,' ').trim();
  const visible = e => !!(e?.isConnected && e.getClientRects().length && getComputedStyle(e).visibility === 'visible' && !e.closest('[hidden],[inert],[aria-hidden="true"]'));
  const usable = e => visible(e) && !e.disabled && e.getAttribute('aria-disabled') !== 'true';
  const attrs = b => [...ATTRS.map(name=>normalize(b.getAttribute(name))), normalize(b.textContent)].filter(Boolean);
  const matches = (kind,value) => EN[kind].test(value) || JA[kind].test(value);
  const isCall = b => attrs(b).some(v=>LIVE.test(v) && !matches('start',v));
  const selectors = (b) => ATTRS.flatMap(name => {
    const v=normalize(b.getAttribute(name));
    return v && v.length < 100 && (name!=='id' || !/^[:_]|\d{5}/.test(v)) ? [{name,v}] : [];
  });
  const isOf = (kind,b)=>!isCall(b)&&attrs(b).some(v=>matches(kind,v));
  const contradict = (kind,b) => Object.keys(EN).some(k=> k!==kind && isOf(k,b));
  const editorText = e => normalize(e ? (e.tagName==='TEXTAREA'?e.value:e.innerText ?? e.textContent).replace(/[\u200B-\u200D\uFEFF]/g,'') : '');
  const hasAttachments = root => !!root?.querySelector('[data-testid*="attachment-chip"],[data-testid*="file-chip"],[data-testid*="upload-preview"],[data-testid*="remove-attachment"],[aria-label^="Remove attachment"],[aria-label^="Remove file"],[aria-label*="添付ファイルを削除"]');
  const ownOrigin = () => location.origin === 'https://chatgpt.com' && window.top === window;
  globalThis.DotMascotDictation = function(options = {}) {
    const page = location.href;
    const teach = {};
    let capture=null, owner=null, timer=null, killed=false, localState='idle';
    const getState = () => options.getState?.() || localState;
    const setState = s => { localState=s;options.setState?.(s); };
    const say = text => options.onInstruction?.(text);
    const allowed = () => !killed && ownOrigin() && location.href===page && (typeof options.isAuthorized!=='function' || options.isAuthorized()===true);
    const all = root => Array.from(root.querySelectorAll(BUTTON)).filter(visible);
    const editables = root => Array.from(root.querySelectorAll(EDIT)).filter(visible);
    function roots() {
      const out=[];
      for (const ed of editables(document)) {
        if (ed.closest('[data-message-author-role],[role="dialog"]')) continue;
        const semantic=ed.closest('[data-testid="composer"],[data-testid="chat-composer"],[data-testid="prompt-form"],form,[role="form"]');
        if (semantic && semantic.querySelector(BUTTON) && editables(semantic).length===1) {out.push(semantic);continue;}
        // For React compose layouts without a form, require a recognizable composer control
        // and stay near a unique prompt editor, never cross into the whole page.
        for(let p=ed.parentElement, i=0;p && i<7;p=p.parentElement,i++){
          if(p===document.body || p===document.documentElement || p.tagName==='MAIN')break;
          const standaloneControls=all(p).filter(b=>isOf('start',b)||isOf('stop',b)||isOf('send',b)||isOf('cancel',b));
          const learnedStart=teach.start && all(p).some(b=>marked(b,teach.start));
          if(editables(p).length===1 && (standaloneControls.length>=2 || learnedStart || (standaloneControls.length && /composer/i.test(p.getAttribute('data-testid')||'')))) {
            out.push(p);break;
          }
        }
      }
      return [...new Set(out)];
    }
    const current = () => {const r=roots();return r.length===1?r[0]:null;};
    const marked=(b,list)=>list.some(({name,v})=>normalize(b.getAttribute(name))===v);
    function control(root,kind) {
      if(!root)return null;
      const list=all(root).filter(b=>!isCall(b) && !contradict(kind,b));
      const pool=teach[kind]?list.filter(b=>marked(b,teach[kind])):list.filter(b=>isOf(kind,b));
      return pool.length===1 && usable(pool[0]) ? pool[0] : null;
    }
    const fail=text=>{say(text);return false;};
    const nil = () => { clearInterval(timer); timer=null; owner=null; };
    function tick() {
      if(!owner)return;
      if(!allowed()||!owner.root.isConnected){nil();setState('idle');return;}
      const ed=editables(owner.root);
      if(ed.length!==1){if(Date.now()>owner.deadline){nil();setState('error');say('入力欄を再確認できませんでした。ブラウザで確認してください。');}return;}
      if(owner.phase==='recording') {
        if(owner.cancelRequested){
          if(cancelRecording(owner.root))return;
          if(Date.now()>owner.cancelDeadline){nil();setState('error');say('Dot側の録音停止を確認できませんでした。自動送信はしません。');}
          return;
        }
        recordingFor();
        if(owner.releaseAt && control(owner.root,'stop')) { stop();return; }
        if((owner.releaseAt && Date.now()-owner.releaseAt>4500) || (!control(owner.root,'stop') && Date.now()>owner.deadline)) {
          nil();setState('error');
          say('録音を確定できませんでした。録音が残っていればDotのマイクで停止してください。');
        }
        return;
      }
      if(owner.phase==='draft') {
        // Any later edit invalidates authorization; the desktop may not send manually modified text.
        if(editorText(ed[0])!==owner.draft || hasAttachments(owner.root)) {
          nil();setState('idle');say('下書きが変更されたので自動操作を解除しました。');
        } return;
      }
      if(owner.phase!=='transcribing')return;
      if(Date.now()>owner.deadline){nil();setState('error');say('録音の文字起こしを確認できませんでした。ブラウザで確認してください。');return;}
      if(control(owner.root,'stop') || !control(owner.root,'start') || owner.root.closest('[aria-busy="true"]') || owner.root.querySelector('[aria-busy="true"]'))return;
      const value=editorText(ed[0]);
      if(!value || hasAttachments(owner.root))return;
      if(value!==owner.latest){owner.latest=value;owner.changed=Date.now();return;}
      if(Date.now()-owner.changed<650 || !control(owner.root,'send'))return;
      owner.draft=value;owner.phase='draft';setState('draft');say('文字起こしできました。送信を押すまで送信しません。');
    }
    function start() {
      if(!allowed()||capture)return fail('この会話での録音操作が許可されていません。');
      if(owner||['recording','transcribing','draft','speaking','waiting'].includes(getState()))return false;
      const root=current(), startButton=control(root,'start');
      if(!startButton)return fail('ChatGPTの録音開始ボタンを特定できません。「録音開始を指定」を使うか、ブラウザで直接操作してください。');
      const ed=editables(root);
      if(ed.length!==1 || editorText(ed[0]) || hasAttachments(root))return fail('入力欄を空にしてから録音してください。');
      if(control(root,'stop'))return fail('すでに録音中の操作があるので開始しません。');
      owner={root,phase:'recording',deadline:Date.now()+15000};
      try{startButton.click();}catch{nil();setState('error');return fail('録音を開始できませんでした。');}
      setState('recording'); recordingFor();timer=setInterval(tick,150);return true;
    }
    function recordingFor(){
      if(!allowed()||owner?.phase!=='recording'||owner.cancelRequested||!control(owner.root,'stop'))return null;
      owner.startedAt ??= performance.now();
      return performance.now()-owner.startedAt;
    }
    function stop() {
      if(!allowed()||owner?.phase!=='recording'||owner.cancelRequested||!owner.root.isConnected)return false;
      const finish=control(owner.root,'stop');
      if(!finish || finish===control(owner.root,'send')){
        owner.releaseAt=Date.now();
        return fail('録音確定ボタンを探しています。表示されなければブラウザから確定してください。');
      }
      owner.phase='transcribing';owner.deadline=Date.now()+20000;owner.latest='';setState('transcribing');
      try{finish.click();}catch{nil();setState('error');return fail('録音を確定できませんでした。');}
      return true;
    }
    function cancelRecording(root){
      const discard=control(root,'cancel'),finish=control(root,'stop');
      if(!discard&&!finish)return false;
      const action=discard||finish;
      nil();
      try{action.click();}catch{setState('error');say('Dot側の録音を停止できませんでした。自動送信はしません。');return true;}
      setState('idle');
      if(!discard)say('自動送信しません。文字が残った場合はDotの入力欄で消せます。');
      return true;
    }
    function cancel() {
      if(!allowed()||!owner)return false;
      if(owner.phase==='recording'){
        if(cancelRecording(owner.root))return true;
        owner.cancelRequested=true;owner.cancelDeadline=Date.now()+5000;owner.deadline=owner.cancelDeadline;
        setState('cancelling');
        return true;
      }
      nil();setState('idle');return true;
    }
    function send() {
      if(!allowed()||owner?.phase!=='draft'||!owner.root.isConnected)return false;
      const root=owner.root, ed=editables(root);
      if(ed.length!==1||hasAttachments(root)||editorText(ed[0])!==owner.draft){
        nil();setState('idle');return fail('下書きが変わったため送信しませんでした。');
      }
      const button=control(root,'send');
      // Do not allow a visually adjacent or re-learned stop/call control to be used as send.
      if(!button||button===control(root,'stop')||button===control(root,'start')||button===control(root,'cancel')||!isOf('send',button))
        return fail('送信ボタンを確実に特定できないため送信しませんでした。');
      nil();setState('waiting');
      try{button.click();}catch{setState('error');return fail('送信できませんでした。');}
      return true;
    }
    const panel=document.createElement('details');
    const summary=document.createElement('summary');summary.textContent='マイクのボタン設定';panel.append(summary);
    for(const kind of Object.keys(CAPTIONS)) {
      const b=document.createElement('button');b.type='button';b.textContent=CAPTIONS[kind]+'を指定';
      b.addEventListener('click',()=>{
        if(!allowed())return;
        if(owner && (owner.phase!=='recording'||!['stop','cancel'].includes(kind)))return fail('今の録音・下書きを終えてから設定してください。');
        capture=kind;say('ChatGPTの入力欄にある「'+CAPTIONS[kind]+'」のボタンをクリック。設定時は押した操作を実行しません。');
      });panel.append(b);
    }
    const reset=document.createElement('button');reset.type='button';reset.textContent='指定をリセット';
    reset.onclick=()=>{capture=null;for(const k of Object.keys(teach))delete teach[k];say('マイクのボタン指定をリセットしました。');};
    panel.append(reset);options.controlsHost?.append(panel);
    function learn(ev) {
      if(!capture || !allowed() || (options.controlsHost && ev.composedPath().includes(panel)))return;
      const root=owner?.root||current();
      const b=ev.target instanceof Element?ev.target.closest(BUTTON):null;
      if(!b || !root?.contains(b))return;
      ev.preventDefault();ev.stopImmediatePropagation();
      const kind=capture;
      if(!usable(b)||isCall(b)||contradict(kind,b)||(kind==='send'&&!isOf('send',b))) {
        say('そのボタンは「'+CAPTIONS[kind]+'」に使えません。通話・別の操作は指定できません。');return;
      }
      const marker=selectors(b).filter(m=> all(root).filter(x=>marked(x,[m])).length===1);
      if(!marker.length){say('他のボタンと区別できません。ブラウザから直接使ってください。');return;}
      if(Object.entries(teach).some(([k,marks])=> k!==kind && marked(b,marks))){
        say('別の操作に指定されたボタンなので重複できません。');return;
      }
      // An unrecognized stop button could finish AND send. Treat unknown controls as unsupported.
      if(kind==='stop' && !isOf('stop',b)){
        say('送信せずに録音を確定するボタンだと確認できません。ブラウザで直接操作してください。');return;
      }
      teach[kind]=marker;capture=null;say('「'+CAPTIONS[kind]+'」をこのタブで指定しました。');
    }
    function escape(e){if(e.key==='Escape'&&capture){capture=null;say('ボタンの指定を取り消しました。');}}
    function protectDraft(e) {
      if(!owner || !e.isTrusted || !(e.target instanceof Element) || !owner.root.contains(e.target) || !e.target.closest(EDIT))return;
      if(owner.phase==='recording') {
        const action=control(owner.root,'cancel');
        if(action) action.click();
      }
      nil();setState('idle');say('直接入力があったため、マスコットからの送信は解除しました。');
    }
    document.addEventListener('click',learn,true);document.addEventListener('keydown',escape,true);
    document.addEventListener('beforeinput',protectDraft,true);
    function close(){
      // A native stop control only creates a draft; closing never invokes send.
      if(owner?.phase==='recording'&&allowed()) {
        const action=control(owner.root,'cancel');
        if(action) action.click();
      }
      killed=true;capture=null;nil();panel.remove();
      document.removeEventListener('click',learn,true);document.removeEventListener('keydown',escape,true);document.removeEventListener('beforeinput',protectDraft,true);
    }
    return {start,stop,cancel,send,close,recordingFor,isReady:()=>allowed()&&!!control(current(),'start')};
  };
})();
