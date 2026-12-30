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
   return ranked([...groups.values()],total,byCost);
 }
 function ranked(rows,total,byCost){
   rows.sort((a,b)=>(byCost?b.usd-a.usd:0)||b.n-a.n||(a.name??a.model).localeCompare(b.name??b.model,'zh-CN'));
   for(const row of rows){
     row.share=total.n?row.n/total.n:0;
     row.costShare=total.usd&&row.n>row.unknown?row.usd/total.usd:null;
   }
   return {rows,total};
 }
 // The supplied view is filtered by model before any date or share calculations.
 function compareProjects(view,start,stop,byCost=false){
   const rows=[],total=empty();
   for(const project of view.list){
     const row={key:project.key,name:project.name,model:view.model,...empty(),i:0,c:0,o:0,requests:0};
     for(const part of project.price.parts){
       if(part.day<start||part.day>stop)continue;
       add(row,part);
       for(const key of ['i','c','o','requests'])row[key]+=part[key]||0;
     }
     if(row.n){rows.push(row);add(total,row)}
   }
   return ranked(rows,total,byCost);
 }
 function build(catalog,today,include=true,model=''){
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
     const days={},price=costs(),known={};
     let guessed=0;
     function count(part){
       const {day,n}=part;
       if(day>today||(model&&part.model!==model))return;
       if(part.inferred){guessed+=n;if(!include)return}
       record(price,part,today);record(combinedCosts,part,today);
       days[day]=(days[day]||0)+n;combined[day]=(combined[day]||0)+n;
     }
     for(const part of p.pricing||[]){
       known[part.day]=(known[part.day]||0)+part.n;
       count(part);
     }
     // Old snapshots without a model breakdown remain unpriced and unattributed to any known model.
     for(const [day,v] of Object.entries(p.days)){
       const missing=v-(known[day]||0);
       if(missing<=0)continue;
       const inferred=Math.min(missing,p.guessDays?.[day]||0);
       for(const [guess,n] of [[true,inferred],[false,missing-inferred]]){
         if(n)count({day,model:'unknown',n,unknown:n,usd:0,inferred:guess});
       }
     }
     guesses+=guessed;
     return row({...p,inferred:guessed},days,price);
   });
   return {model,list,all:row({key:'all',name:model||'全部项目',inferred:guesses},combined,combinedCosts)};
 }
 function weekUsage(period,now,include=true,model=''){
   const today=Math.floor((now+28800000)/step);
   const current=period&&!period.closed&&period.start<=now&&period.end>now;
   const samples=current&&period.projectToday?.today===today?period.projectToday.parts:null;
   const full=current&&period.est?.n>0&&Number.isFinite(period.est.n)?period.est.n:null;
   const byProject=new Map(),byModel=new Map();
   for(const part of samples||[]){
     if((!include&&part.inferred)||(model&&part.model!==model))continue;
     for(const key of [part.key,'all']){
       byProject.set(key,(byProject.get(key)||0)+part.n);
       const id=key+'|'+part.model;
       byModel.set(id,(byModel.get(id)||0)+part.n);
     }
   }
   function read(key,selectedModel=''){
     const n=selectedModel?byModel.get(key+'|'+selectedModel):byProject.get(key);
     return {n:samples?n||0:null,pc:!samples||!full?null:100*(n||0)/full};
   }
   return {full,read,available:!!samples,ready:!!samples&&!!full};
 }
 // Rank a copy for the picker. Never reorder the catalog, table exports or a saved project.
 function pickerOrder(projects,today,mode){
   if(mode==='default')return projects.slice();
   const start=shift(today,1-Number(mode==='last'?'1':mode));
   const scores=new Map(projects.map(p=>{
     let tokens=0;
     if(mode!=='last'){
       for(const [d,n] of Object.entries(p.days))if(d>=start&&d<=today)tokens+=n;
     }
     return [p,tokens];
   }));
   return projects.slice().sort((a,b)=>scores.get(b)-scores.get(a)||
     (b.last||'').localeCompare(a.last||'')||b.total-a.total);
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
 return {build,calendar,shift,pickerOrder,compareModels,compareProjects,weekUsage};
})();
if(typeof module!=='undefined'&&module.exports)module.exports=projectMath;
