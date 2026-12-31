// Included only in the macOS dashboard, before initDashboard. The desktop
// bridge and floating WebView are deliberately shared without any Mac shim.
(()=>{
 const root=document.documentElement;
 if(root.dataset.platform!=='macos')return;
 // KnownPlan::display_name in openai/codex, codex-rs/protocol/src/auth.rs.
 // The ledger, workspace kind, primary keys and filter values use r.plan.
 labels.self_serve_business_prolite='Self Serve Business ProLite';
 paths.panel='M12 6l-6 6 6 6 M19 6l-6 6 6 6';

 // Native selects already expose the full option in the popup. Retain the
 // more specific account and project hints set by the existing renderers.
 function hint(event){
   const el=event.target.closest('td .tag,#plan,#modelFilter,#pModel');
   if(el)el.title=el.selectedOptions?.[0]?.textContent||el.textContent;
 }
 document.addEventListener('pointerover',hint);
 document.addEventListener('focusin',hint);

 // The exact day view, annual layout and user text size can all change
 // the space above the table without a window resize. When there is no
 // room for a header and three rows, let main own the only vertical scroll.
 const pane=$('projectPane'),main=document.querySelector('main');
 let tableFrame=0;
 function fitTable(){
   tableFrame=0;
   const table=$('pDataScroll');
   if(pane.hidden||document.hidden||!table?.clientWidth||!$('projectSummary'))return;
   const top=table.getBoundingClientRect().top-main.getBoundingClientRect().top+main.scrollTop;
   const room=main.clientHeight-top-($('pPager')?.offsetHeight||0)-12;
   pane.toggleAttribute('data-page-scroll',room<138);
 }
 // A scrollbar can change the calendar width. Apply the decision outside
 // ResizeObserver delivery and coalesce the changes from the same frame.
 const tableSpace=new ResizeObserver(()=>{
   if(!tableFrame)tableFrame=requestAnimationFrame(fitTable);
 });
 // Observe the page slot only, never the rows, date cells or counter text.
 const watchPanel=()=>{
   tableSpace.disconnect();
   if(tableFrame){cancelAnimationFrame(tableFrame);tableFrame=0}
   if(pane.hidden||!$('projectSummary')){
     pane.removeAttribute('data-page-scroll');
     return;
   }
   for(const el of [main,$('filters'),$('projectSummary'),pane.querySelector('.rowhead'),$('pPager')]){
     if(el)tableSpace.observe(el);
   }
 };
 new MutationObserver(watchPanel).observe(pane,{childList:true,attributeFilter:['hidden','data-scope']});
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)watchPanel()});

 if(window.__quotaMacOS!==true)return;
 const send=op=>window.__TAURI__.core.invoke('ui',{op,args:[]});
 const sidebar=$('sidebar'),brand=sidebar.querySelector('.brand');
 const blocked='button,a,input,textarea,select,label,summary,dialog,.popover,[role=button],[role=menu],[contenteditable]';
 const draggable=target=>!target.closest(blocked)&&!!target.closest('header.top,.brand');
 function inTitle(event){
   const el=event.target;
   return !event.defaultPrevented&&event.button===0&&!event.ctrlKey&&
     (draggable(el)||(el===sidebar&&event.clientY<brand.getBoundingClientRect().top));
 }
 // Let AppKit own the standard buttons, resize borders, mouse tracking and
 // actual movement. Do not attach Tauri's generic double-click maximize.
 let second;
 document.addEventListener('mousedown',event=>{
   second=null;
   if(!inTitle(event))return;
   event.preventDefault();
   if(event.detail===2)second=[event.screenX,event.screenY];
   else if(event.detail===1)send('macDrag');
 });
 document.addEventListener('mouseup',event=>{
   const at=second;second=null;
   if(at&&inTitle(event)&&Math.abs(event.screenX-at[0])<3&&Math.abs(event.screenY-at[1])<3)
     send('macDoubleClick');
 });

 // All native geometry is in points, not backing pixels. Retain the last
 // good insets while macOS moves the buttons into its fullscreen overlay.
 window.__quotaMacLayout=info=>{
   if(!info.fullscreen&&info.right>0&&info.bottom>0){
     root.style.setProperty('--mac-buttons-end',info.right+'px');
     root.style.setProperty('--mac-buttons-bottom',info.bottom+'px');
   }
   if('material' in info)root.toggleAttribute('data-material',info.material);
   root.toggleAttribute('data-solid',info.solid);
   root.toggleAttribute('data-contrast',info.contrast);
   root.toggleAttribute('data-inactive',!info.active);
   root.toggleAttribute('data-reduce-motion',info.reduced);
   if(window.__quotaTest&&'material' in info){
     const safe=brand.getBoundingClientRect().top>=info.bottom&&sidebar.offsetWidth>=info.right;
     const ok=info.buttons===3&&info.overlay&&safe&&!$('windowControls');
     window.__TAURI__.core.invoke('ui',{op:'test',args:[ok?'AppKit title and 3 native buttons verified':'FAIL AppKit titlebar']});
   }
 };
 let refreshTimer;
 function refresh(){
   clearTimeout(refreshTimer);
   refreshTimer=setTimeout(()=>{if(!document.hidden)send('macMetrics')},100);
 }
 window.addEventListener('blur',()=>{second=null;root.setAttribute('data-inactive','')});
 window.addEventListener('focus',()=>{root.removeAttribute('data-inactive');refresh()});
 window.addEventListener('resize',refresh);
 document.addEventListener('visibilitychange',refresh);
 for(const query of ['prefers-reduced-motion: reduce','prefers-contrast: more','prefers-reduced-transparency: reduce']){
   matchMedia('('+query+')').addEventListener('change',refresh);
 }
})();
