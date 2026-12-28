'use strict';
const hour=3600000;
function pace(points,now){
 if(!points.length)return null;
 const last=points.at(-1);
 if(now-last.t>10*60000||now<last.t-60000)return null;
 let start=last;
 for(let i=points.length-2;i>=0;i--){
   const p=points[i];
   if(last.t-p.t>hour||start.t-p.t>15*60000||p.pc>start.pc)break;
   start=p;
 }
 const elapsed=last.t-start.t;
 if(elapsed<10*60000)return null;
 const rate=(last.pc-start.pc)*hour/elapsed;
 return {rate,minutes:Math.round(elapsed/60000),eta:last.pc===100?last.t:rate>0?last.t+(100-last.pc)*hour/rate:null};
}
function track(events,now){
 let lastLocal=0,previous=null,isolated=0;
 const idle=[],curve=[];
 for(const [t,,model,,,pc,u] of events){
   if(u&&model!=='codex-auto-review')lastLocal=t;
   const live=model==='@official';
   if(live){
     if(previous&&pc>previous.pc&&lastLocal<=previous.t){
       idle.push({start:previous.t,end:t,delta:pc-previous.pc});
       isolated+=pc-previous.pc;
     }
     previous={t,pc};
   }
   const tail=curve.at(-1);
   if(!tail||pc!==tail.pc||t-tail.t>=60000||live){
     if(!live&&tail&&tail.pc>pc&&t-tail.t<120000)continue;
     curve.push({t,pc,live});
   }
 }
 const last=events.at(-1);
 if(curve.at(-1).t!==last[0]&&curve.at(-1).pc===last[5])curve.push({t:last[0],pc:last[5],live:last[2]==='@official'});
 const lastOfficial=previous?.t||0;
 return {curve,isolated,idle,lastOfficial,lastLocal,pace:pace(curve,now)};
}
function compare(periods,now){
 for(let i=0;i<periods.length;i++){
   const current=periods[i],next=periods[i-1],prior=periods[i+1];
   const boundary=next?Math.min(next.start,current.end):current.end;
   current.closed=!!next||current.end<=now;
   current.left=current.closed?100-current.pc:null;
   current.nearEnd=current.closed&&Math.abs(boundary-current.last)<=5*60000;
   current.comparison=prior?.est?.n&&current.est?{previous:prior.start,
     pct:100*(current.est.n/prior.est.n-1),
     samePlan:prior.plan===current.plan,
     weak:Math.min(prior.span,current.span)<5||prior.missed>prior.span/4||current.missed>current.span/4}:null;
 }
 return periods;
}
function alertFor(r,history,now){
 if(!r||r.closed||r.end<=now||now-r.last>180000)return null;
 const due=[20,10,5].filter(n=>100-r.pc<=n);
 if(!due.length)return null;
 const threshold=due.at(-1),record=history[r.owner];
 if(record&&Math.abs(record.end-r.end)<=120000&&record.threshold<=threshold)return null;
 history[r.owner]={end:r.end,threshold};
 return {threshold,left:100-r.pc};
}
module.exports={pace,track,compare,alertFor};
