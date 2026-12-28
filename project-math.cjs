// Project totals use Beijing calendar dates; export and UI use this same model.
const projectMath=(()=>{
 const step=86400000;
 const stampDay=ms=>new Date(ms).toISOString().slice(0,10);
 const shift=(d,by)=>stampDay(Date.parse(d+'T00:00:00Z')+by*step);
 function costs(){
   return {days:{},parts:[],total:empty(),today:empty(),past:empty()};
 }
 function empty(){return {n:0,usd:0,unknown:0}}
 function add(target,part){
   target.n+=part.n;target.usd+=part.usd;target.unknown+=part.unknown;
 }
 function record(result,part,today){
   const {day}=part;
   add(result.days[day]??=empty(),part);
   add(result.total,part);add(day===today?result.today:result.past,part);
   result.parts.push(part);
 }
 function compareModels(price,start,stop,byCost=false){
   const groups=new Map(),total=empty();
   for(const part of price.parts){
     if(part.day<start||part.day>stop)continue;
     const model=part.model||'unknown';
     if(!groups.has(model))groups.set(model,{model,...empty(),i:0,c:0,o:0,requests:0});
     const row=groups.get(model);
     add(row,part);add(total,part);
     for(const key of ['i','c','o','requests'])row[key]+=part[key]||0;
   }
   const rows=[...groups.values()].sort((a,b)=>(byCost?b.usd-a.usd:0)||b.n-a.n||a.model.localeCompare(b.model));
   for(const row of rows){
     row.share=total.n?row.n/total.n:0;
     row.costShare=total.usd&&row.n>row.unknown?row.usd/total.usd:null;
   }
   return {rows,total};
 }
 function build(catalog,today,include=true){
   const combinedCosts=costs();
   function row(p,days,price){
     const keys=Object.keys(days).filter(d=>days[d]>0&&d<=today).sort();
     const now=days[today]||0,total=keys.reduce((n,d)=>n+days[d],0);
     return {key:p.key,name:p.name,days,price,total,today:now,past:total-now,count:keys.length,
       peak:keys.reduce((best,d)=>!best||days[d]>days[best]?d:best,''),
       last:keys.at(-1)||'',guessed:p.inferred||0};
   }
   const combined={};
   let guesses=0;
   const list=catalog.items.map(p=>{
     const days={},price=costs();
     for(const part of p.pricing||[]){
       if(part.day>today||(!include&&part.inferred))continue;
       record(price,part,today);record(combinedCosts,part,today);
     }
     for(const [day,v] of Object.entries(p.days)){
       if(day>today)continue;
       const n=v-(include?0:p.guessDays[day]||0);
       if(n<=0)continue;
       // Older offline snapshots only stored counts. Never imply they cost zero.
       const missing=n-(price.days[day]?.n||0);
       if(missing>0){
         const part={day,model:'unknown',n:missing,unknown:missing,usd:0};
         record(price,part,today);record(combinedCosts,part,today);
       }
       days[day]=n;combined[day]=(combined[day]||0)+n;
     }
     guesses+=p.inferred;
     return row(p,days,price);
   });
   return {list,all:row({key:'all',name:'全部项目',inferred:guesses},combined,combinedCosts)};
 }
 function calendar(days,today,range){
   const annual=/^\d{4}$/.test(range);
   const start=annual?range+'-01-01':shift(today,range==='year'?-364:-181);
   const last=annual?range+'-12-31':today;
   const stop=last<today?last:today;
   const monday=shift(start,-((new Date(start+'T00:00:00Z').getUTCDay()+6)%7));
   const n=Math.ceil((Date.parse(last)-Date.parse(monday)+step)/step/7);
   const keys=Object.keys(days).filter(d=>d>=start&&d<=stop&&days[d]>0).sort((a,b)=>days[b]-days[a]||b.localeCompare(a));
   const counts=keys.map(k=>days[k]).reverse();
   const cuts=[.25,.5,.75].map(p=>counts[Math.ceil(counts.length*p)-1]||0);
   const level=x=>x<=0?0:x===counts.at(-1)?4:1+cuts.filter(q=>x>q).length;
   const cells=Array.from({length:n*7},(_,i)=>{
     const date=shift(monday,i),valid=date>=start&&date<=stop;
     const value=valid?(days[date]||0):0;
     return {date,value,valid,level:level(value)};
   });
   return {keys,cells,start,stop,n,cuts,level,total:keys.reduce((s,d)=>s+days[d],0)};
 }
 return {build,calendar,shift,compareModels};
})();
if(typeof module!=='undefined'&&module.exports)module.exports=projectMath;