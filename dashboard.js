// Shared UI helpers. All amounts and quota samples come from the existing ledger.
const embedded=/*EMBED*/null;
const $=id=>document.getElementById(id);
const esc=v=>String(v).replace(/[&<>"']/g,x=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[x]));
const paths={
 clock:'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0 M12 6.5V12l3.5 2',
 sliders:'M3 7h3m5 0h10M3 17h10m5 0h3M11 7a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0M18 17a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0',
 dashboard:'M3 3h7v9H3z M14 3h7v5h-7z M3 16h7v5H3z M14 12h7v9h-7z',
 folder:'M3 6a2 2 0 0 1 2-2h5l2 3h7a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z M3 10h18',
 layers:'M12 3 2 8l10 5 10-5z M2 12l10 5 10-5 M2 16l10 5 10-5',
 compare:'M4 20V9h5v11 M15 20V4h5v16 M2 20h20',
 calendar:'M5 5h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2 M7 3v4m10-4v4 M3 10h18 M8 14h1m3 0h1m3 0h1M8 17h1m3 0h1',
 history:'M3 5v5h5 M3.5 10a9 9 0 1 1 .8 7 M12 7v5l3 2',
 radio:'M9 8a5 5 0 0 0 0 8 M15 8a5 5 0 0 1 0 8 M6 5a9 9 0 0 0 0 14 M18 5a9 9 0 0 1 0 14 M12 11a1 1 0 1 0 .01 0',
 user:'M16 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0 M5 21v-1a6 5 0 0 1 6-5h2a6 5 0 0 1 6 5v1',
 users:'M13 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0 M2 20v-1a5 4 0 0 1 5-4h4a5 4 0 0 1 5 4v1 M16 4a4 4 0 0 1 0 8 M18 15q4 1 4 5',
 book:'M12 6Q8 3 2 5v14q6-2 10 1 4-3 10-1V5q-6-2-10 1v14',
 settings:'M10 3l.5-1h3L14 4l2.5 1.2 2-.8 2.1 2.2-.8 2 1.1 2.3L22 11v3l-2 .4-1 2.2.8 2-2.2 2.1-2-.9-2.2 1L13 22h-3l-.4-2-2.2-1-2 .8-2.1-2.2.9-2-1-2.2L2 13v-3l2-.4 1-2.2-.8-2 2.2-2.1 2 .9z M15.5 12a3.5 3.5 0 1 1-7 0 3.5 3.5 0 1 1 7 0',
 panel:'M5 4h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2 M9 4v16',
 refresh:'M20 4v6h-6 M20 10a8 8 0 1 0-.7 6',
 reset:'M4 4v6h6 M4.5 10a8 8 0 1 1 .4 6',
 download:'M12 3v12m-5-5 5 5 5-5 M4 15v4a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-4',
 widget:'M4 5h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2 M9 9v6m6-6v6',
 help:'M21.5 12a9.5 9.5 0 1 1-19 0 9.5 9.5 0 0 1 19 0 M9.3 9a2.8 2.8 0 1 1 4.4 2.3Q12 12.3 12 14 M12 17h.01',
 info:'M21.5 12a9.5 9.5 0 1 1-19 0 9.5 9.5 0 0 1 19 0 M12 11v5 M12 7.5h.01',
 card:'M4 5h16q1 0 1 1v12q0 1-1 1H4q-1 0-1-1V6q0-1 1-1 M3 10h18 M7 15h3',
 box:'M3 7l9-5 9 5v10l-9 5-9-5z M3 7l9 5 9-5 M12 12v10 M7.5 4.5l9 5',
 filter:'M3 4h18l-7 8v7l-4 2v-9z',
 sort:'M6 4v16m-3-3 3 3 3-3 M12 5h9m-9 5h7m-7 5h5m-5 5h3',
 columns:'M4 4h16q1 0 1 1v14q0 1-1 1H4q-1 0-1-1V5q0-1 1-1 M9 4v16m6-16v16',
 trend:'M3 17 10 10l4 4 7-9 M14 5h7v7',
 arrow:'M5 12h14m-6-6 6 6-6 6',chevron:'m9 6 6 6-6 6',down:'m6 9 6 6 6-6',
 up:'m6 15 6-6 6 6',close:'M6 6l12 12 M18 6 6 18',
 swap:'M3 7h17m-4-4 4 4-4 4 M21 17H4l4-4m-4 4 4 4',
 search:'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0 M15 15l6 6'
};
const icon=n=>'<svg class="ico" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="'+paths[n]+'"/></svg>';
function addIcons(root){
 for(const el of root.querySelectorAll('[data-icon]')){
   el.insertAdjacentHTML('afterbegin',icon(el.dataset.icon));
   el.removeAttribute('data-icon');
 }
}
function saved(key,fallback=''){try{return localStorage.getItem('quota.ui.'+key)??fallback}catch{return fallback}}
function savePref(key,val){try{localStorage.setItem('quota.ui.'+key,val)}catch{}}
function closeTip(){$('tip').hidden=true}
function showTip(anchor,txt,side=false){
 const tip=$('tip'),r=anchor.getBoundingClientRect();
 tip.textContent=txt;tip.hidden=false;
 const w=tip.offsetWidth,h=tip.offsetHeight;
 const x=side?r.right+10:r.left+(r.width-w)/2;
 const y=side?r.top+(r.height-h)/2:r.top-h-8>=6?r.top-h-8:r.bottom+8;
 tip.style.left=Math.max(6,Math.min(x,document.documentElement.clientWidth-w-8))+'px';
 tip.style.top=Math.max(6,Math.min(y,innerHeight-h-8))+'px';
}
function sideBar(){
 const small=matchMedia('(max-width: 1090px)'),stacked=matchMedia('(max-width: 779px)'),toggle=$('railToggle');
 let narrowOpen=false,preferClosed=saved('rail')==='closed';
 function update(){
   const collapsed=small.matches?!narrowOpen:preferClosed;
   document.body.classList.toggle('compactRail',collapsed);
   toggle.setAttribute('aria-expanded',String(!collapsed));
   toggle.title=collapsed?'展开侧边栏':'收起侧边栏';
   toggle.setAttribute('aria-label',toggle.title);closeTip();
 }
 toggle.onclick=()=>{
   if(small.matches)narrowOpen=!narrowOpen;
   else{preferClosed=!preferClosed;savePref('rail',preferClosed?'closed':'open')}
   update();
 };
 small.addEventListener('change',()=>{narrowOpen=false;update()});
 for(const b of document.querySelectorAll('.navlist button')){
   const label=b.textContent;
   b.setAttribute('aria-label',label);
   const hint=()=>{if(document.body.classList.contains('compactRail'))showTip(b,label,true)};
   b.addEventListener('pointerenter',hint);b.addEventListener('pointerleave',closeTip);
   b.addEventListener('focus',hint);b.addEventListener('blur',closeTip);
 }
 $('sidebar').addEventListener('click',e=>{
   if(!e.target.closest('.navlist button'))return;
   if(stacked.matches&&narrowOpen){narrowOpen=false;update()}
   closeTip();
 });
 $('sidebar').addEventListener('keydown',e=>{if(e.key==='Escape'&&narrowOpen){narrowOpen=false;update();toggle.focus()}});
 update();
}

// CSP nonces disallow style attributes. Apply only bounded, numeric chart dimensions via CSSOM.
function sizeBars(root){motion.bars(root)}
let data,idx=0,filter='all',pageKey='overview',timer,fx=6.7017;
let range='all',modelFilter='',loading=false,zoom=0;
const savedMetrics={overview:'remaining',history:'n'};
let metric='remaining',chartVisible=saved('chart','open')!=='closed';
const isProjects=()=>pageKey==='projects'||pageKey==='models';
try{const value=Number(localStorage.getItem('quota_fx'));if(value>=.01&&value<=1000)fx=value}catch{}
const labels={pro:'Pro 200',prolite:'Pro 100',team:'Team',business:'Business',plus:'Plus',pro_max:'Pro 500',unknown:'未识别套餐'};
const plan=r=>Object.hasOwn(labels,r.plan)?labels[r.plan]:r.plan;
const tag=r=>`<span class="tag ${r.plan==='pro'?'green':r.plan==='prolite'?'':'grey'}">${plan(r)}</span>`;
const neat=n=>Number(n.toFixed(2)).toLocaleString('zh-CN',{maximumFractionDigits:2});
const unit=n=>n>=1e8?'亿':n>=1e4?'万':'';
function tok(n,html=false){if(n==null)return '—';const u=unit(n),s=neat(n/(u==='亿'?1e8:u==='万'?1e4:1));return s+(html?'<span>'+u+'</span>':u)}
const yuan=new Intl.NumberFormat('zh-CN',{minimumFractionDigits:2,maximumFractionDigits:2});
const money=n=>n==null?'—':n>0&&n*fx<.01?'＜¥0.01':'¥'+yuan.format(n*fx);
const stamp=t=>new Date(t+28800000).toISOString().slice(0,19).replace('T',' ');
const dt=t=>stamp(t).slice(5,16).replace('-','/');
const axisDate=t=>dt(t).split(' ')[0];
const now=()=>embedded?data.meta.updated:Date.now();
const list=()=>data?.accounts[idx]||[];
const active=r=>r===list()[0]&&r.end>now();
const amount=a=>a.unknown===a.n&&a.n?null:a.usd;
const gapWarning=r=>r.missed>r.span*.25;
const confidence=r=>r.est?'可信度'+r.est.level:'待积累';
const quality=r=>confidence(r)+(gapWarning(r)?' · 缺口较多':'');
const pct=n=>neat(n*100)+'%';
const num=n=>n.toLocaleString('zh-CN');
const line=(k,v)=>`<div class="between line"><span class="muted">${k}</span><b>${v}</b></div>`;
const feedLabel={ok:'官方已连接',off:'官方同步已关闭',unavailable:'未获得官方周窗口，请检查 CLI 登录状态',offline:'官方暂时不可用，稍后自动重试',missing:'未找到 Codex CLI，当前使用本地记录',unsupported:'请升级 Codex CLI',storage:'官方记录无法保存',waiting:'正在连接官方额度'};
function liveStatus(r){
 const f=data.meta.feed;
 if(!f)return '本地记录';
 if(f.status==='ok'&&r.source==='official'&&r.lastOfficial===f.at)return '官方额度 · '+stamp(f.at).slice(11);
 if(f.status==='ok')return '本机记录 · 当前分组暂无新官方读数';
 return feedLabel[f.status]||'本机记录';
}
const deltaText=r=>r.comparison?(r.comparison.pct>0?'+':'')+neat(r.comparison.pct)+'%':'—';
const residual=r=>r.left==null?'—':r.left+'%';
function paceText(r){
 if(!active(r))return '已结束';
 if(r.pc>=100)return '已用完';
 if(!r.pace)return '等待连续读数';
 if(!r.pace.rate)return '近期无增长';
 if(r.pace.eta>=r.end)return '重置前够用';
 return dt(r.pace.eta);
}
function ledgerDetail(r){
 const unused=r.est&&r.closed?line('末次未用量估算',tok(r.est.n*r.left/100)+' Token · '+money(r.est.usd==null?null:r.est.usd*r.left/100)):'';
 return line('最近官方读数',r.lastOfficial?stamp(r.lastOfficial):'暂无')+
 line('本机最近计量调用',r.lastLocal?stamp(r.lastLocal):'暂无')+
 (r.closed?line('重置前末次记录剩余',residual(r)+(r.nearEnd?' · 接近重置时刻':' · 距重置有间隔'))+unused:'')+
 line('满周 Token 较上轮',deltaText(r)+(r.comparison?.weak?' · 样本少或有缺口':''))+
 (r.isolated?'<h3>无本机调用的额度变化</h3><p>'+r.idle.map(x=>dt(x.start)+' — '+dt(x.end)+'　增加 '+neat(x.delta)+' 点').join('<br>')+'<br>可能来自其他设备、ChatGPT 或延迟上报，无法确定具体来源。</p>':'');
}


function modal(title,html,kind=''){
 closeTools();hideFilterPanel();$('modal').dataset.view=kind;
 $('tip').hidden=true;$('title').textContent=title;
 const panel=$('modal'),content=$('content');
 content.innerHTML=html;
 if(!panel.open)panel.showModal();else motion.enter(content,4,140);
 panel.scrollTop=0;motion.mark();
}
function details(r){
 const a=r.tally,points=r.timeline;
 let graph='';
 if(points.length>1){
   const x=t=>10+500*(t-r.first)/Math.max(1,r.last-r.first),y=pc=>111-pc;
   graph='<svg viewBox="0 0 520 122" role="img" aria-label="已用百分比随时间变化">'+[11,61,111].map(h=>'<path d="M10 '+h+'H510" stroke="#e4e4e7"/>').join('')+points.slice(1).map((m,i)=>`<path d="M${x(points[i].t)} ${y(points[i].pc)} L${x(m.t)} ${y(m.pc)}" stroke="${m.valid?'#0891b2':m.delta?'#d97706':'#bcc7d9'}" ${m.valid||!m.delta?'':'stroke-dasharray="4 3"'} stroke-width="2.5"><title>${dt(m.t)} · ${m.pc}%</title></path>`).join('')+'</svg>';
 }
 const estimate=r.est?line('每 1% 平均 Token',tok(r.est.n/100))+line('满周 Token 估算',tok(r.est.n))+line('满周 API 等值',money(r.est.usd))+(active(r)?line('剩余 Token 估算',tok(r.est.n*(100-r.pc)/100)):''):'<p>等待首个完整的 1% 区间。</p>';
 const gaps=points.filter(m=>m.delta&&!m.valid).map(m=>dt(m.t)+'　'+(m.pc-m.delta)+'% → '+m.pc+'%');
 modal(plan(r)+' · '+dt(r.start)+(r.rollingZero?' 首见归零':' 重置'),`<h3>${active(r)?'本轮':'周期'}用量</h3>
 ${line('本机 Token',a.requests?num(a.n):'暂无本机调用')}${line('API 等值（估算）',money(a.requests?amount(a):null)+(a.requests&&amount(a)!=null?'（$'+neat(a.usd)+'）':''))}${a.write?line('按 30 分钟缓存写入估算',money(a.usd+a.write)):''}
 ${line('本轮观测区间',dt(r.first)+' — '+dt(r.last))}${line('原定重置时间',r.rollingZero?.pending?'结束时间尚未固定':stamp(r.end))}
 ${r.rollingZero?'<div class="plotdetail"><b>首次观测归零 '+stamp(r.first)+'</b><p>截至 '+dt(r.rollingZero.last)+'，共 '+r.rollingZero.count+' 次官方读数为 0%，预计结束时间随查询移动，已合并为一轮。首次观测时间可能晚于实际重置。'+(r.rollingZero.pending?'等待固定的结束时间。':'按固定结束时间回推，计时起点为 '+stamp(r.end-604800000)+'。')+'</p></div>':''}
 <div class="plotdetail">${line('累计已用比例',r.from+'% → '+r.pc+'%')}${graph}<div class="between hint"><span>${dt(r.first)}</span><span>${gaps.length?'橙色虚线不参与估算':''}</span><span>${dt(r.last)}</span></div></div>
 ${r.inferred?'<p class="mergeNote">含推断合并的记录。</p>':''}${ledgerDetail(r)}<h3>${quality(r)}</h3>${line('有效样本',r.span+' 个百分点')}${estimate}
 <details class="rule"><summary>采样与缺口</summary>${line('有效 / 跳过',r.span+' / '+r.missed+' 个百分点')}<p>${r.missed?'已排除 '+r.missed+' 个百分点。':''}${r.reversals?'忽略了 '+r.reversals+' 条低于已见进度的读数，相关调用仍计入用量。':''}${gaps.length?'跳变或长间隔<br>'+gaps.join('<br>'):''}</p></details>
 <h3>模型与费用</h3>${r.models.map(([m,k])=>line(esc(m),tok(k.n)+' · '+money(amount(k)))).join('')}
 ${line('自动审查（另计）',num(r.review))}${line('未定价 Token（不含审查）',num(a.unknown))}
 ${line('普通输入 / 缓存输入',num(a.i)+' / '+num(a.c))}${line('输出（含推理）',num(a.o))}${line('长上下文 / 全部请求',a.long+' / '+a.requests)}
 <h3>每日用量</h3>${r.days.map(([d,k])=>line(d,tok(k.n)+' · '+money(amount(k)))).join('')}
`,'detail');
}
function audit(){
 const m=data.meta,r=list()[0];
 const groups=data.accounts.length;
 const table=line('最近扫描',stamp(m.updated)+' · 北京时间')+
   line('文件总数 / 读取失败',num(m.files)+' / '+num(m.skipped))+
   line('异常记录',num(m.errors))+
   line('已去除的重复记录',num(m.duplicates))+
   line('已排除的临时归零读数',num(m.retractedForecasts||0))+
   line('无法归入周窗口的请求',num(m.unplaced))+
   line('当前可见分组',num(groups))+
   line('本机已登记项目',data.projects?.status==='ok'?num(data.projects.items.length):'索引暂不可用');
 const account=r?'<h3>所选账号</h3>'+line('额度来源',liveStatus(r))+
   line('最近官方读数',r.lastOfficial?stamp(r.lastOfficial):'暂无')+
   line('最近本机调用',r.lastLocal?stamp(r.lastLocal):'暂无'):'';
 modal('数据检查',table+account+'<p>无周窗口的请求仍可计入项目。</p>'+
   '<button class="link" id="moreHelp">查看统计口径 '+icon('arrow')+'</button>','audit');
}
function help(){
 const section=(title,html)=>'<details class="rule"><summary>'+title+'</summary>'+html+'</details>';
 const m=data?.meta;
 modal('统计口径与汇率',`<form id="settings" class="toolbar"><label>1 美元 = <input aria-label="美元兑人民币" id="fx" type="number" min="0.01" max="1000" step="0.0001" value="${fx}" required> 元</label><button class="btn primary">保存</button></form>
 <p class="hint">本机汇率 · 保存后重算历史金额</p>
 ${section('账号与用量范围','<p>额度按所选账号的七天窗口统计，优先采用近期匹配的官方读数。桌面版通过已登录的 Codex CLI 每分钟读取一次。官方未提供固定 Token 上限。</p><p>已用 Token 只计本机本轮。今日按北京时间零点起、同一账号所有可见周期合计，跨重置时可以高于本轮。自动审查另计。</p><p>项目与模型分析跨账号统计本机已登记项目，含归档。关闭「含推断工作树」可排除仅按目录名匹配的旧记录。'+(data?.projects?.status==='ok'?'当前未归属项目的用量为 '+num(data.projects.excluded)+' Token。':'')+'</p>')}
 ${section('时间、趋势与缓存','<p>日期按北京时间，周一为每周起点。今天按自然小时统计，近 24 小时以最近扫描为终点向前分 24 段。其他范围最多 31 天按日、最多 180 天按周，更长按月。点击柱形查看该段项目和模型。</p><p>活跃项目按时段内有用量的项目去重。缓存命中率 = 缓存输入 ÷ 全部输入。无输入或缺少分项时显示破折号，未记录到用量的完整时段显示 0。旧快照没有小时数据时仅提供日期。</p>')}
 ${section('重置与预计用完时间','<p>按窗口结束时间减七天推算起点，允许两分钟偏差。滚动的官方 0% 预估合并为一轮。如果同账号同套餐 15 分钟内回到同一有效旧窗口，前后已用均为正且进度不回退，期间无调用的滚动归零预估不单列。原始读数保留。</p><p>耗尽时间按最近 60 分钟内的连续读数估算，至少需要 10 分钟，跨 15 分钟的中断不外推。历史剩余取最后读数。其他设备或共享额度会影响预测。</p>')}
 ${section('满周估算与可信度','<p>满周估算 = 有效区间的本机 Token 合计 ÷ 有效百分点数 × 100。只取完整连续的 1% 区间，排除首尾残段、跳变、超过 3 小时以及没有本机调用的区间。</p><p>1–4 点可信度低，5–19 点中等，20 点起较高。跳过点数超过有效样本的四分之一时标记缺口。环比按两轮满周估算比较。</p><p>今日占周额度 = 所选账号今日在本轮匹配到的项目用量 ÷ 本轮满周估算。重置前用量不计入。分组由筛选设置指定。</p>')}
 ${section('金额与定价','<p>按每次请求的普通输入、缓存输入和输出，以 2026 年 12 月 28 日的标准美元单价折算。输入超过 27.2 万按长上下文计价。不含加速、工具和额外缓存写入。未知价格只计 Token，费用占比仅含已定价模型。</p><p>默认汇率 6.7017，不联网取汇率。API 等值是估算，并非账单。</p><p><a href="https://developers.openai.com/api/docs/pricing" target="_blank" rel="noreferrer">API 价格</a>　<a href="https://help.openai.com/en/articles/20001625-understanding-chatgpt-and-codex-shared-usage-limits" target="_blank" rel="noreferrer">共享额度说明</a></p>')}
 ${section('本机数据与隐私','<p>历史和设置保存在本机，计量缓存不含对话正文或密钥。导出的快照和 CSV 含有本机项目名，请妥善保管。</p>'+(m?'<button id="auditFromHelp" class="link">数据检查 '+icon('arrow')+'</button>':''))}`,'method');
 if($('auditFromHelp'))$('auditFromHelp').onclick=audit;
 $('settings').onsubmit=e=>{e.preventDefault();fx=Number($('fx').value);try{localStorage.setItem('quota_fx',fx)}catch{}$('modal').close();if(data)render()};
}
const workspacePicker=(()=>{
 const selector=$('account'),button=$('manageGroups'),key='quota-workspaces-v1';
 let prefs={showUnknown:false,merge:true,names:{}},all=[],source=null;
 try{
   const saved=JSON.parse(localStorage.getItem(key));
   if(saved)prefs={showUnknown:saved.showUnknown===true,merge:saved.merge!==false,names:saved.names||{}};
 }catch{}
 function kind(a){return a[0].category||(['team','business','enterprise'].includes(a[0].plan)?'team':a[0].plan==='unknown'?'unknown':'personal')}
 function alias(a){
   const v=prefs.names[a[0].owner];
   return typeof v==='string'?v.trim().slice(0,30):'';
 }
 function title(a){
   const group=kind(a),name=alias(a),p=plan(a[0]);
   const matches=all.filter(b=>kind(b)===group).map(b=>b[0].owner).sort();
   const suffix=matches.length>1?' '+(matches.indexOf(a[0].owner)+1):'';
   const type={team:'团队',personal:'个人',unknown:'未识别套餐'}[group];
   if(group==='unknown'&&!name)return type+suffix;
   return (name||type+suffix)+' · '+p;
 }
 function setSource(newData,resumeOwner){
   const prev=source?.meta.preview&&!newData.meta.preview&&idx===0?null:list()[0];
   source=newData;
   const split=!prefs.merge&&newData.originalTeams?.length>0;
   all=split?newData.accounts.filter(a=>kind(a)!=='team').concat(newData.originalTeams):newData.accounts.slice();
   if(split)all.sort((a,b)=>Number(b[0].source==='official')-Number(a[0].source==='official')||b[0].last-a[0].last);
   const groups=all.filter(a=>prefs.showUnknown||kind(a)!=='unknown');
   data={...newData,accounts:groups.length?groups:all};
   const owner=prev?.owner||resumeOwner;
   const found=owner?data.accounts.findIndex(a=>a[0].owner===owner):-1;
   idx=found<0?0:found;
   if(prev&&found<0)resetFilters(false);
 }
 function refresh(){
   const labels=data.accounts.map(title);
   if(selector.options.length!==labels.length||labels.some((name,i)=>selector.options[i].textContent!==name)){
     selector.replaceChildren(...labels.map((name,i)=>new Option(name,i)));
   }
   selector.value=String(idx);$('accountControl').hidden=!list().length;
   button.disabled=!all.length;
   selector.title=list().length?title(list()):'账号分组';
 }
 function edit(){
   modal('管理账号分组','<p>本机别名，留空恢复默认。</p>'+
    '<form id="workspaceForm"><div id="workspaceNames"></div>'+
    '<label class="between line wsToggle">显示未识别套餐<input id="showUnknown" type="checkbox"></label>'+
    '<label class="between line wsToggle">合并同团队推断记录<input id="inferTeam" type="checkbox"></label>'+
    '<details class="rule"><summary>合并依据</summary><p id="inferExplain"></p></details><div role="alert" id="groupError"></div><div class="between"><button type="button" class="link" id="defaultNames">清空自定义名称</button><button type="submit" class="btn primary">保存设置</button></div></form>');
   const fields=[];
   for(const a of all){
     const row=document.createElement('label'),left=document.createElement('span'),input=document.createElement('input'),small=document.createElement('small');
     row.className='between wsName';
     left.textContent=title(a);
     const r=a[0],inf=a.filter(x=>x.inferred).length;
     small.textContent=a.length+' 个周期 · 最后记录 '+dt(r.last)+(inf?' · 含推断合并':'')+
       (kind(a)==='unknown'&&!prefs.showUnknown&&data.accounts.length<all.length?' · 已隐藏':'');
     left.append(small);
     input.type='text';input.placeholder='自定义名称';input.maxLength=30;input.autocomplete='off';
     input.value=alias(a);input.setAttribute('aria-label',title(a)+' 自定义名称');
     row.append(left,input);$('workspaceNames').append(row);fields.push([r.owner,input]);
   }
   $('showUnknown').checked=prefs.showUnknown;$('inferTeam').checked=prefs.merge;
   $('inferExplain').textContent='历史会话没有逐次账号标识时，只有同一用户、相同团队套餐和重置时间，且多次进度吻合并能找到唯一归属，才推断合并。关闭后可查看原始分组。原始用量记录不会被改写。';
   $('defaultNames').onclick=()=>{for(const [,field] of fields)field.value=''};
   $('workspaceForm').onsubmit=e=>{
     e.preventDefault();
     prefs.showUnknown=$('showUnknown').checked;prefs.merge=$('inferTeam').checked;
     for(const [k,input] of fields)prefs.names[k]=input.value.trim().slice(0,30);
     try{localStorage.setItem(key,JSON.stringify(prefs))}catch{
       $('groupError').textContent='本机未能保存设置，请检查应用存储空间。';return;
     }
     $('modal').close();setSource(source);render();
   };
 }
 button.onclick=edit;
 return {setSource,refresh,split:()=>!prefs.merge};
})();

function exportPeriods(periods){
 const out=[['推算重置时间','原定下次重置','套餐','首次已用%','末次已用%','本机Token','普通输入','缓存输入','输出','另计自动审查','API等值人民币','未计价Token','有效百分点','跳过百分点','每1%Token','满周估算Token','满周API等值人民币','估算说明','汇率','末次剩余%','未用Token估算','未用人民币等值','满周Token环比%','最近官方读数','官方增量无本机调用点数','近期点数每小时','预计用完','团队归属推断','重置时间依据','合并的滚动零读数','固定窗口推算起点']];
 for(const r of periods){
   const a=r.tally,v=amount(a);
   out.push([stamp(r.start),r.rollingZero?.pending?'':stamp(r.end),plan(r),r.from,r.pc,a.n,a.i,a.c,a.o,r.review,v==null?'':(v*fx).toFixed(2),a.unknown,r.span,r.missed,r.est?Math.round(r.est.n/100):'',r.est?Math.round(r.est.n):'',r.est?.usd==null?'':(r.est.usd*fx).toFixed(2),quality(r),fx,r.left??'',r.closed&&r.est?Math.round(r.est.n*r.left/100):'',r.closed&&r.est?.usd!=null?(r.est.usd*fx*r.left/100).toFixed(2):'',r.comparison?r.comparison.pct.toFixed(2):'',r.lastOfficial?stamp(r.lastOfficial):'',r.isolated,r.pace?r.pace.rate.toFixed(2):'',paceText(r),r.inferred?'推断合并':'',r.rollingZero?'首见归零':'结束时间回推',r.rollingZero?.count||0,r.rollingZero?.pending?'':stamp(r.end-604800000)]);
 }
 return saveCsv(out,'额度记录');
}
function saveCsv(out,name){
 const csv=ledgerView.csv(out);
 if(window.quotaDesktop)return window.quotaDesktop.save(csv);
 const link=document.createElement('a');
 link.href=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));
 link.download='Codex-'+name+'-'+stamp(data.meta.updated).slice(0,10)+'.csv';
 link.click();setTimeout(()=>URL.revokeObjectURL(link.href),5000);
}

