const tabs={records:'重置记录',models:'模型明细',mix:'用量构成'};
const defaults={records:'start',models:'n',mix:'start'};
let detailTab='records',sampleFilter='all',sortKey='start',direction='desc',tool='',pageNumber=0;
const chunkSize=100;
const tableSearch={records:'',models:'',mix:''};
const ledgerPages=new Map();
function rememberLedger(key){
 ledgerPages.set(key,{detailTab,sampleFilter,sortKey,direction,pageNumber,search:{...tableSearch},range,filter,modelFilter,
   from:$('fromDate').value,to:$('toDate').value,zoom,chartVisible});
}
function restoreLedger(key){
 const state=ledgerPages.get(key);
 if(state){
   ({detailTab,sampleFilter,sortKey,direction,pageNumber,range,filter,modelFilter,zoom,chartVisible}=state);
   Object.assign(tableSearch,state.search);
   $('fromDate').value=state.from;$('toDate').value=state.to;
 }else{detailTab='records';resetTable()}
}
function resetTable(){
 sampleFilter='all';sortKey=defaults[detailTab];direction='desc';pageNumber=0;
 for(const key in tabs)tableSearch[key]='';
}
function historySummary(periods){
 const latest=periods[0],sum=k=>periods.reduce((n,r)=>n+r.tally[k],0);
 const tokens=sum('n'),requests=sum('requests'),cached=sum('c'),input=sum('i')+cached;
 const tiles=[
   ['n','累计 Token',requests?tok(tokens,true):'—','本机已结束周期的 Token 合计',num(tokens)+' Token'],
   ['requests','请求次数',requests?num(requests):'—','只统计本机已计量的有效调用'],
   ['cache','缓存命中率',input?pct(cached/input):'—','合计缓存输入 ÷ 合计输入'],
   ['remaining','末轮剩余',residual(latest),'最近已结束周期的末次剩余读数',stamp(latest.start)+' 重置 · '+stamp(latest.last)+' 记录']
 ];
 return `<section class="panel analysis" aria-label="历史周期指标"><div class="kpis">
   ${tiles.map(([id,name,value,hint,title])=>metricTile({id,name,value,hint,title:title||hint,selected:id===metric})).join('')}
   </div>${chartDivider('toggleChart','plot',chartVisible)}
   <div class="chartFold"><div class="foldInner">
     <div id="overviewTools" class="chartTools between"><h2 id="chartName"></h2><span class="peak">最近重置 ${dt(latest.start)}</span></div>
     <div id="plot"></div>
   </div></div></section>`;
}
function periodMatch(r){
 if(sampleFilter==='valid')return !!r.est;
 if(sampleFilter==='gaps')return gapWarning(r);
 if(sampleFilter==='insufficient')return !r.est;
 if(sampleFilter==='official')return !!r.lastOfficial;
 if(sampleFilter==='closed')return !!r.closed;
 return true;
}
function matching(periods){
 return periods.filter(periodMatch);
}
function tablePeriods(){
 const a=matching(filteredPeriods());
 if(detailTab!=='models')return ordered(a.filter(matchesSearch));
 if(!tableSearch.models.trim())return a;
 return a.filter(r=>r.models.some(([model])=>(!modelFilter||model===modelFilter)&&matchesSearch({model})));
}
function matchesSearch(row){
 const q=tableSearch[detailTab].trim().toLowerCase();
 return !q||(detailTab==='models'?row.model:stamp(row.start)+' '+plan(row)+' '+row.models.map(m=>m[0]).join(' ')).toLowerCase().includes(q);
}
const quotaTag=r=>r.rollingZero?'<span class="miniTag" title="首次观测到额度归零，具体重置时刻可能更早">首见归零</span>':'';
const periodDate=r=>'<span class="periodDate" title="'+stamp(r.start)+'">'+(pageKey==='history'||stamp(r.start).slice(0,4)!==stamp(now()).slice(0,4)?stamp(r.start).slice(0,16):dt(r.start))+'</span>'+
 (active(r)?'<span class="miniTag current">当前</span>':'')+quotaTag(r)+(r.inferred?'<span class="miniTag">推断合并</span>':'');
