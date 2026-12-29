const modelCompareUI=(()=>{
 const panel=$('modelCompare'),trigger=$('compareModel');
 let owner='',model='',groups=[[],[]],items=[],names=[];
 const fields=[
  ['每 1% Token','perPoint',tok],['满周 Token','week',tok],['每月 Token','month',tok],
  ['满周等值 Credits','credit',x=>num(Math.round(x))],['满周 API 等值','usd',money],
  ['每月 API 等值','monthlyUsd',money],['缓存命中率','cache',pct],['有效百分点','points',x=>x+' 点']
 ];
 const heading=i=>i===0?'基准组':'对照组';
 const show=(v,format)=>v==null?'—':format(v);
 function change(a,b,k){
   if(a==null||b==null||k==='points')return '—';
   const value=k==='cache'?100*(b-a):modelMath.delta(a,b);
   if(value==null)return '—';
   return (value>0?'+':'')+neat(value)+(k==='cache'?' 个百分点':'%');
 }
 const selected=i=>items.filter(x=>x.points&&groups[i].includes(x.key));
 const groupName=a=>[...new Set(a.map(x=>plan(x.r)))].join(' + ')||'未选择';
 const storage=()=> 'compare.v1.'+owner+'.'+model;
 const defaults=()=>modelMath.defaults(items);
 function remember(){
   try{localStorage.setItem(storage(),JSON.stringify(groups));localStorage.setItem('model.v1.'+owner,model)}catch{}
 }
 function readGroups(raw){
   if(!Array.isArray(raw)||raw.length!==2||raw.some(x=>!Array.isArray(x)))return defaults();
   const used=new Set();
   return raw.map(ids=>items.filter(i=>i.points>0&&ids.some(id=>Math.abs(Number(id)-Number(i.key))<=120000)&&!used.has(i.key)&&used.add(i.key)).map(i=>i.key));
 }
 function choose(m,keep=false){
   model=m;items=modelMath.entries(list(),m);
   if(keep){groups=readGroups(groups);return}
   let saved=null;
   try{saved=JSON.parse(localStorage.getItem(storage()))}catch{}
   groups=readGroups(saved);
 }
 function launch(){
   const previousOwner=owner;
   owner=list()[0]?.owner||'';
   names=modelMath.modelNames(list());
   let saved=previousOwner===owner?model:'';
   try{saved=localStorage.getItem('model.v1.'+owner)||saved}catch{}
   const best=names.find(m=>modelMath.entries(list(),m).filter(i=>i.points).length>=2);
   choose(names.includes(saved)?saved:best||names[0]||'');
   panel.innerHTML=`<div class="modalhead between"><div class="flex"><h2 id="compareHeading">同模型对比</h2><small>按有效百分点加权</small></div><button id="cmpClose" class="close" aria-label="关闭对比">×</button></div>
   <div class="cmpTop between"><div class="flex"><label for="cmpModel">模型</label><select id="cmpModel">${names.map(n=>'<option value="'+n+'">'+n+'</option>').join('')}</select></div>
   <div class="toolbar"><button class="btn" id="cmpReset">恢复推荐</button><button class="btn" id="cmpSwap">⇄ 交换两组</button><button class="btn primary" id="cmpExport">${icon('download')}导出对比</button></div></div>
   <div class="cmpBody"><section class="chooser"><div class="between"><h3>选择重置周期</h3><button id="cmpClear" class="link">清空</button></div>
   <p class="hint">每组可多选。同一周期只能归入一组。</p>
   <div class="cmpHead"><span>重置时间 · 套餐</span><span>基准</span><span>对照</span></div>
   <div id="cmpList"></div></section><section id="cmpResults" aria-live="polite"></section></div>
   <div class="cmpFoot">只取完整且仅使用该模型的 1% 区间。各组按有效百分点加权，月度按 4.33 周折算。Credits 按标准速度权重，API 按逐次请求与长上下文计价，均为估算。<span id="cmpFx"></span></div>`;
   $('cmpClose').onclick=()=>panel.close();
   $('cmpModel').value=model;
   $('cmpModel').onchange=e=>{choose(e.target.value);remember();draw()};
   $('cmpClear').onclick=()=>{groups=[[],[]];remember();draw()};
   $('cmpReset').onclick=()=>{groups=defaults();remember();draw()};
   $('cmpSwap').onclick=()=>{groups.reverse();remember();draw()};
   $('cmpExport').onclick=exportComparison;
   $('cmpList').onchange=e=>{
     const {value,checked,dataset}=e.target;
     const idx=Number(dataset.side);
     if(!items.some(i=>i.key===value&&i.points))return;
     groups=groups.map(ids=>ids.filter(x=>x!==value));
     if(checked)groups[idx].push(value);
     remember();
     for(const input of $('cmpList').querySelectorAll('input'))input.checked=groups[Number(input.dataset.side)].includes(input.value);
     results();
   };
   draw();
   panel.showModal();panel.scrollTop=0;
 }
 function draw(){
   const scroll=$('cmpList').scrollTop;
   $('cmpFx').textContent=' 汇率 '+fx+' 元 / 美元。';
   $('cmpList').innerHTML=items.map(({r,points,mixed,key,gappy})=>{
     const when=stamp(r.start).slice(0,4)===stamp(Date.now()).slice(0,4)?dt(r.start):stamp(r.start).slice(0,16);
     const desc=[points?points+' 个有效点':'无完整样本',mixed?'混用 '+mixed+' 点':'',gappy?'缺口较多':''].filter(Boolean).join(' · ');
     return `<div class="cmpRow ${points?'':'faint'}"><div><strong>${when}</strong> ${tag(r)}<small>${desc}</small></div>${[0,1].map(i=>`<label><input type="checkbox" data-side="${i}" value="${key}" aria-label="${heading(i)} ${stamp(r.start)} ${plan(r)}" ${groups[i].includes(key)?'checked':''} ${points?'':'disabled'}></label>`).join('')}</div>`;
   }).join('');
   $('cmpList').scrollTop=scroll;results();
 }
 function results(){
   const sides=[selected(0),selected(1)], [a,b]=sides.map(s=>modelMath.calculate(s,model));
   $('cmpExport').disabled=!(a&&b);
   const cards=[a,b].map((g,i)=>`<div class="cmpCard"><div>${heading(i)} · ${groupName(sides[i])}</div><strong>${g?tok(g.week):'—'}<em> 满周 Token</em></strong><small>${g?sides[i].length+' 个周期 · '+g.points+' 点 · 可信度'+g.grade:'请从列表选择周期'}</small><div class="cmpTrack"><i data-bar-width="${g?100*g.week/Math.max(a?.week||0,b?.week||0,1):0}"></i></div></div>`).join('');
   let status='';
   if(!a||!b){
     status=items.filter(x=>x.points).length<2?'此模型不足两个可用周期，请切换模型或等待新样本。':'请为基准组和对照组各选择至少一个周期。';
     $('cmpResults').innerHTML='<div class="cmpCards">'+cards+'</div><div class="cmpBlank">'+status+'</div>';sizeBars($('cmpResults'));return;
   }
   const warnings=[];
   if(a.grade==='低'||b.grade==='低')warnings.push('有组样本不足 5 点');
   if(a.gap||b.gap)warnings.push('所选周期含数据缺口');
   if(a.mixed+b.mixed)warnings.push('已排除混用模型的区间');
   if(a.partial||b.partial)warnings.push('部分周期仅有会话记录');
   if(sides.some(side=>new Set(side.map(x=>x.r.plan)).size>1))warnings.push('组内含多种套餐');
   const rows=fields.map(([title,k,format])=>{
     const diff=change(a[k],b[k],k);
     return `<tr><td>${title}</td><td>${show(a[k],format)}</td><td>${show(b[k],format)}</td><td class="${diff.startsWith('+')?'positive':diff.startsWith('-')?'negative':''}">${diff}</td></tr>`;
   }).join('');
   $('cmpResults').innerHTML=`<div class="cmpCards">${cards}</div><div class="summaryChange">对照组每 1% 可用 Token 为基准组的 <b>${(b.week/a.week).toFixed(2)} 倍</b></div>
   <div class="tablewrap"><table><thead><tr><th>指标</th><th>基准组</th><th>对照组</th><th>变化</th></tr></thead><tbody>${rows}</tbody></table></div>
   <div class="cmpNote">${warnings.length?warnings.join('，')+'。':''}模型速度、缓存和其他设备的使用会影响结果，不能据此认定官方调整了额度。</div>`;
   sizeBars($('cmpResults'));
 }
 async function exportComparison(){
   const lines=[['对比组别','模型','周期或汇总','套餐','有效百分点','跳过百分点（整轮）','排除混用点数','每1% Token','满周Token','月Token','满周等值Credits','满周API等值元','每月API等值元','缓存命中率%','可信度','缺口较多','来源','汇率','满周Token相对基准%']];
   const base=modelMath.calculate(selected(0),model);if(!base)return;
   for(const side of [0,1]){
     const chosen=selected(side);if(!chosen.length)return;
     const append=(entries,summary)=>{
       const a=modelMath.calculate(entries,model);
       lines.push([heading(side),model,summary?'加权汇总':stamp(entries[0].r.start),groupName(entries),a.points,
         entries.reduce((n,i)=>n+i.r.missed,0),a.mixed,Math.round(a.perPoint),Math.round(a.week),Math.round(a.month),
         a.credit?.toFixed(2)??'',a.usd==null?'':(a.usd*fx).toFixed(2),a.monthlyUsd==null?'':(a.monthlyUsd*fx).toFixed(2),
         a.cache==null?'':(100*a.cache).toFixed(2),a.grade,a.gap?'是':'否',a.partial?'含仅会话记录周期':'含官方读数',fx,
         summary?modelMath.delta(base.week,a.week).toFixed(2):'']);
     };
     append(chosen,true);for(const x of chosen)append([x],false);
   }
   const quote=x=>{
     const v=String(x);
     const escape=/^[=+@-]/.test(v)&&!/^-[0-9]+(?:\.[0-9]+)?$/.test(v);
     return '"'+(escape?"'":'')+v.replaceAll('"','""')+'"';
   };
   const csv='\ufeff'+lines.map(row=>row.map(quote).join(',')).join('\r\n');
   if(window.quotaDesktop){await window.quotaDesktop.save(csv);return}
   const link=document.createElement('a');
   link.href=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));
   link.download='Codex-同模型对比-'+model+'.csv';link.click();setTimeout(()=>URL.revokeObjectURL(link.href),5000);
 }
 trigger.onclick=launch;
 panel.onclick=e=>{if(e.target===panel)panel.close()};
 return {refresh(){
   trigger.disabled=!modelMath.modelNames(list()).length;
   if(!panel.open)return;
   if(list()[0]?.owner!==owner){panel.close();return}
   choose(model,true);draw();
 }};
})();
