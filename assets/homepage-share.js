import {buildShareUrls, createQrMatrix, normalizeShareData} from '/tools/_shared/js/share.js?v=33';
import {safeTextElement} from '/tools/_shared/js/dom.js?v=33';

function button(label,action){const el=safeTextElement(document,'button',label);el.type='button';el.dataset.shareAction=action;return el}
function drawQr(canvas,url){
  const matrix=createQrMatrix(url),quiet=4,size=6,total=(matrix.length+quiet*2)*size;
  canvas.width=canvas.height=total;const ctx=canvas.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,total,total);ctx.fillStyle='#111';
  matrix.forEach((row,y)=>row.forEach((dark,x)=>{if(dark)ctx.fillRect((x+quiet)*size,(y+quiet)*size,size,size)}));
}
function copyText(value,status,label='Copied'){
  const fallback=()=>{const area=document.createElement('textarea');area.value=value;area.setAttribute('readonly','');area.style.position='fixed';area.style.opacity='0';document.body.append(area);area.select();const ok=document.execCommand('copy');area.remove();if(!ok)throw new Error('Copy failed')};
  const operation=navigator.clipboard?.writeText?Promise.resolve().then(()=>navigator.clipboard.writeText(value)).catch(fallback):Promise.resolve().then(fallback);
  return operation.then(()=>{status.textContent=label;setTimeout(()=>{status.textContent=''},2200)}).catch(()=>{status.textContent='Copy unavailable. Select and copy the page link.'});
}

let dialog,lastTrigger,current,qrLoad;
function loadQr(){
  if(!qrLoad){
    qrLoad=new Promise((resolve,reject)=>{
      const script=document.createElement('script');
      script.src='/tools/_shared/vendor/qrcode-generator/1.4.4/qrcode.js?v=33';
      script.onload=resolve;
      script.onerror=()=>{
        script.remove();
        qrLoad=undefined;
        reject(new Error('QR generator unavailable'));
      };
      document.head.append(script);
    });
  }
  return qrLoad;
}
function showQr(modal,share){
  const canvas=modal.querySelector('canvas');
  const save=modal.querySelector('[data-share-action="save-qr"]');
  const message=modal.querySelector('.share-qr p');
  canvas.hidden=save.hidden=true;
  const render=()=>{
    if(current!==share)return;
    drawQr(canvas,share.url);
    canvas.hidden=save.hidden=false;
    message.textContent='Generated locally in your browser.';
  };
  const unavailable=()=>{
    if(current===share)message.textContent='QR code unavailable. You can still copy the link.';
  };
  message.textContent='Loading QR code…';
  if(typeof globalThis.qrcode==='function'){
    try{render()}catch{unavailable()}
  }else{
    loadQr().then(render).catch(unavailable);
  }
}
function ensureDialog(){
  if(dialog)return dialog;
  dialog=document.createElement('div');dialog.className='share-dialog';dialog.hidden=true;dialog.setAttribute('role','dialog');dialog.setAttribute('aria-modal','true');dialog.setAttribute('aria-labelledby','share-dialog-title');
  dialog.innerHTML='<div class="share-panel"><div class="share-heading"><h2 id="share-dialog-title">Share</h2><button type="button" class="share-close" data-share-action="close" aria-label="Close sharing dialog">×</button></div><p class="share-copy"></p><label class="share-link-label" for="share-page-link">Page link</label><div class="share-link-row"><input id="share-page-link" class="share-url" type="url" readonly><button type="button" data-share-action="copy">Copy link</button></div><div class="share-primary"></div><div class="share-actions"></div><details class="share-qr"><summary>WeChat / Save QR</summary><canvas aria-label="QR code for this page"></canvas><button type="button" data-share-action="save-qr">Save QR as PNG</button><p>Generated locally in your browser.</p></details><p class="share-status" aria-live="polite" aria-atomic="true"></p></div>';
  document.body.append(dialog);
  const status=dialog.querySelector('.share-status');
  const link=dialog.querySelector('.share-url');
  dialog.addEventListener('click',async event=>{
    if(event.target===dialog)closeShare();
    const action=event.target.closest('[data-share-action]')?.dataset.shareAction;
    if(action==='close')closeShare();
    if(action==='copy'){
      await copyText(current.url,status);
      if(status.textContent.startsWith('Copy unavailable')){
        link.focus();
        link.select();
      }
    }
    if(action==='native'){
      const share=current;
      try{
        await navigator.share({title:share.title,text:share.text,url:share.url});
        if(current===share&&!dialog.hidden)closeShare();
      }catch(error){
        if(current===share&&!dialog.hidden&&error?.name!=='AbortError'){
          status.textContent='Device sharing unavailable. Copy the link or choose a service.';
        }
      }
    }
    if(action==='save-qr'){
      const a=document.createElement('a');
      a.download='smbajwa-share-qr.png';
      a.href=dialog.querySelector('canvas').toDataURL('image/png');
      a.click();
    }
  });
  dialog.addEventListener('keydown',event=>{
    if(event.key==='Escape')closeShare();
    if(event.key==='Tab'){
      const items=[...dialog.querySelectorAll('button,a[href],input,summary')].filter(el=>{
        const closed=el.closest('details:not([open])');
        return !el.hidden&&!el.disabled&&(!closed||el===closed.querySelector('summary'))&&el.getClientRects().length>0;
      });
      const first=items[0],last=items.at(-1);
      if(event.shiftKey&&document.activeElement===first){event.preventDefault();last.focus()}
      else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first.focus()}
    }
  });
  return dialog;
}
function openShare(input,trigger){
  current=normalizeShareData(input);lastTrigger=trigger||document.activeElement;const modal=ensureDialog(),actions=modal.querySelector('.share-actions');actions.replaceChildren();
  const primary=modal.querySelector('.share-primary');
  primary.replaceChildren();
  modal.querySelector('.share-url').value=current.url;
  if(typeof navigator.share==='function')primary.append(button('Share with device…','native'));
  for(const [name,href] of Object.entries(buildShareUrls(current))){const a=document.createElement('a');a.textContent=name;a.href=href;a.target='_blank';a.rel='noopener noreferrer';actions.append(a)}
  modal.querySelector('.share-copy').textContent=current.text;modal.querySelector('.share-status').textContent='';showQr(modal,current);modal.hidden=false;document.body.classList.add('share-open');modal.querySelector('.share-close').focus();
}
function closeShare(){if(!dialog)return;dialog.hidden=true;document.body.classList.remove('share-open');lastTrigger?.focus()}

for (const trigger of document.querySelectorAll('button[data-share]')) {
  trigger.addEventListener('click', event => {
    // The shared listener remains in use on the public tools.
    event.stopPropagation();
    openShare({
      url: trigger.dataset.shareUrl,
      title: trigger.dataset.shareTitle,
      text: trigger.dataset.shareText
    }, trigger);
  });
}
