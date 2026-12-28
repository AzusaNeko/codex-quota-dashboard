'use strict';
const $=id=>document.getElementById(id),bridge=window.quotaFloat,strip=$('strip');
const display=n=>n>=1e8?(n/1e8).toFixed(2)+' 亿':n>=1e4?(n/1e4).toFixed(1)+' 万':String(n);
let dragging=false, origin, moved=false;
strip.addEventListener('pointerdown',e=>{
 if(e.button!==0||e.target.closest('button'))return;
 strip.setPointerCapture(e.pointerId);origin=[e.screenX,e.screenY];dragging=true;moved=false;
 bridge.action('down');
});
strip.addEventListener('pointermove',e=>{
 if(!dragging)return;
 if(!moved&&Math.hypot(e.screenX-origin[0],e.screenY-origin[1])<4)return;
 moved=true;strip.classList.add('grab');bridge.action('drag');
});
strip.addEventListener('lostpointercapture',()=>{
 if(dragging)bridge.action('up');dragging=false;strip.classList.remove('grab');
});
strip.ondblclick=e=>{if(!e.target.closest('button')&&!moved)bridge.action('show')};
strip.oncontextmenu=e=>{e.preventDefault();bridge.action('menu')};
$('minimize').onclick=()=>bridge.action('minimize');
$('open').onclick=()=>bridge.action('show');$('date').onclick=()=>bridge.action('calendar');
$('signal').onclick=()=>bridge.action('signals');
bridge.update(({r,plan,fx,error,signal})=>{
 $('signal').hidden=!signal;strip.classList.toggle('withFeed',!!signal);
 if(signal){
   const a=signal.active?.target>Date.now()?signal.active:null;
   $('signal').classList.toggle('planned',!!a);
   $('signalLabel').textContent=a?'Tibo · '+a.when:'Tibo · 临时预告';
   $('signalText').textContent=a?new Date(a.target+28800000).toISOString().slice(5,16).replace('-','/').replace('T',' '):
     signal.status==='loading'?'正在同步':signal.status!=='ok'?'暂不可用':'暂无明确时间';
 }
 if(!r){$('left').textContent=error?'读取失败':'暂无记录';return}
 const expired=r.end<=Date.now(),stale=Date.now()-r.last>3600000;
 const fmt=t=>new Date(t+28800000).toISOString().slice(5,16).replace('-','/').replace('T',' ');
 $('name').textContent=plan+(r.source==='official'&&!stale?' · 官方':' · 本机');
 $('left').textContent=(expired||stale?'上次 ':'剩余 ')+(100-r.pc)+'%';
 $('plan').classList.toggle('warn',expired||stale||r.pc>=90||!!error);
 $('tokens').textContent=display(r.tally.n);
 const gap=r.missed>r.span*.25;
 $('level').textContent=r.est?'满周 · '+(gap?'缺口多':'可信度'+r.est.level):'满周估算';
 $('projection').textContent=r.est?display(r.est.n):'待积累';
 $('estimate').classList.toggle('warn',!!r.est&&(gap||r.span<5));
 $('estimate').title=r.est?'满周估算 · 可信度'+r.est.level+' · 有效 '+r.span+' 点 · 跳过 '+r.missed+' 点':'等待完整的 1% 样本';
 if(fx==null){try{fx=Number(localStorage.getItem('quota_fx'))}catch{}if(!(fx>=.01&&fx<=1000))fx=6.7017}
 $('rmb').textContent=r.tally.unknown===r.tally.n?'—':'¥'+Math.round(r.tally.usd*fx).toLocaleString('zh-CN');
 $('next').textContent=expired?'原定重置':'预计重置';
 $('reset').textContent=fmt(r.end);
 strip.title=(r.pace?'消耗 '+r.pace.rate.toFixed(1)+' 点/时 · ':'')+'最后记录 '+fmt(r.last)+' · 拖动调整位置 · 双击打开看板 · 右键设置';
});
bridge.warning(({left})=>{
 strip.animate([{backgroundColor:'#92420e'},{backgroundColor:'#604023'},{backgroundColor:'#92420e'}],{duration:2200,iterations:4});
 $('left').textContent='剩余 '+left+'%';
});
bridge.action('ready');