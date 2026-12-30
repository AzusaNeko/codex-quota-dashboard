// An hourly range and a multi-month range both use the same aggregate rows
// as the distribution table. Only the chart's time buckets differ.
const usageChart=(()=>{
 const labels={n:'Token 用量',requests:'请求次数',cache:'缓存命中率',active:'使用项目',usd:'API 等值',heat:'热力图'};
 const hints={
   n:'普通输入、缓存输入和输出的合计，不含自动审查。仅统计本机已登记项目。',
   requests:'去重后的本机计量调用次数。无法还原分项的旧快照显示破折号。',
   cache:'缓存输入 ÷ 全部输入。没有输入或缺少分项时不显示百分比。',
   active:'所选时段内有 Token 用量的项目数。同一项目只计一次。',
   usd:'按请求分别计算并按当前汇率折算。仅含已定价模型，金额为估算。'
 };
 const units={hour:'按小时',day:'按天',week:'按周',month:'按月'};
 const text=(id,v,precise=false)=>{
   if(v==null)return '—';
   if(id==='cache')return neat(v)+'%';
   if(id==='usd')return money(v);
   if(id==='n')return precise?num(v)+' Token':tok(v);
   return num(v)+(precise?(id==='active'?' 个项目':' 次'):'');
 };
 const name=id=>labels[id];
 function reading(id,value){
   if(value==null)return '—';
   if(id==='n')return tok(value).replace(/(万|亿)$/,' $1')+' Token';
   if(id==='requests')return num(value)+' 次请求';
   return id==='cache'?'缓存命中率 '+neat(value)+'%':text(id,value,true);
 }
 // Split the path at missing readings. Real zeroes are still plotted at the baseline.
 function cacheLine(values,low){
   let connected=false,path='';
   values.forEach((v,i)=>{
     if(v==null){connected=false;return}
     path+=(connected?'L':'M')+(i+.5)+' '+((100-v)*100/(100-low)).toFixed(4)+' ';
     connected=true;
   });
   return '<svg class="cacheCurve" viewBox="0 0 '+Math.max(1,values.length)+' 100" preserveAspectRatio="none" aria-hidden="true"><path vector-effect="non-scaling-stroke" d="'+path+'"/></svg>';
 }
 const chartText=(id,v)=>id==='n'?tok(v,true):id==='cache'&&v!=null?neat(v)+'<span>%</span>':text(id,v);
 function nice(max,percent,currency){
   if(percent)return {high:100,steps:4};
   if(!max)return {high:currency?1:2,steps:2};
   const power=10**Math.floor(Math.log10(max/3));
   const step=Math.max(currency ? .01 : 1,[1,1.5,2,2.5,3,4,5,6,8,10].find(n=>n*power>=max/3)*power);
   const scale=currency?step:Math.ceil(step);
   const steps=Math.max(2,Math.ceil(max/scale));
   return {high:steps*scale,steps};
 }
 function panel(view,id,reverse,showCost,visible){
   const keys=['n','requests','cache',reverse?(showCost?'usd':'active'):'heat'];
   const cards=keys.map(k=>{
     if(k==='heat'){
       const grid=Array.from({length:12},(_,i)=>'<rect x="'+(2+5.2*(i%4))+'" y="'+(5+5.2*Math.floor(i/4))+'" width="4" height="4" rx="1" class="pLevel'+[1,2,0,2,2,4,2,1,0,2,3,4][i]+'"/>').join('');
       return '<div class="kpi heatChoice"><span class="metricLabel">热力图</span><button class="metric" data-stat="heat" aria-label="热力图" aria-pressed="'+(id==='heat')+'" aria-controls="pPlot"><svg viewBox="0 0 24 24" aria-hidden="true">'+grid+'</svg></button></div>';
     }
     const value=view.total[k];
     return metricTile({id:k,name:name(k,reverse),value:chartText(k,value),badge:k==='usd'?'<span class="sourceBadge">估算</span>':'',
       title:value==null?'缺少可用分项':text(k,value,true),hint:hints[k],selected:k===id,project:true});
   }).join('');
   return `<section class="panel analysis usagePanel"><div class="kpis">${cards}</div>
    ${chartDivider('pToggleChart','pPlot',visible)}<div class="chartFold"><div class="foldInner"><div id="pPlot" ${visible?'':'hidden'}></div></div></div></section>`;
 }
 function draw(view,id,reverse,visible){
   const host=$('pPlot');if(!host)return;
   const heading=name(id,reverse);
   for(const btn of document.querySelectorAll('[data-stat]'))btn.setAttribute('aria-pressed',String(btn.dataset.stat===id));
   const toggle=$('pToggleChart');toggle.title=visible?'收起图表':'展开图表';
   toggle.setAttribute('aria-label',toggle.title);toggle.setAttribute('aria-expanded',String(visible));
   motion.fold(host,visible);
   if(!visible||id==='heat')return;
   const currency=id==='usd',pct=id==='cache',factor=currency?fx:1;
   const isLine=pct&&!reverse;
   const values=view.bins.map(b=>b.values[id]);
   const max=values.reduce((m,v)=>Math.max(m,v||0),0);
   const {steps,high}=nice(max*factor,pct,currency);
   const min=values.reduce((m,v)=>v==null?m:Math.min(v,m),100);
   const low=isLine&&max>0?(min>=96?96:min>=90?90:min>=80?80:0):0;
   const tick=v=>pct?neat(v)+'%':currency?'¥'+tok(v):id==='requests'?num(Math.round(v)):tok(v);
   const axis=Array.from({length:steps+1},(_,i)=>tick(high-i*(high-low)/steps));
   const peak=view.bins[values.indexOf(max)];
   const when=peak&&view.unit==='week'?peak.label+'–'+peak.to.slice(5).replace('-','/'):peak?.label;
   const peakValue=max&&peak?'<span class="peak" title="'+esc(peak.title+' · '+text(id,max,true))+'">峰值 '+esc(when)+' · '+text(id,max)+'</span>':'';
   const bars=view.bins.map((b,i)=>{
     const value=values[i];
     const label=b.title+' · '+(reverse?heading+' '+text(id,value,true):reading(id,value));
     const height=value==null?'':value*factor*100/high;
     const column=value==null?'<span class="missing">—</span>':isLine?'<span class="cachePoint" data-rate="'+value+'"></span>':'<span class="column'+(value===0?' zero':'')+'" data-bar-height="'+height+'"></span>';
     return '<button class="bar" data-bin="'+i+'" aria-label="'+esc(label)+'">'+column+'<time>'+b.label+'</time></button>';
   }).join('');
   const title=(id==='n'?'Token':heading)+' · '+units[view.unit];
   const unavailable=values.every(v=>v==null);
   const hint=unavailable?'<span class="missingNote">'+(pct?'暂无输入数据':'缺少分项')+'</span>':'';
   const previous=host.dataset.metric;host.dataset.metric=id;
   const changed=motion.patch(host,'<div class="chartTools between"><h2>'+title+'</h2>'+hint+peakValue+'</div>'+
     gridPlot(axis,(isLine?cacheLine(values,low):'')+bars,Math.max(1,values.length)*15,'pChartScroll'));
   if(changed&&previous&&previous!==id)motion.enter(host,0,170);
   if(isLine)motion.line(host,changed);
   sizeBars(host);
   const plot=host.querySelector('.plot');
   for(const dot of plot.querySelectorAll('.cachePoint'))dot.style.bottom=(Number(dot.dataset.rate)-low)*100/(100-low)+'%';
   plot.style.minWidth=plot.dataset.min+'px';
   const times=Array.from(plot.querySelectorAll('time'));
   let lastStep=0;
   const layout=()=>{
     const step=Math.max(1,Math.ceil(40*times.length/plot.clientWidth));
     if(lastStep===step)return;
     lastStep=step;times.forEach((el,i)=>{el.hidden=(times.length-i-1)%step!==0});
   };
   layout();
   if(changed)$('pChartScroll').scrollLeft=$('pChartScroll').scrollWidth;
   return {layout,plot};
 }
 function tip(el,view,id,reverse){
   const b=view.bins[+el.dataset.bin];if(!b)return;
   const v=b.values;
   if(!reverse){showTip(el,b.title+'\n'+reading(id,v[id]));return}
   const extra=id!=='n'&&v.n!=null?'\n'+text('n',v.n,true):id==='n'&&v.requests!=null?'\n'+num(v.requests)+' 次请求':'';
   showTip(el,b.title+'\n'+labels[id]+'　'+text(id,v[id],true)+extra);
 }
 function detail(bin,showCost){
   const a=bin.values,parts=usageView.groups(bin.parts,'detail',a);
   const qty=n=>n==null?'—':num(n);
   const extra=showCost?line('API 等值（估算）',money(a.usd)):'';
   const table=parts.length?'<div class="tablewrap"><table><thead><tr><th>日期 / 时段</th><th>项目</th><th>模型</th><th class="num">Token</th><th class="num">请求</th></tr></thead><tbody>'+
    parts.map(p=>'<tr><td>'+p.time.slice(0,16)+'</td><td class="wrapName">'+esc(p.name)+'</td><td><code>'+esc(p.model)+'</code></td><td class="num">'+num(p.n)+'</td><td class="num">'+qty(p.requests)+'</td></tr>').join('')+
    '</tbody></table></div>':'<p>'+(a.n==null?'该时段缺少可用记录。':'该时段未记录到用量。')+'</p>';
   modal(bin.title,line('Token 用量',qty(a.n))+line('请求次数',qty(a.requests))+
     line('普通输入 / 缓存输入 / 输出',[a.i,a.c,a.o].map(qty).join(' / '))+line('缓存命中率',text('cache',a.cache))+extra+table,'usageDetail');
 }
 return {draw,panel,tip,detail,hints};
})();