const pageInfo={
 overview:['额度概览','dashboard','剩余额度取当前账号的官方或本机最后读数。Token 是本机用量，人民币和满周数字为估算。点击剩余额度对比各轮剩余比例，可在图表菜单选择额度消耗趋势。选择柱形或表格行可查看对应周期。'],
 history:['历史记录','history','只列出当前账号已结束的周期。日期按首次观测归零或推算重置时间筛选，末次读数可能早于实际重置。'],
 projects:['项目用量','folder','按时间、项目和模型查看本机用量。点上方指标切换趋势，或打开热力图。选择日期可联动下方表格，切回趋势会恢复之前的时间范围。筛选设置提供金额、推断工作树、项目排序、周额度账号和跨期汇总。'],
 models:['模型分析','layers','在已登记项目中按模型查看本机用量及项目分布。模型占比按选定时段计算。要比较某个模型在不同重置周期的表现，请用同模型对比。']
};
function syncHeading(){
 const [title,glyph]=pageInfo[pageKey],project=isProjects();
 $('projectPrefs').hidden=!project;$('ledgerPrefs').hidden=project;
 $('filterSettings').disabled=!data;
 const parent=project?$('quotaPicker'):$('filters');
 if($('accountControl').parentElement!==parent)parent.insertBefore($('accountControl'),project?null:$('plan').closest('label'));
 $('quotaPicker').hidden=!list().length;
 const periods=project?[]:filteredPeriods();
 $('extraFilters').disabled=!periods.length;
 showResetTime(pageKey==='overview'?periods[0]:null);
 $('export').querySelector('span').textContent=project?'导出跨期汇总':'导出周期记录';
 if($('pageTitle').textContent!==title||!$('pageTitle').firstElementChild)$('pageTitle').innerHTML=icon(glyph)+title;
 for(const b of document.querySelectorAll('.navlist [data-page]')){
   b.setAttribute('aria-pressed',String(pageKey===b.dataset.page));
   if(pageKey===b.dataset.page)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current');
 }
 $('body').hidden=project;$('projectPane').hidden=!project;$('projectTools').hidden=!project;
 document.querySelectorAll('[data-ledger]').forEach(e=>e.hidden=project||!list().length);
 $('accountControl').classList.toggle('quotaOnly',project);
 $('accountControl').title=project?'仅影响今日占周额度，项目合计包含本机所有账号':'选择额度账号';
 $('periodDates').hidden=project||range!=='custom'||!list().length;
 $('clearFilters').hidden=project||!list().length||!(range!=='all'||filter!=='all'||modelFilter);
 $('filters').hidden=!project&&!list().length;
 $('range').title='按北京时间的重置日期筛选';
 $('export').title=project?'导出所选项目与模型的全部历史（含逐日用量）':'导出筛选后的完整周期记录 CSV';
 $('calendar').disabled=!data;
 $('export').disabled=project?!data?.projects?.items?.length:!periods.length;
 document.body.dataset.page=pageKey;
}
function navigate(key){
 if(!Object.hasOwn(pageInfo,key)||key===pageKey)return;
 closeTip();closeTools();hideFilterPanel();
 const previous=pageKey;
 motion.beforePage(previous);
 if(!isProjects())rememberLedger(previous);
 if(!isProjects())savedMetrics[previous]=metric;
 pageKey=key;
 if(!isProjects())metric=savedMetrics[key];
 if(isProjects())projectPage.switchTo(true,key==='models');
 else{
   if(previous==='projects'||previous==='models')projectPage.switchTo(false);
   restoreLedger(key);
   if(data)render();else syncHeading();
 }
 motion.afterPage(key);
}
function hideFilterPanel(){
 $('filterPanel').hidden=true;$('filterSettings').setAttribute('aria-expanded','false');
}
function bindFilterPanel(){
 $('filterSettings').onclick=()=>{
   if(!$('filterPanel').hidden){hideFilterPanel();return}
   closeTools();closeTip();
   $('filterPanel').hidden=false;$('filterSettings').setAttribute('aria-expanded','true');
 };
 $('closeFilters').onclick=hideFilterPanel;
 $('resetLedger').onclick=()=>{hideFilterPanel();resetFilters()};
 $('extraFilters').onclick=()=>{
   hideFilterPanel();
   if(!$('tableFilter'))return;
   $('tableFilter').scrollIntoView({block:'nearest'});
   requestAnimationFrame(()=>openTools('tableFilter'));
 };
 $('audit').onclick=audit;
 document.addEventListener('pointerdown',e=>{if(!e.target.closest('#filterPanel,#filterSettings'))hideFilterPanel()});
 document.addEventListener('keydown',e=>{
   if(e.key==='Escape'&&!$('filterPanel').hidden){hideFilterPanel();$('filterSettings').focus()}
 });
}
function status(busy,err){
 const f=data?.meta.feed,r=list()[0];
 const official=f?.status==='ok'&&r?.source==='official'&&r.lastOfficial===f.at;
 const failed=!!err||f&&['storage','offline','unavailable','unsupported','missing'].includes(f.status);
 const age=data?Math.max(0,Math.floor((Date.now()-data.meta.updated)/60000)):0;
 const recent=age===0?'刚刚同步':age<60?age+' 分钟前':stamp(data.meta.updated).slice(11,16);
 const label=embedded?'离线快照':err?'重试同步':data?.meta.preview?'上次数据':busy?'同步中':failed?'仅本机':official?recent:age?recent:'本机已更新';
 const detail=err?'连接中断，点击重试':(r?liveStatus(r):'本机记录')+(data?' · '+stamp(data.meta.updated)+' 更新':'');
 motion.text($('status'),label);motion.refresh(!!busy);
 $('reload').title=data?.meta.preview?stamp(data.meta.updated)+' 的本机汇总 · '+(busy?'正在重新读取':'点击重试'):detail+(embedded?'':' · 点击刷新');
 $('reload').setAttribute('aria-label',embedded?label:label+'，点击刷新');
 $('reload').classList.toggle('syncError',!!failed);
 $('reload').disabled=!!busy||!!embedded;$('reload').classList.toggle('busy',!!busy);
}
function resetFilters(paint=true){
 filter='all';range='all';modelFilter='';zoom=0;
 $('fromDate').value='';$('toDate').value='';$('range').value='all';
 resetTable();
 if(paint&&data)motion.morph($('filters'),render);
}
function syncFilters(){
 const options=(id,items,first,format,value)=>{
   const select=$(id);
   const list=[[first,id==='plan'?'all':''],...items.map(k=>[format(k),k])];
   if(select.options.length!==list.length||list.some(([name,id],i)=>select.options[i].value!==id||select.options[i].textContent!==name)){
     select.replaceChildren(...list.map(([name,id])=>new Option(name,id)));
   }
   select.value=value;
   if(select.selectedIndex<0)select.selectedIndex=0;
   return select.value;
 };
 const plans=[...new Set(list().map(r=>r.plan))];
 const names=[...new Set(list().flatMap(r=>r.models.map(([m])=>m)))];
 filter=options('plan',plans,'全部套餐',p=>plan({plan:p}),filter);
 modelFilter=options('modelFilter',names,'全部模型',m=>m==='unknown'?'未识别模型':m,modelFilter);
 const a=$('fromDate').value,b=$('toDate').value;
 $('dateError').textContent=range==='custom'&&a&&b&&a>b?'起始日不能晚于截止日':'';
 $('range').value=range;
}
function filteredPeriods(){
 const from=range==='all'?'':range==='custom'?$('fromDate').value:projectMath.shift(isoDay(now()),1-Number(range));
 const to=range==='custom'?$('toDate').value:'';
 return ledgerView.select(list(),{history:pageKey==='history',from,to,plan:filter,model:modelFilter},isoDay);
}
function render(){
 const M=data.meta;
 closeTip();closeTools();
 workspacePicker.refresh();syncFilters();syncHeading();
 if(window.quotaDesktop&&!M.preview)syncBar();
 else if(calendarOpen&&$('modal').open)paintCalendar();
 modelCompareUI.refresh();
 status(!!lastRead.busy,lastRead.error);
 if(isProjects()){projectPage.render();return}
 const periods=filteredPeriods(),r=periods[0];
 if(!r){
   curveData=null;
   const noHistory=pageKey==='history'&&!list().some(r=>r.closed);
   const msg=!list().length?'尚未发现周额度记录。完成一次 Codex 对话后刷新，或查看已登记的项目用量。':noHistory?'还没有已结束的周期。下一次重置后，可在这里查看本轮记录。':'当前筛选范围内没有重置记录。';
   motion.patch($('body'),'<div class="panel empty">'+msg+'</div>');return;
 }
 const expired=!active(r),isOld=now()-r.last>3600000;
 const notice=[
   active(r)&&100-r.pc<=20?'本轮额度仅剩 '+neat(100-r.pc)+'%':'',
   r.isolated?(pageKey==='history'?'最近一轮有 ':'该周期有 ')+neat(r.isolated)+' 点缺本机调用，已排除':'',
   r===list()[0]&&expired?'周期结束，等待新读数':!expired&&isOld?'读数已超 1 小时':'',
   M.errors+M.skipped?'部分记录未读取':'',
   periods.some(x=>x.inferred)?'含推断合并':''
 ].filter(Boolean);
 const scoped=[modelFilter?'含 '+esc(modelFilter)+' · 整轮合计':'',
   r!==list()[0]&&pageKey==='overview'?'选中周期 '+stamp(r.start).slice(0,16):''].filter(Boolean);
 const notes=(notice.length?'<div class="notice">'+icon('info')+notice.join(' · ')+'</div>':'')+
   (scoped.length?'<div class="scopeNote">'+scoped.join(' · ')+'</div>':'');
 const scope=JSON.stringify([pageKey,r.owner,r.id,r.start,idx,range,filter,modelFilter,$('fromDate').value,$('toDate').value,fx]);
 const same=$('body').dataset.scope===scope;
 $('body').dataset.scope=scope;
 motion.patch($('body'),notes+(pageKey==='history'?historySummary(periods):overviewPanel(r))+tableFrame(),
   {keep:'.tablePanel,#plot,#zoom',same});
 drawChart(periods);
 renderTable(periods);
}
let lastRead={busy:true};
async function load(force=false){
 if(loading||embedded)return;
 loading=true;clearTimeout(timer);let wait=15000;
 try{
   if(force)status(true,false);
   const s=await readState(force);
   lastRead={busy:s.busy,error:s.error};
   if($('error').textContent!==(s.error||''))$('error').textContent=s.error||'';
   // Leave an open filter form intact during the background poll. The next poll
   // retrieves the same revision because the acknowledged timestamp stays unchanged.
   if(s.data&&(s.data.meta.updated!==data?.meta.updated||data?.meta.preview&&!s.data.meta.preview)&&((!tool&&$('filterPanel').hidden&&!projectPage.isEditing())||force)){
     const changed=s.data.accounts[0]?.[0]?.id!==data?.accounts[0]?.[0]?.id;
     const x=$('scroll')?.scrollLeft,wrap=$('tableScroll'),left=wrap?.scrollLeft,top=wrap?.scrollTop;
     const restore=!data&&s.projectTab;
     workspacePicker.setSource(s.data,s.resumeOwner);
     render();
     if(restore)projectPage.switchTo(true);
     if(!changed){
       if($('scroll')&&x!=null)$('scroll').scrollLeft=x;
       if($('tableScroll')&&left!=null){$('tableScroll').scrollLeft=left;$('tableScroll').scrollTop=top}
     }
   }
   if(s.busy){
     wait=800;
     if($('progress')&&s.progress)$('progress').textContent='正在读取会话记录　'+s.progress.files+' / '+s.progress.count;
   }
   status(s.busy,s.error);
 }catch(error){
   console.error('Dashboard refresh failed',error);
   $('error').textContent=window.quotaDesktop?'无法读取用量，请刷新或重新打开桌面应用。':'本地服务未连接。请重新双击「启动额度看板.cmd」。';
   status(false,true);
 }finally{loading=false;timer=setTimeout(()=>load(),wait)}
}
function initDashboard(){
 addIcons(document);sideBar();bindFilterPanel();bindTable();bindCharts();
 $('pageHelp').onclick=()=>modal(pageInfo[pageKey][0]+'说明','<p>'+pageInfo[pageKey][2]+'</p><button class="link" id="moreHelp">查看统计口径 '+icon('arrow')+'</button>','guide');
 $('content').addEventListener('click',e=>{if(e.target.closest('#moreHelp'))help()});
 $('help').onclick=help;$('close').onclick=()=>$('modal').close();
 $('modal').onclick=e=>{if(e.target===$('modal'))$('modal').close()};
 $('modal').addEventListener('close',closeTip);
 $('account').onchange=e=>{idx=Number(e.target.value);resetFilters(false);render()};
 $('clearFilters').onclick=()=>resetFilters();
 for(const name of ['range','plan','modelFilter','fromDate','toDate']){
   $(name).onchange=()=>{
     filter=$('plan').value;modelFilter=$('modelFilter').value;range=$('range').value;
     resetTable();motion.morph($('filters'),render);
   };
 }
 for(const btn of document.querySelectorAll('.navlist [data-page]'))btn.onclick=()=>navigate(btn.dataset.page);
 $('reload').onclick=()=>load(true);
 $('export').onclick=()=>{hideFilterPanel();return isProjects()?projectPage.download():exportPeriods(tablePeriods())};
 window.addEventListener('scroll',closeTip,true);
 window.addEventListener('resize',closeTip);
 syncHeading();motion.ready();
 if(embedded){workspacePicker.setSource(embedded);lastRead={};render();status(false,false)}else load();
}
