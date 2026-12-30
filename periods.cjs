'use strict';
// Standard API USD per 1M: uncached input, cache reads, output (2026-12-28).
const prices={
 'gpt-6.3-astra':[8,.4,40],'gpt-6.2-astra':[8,.4,40],
 'gpt-6.2-sol':[2,.1,10],'gpt-6.1-sol':[2,.1,10],
 'gpt-6.1-terra':[1,.05,5],'gpt-6-luna':[.1,.01,.5],'gpt-5.6-luna':[.2,.02,1.2],
 'gpt-5.6-terra':[2,.2,12]
};
const {track,compare}=require('./analytics.cjs');
const week=604800000;
function make(){return {n:0,c:0,i:0,o:0,usd:0,write:0,requests:0,unknown:0,long:0}}
function add(a,b){for(const k in a)a[k]+=b[k]}
function cost(model,tokens){
 const [,i,c,o]=tokens,p=Object.hasOwn(prices,model)?prices[model]:null,long=i>272000;
 const u=p?(i-c)*p[0]*(long?2:1)/1e6:0;
 return {n:i+o,i:i-c,c,o,requests:1,long:+long,unknown:p?0:i+o,write:u*.25,
   usd:p?u+(c*p[1]*(long?2:1)+o*p[2]*(long?1.5:1))/1e6:0};
}
function period(events,now=Date.now(),rolling=0){
 const first=events[0],last=events.at(-1);
 // A minute-by-minute sliding forecast must not outweigh the later fixed boundary.
 const fixed=rolling?events.slice(rolling):events;
 const end=fixed.length?fixed.map(x=>x[4]).sort((a,b)=>a-b)[Math.floor(fixed.length/2)]*1000:last[4]*1000;
 const official=events.findLast(x=>x[2]==='@official');
 const prefer=official&&now-official[0]<120000&&last[0]<=official[0]+120000;
 const reading=prefer?official:last;
 const plan=(prefer&&official[3])||events.findLast(x=>x[3])?.[3]||'unknown';
 const info=track(events,now);
 let idleIndex=0;
 const tally=make(),sample=make(),models=new Map(),timeline=[],days=new Map();
 const isolatedModels=new Map();
 let intervalModels=new Set(),mixed=0;
 function accumulate(model,row){
   add(part,row);
   intervalModels.add(model);
 }
 function recordInterval(){
   span++;add(sample,part);
   const single=intervalModels.size===1;
   if(!single)mixed++;
   for(const name of intervalModels){
     if(!isolatedModels.has(name))isolatedModels.set(name,{span:0,mixed:0,sample:make()});
     const group=isolatedModels.get(name);
     if(single){group.span++;add(group.sample,part)}else group.mixed++;
   }
 }
 let review=0,mark=null,part=make(),gaps=0,missed=0,span=0,reversals=0;
 for(const [t,,m,,,pc,u] of events){
   if(u){
     if(m==='codex-auto-review')review+=u[1]+u[3];
     else {
       const row=cost(m,u);
       if(!models.has(m))models.set(m,make());
       const day=new Date(t+28800000).toISOString().slice(0,10);
       if(!days.has(day))days.set(day,make());
       add(tally,row);add(models.get(m),row);add(days.get(day),row);
     }
   }
   // Count only complete, adjacent percentage intervals. Drop both open ends.
   if(pc!==null&&(!mark||mark.pc!==pc)){
     const delta=mark?pc-mark.pc:0;
     while(idleIndex<info.idle.length&&info.idle[idleIndex].end<t)idleIndex++;
     const interval=info.idle[idleIndex];
     const outside=interval&&interval.start<t&&interval.end>=t;
     const ok=!outside&&mark&&timeline.length>1&&delta===1&&t-mark.t<=3*3600000&&part.n>0;
     if(ok)recordInterval();
     else if(mark&&delta>0&&(timeline.length>1||delta>1)){gaps++;missed+=delta}
     if(delta<0){reversals++;if(u&&m!=='codex-auto-review')accumulate(m,cost(m,u));continue}
     timeline.push({t,pc,valid:!!ok,delta:timeline.length===1&&delta===1?0:delta,n:part.n,official:m==='@official',idle:!!outside});
     mark={t,pc};part=make();intervalModels.clear();
   }
   if(u&&m!=='codex-auto-review')accumulate(m,cost(m,u));
 }
 const est=span>0?{level:span<5?'低':span<20?'中等':'较高',n:sample.n*100/span,usd:sample.unknown?null:sample.usd*100/span,write:sample.write*100/span}:null;
 const exactEnd=prefer&&(!rolling||fixed.includes(official))?official[4]*1000:end;
 const rollingZero=rolling?{count:rolling,last:events[rolling-1][0],pending:fixed.length===0}:null;
 const start=rolling?first[0]:exactEnd-week;
 return {id:String(fixed.length?end:start+week),plan,start,end:exactEnd,rollingZero,first:first[0],last:last[0],from:first[5],pc:reading[5],source:reading[2]==='@official'?'official':'local',...info,
   tally,review,span,gaps,missed,reversals,est,sample,timeline,isolatedModels:[...isolatedModels],mixed,models:[...models],days:[...days]};
}
const teamPlan=p=>['team','business','enterprise'].includes(p);
const kindOf=p=>!p||p==='unknown'?'unknown':teamPlan(p)?'team':'personal';
const ownerOf=(key,kind)=>require('node:crypto').createHash('sha256').update(key+kind).digest('hex').slice(0,10);
function order(a,b,meta){
 const current=p=>Number(p[0].source==='official'&&p[0].lastOfficial===meta.feed?.at);
 return current(b)-current(a)||b[0].last-a[0].last||a[0].owner.localeCompare(b[0].owner);
}
// A session creator can outlive a workspace switch. Reconcile only ambiguous
// team fragments. A matching reset time alone is never proof of membership.
function reconcile(rows){
 const candidates=new Map(),confirmed=new Map();
 for(const e of rows){
   if(!e[4]||e[5]==null||!teamPlan(e[3]))continue;
   const id=e[1],key=e[3]+'|'+e[4];
   if(e[2]==='@official'||e[7]?.explicit){
     if(!confirmed.has(e[3]))confirmed.set(e[3],[]);
     confirmed.get(e[3]).push([e[4],id]);
   }
   if(e[2]==='@official')continue;
   if(!candidates.has(key))candidates.set(key,new Map());
   const groups=candidates.get(key);
   if(!groups.has(id))groups.set(id,[]);
   groups.get(id).push(e);
 }
 const mapping=new Map();
 for(const byAccount of candidates.values()){
   if(byAccount.size<2)continue;
   const local=[...byAccount.entries()];
   const [,,,plan,end]=local[0][1][0];
   const fixed=new Set((confirmed.get(plan)||[]).filter(([time])=>Math.abs(time-end)<=120).map(([,id])=>id));
   if(fixed.size>1)continue;
   for(const [id,fragment] of local){
     const user=fragment[0][7]?.user;
     if(!user||id==='unknown'||fixed.has(id)||!fragment.every(e=>e[7]?.user===user&&e[7].switched&&!e[7].explicit))continue;
     const anchors=local.filter(([key,a])=>key!==id&&key!=='unknown'&&(!fixed.size||fixed.has(key))&&
       a.every(e=>e[7]?.user===user)&&a.some(e=>e[7].explicit||!e[7].switched));
     if(anchors.length!==1)continue;
     const [dest,anchor]=anchors[0],matches=new Set();
     const times=new Map();
     for(const x of anchor){
       if(!times.has(x[5]))times.set(x[5],[]);
       times.get(x[5]).push(x[0]);
     }
     for(const e of fragment){
       if(e[5]>0&&e[5]<100&&times.get(e[5])?.some(t=>Math.abs(t-e[0])<=60000))matches.add(e[5]);
       if(matches.size>=3)break;
     }
     if(matches.size>=3)for(const e of fragment)mapping.set(e,dest);
   }
 }
 return mapping;
}
function groupRows(rows,meta,mapping,projectUsage){
 const seen=new Set(),known=new Map(),pending=new Map();let duplicates=0,unplaced=0,retractedForecasts=0;
 const lastFixed=new Map();
 // While a fresh allowance is unused, successive official 0% polls can each
 // advertise exactly seven days from the poll. Keep all raw points for the
 // curve but wait for the first fixed boundary before grouping the run.
 const continuous=(a,b)=>a[3]===b[3]&&b[0]-a[0]<=15*60000;
 function append(e,end=e[4],rolling=false){
   const ac=e[1],kind=kindOf(e[3]);
   if(!known.has(ac))known.set(ac,[]);
   const buckets=known.get(ac);
   let b=buckets.findLast(x=>Math.abs(x.end-end)<=120&&
     (x.kind===kind||kind==='unknown'||x.kind==='unknown'));
   if(!b){b={kind,end,rows:[],rolling:0};buckets.push(b)}
   if(b.kind==='unknown')b.kind=kind;
   if(rolling&&b.rolling===b.rows.length)b.rolling++;
   b.rows.push(e);
 }
 function flush(ac,next){
   const run=pending.get(ac);
   if(!run)return;
   pending.delete(ac);
   const last=run.at(-1),first=run[0],prior=lastFixed.get(ac);
   // A just-polled "seven days from now" 0% can alternate with a still-active
   // fixed window. Only retract the tentative, token-free reads when the same
   // positive window resumes on both sides of this short sequence. Never
   // rewrite the ledger, count these reads as usage, or absorb a real reset.
   if(next&&prior&&prior[5]>0&&next[5]>=prior[5]&&continuous(prior,first)&&continuous(last,next)&&
      next[0]-prior[0]<=15*60000&&Math.abs(next[4]-prior[4])<=120&&
      next[4]*1000>next[0]&&next[4]<first[4]-120){
     retractedForecasts+=run.length;
     return;
   }
   if(last[4]-run[0][4]<30){for(const row of run)append(row);return}
   const joins=next&&continuous(last,next)&&next[4]>=last[4]-120&&next[4]*1000<=next[0]+week+120000;
   for(const row of run)append(row,joins?next[4]:last[4],true);
 }
 for(const event of rows){
   // Most rows are read-only. Copy only remapped or duplicate entries.
   let e=event;
   if(mapping.has(event)){e=event.slice();e[1]=mapping.get(event);e[7]=true}
   const [,ac,,,,,u]=e;
   if(u){
     const k=ac+'|'+u.join('|');
     if(seen.has(k)){if(e===event)e=event.slice();e[6]=null;duplicates++}else seen.add(k);
   }
   if(projectUsage&&e[6]&&e[2]!=='codex-auto-review'){
     const [key,inferred]=event[8]||[];
     // Long-context rates apply to the individual request, never the day's sum.
     projectUsage.record(e[0],key,inferred,e[2],cost(e[2],e[6]),event[7]);
   }
   if(!e[4]||e[5]===null){if(e[6]){unplaced++;flush(ac)}continue}
   if(e[2]==='@official'&&e[5]===0&&!e[6]&&Math.abs(e[4]*1000-week-e[0])<=10000){
     const run=pending.get(ac);
     if(run&&(!continuous(run.at(-1),e)||e[0]>=run[0][4]*1000))flush(ac);
     if(!pending.has(ac))pending.set(ac,[]);
     pending.get(ac).push(e);
   }else{
     flush(ac,e);append(e);lastFixed.set(ac,e);
   }
 }
 for(const ac of pending.keys())flush(ac);
 seen.clear();
 const accounts=[];
 for(const [key,list] of known){
   const groups=Object.groupBy(list,b=>b.kind);
   for(const [kind,buckets] of Object.entries(groups)){
     const periods=buckets.map(b=>{
       const r=period(b.rows,meta.updated||Date.now(),b.rolling);
       r.owner=ownerOf(key,kind);
       r.category=kind;
       if(r.end>(meta.updated||Date.now())){
         // Keep only today's aggregated usage linked to this exact account and reset bucket.
         const today=Math.floor(((meta.updated||Date.now())+28800000)/86400000);
         const groups=new Map();
         for(const [t,,model,,,,u,,link] of b.rows){
           if(!link||!u||model==='codex-auto-review'||t<r.start||t>=r.end||
              Math.floor((t+28800000)/86400000)!==today)continue;
           const [key,inferred]=link,id=key+'|'+model+'|'+Number(!!inferred);
           if(!groups.has(id))groups.set(id,{key,model,inferred:!!inferred,n:0});
           groups.get(id).n+=u[1]+u[3];
         }
         r.projectToday={today,parts:[...groups.values()]};
       }
       r.inferred=b.rows.some(e=>e[7]===true);
       return r;
     });
     accounts.push(compare(periods.sort((a,b)=>b.start-a.start),meta.updated||Date.now()));
   }
 }
 accounts.sort((a,b)=>order(a,b,meta));
 return {accounts,duplicates,unplaced,retractedForecasts};
}
function summarize({rows,meta,projectIndex}){
 const sorted=[...rows].sort((a,b)=>a[0]-b[0]);
 const moves=reconcile(sorted);
 const projectUsage=projectIndex?require('./projects.cjs').accumulator(projectIndex,meta.updated):null;
 const {accounts,duplicates,unplaced,retractedForecasts}=groupRows(sorted,meta,moves,projectUsage);
 const projects=projectUsage?projectUsage.finish():null;
 // Send only alternate aggregate rows. Raw identifiers never enter the UI.
 const originalTeams=moves.size?groupRows(sorted,meta,new Map()).accounts.filter(a=>a[0].category==='team'):[];
 return {meta:{...meta,duplicates,unplaced,retractedForecasts},accounts,originalTeams,projects};
}
module.exports={summarize,period,cost};
