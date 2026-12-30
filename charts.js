// A period is always the original record. Filtering never prorates official quota.
const metricDefs={
 n:['已用 Token',r=>r.tally.requests?r.tally.n:null,'n'],
 money:['API 等值',r=>r.tally.requests?amount(r.tally):null,'money'],
 est:['满周 Token 估算',r=>r.est?.n,'est'],
 quotaMoney:['满周 API 等值',r=>r.est?.usd,'est'],
 remaining:['剩余额度',r=>r.closed?r.left:100-r.pc,'remaining'],
 pc:['已用比例',r=>r.pc,'remaining'],
 curve:['额度消耗趋势',null,'remaining']
};
const metricValue=r=>metricDefs[metric][1]?.(r);
const metricFormat=(v,precise=false)=>{
 if(v==null)return '—';
 if(metric==='money'||metric==='quotaMoney')return money(v);
 if(metric==='remaining'||metric==='pc')return neat(v)+'%';
 return precise?num(Math.round(v))+' Token':tok(v);
};
const chartHints={
 remaining:'本轮按最新额度读数显示，历史取每轮末次剩余。额度读数可能包含其他设备的消耗。',
 n:'本机在该周期内记录的普通输入、缓存输入和输出之和，不含自动审查。',
 money:'按本机各次请求的标准 API 价格折算成人民币，未定价模型不计入金额。仅供估算。',
 est:'本机完整 1% 区间的 Token 合计除以有效百分点，再乘 100。样本不足时不外推。'
};
function overviewPanel(r){
 const a=r.tally,ended=!active(r),selected=metricDefs[metric][2];
 const kpi=(key,name,value,note,title)=>`<div class="kpi">
   <div class="metricHeading"><span class="metricLabel">${name}</span>
     <button class="infoBtn" data-hint="${key}" title="${chartHints[key]}" aria-label="${name}统计说明">${icon('info')}</button>
     ${key==='remaining'?'<span class="sourceBadge">'+source+'</span>':''}
   </div>
   <button class="metric" data-kpi="${key}" aria-label="${name}" aria-pressed="${selected===key}" title="${esc(title)}">
     <strong class="big">${value}</strong>
     <span class="metricNote">${note}</span>
   </button>
 </div>`;
 const source=r.source==='official'?'官方':'本机';
 const time=r.rollingZero?.pending?'重置时间待定':(ended?'原定 ':'预计 ')+dt(r.end)+' 重置';
 const next=r.rollingZero?.pending?'结束时间待确定':stamp(r.end);
 const price=a.requests?amount(a):null;
 const costNote=!a.requests?'暂无计量调用':price==null?'模型未定价':a.unknown?'仅含已定价模型':'按标准价格折算';
 const note=r.est?quality(r)+' · '+r.span+' 点':'待积累完整 1% 区间';
 return `<section class="panel analysis" aria-label="周期指标">
 <div class="kpis">
   ${kpi('remaining',ended?'末次剩余':'剩余额度',neat(100-r.pc)+'<span>%</span>',
     plan(r)+'<span class="whenDivider"> · </span><span class="resetWhen">'+time+'</span>',source+'读数 '+stamp(r.last)+'，已用 '+neat(r.pc)+'%，'+next)}
   ${kpi('n',ended?'周期已用 Token':'本轮已用 Token',a.requests?tok(a.n,true):'—',
     '本机调用 '+num(a.requests)+' 次',a.requests?num(a.n)+' Token':'未记录到本机计量调用')}
   ${kpi('money','API 等值（估算）',money(price),costNote,price==null?costNote:money(price)+' · 1 美元 = '+fx+' 元')}
   ${kpi('est','满周 Token 估算',r.est?tok(r.est.n,true):'—',
     r.est&&(gapWarning(r)||r.est.level==='低')?'<span class="warn">'+note+'</span>':note,r.est?num(Math.round(r.est.n))+' Token · '+note:note)}
 </div>
 <div class="chartTools between">
   <div class="flex chartTitle"><h2 id="chartName"></h2><span id="chartUnit"></span></div>
   <div class="toolbar">
     <div id="zoom" class="segments" hidden></div>
     <label class="control chartPick"><select id="chartMode" aria-label="图表指标">
       ${Object.entries(metricDefs).map(([key,[name]])=>'<option value="'+key+'">'+name+'</option>').join('')}
     </select></label>
     <button class="iconbtn" id="toggleChart" aria-controls="plot"></button>
   </div>
 </div>
 <div id="plot"></div>
 </section>`;
}
function bars(periods){
 const records=periods.slice().reverse(),values=records.map(metricValue);
 const percent=['remaining','pc'].includes(metric),currency=['money','quotaMoney'].includes(metric);
 const max=values.reduce((v,x)=>Math.max(v,x||0),0);
 if(!values.some(x=>x!=null)){
   return '<div class="plotwait">'+(metric==='est'||metric==='quotaMoney'?'当前周期暂无可用的满周估算样本':'当前范围暂无可绘制的数据')+'</div>';
 }
 const u=currency?fx:1,power=10**Math.floor(Math.log10((max*u||1)/4));
 const step=percent?25:Math.max(currency ? .01 : 1,Math.ceil(max*u/(4*power))*power);
 const high=step*4;
 const tick=x=>percent?neat(x)+'%':currency?'¥'+tok(x):tok(x);
 const axis=Array.from({length:5},(_,i)=>'<span>'+tick((4-i)*step)+'</span>').join('');
 const crossesYear=stamp(records[0].start).slice(0,4)!==stamp(periods[0].start).slice(0,4);
 const bars=records.map((r,i)=>{
   const v=values[i],warning=(metric==='est'||metric==='quotaMoney')&&gapWarning(r);
   const desc=stamp(r.start).slice(0,16)+' · '+plan(r)+' · '+metricDefs[metric][0]+' '+metricFormat(v,true);
   const repeatedDay=i>0&&isoDay(records[i-1].start)===isoDay(r.start);
   const when=repeatedDay?stamp(r.start).slice(11,16):crossesYear?stamp(r.start).slice(2,10).replaceAll('-','/'):axisDate(r.start);
   return `<button class="bar${warning?' uncertain':''}" data-open="${r.id}" aria-label="${esc(desc)}">
    ${v==null?'<span class="missing">—</span>':'<span class="column'+(v===0?' zero':'')+'" data-bar-height="'+100*v*u/high+'"></span>'}
    <time>${when}</time></button>`;
 }).join('');
 const extra=[values.some(x=>x==null)?'— 无可用数据':'',
   ['est','quotaMoney'].includes(metric)&&periods.some(gapWarning)?'斜纹表示样本缺口较多':'',
   metric==='remaining'?'历史取末次读数':'',
   metric==='money'&&periods.some(r=>r.tally.unknown)?'仅含已定价模型':''].filter(Boolean);
 return `<div class="chartbox"><div class="axis">${axis}</div><div id="scroll" class="chartScroll">
 <div class="plot" data-min="${records.length*(crossesYear?64:39)}">
 <div class="lines"><i></i><i></i><i></i><i></i><i></i></div>${bars}</div></div></div>
 <div class="legend"><span><i class="series"></i>${metricDefs[metric][0]}${currency?'（估算）':''}</span>
 ${extra.map(txt=>'<span>'+txt+'</span>').join('')}<span class="endNote">按重置时间排列</span></div>`;
}
function barTooltip(b){
 const r=list().find(x=>x.id===b.dataset.open);if(!r)return;
 const value=metricValue(r);
 const note=value==null?(['quotaMoney','money'].includes(metric)&&r.tally.unknown?'包含未定价模型':'暂无可用数据'):metricFormat(value,true);
 showTip(b,stamp(r.start)+' · '+plan(r)+'\n'+metricDefs[metric][0]+'　'+note+'\n已用 '+neat(r.pc)+'% · '+r.span+' 个有效点'+
   (['quotaMoney','est'].includes(metric)?'\n'+quality(r):''));
}
let curveData=null;
function livePlot(r){
 const last=r.last,start=Math.max(r.first,zoom?last-zoom*3600000:0);
 const points=(r.curve||r.timeline).filter(p=>p.t>=start);
 const p=active(r)?r.pace:null,prev=list()[list().indexOf(r)+1];
 const stats=[
   ['消耗速度',p?neat(p.rate)+' 点 / 小时':active(r)?'等待连续读数':'—',p?'近 '+p.minutes+' 分钟平均':'需至少连续观测 10 分钟'],
   ['预计用完',paceText(r),'按近期速度推算'],
   ['上轮末次剩余',prev?residual(prev):'—',prev?stamp(prev.last):'暂无上轮记录'],
   ['满周估算较上轮',deltaText(r),r.comparison?(!r.comparison.samePlan?'套餐已变化':r.comparison.weak?'样本少或有缺口':'按可用 Token 比较'):'两轮都需有效样本']
 ];
 const speed='<div class="speed">'+stats.map(([k,v,n])=>'<div title="'+n+'"><span>'+k+'</span><b>'+v+'</b></div>').join('')+'</div>';
 if(points.length<2||last<=start)return '<div class="plotwait">等待更多额度读数</div>'+speed;
 let low=100,high=0;
 for(const b of points){low=Math.min(low,b.pc);high=Math.max(high,b.pc)}
 low=Math.max(0,Math.floor(low-1));high=Math.min(100,Math.ceil(high+1));
 const x=t=>1000*(t-start)/(last-start),y=pc=>(high-pc)*160/Math.max(1,high-low);
 const paths=['','',''];
 for(let i=1;i<points.length;i++){
   const a=points[i-1],b=points[i],uncertain=b.pc-a.pc>1||b.t-a.t>900000||b.pc<a.pc;
   paths[uncertain?2:b.live?0:1]+='M'+x(a.t).toFixed(2)+' '+y(a.pc).toFixed(2)+'H'+x(b.t).toFixed(2)+'V'+y(b.pc).toFixed(2);
 }
 curveData={points,start,last,low,high,index:points.length-1};
 const axis=Array.from({length:5},(_,i)=>'<span>'+neat(high-(high-low)*i/4)+'%</span>').join('');
 const stamps=Array.from({length:5},(_,i)=>{
   const t=start+i*(last-start)/4;
   return '<span>'+(isoDay(last)!==isoDay(start)?dt(t):stamp(t).slice(11,last-start<300000?19:16))+'</span>';
 }).join('');
 return `<div class="chartbox"><div class="axis">${axis}</div><div class="curveFrame">
   <button id="curvePlot" data-open="${r.id}" aria-label="已用比例曲线，左右键查阅读数，回车查看周期详情">
   <span class="lines"><i></i><i></i><i></i><i></i><i></i></span>
   <svg viewBox="0 0 1000 160" preserveAspectRatio="none" aria-hidden="true">
    ${paths.map((d,i)=>d?'<path class="stroke'+i+'" fill="none" vector-effect="non-scaling-stroke" d="'+d+'"/>':'').join('')}
   </svg><span id="cross" hidden><i></i></span></button>
   <div class="timeAxis between">${stamps}</div></div></div>
   <div class="legend"><span><i class="series"></i>官方读数</span><span><i class="series local"></i>本机记录</span>
   <span>虚线为读数间隔或跳变</span><span class="endNote">${dt(r.start)} 起</span></div>${speed}`;
}
function showReading(index){
 if(!curveData)return;
 const {points,start,last,low,high}=curveData;
 const p=points[index];if(!p)return;
 curveData.index=index;
 const bar=$('cross');bar.hidden=false;
 bar.style.left=(p.t-start)*100/(last-start)+'%';
 bar.firstElementChild.style.top=(high-p.pc)*100/(high-low)+'%';
 showTip(bar.firstElementChild,stamp(p.t)+' · '+(p.live?'官方':'本机')+'\n已用 '+neat(p.pc)+'%　剩余 '+neat(100-p.pc)+'%');
}
function drawChart(periods=filteredPeriods()){
 const plot=$('plot');if(!plot)return;
 curveData=null;closeTip();
 const toggle=$('toggleChart'),live=metric==='curve';
 $('chartMode').value=metric;
 $('chartName').textContent=live?'额度消耗趋势':'各周期对比';
 $('chartUnit').textContent=live?'累计已用比例':periods.length+' 个周期';
 toggle.innerHTML=icon(chartVisible?'up':'down');
 toggle.title=chartVisible?'收起图表':'展开图表';
 toggle.setAttribute('aria-label',toggle.title);toggle.setAttribute('aria-expanded',String(chartVisible));
 for(const btn of document.querySelectorAll('[data-kpi]'))btn.setAttribute('aria-pressed',String(btn.dataset.kpi===metricDefs[metric][2]));
 plot.hidden=!chartVisible;
 $('zoom').hidden=!live||!chartVisible;
 if(!chartVisible){plot.replaceChildren();return}
 $('zoom').innerHTML=live?[[0,active(periods[0])?'本轮':'全周期'],[24,'24 小时'],[1,'1 小时']].map(([h,s])=>'<button data-zoom="'+h+'" aria-pressed="'+(h===zoom)+'">'+s+'</button>').join(''):'';
 plot.innerHTML=live?livePlot(periods[0]):bars(periods);
 if($('scroll')){
   const area=plot.querySelector('.plot');area.style.minWidth=area.dataset.min+'px';
   sizeBars(plot);$('scroll').scrollLeft=$('scroll').scrollWidth;
 }
 const curve=$('curvePlot');
 if(curve){
   curve.onpointermove=e=>{
     const bounds=curve.getBoundingClientRect(),{points,start,last}=curveData;
     const t=start+(last-start)*(e.clientX-bounds.left)/bounds.width;
     let a=0,b=points.length-1;
     while(a<b){const m=(a+b)>>1;if(points[m].t<t)a=m+1;else b=m}
     showReading(a>0&&t-points[a-1].t<points[a].t-t?a-1:a);
   };
   curve.onkeydown=e=>{
     const diff={ArrowLeft:-1,ArrowRight:1}[e.key];if(!diff)return;
     e.preventDefault();showReading(curveData.index+diff);
   };
   curve.onfocus=()=>showReading(curveData.index);
   curve.onblur=curve.onpointerleave=()=>{closeTip();$('cross').hidden=true};
 }
}
function bindCharts(){
 const root=$('body');
 root.addEventListener('click',e=>{
   const target=e.target.closest('button,[data-open]');if(!target)return;
   const {kpi,zoom:scale,open,hint}=target.dataset;
   if(open){const r=list().find(r=>r.id===open);if(r)details(r);return}
   if(hint){modal('指标说明','<p>'+chartHints[hint]+'</p><button class="link" id="moreHelp">查看全部统计口径 '+icon('arrow')+'</button>','guide');return}
   if(kpi){metric=kpi==='remaining'?'curve':kpi;chartVisible=true}
   else if(scale!=null)zoom=Number(scale);
   else if(target.id==='toggleChart')chartVisible=!chartVisible;
   else return;
   savePref('chart',chartVisible?'open':'closed');drawChart();
 });
 root.addEventListener('change',e=>{
   if(e.target.id==='chartMode'){
     metric=e.target.value;chartVisible=true;savePref('chart','open');drawChart();
   }
 });
 for(const ev of ['pointerover','focusin'])root.addEventListener(ev,e=>{
   const b=e.target.closest('.bar');if(b)barTooltip(b);
 });
 for(const ev of ['pointerout','focusout'])root.addEventListener(ev,e=>{
   if(e.target.closest('.bar'))closeTip();
 });
}
