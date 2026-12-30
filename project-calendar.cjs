// Project-only calendar projection. The ledger's time groups, model analysis
// and cost calculations stay independent from the chosen visualization.
const projectCalendarMath=(()=>{
 const U=typeof module==='object'&&module.exports?require('./usage-view.cjs'):usageView;
 const {shift}=typeof module==='object'&&module.exports?require('./project-math.cjs'):projectMath;
 const fields=['n','requests','i','c','o','usd','unknown'];
 const fmt=new Intl.NumberFormat('zh-CN',{maximumFractionDigits:0});
 const percentage=(v,detail=false)=>Number.isFinite(v)?v.toFixed(detail?4:2)+'%':'—';
 function compact(v){
   if(v==null)return '—';
   if(v<1000)return fmt.format(v);
   if(v>=1e8)return Number((v/1e8).toFixed(2))+'亿';
   const k=Number((v/1000).toPrecision(3));
   if(k<1000)return k+'K';
   const m=Number((v/1e6).toFixed(2));
   return m>=100?'1亿':m+'M';
 }
 function exact(metric,value){
   if(value==null||!Number.isFinite(value))return '—';
   if(metric==='cache')return percentage(value,true);
   return fmt.format(value);
 }
 function range(scope,today,first,params={}){
   if(scope==='half'||scope==='year'||/^\d{4}$/.test(scope)){
     const annual=/^\d{4}$/.test(scope);
     const start=annual?scope+'-01-01':shift(today,scope==='half'?-181:-364);
     const stop=annual&&scope<today.slice(0,4)?scope+'-12-31':today;
     return U.range('calendar',today,first,{start,stop});
   }
   return U.range(scope,today,first,params);
 }
 function totals(parts){
   const m=U.stats(parts,true);
   m.cacheWrite=parts.length&&parts.every(p=>Number.isSafeInteger(p.cacheWrite)&&p.cacheWrite>=0)
     ?parts.reduce((n,p)=>n+p.cacheWrite,0):null;
   if(parts.some(p=>p.cacheReadMissing))m.i=m.c=m.cache=null;
   return m;
 }
 function slice(parts,from,to){
   const total=totals(parts),rows={};
   return {parts,from,to,total,getRows:k=>rows[k]??=U.groups(parts,k,total).map(r=>({...r,...totals(r.parts)}))};
 }

 // Old snapshots retain both rolling-hour and midnight-based counters. For
 // their one straddling hour, subtract the complete hours since midnight from
 // the matching today's group, rather than assigning the entire hour to yesterday.
 function datedParts(view,todayView){
   const today=view.to.slice(0,10);
   if(view.unit!=='hour')return view.parts;
   const uid=p=>JSON.stringify([p.key,p.model,!!p.inferred]);
   const remaining=new Map();
   const put=(p,sign)=>{
     const k=uid(p);if(!remaining.has(k))remaining.set(k,{});
     const bag=remaining.get(k);
     for(const f of fields)bag[f]=(bag[f]||0)+sign*(p[f]||0);
   };
   const boundary=today+' 00:00:00';
   if(todayView){
     for(const part of todayView.parts)put(part,1);
     for(const part of view.parts)if(part.time>=boundary)put(part,-1);
   }
   return view.parts.flatMap(p=>{
     const a=p.time.slice(0,10),b=p.until.slice(0,10);
     if(p.day||a===b)return [{...p,day:p.day||a,time:p.day&&p.day>a?boundary:p.time,until:p.day&&p.day<b?boundary:p.until}];
     const right=remaining.get(uid(p));
     if(!right||right.n<=0)return [{...p,day:a}];
     if(right.n>=p.n)return [{...p,time:boundary,day:b}];
     const left={...p,until:boundary,day:a,cacheWrite:null};
     for(const f of fields)left[f]=(p[f]||0)-right[f];
     return [left,{...p,...right,time:boundary,day:b,cacheWrite:null}];
   });
 }
 function project(view,todayView){
   const parts=datedParts(view,todayView),byDay=new Map();
   for(const p of parts){
     const day=p.day||p.time.slice(0,10);
     if(!byDay.has(day))byDay.set(day,[]);
     byDay.get(day).push(p);
   }
   const days=new Map(Array.from(byDay,([d,items])=>[d,totals(items)]));
   const start=view.from.slice(0,10),stop=view.to.slice(0,10);
   const count=1+Math.round((Date.parse(stop)-Date.parse(start))/86400000);
   const offset=(new Date(start).getUTCDay()+6)%7;
   const monday=shift(start,-offset);
   const weeks=Math.ceil((offset+count)/7);
   const cells=Array.from({length:weeks*7},(_,index)=>{
     const date=shift(monday,index);
     return {date,valid:date>=start&&date<=stop,stats:days.get(date)};
   });
   const active=[...days].filter(([,v])=>v.n>0).map(([d])=>d);
   const metrics={};
   for(const id of ['n','requests','cache']){
     const keys=active.filter(date=>Number.isFinite(days.get(date)[id]))
       .sort((a,b)=>days.get(b)[id]-days.get(a)[id]||b.localeCompare(a));
     const distinct=[...new Set(keys.map(date=>days.get(date)[id]))].reverse();
     // Empirical quantiles of the actual values, including close rates above
     // 99%. Ties share a level. A measured 0% is distinct from missing input.
     const cuts=[.25,.5,.75].map(x=>distinct[Math.ceil(distinct.length*x)-1]);
     const level=v=>v==null?0:v===distinct.at(-1)?4:1+cuts.filter(n=>v>n).length;
     metrics[id]={keys,level};
   }
   function selected(date){
     const start=date+' 00:00:00',end=shift(date,1)+' 00:00:00';
     return slice(byDay.get(date)||[],view.unit==='hour'&&view.from>start?view.from:date,view.unit==='hour'?(view.to<end?view.to:end):date);
   }
   return {start,stop,days,cells,active,metrics,count,weeks,selected,view:slice(parts,view.from,view.to)};
 }
 return {totals,range,project,compact,exact,percentage};
})();
if(typeof module==='object'&&module.exports)module.exports=projectCalendarMath;
