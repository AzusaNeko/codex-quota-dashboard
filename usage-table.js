// Results, shares, pagination and CSV all derive from the same filtered set.
function createUsageTable(onDrill,openHeat,quotaFields,quotaColumns){
 let ctx,tab='project',search='',order='n',dir='desc',page=0,menu='';
 const cap=60;
 const labels={project:'项目分布',model:'模型分布',detail:'用量明细',heat:'热力图'};
 const titles={project:'项目',model:'模型',time:'时间',n:'Token 用量',share:'用量占比',usd:'API 等值',costShare:'金额占比',
   i:'普通输入',c:'缓存输入',o:'输出',requests:'请求次数',cache:'缓存命中率',quota:'今日占周额度'};
 const fieldTip={quota:'所选账号本轮内的今日用量 ÷ 满周估算，按本机匹配请求计算',cache:'缓存输入 ÷ 全部输入',
   usd:'按每次请求的标准价格估算，未定价模型不计金额',costShare:'只按有价格的模型计算',share:'占所选范围内本机 Token 总量的比例'};
 const columnSet=(dimension,showCost,today)=>{
   const keys=dimension==='detail'?['time','project','model','n']: [dimension,'n','share'];
   if(today&&dimension!=='detail')keys.push('quota');
   if(showCost)keys.push('usd',...(dimension==='detail'?[]:['costShare']));
   keys.push('i','c','o','requests','cache');
   return keys;
 };
 const hidden={};
 for(const dim of ['project','model','detail']){
   let savedSet;
   try{savedSet=JSON.parse(saved('usageColumns.'+dim))}catch{}
   hidden[dim]=new Set(Array.isArray(savedSet)?savedSet:[]);
 }
 function reset(next=tab){
   tab=next;search='';order='n';dir='desc';page=0;close();
 }
 function close(){
   menu='';
   if($('pToolsPop'))$('pToolsPop').hidden=true;
   for(const b of document.querySelectorAll('[data-usage-tool]'))b.setAttribute('aria-expanded','false');
 }
 function scopeKeys(r){
   return [tab==='model'?ctx.project:r.key,tab==='project'?ctx.model:r.model];
 }
 function value(r,k){
   if(k==='project')return r.name;
   if(k==='quota')return ctx.weekUsage.read(...scopeKeys(r)).pc;
   return r[k];
 }
 function ordered(){
   const q=search.trim().toLowerCase();
   const entries=ctx.view.getRows(tab).filter(r=>!q||(tab==='project'?r.name:tab==='model'?r.model:r.name+' '+r.model+' '+r.time).toLowerCase().includes(q));
   return ledgerView.order(entries,r=>value(r,order),dir);
 }
 function share(ratio,kind){
   if(ratio==null)return '—';
   const s=ratio>0&&ratio<.001?'＜0.1%':(ratio*100).toFixed(1)+'%';
   return '<div class="pShare '+kind+'"><i><b data-bar-width="'+100*ratio+'"></b></i>'+s+'</div>';
 }
 function cell(r,k){
   const v=value(r,k);if(v==null)return '—';
   if(k==='project'||k==='model'){
     const name=k==='model'&&v==='unknown'?'未识别模型':v;
     return '<button class="pDrill '+(k==='model'?'modelName':'')+'" data-drill="'+k+'" title="'+esc(name)+'">'+esc(name)+'</button>';
   }
   if(k==='time')return '<button class="pTimeLink" title="'+esc(r.time+(r.until!==r.time?' – '+r.until:''))+'">'+(r.time.length>10?r.time.slice(5,16):r.time)+'</button>';
   if(k==='usd')return '<span title="'+(r.unknown?num(r.unknown)+' Token 未定价':'人民币估算')+'">'+(r.unknown?'部分 ':'')+money(v)+'</span>';
   if(k==='quota')return ctx.weekLine(...scopeKeys(r));
   if(k==='share'||k==='costShare')return share(v,k==='share'?'':'inCost');
   if(k==='cache')return ctx.byModel?neat(v)+'%':projectCalendarMath.percentage(v,tab==='detail');
   if(k==='requests')return num(v);
   return '<span title="'+num(v)+' Token">'+tok(v)+'</span>';
 }
 function header(fields){
   return fields.map(k=>{
     const sort=k===order?' aria-sort="'+(dir==='desc'?'descending':'ascending')+'"':'';
     const type=['project','model','time'].includes(k)?'':'num';
     const title=fieldTip[k]?' title="'+fieldTip[k]+'"':'';
     return '<th class="'+type+'"'+sort+'><button data-usage-sort="'+k+'"'+title+'>'+titles[k]+(k==='quota'||k==='cache'||k==='usd'?icon('help'):'')+(k===order?icon(dir==='desc'?'down':'up'):'')+'</button></th>';
   }).join('');
 }
 function fields(){
   return columnSet(tab,ctx.showCost,ctx.scope==='today');
 }
 function drawRows(restore=false){
   const display=fields().filter((k,i)=>i===0||!hidden[tab].has(k));
   const rows=ordered(),sc=$('pDataScroll'),prev=restore?sc.scrollLeft:0;
   page=Math.max(0,Math.min(page,Math.ceil(rows.length/cap)-1));
   const first=page*cap;
   motion.patch($('pUsageHead'),'<tr>'+header(display)+'</tr>');
   motion.rows($('pUsageBody'),rows.slice(first,first+cap).map((r,i)=>[
     JSON.stringify([tab,tab==='model'?r.model:r.key,...(tab==='detail'?[r.model,r.time]:[])]),
     '<tr data-usage-row="'+(first+i)+'">'+display.map(k=>'<td class="pField-'+k+(['project','model','time'].includes(k)?'':' num')+'">'+cell(r,k)+'</td>').join('')+'</tr>']),
     '<tr><td class="empty" colspan="'+display.length+'">'+(search?'没有匹配的记录':'所选时段暂无用量')+'</td></tr>');
   sizeBars(sc);sc.scrollLeft=prev;sc.scrollTop=0;
   $('pUsageBody').onclick=e=>{
     const tr=e.target.closest('[data-usage-row]');if(!tr)return;
     const row=rows[Number(tr.dataset.usageRow)],drill=e.target.closest('[data-drill]');
     if(drill)onDrill(drill.dataset.drill,row);
     else usageChart.detail({values:row,parts:row.parts,title:tab==='detail'?row.time:tab==='model'?row.model:row.name},ctx.showCost,!ctx.byModel);
   };
   $('pUsageHead').onclick=e=>{
     const b=e.target.closest('[data-usage-sort]');if(!b)return;
     const k=b.dataset.usageSort;
     dir=k===order&&dir==='desc'?'asc':'desc';order=k;page=0;drawRows(true);
     $('pUsageHead').querySelector('[data-usage-sort="'+k+'"]').focus({preventScroll:true});
   };
   $('pExport').disabled=!rows.length;
   $('pExport').onclick=()=>download(rows);
   $('pPager').hidden=rows.length<=cap;
   $('pPager').innerHTML='<span>共 '+num(rows.length)+' 条</span><div class="toolbar"><button class="iconbtn" id="pPrev" aria-label="上一页" '+(!page?'disabled':'')+'>'+icon('chevron')+'</button>'+(page+1)+' / '+Math.ceil(rows.length/cap)+
     '<button class="iconbtn" id="pNext" aria-label="下一页" '+(first+cap>=rows.length?'disabled':'')+'>'+icon('chevron')+'</button></div>';
   $('pPrev').onclick=()=>{page--;drawRows(true)};
   $('pNext').onclick=()=>{page++;drawRows(true)};
   $('pTabs').querySelector('[aria-pressed=true] .count').textContent=num(rows.length);
 }
 function download(rows){
   const detail=tab==='detail',model=tab==='model';
   const title=detail?['时段','项目名称','模型','时段截止']:['项目名称',model?'模型':'所选模型'];
   title.push('起始时间','截止时间','总Token','用量占比','普通输入','缓存输入','输出','请求数','缓存命中率','含推断工作树');
   if(ctx.showCost)title.push('API等值（元）','已计价金额占比','未计价Token','美元兑人民币汇率');
   if(ctx.scope==='today'&&!detail)title.push(...quotaColumns);
   if(!ctx.byModel)title.push('缓存写入');
   const pct=n=>n==null?'':(n*100).toFixed(4)+'%';
   const data=rows.map(r=>{
     const cells=detail?[r.time,r.name,r.model,r.until]:[model?ctx.projectName:r.name,model?r.model:ctx.model||'全部模型'];
     cells.push(ctx.view.from,ctx.view.to,r.n,pct(r.share),r.i,r.c,r.o,r.requests,r.cache==null?'':r.cache.toFixed(4)+'%',ctx.include?'是':'否');
     if(ctx.showCost)cells.push(r.usd==null?'':(r.usd*fx).toFixed(4),pct(r.costShare),r.unknown,fx);
     if(ctx.scope==='today'&&!detail)cells.push(...quotaFields(...scopeKeys(r)));
     if(!ctx.byModel)cells.push(r.cacheWrite??'');
     return cells;
   });
   return saveCsv([title,...data],labels[tab]);
 }
 function position(){
   if(!menu)return;
   const box=$('pToolsPop'),anchor=$('pTools').querySelector('[data-usage-tool="'+menu+'"]');
   if(!anchor||!box)return;
   motion.popup(box,anchor);
 }
 function tools(action){
   const old=menu;close();if(old===action)return;
   menu=action;
   const pop=$('pToolsPop'),keys=fields();
   const title={filter:'筛选',sort:'排序',columns:'显示列'}[action];
   $('pTools').querySelector('[data-usage-tool="'+action+'"]').setAttribute('aria-expanded','true');
   pop.innerHTML='<div class="between"><strong>'+title+'</strong><button id="pPopClose" class="iconbtn" aria-label="关闭工具">'+icon('close')+'</button></div>';
   $('pPopClose').onclick=close;
   if(action==='columns'){
     pop.insertAdjacentHTML('beforeend','<div class="columnList">'+keys.map((k,i)=>'<label><input type="checkbox" data-field="'+k+'" '+(!i||!hidden[tab].has(k)?'checked':'')+(i?'':' disabled')+'>'+titles[k]+'</label>').join('')+'</div><button class="link" id="pDefaultColumns">恢复默认列</button>');
     const persist=()=>{savePref('usageColumns.'+tab,JSON.stringify([...hidden[tab]]));drawRows(true)};
     for(const field of pop.querySelectorAll('[data-field]'))field.onchange=()=>{
       if(field.checked)hidden[tab].delete(field.dataset.field);else hidden[tab].add(field.dataset.field);
       persist();
     };
     $('pDefaultColumns').onclick=()=>{hidden[tab].clear();persist();close()};
   }else if(action==='sort'){
     pop.insertAdjacentHTML('beforeend','<select aria-label="明细排序字段" id="pOrder">'+keys.map(k=>'<option value="'+k+'">'+titles[k]+'</option>').join('')+'</select>'+
     '<div class="segments"><button data-sort-dir="desc">降序</button><button data-sort-dir="asc">升序</button></div>');
     $('pOrder').value=order;
     $('pOrder').onchange=e=>{order=e.target.value;page=0;drawRows()};
     for(const b of pop.querySelectorAll('[data-sort-dir]')){
       b.setAttribute('aria-pressed',String(dir===b.dataset.sortDir));
       b.onclick=()=>{dir=b.dataset.sortDir;page=0;drawRows();close()};
     }
   }else{
     pop.insertAdjacentHTML('beforeend','<form id="pSearchForm"><input type="search" id="pSearch" placeholder="'+(tab==='detail'?'项目、模型或时间':tab==='project'?'搜索项目':'搜索模型')+'" aria-label="搜索当前明细"><div class="between"><button type="button" class="link" id="pClearQuery">清除</button><button class="btn primary">应用</button></div></form>');
     $('pSearch').value=search;
     $('pSearchForm').onsubmit=e=>{e.preventDefault();search=$('pSearch').value.trim();page=0;render(ctx)};
     $('pClearQuery').onclick=()=>{search='';page=0;render(ctx)};
   }
   pop.hidden=false;position();pop.querySelector('input:not(:disabled),select')?.focus({preventScroll:true});
 }
 function render(context){
   close();ctx=context;
   const panel=$('pResult');
   const tabs=Object.entries(labels).filter(([k])=>k!=='heat'||ctx.byModel).map(([k,name])=>'<button data-view="'+k+'" aria-pressed="'+(tab===k)+'">'+
     (k==='heat'?icon('calendar'):'')+name+(k==='heat'?'':'<span class="count">'+num(ctx.view.getRows(k).length)+'</span>')+'</button>').join('');
   const controls=[['filter','筛选'],['sort','排序'],['columns','列管理']].map(([k,name])=>
     '<button class="iconbtn" aria-expanded="false" title="'+name+'" aria-label="'+name+'" data-usage-tool="'+k+'">'+icon(k)+'</button>').join('');
   const isHeat=tab==='heat';
   const frame=`<div class="between rowhead">
     <div class="tablist" id="pTabs" role="group" aria-label="用量分布">${tabs}</div>
     <div class="toolbar tableActions" id="pTools">
       ${isHeat?'':controls+'<span class="divider"></span>'}
       <button class="iconbtn" id="pExport" title="导出${isHeat?'热力图日期范围':labels[tab]}" aria-label="导出当前用量">${icon('download')}</button>
     </div></div>`;
   const content=isHeat?'':`<div id="pQueryRow" class="tableSub" hidden></div>
     <div id="pDataScroll" class="tablewrap" tabindex="0" role="region" aria-label="${labels[tab]}">
       <table><thead id="pUsageHead"></thead><tbody id="pUsageBody"></tbody></table></div>
     <div id="pPager" class="between tableBottom" hidden></div><div id="pToolsPop" class="popover" hidden></div>`;
   motion.patch(panel,frame+content,{keep:'#pQueryRow,#pUsageHead,#pUsageBody,#pPager,#pToolsPop'});
   $('pTabs').onclick=e=>{
     const b=e.target.closest('[data-view]');if(!b||tab===b.dataset.view)return;
     reset(b.dataset.view);if(tab==='heat')ctx.onHeat();else render(ctx);
     motion.enter($('pDataScroll')||panel.querySelector('.pHeat'),4,155);
   };
   if(isHeat){panel.querySelector('.pHeat')?.remove();openHeat(panel);return}
   if(!fields().includes(order)){order='n';dir='desc'}
   $('pQueryRow').hidden=!search;
   if(search)motion.patch($('pQueryRow'),'<button id="pClear" class="link">清除筛选 · '+esc(search)+icon('close')+'</button>');
   if($('pClear'))$('pClear').onclick=()=>{search='';page=0;render(ctx)};
   $('pTools').onclick=e=>{const b=e.target.closest('[data-usage-tool]');if(b)tools(b.dataset.usageTool)};
   drawRows();
 }
 document.addEventListener('pointerdown',e=>{if(menu&&!e.target.closest('#pToolsPop,[data-usage-tool]'))close()});
 document.addEventListener('keydown',e=>{
   if(menu&&e.key==='Escape'){
     const source=$('pTools').querySelector('[data-usage-tool="'+menu+'"]');
     close();source?.focus({preventScroll:true});
   }
 });
 window.addEventListener('resize',position);
 window.addEventListener('scroll',close);
 const save=()=>({tab,search,order,dir,page});
 function restore(v){({tab,search,order,dir,page}=v)}
 return {render,reset,close,save,restore,isEditing:()=>!!menu,tab:()=>tab};
}
