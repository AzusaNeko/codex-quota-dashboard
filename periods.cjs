'use strict';
// Standard API USD per 1M: uncached input, cache reads, output (2026-12-28).
const prices={
 'gpt-6.3-astra':[8,.4,40],'gpt-6.2-astra':[8,.4,40],
 'gpt-6.2-sol':[2,.1,10],'gpt-6.1-sol':[2,.1,10],
 'gpt-6.1-terra':[1,.05,5],'gpt-6-luna':[.1,.01,.5],'gpt-5.6-luna':[.2,.02,1.2]
};
const {track,compare}=require('./analytics.cjs');
const week=604800000;
function make(){return {n:0,c:0,i:0,o:0,usd:0,write:0,requests:0,unknown:0,long:0}}
function add(a,b){for(const k in a)a[k]+=b[k]}
function cost(model,tokens){
 const [,i,c,o]=tokens,p=prices[model],long=i>272000;
 const u=p?(i-c)*p[0]*(long?2:1)/1e6:0;
 return {n:i+o,i:i-c,c,o,requests:1,long:+long,unknown:p?0:i+o,write:u*.25,
   usd:p?u+(c*p[1]*(long?2:1)+o*p[2]*(long?1.5:1))/1e6:0};
}
function period(events,now=Date.now()){
 const first=events[0],last=events.at(-1),end=events.map(x=>x[4]).sort((a,b)=>a-b)[Math.floor(events.length/2)]*1000;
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
 const exactEnd=prefer?official[4]*1000:end;
 return {id:String(end),plan,start:exactEnd-week,end:exactEnd,first:first[0],last:last[0],from:first[5],pc:reading[5],source:reading[2]==='@official'?'official':'local',...info,
   tally,review,span,gaps,missed,reversals,est,sample,timeline,isolatedModels:[...isolatedModels],mixed,models:[...models],days:[...days]};
}
function summarize({rows,meta}){
 rows.sort((a,b)=>a[0]-b[0]);
 const seen=new Set(),known=new Map();let duplicates=0,unplaced=0;
 for(const e of rows){
   const [t,ac,,,,,u]=e;
   if(u){
     const k=ac+'|'+u.join('|');
     if(seen.has(k)){e[6]=null;duplicates++}else seen.add(k);
   }
   if(!e[4]||e[5]===null){if(e[6])unplaced++;continue}
   if(!known.has(ac))known.set(ac,[]);
   const buckets=known.get(ac);
   let b=buckets.findLast(x=>Math.abs(x[0][4]-e[4])<=120);
   if(!b){b=[];buckets.push(b)}
   b.push(e);
 }
 const accounts=[];
 for(const [key,list] of known){
   const groups=Object.groupBy(list.map(b=>period(b,meta.updated||Date.now())),p=>['team','business','enterprise'].includes(p.plan)?'team':'personal');
   for(const [kind,periods] of Object.entries(groups)){
     for(const r of periods)r.owner=require('node:crypto').createHash('sha256').update(key+kind).digest('hex').slice(0,10);
     accounts.push(compare(periods.sort((a,b)=>b.start-a.start),meta.updated||Date.now()));
   }
 }
 accounts.sort((a,b)=>(Number(b[0].source==='official'&&b[0].lastOfficial===meta.feed?.at)-Number(a[0].source==='official'&&a[0].lastOfficial===meta.feed?.at))||b[0].last-a[0].last);
 // Only local labels and aggregates are exposed. Group labels are anonymous.
 return {meta:{...meta,duplicates,unplaced},accounts};
}
module.exports={summarize,period,cost};