const amountCell=a=>a.requests?(a.unknown&&a.unknown!==a.n?'<span title="只包含已定价模型">部分 </span>':'')+money(amount(a)):'—';
const qty=n=>n==null?'—':'<span title="'+num(Math.round(n))+' Token">'+tok(n)+'</span>';
const hitRate=a=>a.i+a.c?a.c/(a.i+a.c):null;
const stack=a=>a.n?'<div class="strip" title="缓存输入 / 普通输入 / 输出">'+['c','i','o'].map(k=>a[k]?'<i class="usage-'+k+'" data-bar-width="'+100*a[k]/a.n+'"></i>':'').join('')+'</div>':'—';
const dateCol=['start','重置时间',r=>r.start,periodDate,'leading'];
const planCol=['plan','套餐',plan,tag,'leading'];
const tokenCol=['n','已用 Token',r=>r.tally.requests?r.tally.n:null,r=>qty(r.tally.requests?r.tally.n:null)];
const pctUsed=r=>'<span class="used"><span class="mini"><i data-bar-width="'+r.pc+'"></i></span>'+neat(r.pc)+'%</span>';
const columns={
 records:[
   dateCol,planCol,['pc','末次已用',r=>r.pc,pctUsed],
   ['left','末次剩余',r=>r.left,r=>'<span title="'+stamp(r.last)+(r.closed?'':' · 周期未结束')+'">'+residual(r)+'</span>'],
   tokenCol,['money','API 等值',r=>r.tally.requests?amount(r.tally):null,r=>amountCell(r.tally)],
   ['est','满周 Token 估算',r=>r.est?.n,r=>qty(r.est?.n)],
   ['pct','较上轮',r=>r.comparison?.pct,r=>'<span title="与上一轮满周 Token 估算相比">'+deltaText(r)+'</span>'],
   ['span','有效样本',r=>r.span,r=>'<span class="'+(gapWarning(r)||r.est?.level==='低'?'warn':'')+'" title="有效 '+r.span+' 点，跳过 '+r.missed+' 点 · '+quality(r)+'">'+(r.est?r.span+' 点 · '+r.est.level+(gapWarning(r)?' *':''):'待积累')+'</span>'],
   ['point','每 1% Token',r=>r.est?r.est.n/100:null,r=>qty(r.est?r.est.n/100:null),'extra'],
   ['weekMoney','满周等值',r=>r.est?.usd,r=>money(r.est?.usd),'extra'],
   ['missed','跳过百分点',r=>r.missed,r=>r.missed+' 点','extra']
 ],
 models:[
   ['model','模型',r=>r.model,r=>'<code>'+esc(r.model)+'</code>','leading'],
   ['n','已用 Token',r=>r.n,r=>qty(r.n)],
   ['share','用量占比',r=>r.share,r=>'<span class="used"><span class="mini"><i data-bar-width="'+100*r.share+'"></i></span>'+(r.share==null?'—':pct(r.share))+'</span>'],
   ['requests','调用次数',r=>r.requests,r=>num(r.requests)],
   ['money','API 等值',amount,amountCell],
   ['i','普通输入',r=>r.i,r=>qty(r.i)],['c','缓存输入',r=>r.c,r=>qty(r.c)],['o','输出',r=>r.o,r=>qty(r.o)],
   ['periods','涉及周期',r=>r.periods.length,r=>r.periods.length+' 轮'],
   ['unknown','未定价 Token',r=>r.unknown,r=>qty(r.unknown),'extra']
 ],
 mix:[
   dateCol,planCol,tokenCol,['strip','用量构成',null,r=>stack(r.tally),'leading'],
   ['c','缓存输入',r=>r.tally.c,r=>qty(r.tally.requests?r.tally.c:null)],
   ['i','普通输入',r=>r.tally.i,r=>qty(r.tally.requests?r.tally.i:null)],
   ['o','模型输出',r=>r.tally.o,r=>qty(r.tally.requests?r.tally.o:null)],
   ['hit','缓存命中率',r=>hitRate(r.tally),r=>hitRate(r.tally)==null?'—':pct(hitRate(r.tally))],
   ['review','另计自动审查',r=>r.review,r=>qty(r.review)]
 ]
};
function visibleKeys(tab){
 const fields=columns[tab];
 let savedList;
 try{savedList=JSON.parse(saved('columns.'+tab))}catch{}
 const chosen=fields.filter(c=>Array.isArray(savedList)?savedList.includes(c[0]):c[4]!=='extra').map(c=>c[0]);
 return new Set([fields[0][0],...chosen]);
}
const shown=Object.fromEntries(Object.keys(tabs).map(k=>[k,visibleKeys(k)]));
function ordered(rows){
 const col=columns[detailTab].find(c=>c[0]===sortKey);
 return ledgerView.order(rows,col?.[2],direction);
}
function tableFrame(){
 const action=(id,glyph,title)=>'<button id="'+id+'" class="iconbtn" aria-label="'+title+'" title="'+title+'" aria-expanded="false" aria-controls="tablePop" data-tool="'+id+'">'+icon(glyph)+'</button>';
 return `<section class="panel tablePanel">
   <div class="rowhead between">
     <div id="detailTabs" class="tablist" role="group" aria-label="数据明细"></div>
     <div class="tableActions toolbar">
       ${action('tableFilter','filter','筛选') }${action('order','sort','排序')}${action('columnPicker','columns','显示列')}
       <span class="divider"></span><button class="iconbtn" id="tableExport" title="导出当前明细" aria-label="导出当前明细">${icon('download')}</button>
     </div>
   </div>
   <div class="tableSub between" hidden id="tableSub"></div>
   <div class="tablewrap" id="tableScroll" tabindex="0" role="region" aria-label="数据明细表格"><table>
     <thead id="tableHead"></thead><tbody id="rows"></tbody>
   </table></div>
   <div class="tableBottom between" id="tableBottom"></div>
   <div id="tablePop" class="popover" hidden></div>
 </section>`;
}
function currentRows(periods){
 const a=matching(periods),models=ledgerView.byModel(a,modelFilter);
 const rows=ordered((detailTab==='models'?models:a).filter(matchesSearch));
 return {rows,a,models};
}
function renderTable(periods=filteredPeriods()){
 const {rows,a,models}=currentRows(periods),isModel=detailTab==='models';
 const activeFilter=sampleFilter!=='all'||!!tableSearch[detailTab].trim();
 motion.patch($('detailTabs'),Object.entries(tabs).map(([id,label])=>{
   const n=id===detailTab?rows.length:id==='models'?models.length:a.length;
   return '<button data-tab="'+id+'" aria-pressed="'+(id===detailTab)+'">'+label+(id==='mix'?'':'<span class="count">'+n+'</span>')+'</button>';
 }).join(''));
 $('tableFilter').classList.toggle('applied',activeFilter);
 $('order').classList.toggle('applied',sortKey!==defaults[detailTab]||direction!=='desc');
 $('tableExport').disabled=!rows.length;
 $('export').disabled=!tablePeriods().length;
 const fields=columns[detailTab].filter(c=>shown[detailTab].has(c[0]));
 motion.patch($('tableHead'),'<tr>'+fields.map(([key,name,get,,align])=>{
   const selected=key===sortKey,attrs=selected?' aria-sort="'+(direction==='desc'?'descending':'ascending')+'"':'';
   const hint=key==='money'||key==='weekMoney'?' title="人民币估算 · 1 美元 = '+fx+' 元"':key==='share'?' title="按选中周期全部模型的用量计算"':'';
   const label=get?'<button data-sort="'+key+'"'+hint+'>'+name+(selected?icon(direction==='desc'?'down':'up'):'')+'</button>':name;
   return '<th class="'+(align==='leading'?'':'num')+'"'+attrs+'>'+label+'</th>';
 }).join('')+'<th class="rowArrow"><span class="srOnly">详情</span></th></tr>');
 pageNumber=Math.min(pageNumber,Math.max(0,Math.ceil(rows.length/chunkSize)-1));
 const start=pageNumber*chunkSize;
 motion.rows($('rows'),rows.slice(start,start+chunkSize).map((r,i)=>{
   const label=isModel?r.model:dt(r.start);
   const attr=isModel?'data-model-row="'+(start+i)+'"':'data-open="'+r.id+'"';
   return [detailTab+'|'+(isModel?r.model:r.id),'<tr '+attr+'>'+fields.map(([, , ,format,align])=>'<td class="'+(align==='leading'?'':'num')+'">'+format(r)+'</td>').join('')+
     '<td class="rowArrow"><button '+attr+' class="iconbtn" aria-label="'+esc(label)+' 明细">'+icon('chevron')+'</button></td></tr>'];
 }),'<tr><td class="empty" colspan="'+(fields.length+1)+'">'+(activeFilter?'没有符合筛选条件的明细。':'所选周期没有本机模型记录。')+'</td></tr>');
 sizeBars($('rows'));
 const extra=detailTab==='mix'?'<div class="legend">'+[['c','缓存输入'],['i','普通输入'],['o','模型输出']].map(([k,n])=>'<span><i class="series usage-'+k+'"></i>'+n+'</span>').join('')+'</div>':
   '';
 const sub=$('tableSub');sub.hidden=!(activeFilter||extra);
 motion.patch(sub,extra+(activeFilter?'<button class="link" id="clearTableFilter">清除明细筛选 '+icon('close')+'</button>':''));
 const paging=rows.length>chunkSize?'<div class="toolbar"><button class="iconbtn" id="prevPage" aria-label="上一页" '+(!pageNumber?'disabled':'')+'>'+icon('chevron')+'</button>'+
   (pageNumber+1)+' / '+Math.ceil(rows.length/chunkSize)+'<button class="iconbtn" id="nextPage" aria-label="下一页" '+(start+chunkSize>=rows.length?'disabled':'')+'>'+icon('chevron')+'</button></div>':'';
 const qualityNote=detailTab==='records'&&rows.some(r=>r.est&&gapWarning(r))?'　* 样本缺口较多':'';
 $('tableBottom').hidden=!paging&&!qualityNote;
 motion.patch($('tableBottom'),'<span>'+qualityNote+'</span>'+paging);
}
function modelDetail(row){
 if(!row)return;
 const rows=row.periods.map(r=>{
   const a=r.models.find(([m])=>m===row.model)[1];
   return '<tr data-open="'+r.id+'"><td><button class="link" data-period="'+r.id+'">'+dt(r.start)+'</button></td><td>'+tag(r)+'</td><td class="num">'+num(a.n)+'</td><td class="num">'+num(a.requests)+'</td><td class="num">'+amountCell(a)+'</td></tr>';
 }).join('');
 modal('模型明细 · '+row.model,
   line('本机 Token',num(row.n))+line('普通输入 / 缓存输入 / 输出',[row.i,row.c,row.o].map(num).join(' / '))+
   line('调用次数',num(row.requests))+line('API 等值（估算）',amountCell(row))+line('未定价 Token',num(row.unknown))+
   '<h3>涉及周期</h3><div class="tablewrap"><table><thead><tr><th>重置时间</th><th>套餐</th><th class="num">Token</th><th class="num">调用</th><th class="num">API 等值</th></tr></thead><tbody>'+rows+'</tbody></table></div>','detail');
 for(const tr of $('content').querySelectorAll('[data-open]'))tr.onclick=()=>{
   details(row.periods.find(r=>r.id===tr.dataset.open));
   $('content').insertAdjacentHTML('afterbegin','<button class="link" id="backModel">‹ 返回模型明细</button>');
   $('backModel').onclick=()=>modelDetail(row);
 };
}
function exportDetails(){
 const {rows}=currentRows(filteredPeriods());
 if(!rows.length)return;
 if(detailTab==='records')return exportPeriods(rows);
 const amountValue=a=>amount(a)==null?'':(a.usd*fx).toFixed(2);
 if(detailTab==='models'){
   return saveCsv([['模型名称','本机Token','用量占比%','普通输入','缓存输入','输出','调用次数','API等值人民币','未定价Token','涉及周期数','美元兑人民币汇率'],
     ...rows.map(a=>[a.model,a.n,a.share==null?'':(a.share*100).toFixed(4),a.i,a.c,a.o,a.requests,amountValue(a),a.unknown,a.periods.length,fx])],'模型明细');
 }
 return saveCsv([['用量构成','套餐','本机Token','缓存输入','普通输入','模型输出','输入缓存命中率%','另计自动审查'],
   ...rows.map(r=>[stamp(r.start),plan(r),r.tally.n,r.tally.c,r.tally.i,r.tally.o,hitRate(r.tally)==null?'':(hitRate(r.tally)*100).toFixed(4),r.review])],'用量构成');
}
function closeTools(){
 const pop=$('tablePop');if(!pop)return;
 if(tool&&$(tool))$(tool).setAttribute('aria-expanded','false');
 tool='';pop.hidden=true;
}
function positionTools(){
 const pop=$('tablePop');if(!tool||!pop)return;
 motion.popup(pop,$(tool));
}
function openTools(name){
 const prior=tool;closeTools();if(name===prior)return;
 const pop=$('tablePop'),fields=columns[detailTab];
 tool=name;$(name).setAttribute('aria-expanded','true');
 const option=([v,label])=>'<option value="'+v+'">'+label+'</option>';
 const label=$(name).getAttribute('aria-label');
 pop.innerHTML='<div class="between"><strong>'+label+'</strong><button id="hideTools" aria-label="关闭工具" class="iconbtn">'+icon('close')+'</button></div>';
 if(name==='tableFilter'){
   const samples=[['all','全部周期'],['valid','有满周估算'],['insufficient','样本不足'],['gaps','缺口较多'],['official','含官方读数']];
   if(pageKey!=='history')samples.push(['closed','已结束']);
   pop.insertAdjacentHTML('beforeend','<form id="filterForm"><input type="search" id="tableSearch" aria-label="搜索明细" placeholder="'+(detailTab==='models'?'搜索模型名称':'搜索日期、套餐或模型')+'"><select id="sample" aria-label="按周期筛选">'+samples.map(option).join('')+'</select>'+
     '<div class="between"><button type="button" id="clearPop" class="link">清除筛选</button><button class="btn primary">应用</button></div></form>');
   $('tableSearch').value=tableSearch[detailTab];$('sample').value=sampleFilter;
   $('filterForm').onsubmit=e=>{
     e.preventDefault();sampleFilter=$('sample').value;tableSearch[detailTab]=$('tableSearch').value;
     closeTools();updateTable(true);
   };
 }else if(name==='order'){
   pop.insertAdjacentHTML('beforeend','<select id="sortField" aria-label="排序字段">'+fields.filter(c=>c[2]).map(option).join('')+'</select>'+
     '<div class="segments">'+[['desc','降序'],['asc','升序']].map(([key,title])=>'<button data-dir="'+key+'" aria-pressed="'+(key===direction)+'">'+title+'</button>').join('')+'</div>');
   $('sortField').value=sortKey;
   $('sortField').onchange=e=>{sortKey=e.target.value;updateTable(true)};
 }else{
   pop.insertAdjacentHTML('beforeend','<div class="columnList">'+fields.map(([key,label],i)=>'<label><input type="checkbox" data-col="'+key+'" '+(shown[detailTab].has(key)?'checked':'')+(i===0?' disabled':'')+'>'+label+'</label>').join('')+'</div><button id="resetColumns" class="link">恢复默认列</button>');
 }
 pop.hidden=false;positionTools();
 pop.querySelector('input:not(:disabled),select')?.focus({preventScroll:true});
}
function updateTable(reset){
 if(reset)pageNumber=0;
 const sc=$('tableScroll'),prev=sc.scrollLeft;
 renderTable();sc.scrollLeft=prev;if(reset)sc.scrollTop=0;
}
function bindTable(){
 const root=$('body');
 root.addEventListener('click',e=>{
   const b=e.target.closest('button,[data-model-row]');if(!b)return;
   const {tab,sort,tool:name,dir,modelRow}=b.dataset;
   if(tab&&tab!==detailTab){
     closeTools();detailTab=tab;sortKey=defaults[tab];direction='desc';updateTable(true);
     $('tableScroll').scrollLeft=0;motion.enter($('tableScroll'),4,150);
   }else if(sort){
     direction=sort===sortKey&&direction==='desc'?'asc':'desc';sortKey=sort;updateTable(true);
     $('tableHead').querySelector('[data-sort="'+sort+'"]')?.focus({preventScroll:true});
   }else if(name)openTools(name);
   else if(dir){direction=dir;closeTools();updateTable(true)}
   else if(modelRow!=null)modelDetail(currentRows(filteredPeriods()).rows[Number(modelRow)]);
   else if(b.id==='hideTools')closeTools();
   else if(['clearTableFilter','clearPop'].includes(b.id)){
     sampleFilter='all';tableSearch[detailTab]='';closeTools();updateTable(true);
   }else if(b.id==='resetColumns'){
     shown[detailTab]=new Set(columns[detailTab].filter(c=>c[4]!=='extra').map(c=>c[0]));
     savePref('columns.'+detailTab,JSON.stringify([...shown[detailTab]]));closeTools();updateTable(false);
   }else if(b.id==='tableExport')exportDetails();
   else if(b.id==='nextPage'||b.id==='prevPage'){
     pageNumber+=b.id==='prevPage'?-1:1;updateTable(false);$('tableScroll').scrollTop=0;
   }
 });
 root.addEventListener('change',e=>{
   const key=e.target.dataset.col;if(!key)return;
   const set=shown[detailTab];
   if(e.target.checked)set.add(key);else set.delete(key);
   savePref('columns.'+detailTab,JSON.stringify([...set]));updateTable(false);
 });
 document.addEventListener('pointerdown',e=>{if(!e.target.closest('#tablePop,[data-tool]'))closeTools()});
 document.addEventListener('keydown',e=>{
   if(tool&&e.key==='Escape'){const b=$(tool);closeTools();b?.focus({preventScroll:true})}
 });
 window.addEventListener('resize',positionTools);
 window.addEventListener('scroll',()=>{if(tool)closeTools()});
}
