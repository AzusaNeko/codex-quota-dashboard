// All dates shown by the dashboard are Beijing dates. Day arithmetic is UTC
// on yyyy-mm-dd strings, so host time zones do not affect a selected range.
const usageView=(()=>{
 const day=86400000,hour=3600000;
 const iso=t=>new Date(t).toISOString().slice(0,10);
 const stamp=t=>new Date(t+8*hour).toISOString().slice(0,19).replace('T',' ');
 const shift=(d,n)=>iso(Date.parse(d)+day*n);
 const monday=d=>shift(d,-((new Date(d).getUTCDay()+6)%7));
 const label=d=>d.slice(5).replace('-','/');
 const valid=d=>/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d))&&iso(Date.parse(d))===d;
 function range(scope,today,first,params={}){
   let start=today,stop=today;
   switch(scope){
     case 'today':case '24h':break;
     case 'week':start=monday(today);break;
     case 'month':start=today.slice(0,8)+'01';break;
     case 'all':start=first||today;break;
     case 'past':stop=shift(today,-1);start=first&&first<=stop?first:stop;break;
     case 'picked':start=stop=params.picked;break;
     case 'calendar':start=params.start;stop=params.stop;break;
     case 'custom':start=params.from;stop=params.to;break;
     case '7':case '30':case '90':start=shift(today,1-Number(scope));break;
     default:throw Error('Unknown usage range');
   }
   if(!valid(start)||!valid(stop)||start>stop||stop>today)return null;
   const days=1+(Date.parse(stop)-Date.parse(start))/day;
   if(days>36600)return null;
   const unit=days<=31?'day':days<=180?'week':'month';
   return {scope,start,stop,days,unit};
 }
 function buckets(range,updated,recent){
   const {scope,start,stop}=range;
   const timed=scope==='today'||scope==='24h';
   if(timed&&recent){
     const startMs=scope==='today'?Date.parse(start)-8*hour:updated-day;
     const length=scope==='today'?Math.floor((updated-startMs)/hour)+1:24;
     const bins=Array.from({length},(_,i)=>{
       const from=startMs+i*hour,to=Math.min(updated,from+hour);
       const a=stamp(from),b=stamp(to);
       return {key:i,from:a,to:b,label:a.slice(11,16),title:a.slice(5,16)+' – '+(a.slice(0,10)===b.slice(0,10)?b.slice(11,16):b.slice(5,16))};
     });
     return {unit:'hour',bins,from:stamp(startMs),to:stamp(updated)};
   }
   const unit=range.unit,bins=[];
   for(let d=start;d<=stop;){
     let next;
     if(unit==='week')next=shift(monday(d),7);
     else if(unit==='month')next=iso(Date.UTC(+d.slice(0,4),Number(d.slice(5,7)),1));
     else next=shift(d,1);
     const end=next>stop?stop:shift(next,-1);
     bins.push({key:d,from:d,to:end,label:unit==='month'?d.slice(2,7).replace('-','/'):label(d),title:d===end?d:d+' – '+end});
     d=next;
   }
   return {unit,bins,from:start,to:stop};
 }
 function stats(parts,incomplete=false){
   const a={n:0,requests:0,i:0,c:0,o:0,usd:0,unknown:0,active:0,partial:false};
   const projects=new Set();
   for(const p of parts){
     if(p.n>0)projects.add(p.key);
     for(const k of ['n','requests','i','c','o','usd','unknown'])a[k]+=p[k]||0;
     if(p.n>0&&(!p.requests||p.i+p.c+p.o!==p.n))a.partial=true;
   }
   a.active=projects.size;
   a.cache=!a.partial&&a.i+a.c>0?100*a.c/(a.i+a.c):null;
   if(a.partial)a.requests=a.i=a.c=a.o=null;
   if(!parts.length&&incomplete)a.n=a.requests=a.active=a.usd=a.i=a.c=a.o=null;
   if(a.unknown&&a.n===a.unknown)a.usd=null;
   return a;
 }
 function groups(parts,dimension,summary=stats(parts)){
   const grouped=new Map();
   for(const part of parts){
     const id=dimension==='project'?part.key:dimension==='model'?part.model:JSON.stringify([part.time,part.key,part.model]);
     if(!grouped.has(id))grouped.set(id,[]);
     grouped.get(id).push(part);
   }
   return [...grouped.values()].map(items=>{
     const {key,model,name,time,until}=items[0],usage=stats(items);
     return {...usage,key,model,name,time,until,parts:items,
       share:summary.n?usage.n/summary.n:null,
       costShare:summary.usd&&usage.usd!=null?usage.usd/summary.usd:null};
   }).filter(r=>r.n>0).sort((a,b)=>b.n-a.n||b.time.localeCompare(a.time)||a.name.localeCompare(b.name,'zh-CN'));
 }
 function analyze(view,catalog,period,{updated,project='all',include=true,incomplete=false}){
   const recent=catalog.recent?.updated===updated?catalog.recent:null;
   if(!period||period.scope==='24h'&&!recent)return null;
   const timeline=buckets(period,updated,!!recent);
   const timed=timeline.unit==='hour';
   const selected=project==='all'?view.list:view.list.filter(p=>p.key===project);
   const names=new Map(selected.map(p=>[p.key,p.name]));
   const parts=[],bins=timeline.bins;
   for(const bin of bins)bin.parts=[];
   function append(entry,bin,key){
     if(!bin)return;
     const part={...entry,key,name:names.get(key),time:timed?bin.from:entry.day,until:timed?bin.to:entry.day};
     parts.push(part);bin.parts.push(part);
   }
   if(timed){
     for(const part of recent.slots){
       if(part.scope!==period.scope||!names.has(part.key)||!include&&part.inferred||view.model&&part.model!==view.model)continue;
       append(part,bins[part.slot],part.key);
     }
   }else{
     const byDay=new Map();
     for(const bin of bins)for(let d=bin.from;d<=bin.to;d=shift(d,1))byDay.set(d,bin);
     for(const p of selected)for(const part of p.price.parts){
       if(part.day>=period.start&&part.day<=period.stop)append(part,byDay.get(part.day),p.key);
     }
   }
   const total=stats(parts,incomplete);
   for(const bin of bins)bin.values=stats(bin.parts,incomplete);
   const rows={};
   const getRows=dimension=>rows[dimension]??=groups(parts,dimension,total);
   return {...timeline,total,parts,getRows};
 }
 return {range,analyze,stats,groups,stamp};
})();
if(typeof module!=='undefined'&&module.exports)module.exports=usageView;
