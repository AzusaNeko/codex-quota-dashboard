// Only the Windows dashboard replaces the native caption. Tauri handles dragging
// and double-clicks, including when the title changes during navigation.
function mountTitlebar(win){
 if(!win)return;
 const header=document.querySelector('header.top'),controls=document.createElement('div');
 header.classList.add('integrated');
 header.dataset.tauriDragRegion='deep';
 document.querySelector('.brand').dataset.tauriDragRegion='deep';
 header.querySelector('.actions').dataset.tauriDragRegion='false';
 controls.dataset.tauriDragRegion='false';
 controls.id='windowControls';
 controls.setAttribute('role','group');
 controls.setAttribute('aria-label','窗口控制');
 Object.assign(paths,{
   minimize:'M5 12h14',
   maximize:'M14 4h6v6 M20 4l-6 6 M10 20H4v-6 M4 20l6-6',
   restore:'M20 4l-6 6m0-6v6h6 M4 20l6-6m0 6v-6H4'
 });
 function label(btn,text,glyph){
   btn.title=text;
   btn.setAttribute('aria-label',text);
   btn.innerHTML=icon(glyph);
 }
 function button(id,text,glyph,action){
   const btn=document.createElement('button');
   btn.type='button';btn.id=id;btn.className='iconbtn';
   label(btn,text,glyph);
   btn.onclick=action;
   controls.append(btn);
   return btn;
 }
 button('winMinimize','最小化','minimize',win.minimize);
 const toggle=button('winMaximize','最大化','maximize',async()=>{await win.toggle();checkCaption()});
 button('winClose','关闭看板','close',win.close);
 header.append(controls);
 let maximized=false,frame=0,revision=0,settle;
 async function syncMaximized(){
   const request=++revision,next=await win.maximized();
   if(request!==revision||next===maximized)return;
   maximized=next;
   label(toggle,next?'还原':'最大化',next?'restore':'maximize');
 }
 function onResize(){
   if(!frame)frame=requestAnimationFrame(()=>{frame=0;syncMaximized()});
 }
 function checkCaption(){
   onResize();
   // When the restored window already fills the work area, maximizing it
   // need not resize the WebView. Re-read native state after the OS command.
   clearTimeout(settle);
   settle=setTimeout(syncMaximized,180);
 }
 // Tauri consumes the double-click in its document mousedown listener.
 // Observe it in capture phase without taking over native dragging.
 window.addEventListener('mousedown',event=>{
   if(event.button===0&&event.detail===2&&
      event.target.closest('[data-tauri-drag-region]')?.dataset.tauriDragRegion==='deep'&&
      !event.target.closest('button'))checkCaption();
 },true);
 window.addEventListener('resize',onResize);
 window.addEventListener('focus',checkCaption);
 checkCaption();
}
mountTitlebar(window.quotaDesktop.titlebar);
