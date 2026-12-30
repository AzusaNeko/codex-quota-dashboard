'use strict';
const $=id=>document.getElementById(id),bridge=window.quotaFloat,strip=$('strip');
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
const system=matchMedia('(prefers-color-scheme: dark)');
let style={};
function applyStyle(){
 const root=document.documentElement,mode=style.mode;
 const alpha=mode==='clear'?0:mode==='solid'?100:style.opacity??75;
 const dark=alpha===0?style.text==='light':mode==='dark'||(mode!=='light'&&system.matches);
 root.classList.toggle('dark',dark);
 root.classList.toggle('thin',alpha<67);
 root.style.setProperty('--opacity',String(alpha/100));
}
system.addEventListener('change',applyStyle);applyStyle();
bridge.update(({r,signal,cells,appearance,estimateTip,warn,tip})=>{
 style=appearance||{};applyStyle();
 $('signal').hidden=!signal;strip.classList.toggle('withFeed',!!signal);
 $('signal').classList.toggle('planned',!!signal?.active);
 const blocks=strip.querySelectorAll('.cell');
 for(const [i,[label,value]] of cells.entries()){
   blocks[i].querySelector('small').textContent=label;
   blocks[i].querySelector('b').textContent=value;
 }
 $('plan').style.setProperty('--remaining',String(r?Math.min(1,Math.max(0,1-r.pc/100)):0));
 $('plan').classList.toggle('warn',warn);
 $('estimate').classList.toggle('warn',!!r?.est&&(r.missed>r.span*.25||r.span<5));
 $('estimate').title=estimateTip||'满周 Token 估算';
 strip.title=(tip||'Codex 额度看板')+' · 拖动调整位置 · 双击打开看板 · 右键设置';
});
bridge.warning(({left})=>{
 if(!matchMedia('(prefers-reduced-motion: reduce)').matches){
   $('plan').animate([{boxShadow:'inset 0 0 0 2px var(--warn)'},{boxShadow:'inset 0 0 0 2px transparent'}],{duration:1200,iterations:7});
 }
 $('left').textContent='剩余 '+left+'%';
});
bridge.action('ready');
