// Shared motion policy. The committed DOM always describes the final state.
// Animation is visual only: actions never wait for a previous transition.
const motion=(()=>{
 const doc=document.documentElement,system=matchMedia('(prefers-reduced-motion: reduce)');
 const active=new WeakMap(),memo=new WeakMap(),counting=new Map(),pageOffsets=new Map();
 const timing={instant:80,fast:120,normal:180,medium:220,slow:280,chart:350};
 const ease={standard:'cubic-bezier(.2,0,0,1)',enter:'cubic-bezier(.16,1,.3,1)',smooth:'cubic-bezier(.4,0,.2,1)'};
 let chosen='standard',enabled=false,mode='off',numberFrame=0,markFrame=0,refreshSpin,wasBusy;
 const standard=()=>mode==='standard'&&enabled&&!document.hidden;
 const playable=()=>mode!=='off'&&enabled&&!document.hidden;
 function finishNumbers(){
   if(numberFrame)cancelAnimationFrame(numberFrame);
   numberFrame=0;
   for(const [node,job] of counting)node.nodeValue=job.final;
   counting.clear();
 }
 function stop(){
   finishNumbers();refreshSpin?.cancel();refreshSpin=null;wasBusy=undefined;
   for(const a of document.getAnimations())a.cancel();
 }
 function apply(value){
   chosen=['standard','reduced','off'].includes(value)?value:'standard';
   const next=chosen==='standard'&&system.matches?'reduced':chosen;
   if(mode!==next||!doc.dataset.motion){
     stop();mode=next;doc.dataset.motion=mode;
     if(enabled)refresh(document.getElementById('reload')?.classList.contains('busy'));
   }
   const setting=document.getElementById('motionMode');
   if(setting)setting.value=chosen;
   const note=document.getElementById('motionHint');
   if(note)note.textContent=chosen==='standard'&&system.matches?'已跟随系统减少动效。':
     mode==='off'?'所有操作立即完成。':mode==='reduced'?'仅保留短暂淡入淡出和颜色变化。':'跟随系统的减少动效偏好。';
 }
 function ready(){
   enabled=true;
   mark();
   requestAnimationFrame(()=>{
     doc.dataset.ready='';enabled=true;refresh(document.getElementById('reload')?.classList.contains('busy'));
   });
 }
 function suspend(flag){
   doc.toggleAttribute('data-suspended',flag);
   if(flag)stop();
   else{mark();refresh(document.getElementById('reload')?.classList.contains('busy'))}
 }
 system.addEventListener('change',()=>apply(chosen));
 document.addEventListener('visibilitychange',()=>suspend(document.hidden));
 window.addEventListener('pagehide',()=>suspend(true));
 window.addEventListener('pageshow',()=>suspend(document.hidden));
 apply(window.__quotaMotion||'standard');

 function play(el,frames,duration=timing.normal,curve=ease.standard){
   if(!el||!playable()||doc.hasAttribute('data-suspended'))return;
   active.get(el)?.cancel();
   const a=el.animate(frames,{duration:mode==='reduced'?Math.min(duration,95):duration,easing:curve});
   active.set(el,a);
   const end=()=>{if(active.get(el)===a)active.delete(el)};
   a.oncancel=a.onfinish=end;
   return a;
 }
 function enter(el,dy=6,duration=timing.normal){
   if(!playable()||!el)return;
   const first=standard()?{opacity:.72,translate:'0 '+dy+'px'}:{opacity:.84};
   play(el,[first,{opacity:1,translate:'0 0'}],duration,ease.enter);
 }
 function refresh(busy){
   const icon=document.querySelector('#reload .ico');
   if(!icon||wasBusy===busy)return;
   wasBusy=busy;
   if(!standard()||doc.hasAttribute('data-suspended'))return;
   if(busy){
     refreshSpin?.cancel();
     refreshSpin=icon.animate([{rotate:'0deg'},{rotate:'360deg'}],{duration:900,iterations:Infinity});
   }else if(refreshSpin){
     const turn=(Number(refreshSpin.currentTime)||0)%900/900;
     refreshSpin.cancel();refreshSpin=null;
     play(icon,[{rotate:(turn*360)+'deg'},{rotate:'360deg'}],Math.max(85,(1-turn)*235));
   }
 }
 const text=(el,value)=>{
   if(el&&el.textContent!==value){el.textContent=value;enter(el,2,timing.fast)}
 };

 // Measure selected controls in one read phase. Pseudo-elements are outside
 // document flow, so writing their geometry cannot trigger a resize loop.
 function mark(){
   if(markFrame||document.hidden)return;
   markFrame=requestAnimationFrame(()=>{
     markFrame=0;
     const changes=[];
     for(const group of document.querySelectorAll('.segments,.pSegments,.menu,.tablist')){
       const btn=group.querySelector(':scope > button:is([aria-pressed=true],.selected)');
       if(!btn||!btn.offsetWidth)continue;
       const tab=group.classList.contains('tablist');
       changes.push([group,btn.offsetLeft,btn.offsetTop+(tab?btn.offsetHeight-2:0),btn.offsetWidth,tab?2:btn.offsetHeight]);
     }
     for(const [g,x,y,w,h] of changes){
       for(const [key,n] of [['x',x],['y',y],['width',w],['height',h]]){
         const prop='--marker-'+key;
         if(g.style.getPropertyValue(prop)!==n+'px')g.style.setProperty(prop,n+'px');
       }
       if(!g.classList.contains('measured'))g.classList.add('measured');
     }
   });
 }
 window.addEventListener('resize',mark);
 document.addEventListener('click',mark,true);
 document.addEventListener('change',mark,true);
 document.fonts?.ready.then(mark);

 // Normalized text nodes and the same unit allow a numeric update. Never
 // interpolate a reset, owner change, range switch or a missing measurement.
 function tick(now){
   for(const [node,job] of counting){
     const p=Math.min(1,Math.max(0,(now-job.start)/timing.slow));
     if(!node.isConnected||p>=1||!standard()){
       node.nodeValue=job.final;counting.delete(node);continue;
     }
     const value=job.from+(job.to-job.from)*(1-(1-p)**3);
     const str=job.prefix+job.format.format(value)+job.suffix;
     if(str!==node.nodeValue)node.nodeValue=str;
   }
   numberFrame=counting.size?requestAnimationFrame(tick):0;
 }
 function value(el,next,same){
   const a=el.firstChild,b=next.firstChild;
   if(!a||!b||a.nodeType!==3||b.nodeType!==3)return false;
   const job=counting.get(a);
   if(job?.final===b.nodeValue&&same)return true;
   counting.delete(a);
   if(el.isEqualNode(next))return true;
   const pattern=/^([¥]?)(\d[\d,]*(?:\.\d+)?)([%万亿]?)$/;
   const prev=a.nodeValue.match(pattern),end=b.nodeValue.match(pattern);
   if(!same||!standard()||!prev||!end||prev[1]!==end[1]||prev[3]!==end[3]||
      el.childNodes.length!==next.childNodes.length||el.lastElementChild?.textContent!==next.lastElementChild?.textContent){
     el.replaceChildren(...next.childNodes);enter(el,0,timing.fast);return true;
   }
   const digits=(end[2].split('.')[1]||'').length;
   const format=new Intl.NumberFormat('zh-CN',{minimumFractionDigits:digits,maximumFractionDigits:digits,useGrouping:end[2].includes(',')});
   counting.set(a,{start:performance.now(),from:Number(prev[2].replaceAll(',','')),to:Number(end[2].replaceAll(',','')),prefix:end[1],suffix:end[3],format,final:b.nodeValue});
   if(!numberFrame)numberFrame=requestAnimationFrame(tick);
   return true;
 }

 // Update a small, known markup tree while retaining focused controls, clamped
 // table scroll positions, ongoing transitions and explicitly managed subtrees.
 function patch(host,markup,{keep='',same=false}={}){
   if(!host)return false;
   const saved=memo.get(host);
   if(saved?.html===markup&&saved.first===host.firstChild&&saved.last===host.lastChild)return false;
   const remember=()=>memo.set(host,{html:markup,first:host.firstChild,last:host.lastChild});
   if(!host.firstChild){host.innerHTML=markup;remember();mark();return true}
   const range=document.createRange();range.selectNodeContents(host);
   const fragment=range.createContextualFragment(markup);
   function match(a,b){
     if(!a||a.nodeName!==b.nodeName)return false;
     if(a.nodeType!==1)return true;
     if(a.id||b.id)return a.id===b.id;
     if(a.nodeName==='SECTION'&&(a.classList.contains('tablePanel')!==b.classList.contains('tablePanel')))return false;
     return a.dataset?.key===b.dataset?.key;
   }
   function sync(parent,next){
     let cursor=parent.firstChild;
     for(const node of [...next.childNodes]){
       if(!match(cursor,node)){
         const found=node.id||node.dataset?.key?[...parent.children].find(child=>match(child,node)):null;
         if(found){parent.insertBefore(found,cursor);cursor=found}
         else if(cursor&&match(cursor.nextSibling,node)){const stale=cursor;cursor=cursor.nextSibling;stale.remove()}
         else{parent.insertBefore(node,cursor);continue}
       }
       const current=cursor;cursor=current.nextSibling;
       if(current.nodeType!==1){if(current.nodeValue!==node.nodeValue)current.nodeValue=node.nodeValue;continue}
       if(keep&&current.matches(keep))continue;
       if(current.isEqualNode(node))continue;
       if(current.classList.contains('big')&&node.classList.contains('big')&&value(current,node,same))continue;
       for(const name of current.getAttributeNames()){
         if(name!=='style'&&!node.hasAttribute(name))current.removeAttribute(name);
       }
       for(const {name,value:v} of node.attributes){
         if(name==='class'&&current.classList.contains('measured')&&v===current.className.replace(' measured',''))continue;
         if(current.getAttribute(name)!==v)current.setAttribute(name,v);
       }
       sync(current,node);
     }
     while(cursor){const old=cursor;cursor=cursor.nextSibling;old.remove()}
   }
   sync(host,fragment);remember();mark();return true;
 }

 // Stable keys preserve cells when sorting or paging, and skip parsing rows
 // whose rendered content did not change during a background refresh.
 const rowHTML=new WeakMap();
 function rows(body,items,empty){
   if(!items.length){patch(body,empty);return}
   const prev=new Map(Array.from(body.rows,r=>[r.dataset.key,r]));
   if(!items.some(([k])=>prev.has(k))){
     // One parse on first draw or when the user changes to another table.
     body.innerHTML=items.map(([,html])=>html).join('');
     Array.from(body.rows).forEach((r,i)=>{r.dataset.key=items[i][0];rowHTML.set(r,items[i][1])});
     return;
   }
   let at=body.firstElementChild;
   for(const [key,html] of items){
     let row=prev.get(key);
     if(!row){
       const template=document.createElement('tbody');
       template.innerHTML=html;row=template.firstElementChild;
       row.dataset.key=key;rowHTML.set(row,html);
     }else if(rowHTML.get(row)!==html){
       const tmp=document.createElement('tbody');tmp.innerHTML=html;
       const ref=tmp.firstElementChild;
       for(const attr of ref.attributes)row.setAttribute(attr.name,attr.value);
       patch(row,ref.innerHTML);rowHTML.set(row,html);
     }
     if(row!==at)body.insertBefore(row,at);
     at=row.nextElementSibling;prev.delete(key);
   }
   for(const stale of prev.values())stale.remove();
 }
 const values=new WeakMap(),firstCharts=new Set();
 function bars(root){
   if(!root)return;
   const key=root.id==='plot'||root.id==='pPlot'?root.id+'-'+document.body.dataset.page:'';
   const intro=key&&!firstCharts.has(key);
   for(const el of root.querySelectorAll('[data-bar-width],[data-bar-height]')){
     const wide=el.hasAttribute('data-bar-width'),n=Math.max(0,Math.min(100,Number(wide?el.dataset.barWidth:el.dataset.barHeight)||0));
     const old=values.get(el);
     if(old?.n===n)continue;
     const size=wide?'width':'height';
     let from=old?.n??(intro&&!wide?0:n);
     if(old?.animation?.playState==='running'){
       const progress=old.animation.effect.getComputedTiming().progress??1;
       from=old.from+(old.n-old.from)*progress;
     }
     el.style[size]=n+'%';
     const job={n,from};values.set(el,job);
     if(!wide)firstCharts.add(key);
     if(!standard()||Math.abs(from-n)<.01)continue;
     const axis=wide?'scaleX':'scaleY';
     el.style.transformOrigin=wide?'left center':'center bottom';
     const frames=n>0?[{transform:axis+'('+from/n+')'},{transform:axis+'(1)'}]:
       [{[size]:from+'%'},{[size]:'0%'}];
     const a=play(el,frames,wide?timing.slow:timing.chart);
     if(a){job.animation=a;a.addEventListener('finish',()=>{delete job.animation},{once:true})}
   }
 }
 function line(plot,changed){
   const svg=plot.querySelector('.cacheCurve,#curvePlot svg');
   if(!svg||!changed)return;
   if(!firstCharts.has(plot.id+'-line')&&standard()){
     play(svg,[{clipPath:'inset(-6px 100% -6px 0)'},{clipPath:'inset(-6px 0 -6px 0)'}],timing.chart,ease.smooth);
     firstCharts.add(plot.id+'-line');
   }else enter(svg,0,timing.normal);
 }
 function fold(plot,visible){
   const wrap=plot.closest('.chartFold');
   if(!wrap)return;
   wrap.toggleAttribute('data-folded',!visible);wrap.inert=!visible;
   plot.hidden=!visible;
 }
 function morph(el,action){
   if(!el||!standard()||!el.isConnected)return action();
   const old=el.getBoundingClientRect().height;
   active.get(el)?.cancel();
   const result=action();
   if(!el.isConnected)return result;
   const height=el.getBoundingClientRect().height;
   if(Math.abs(old-height)>1)play(el,[{height:old+'px',overflow:'clip'},{height:height+'px',overflow:'clip'}],timing.medium);
   return result;
 }
 function beforePage(key){
   const main=document.querySelector('main');
   const coords={doc:window.scrollY,main:main.scrollTop};
   for(const id of ['tableScroll','pDataScroll','scroll','pChartScroll','pScroller']){
     const node=document.getElementById(id);if(node?.offsetWidth)coords[id]=[node.scrollLeft,node.scrollTop];
   }
   pageOffsets.set(key,coords);
 }
 function afterPage(key){
   const old=pageOffsets.get(key)||{},main=document.querySelector('main');
   window.scrollTo(0,old.doc||0);main.scrollTop=old.main||0;
   for(const id of ['tableScroll','pDataScroll','scroll','pChartScroll','pScroller']){
     const node=document.getElementById(id);
     if(node&&old[id]){node.scrollLeft=old[id][0];node.scrollTop=old[id][1]}
   }
   const pane=document.getElementById(['models','projects'].includes(key)?'projectPane':'body');
   enter(pane.querySelector('.analysis,.historySummary,.empty'),7);
   enter(pane.querySelector('.tablewrap,.pHeat'),6);
   enter(document.getElementById('pageTitle'),3,timing.fast);
   mark();
 }
 function resizeObserver(layout){
   let frame=0,width=-1;
   const observer=new ResizeObserver(entries=>{
     const w=entries[0]?.contentRect.width;
     if(!w||w===width)return;
     width=w;
     if(!frame)frame=requestAnimationFrame(()=>{frame=0;if(!document.hidden)layout()});
   });
   return {observe:x=>observer.observe(x),disconnect(){
     cancelAnimationFrame(frame);frame=0;width=-1;observer.disconnect();
   }};
 }
 function popup(box,anchor){
   const r=anchor.getBoundingClientRect(),height=box.offsetHeight;
   const up=innerHeight-r.bottom<height+14&&r.top>innerHeight-r.bottom;
   box.toggleAttribute('data-up',up);
   box.style.left=Math.max(8,Math.min(innerWidth-12,r.right)-box.offsetWidth)+'px';
   const y=up?r.top-height-6:r.bottom+6;
   box.style.top=Math.max(8,Math.min(innerHeight-height-8,y))+'px';
   mark();
 }
 return {apply,ready,enter,mark,suspend,line,text,refresh,patch,rows,bars,fold,morph,beforePage,afterPage,resizeObserver,popup,
   get preference(){return chosen},get mode(){return mode}};
})();
