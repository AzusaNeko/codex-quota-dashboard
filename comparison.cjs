// Used in both the renderer (bundled inline) and the Node test suite.
const modelMath=(()=>{
 // Credits per million uncached, cached and output tokens at Standard speed.
 const credits=new Map([
   ['gpt-6.3-astra',[200,10,1000]],['gpt-6.2-astra',[200,10,1000]],
   ['gpt-6.2-sol',[50,2.5,250]],['gpt-6.1-sol',[50,2.5,250]],
   ['gpt-6.1-terra',[25,1.25,125]],['gpt-6-luna',[2.5,.25,12.5]],
   ['gpt-5.6-luna',[5,.5,30]],['gpt-6-astra',[250,25,1250]],
   ['gpt-6-sol',[50,5,250]],['gpt-5.6-sol',[125,12.5,750]],['gpt-5.6-terra',[50,5,300]]
 ]);
 function modelNames(periods){
   return [...new Set(periods.flatMap(p=>p.models.map(([name])=>name)))].filter(name=>name!=='unknown'&&name!=='codex-auto-review'&&/^[a-z0-9._-]{1,60}$/i.test(name));
 }
 function entries(periods,name){
   return periods.filter(r=>r.models.some(([m])=>m===name)).map(r=>{
     const stats=r.isolatedModels?.find(([m])=>m===name)?.[1];
     const points=stats?.span||0, mixed=stats?.mixed||0;
     return {r,points,mixed,s:stats?.sample,key:r.id,gappy:r.missed>r.span/4,live:!!r.lastOfficial};
   });
 }
 function defaults(items){
   const good=items.filter(i=>i.points>0), latest=good[0];
   if(!latest)return [[],[]];
   const stable=good.slice(1).filter(i=>i.points>=5&&!i.gappy&&i.r.plan!==latest.r.plan);
   const baseline=stable.length?stable.filter(i=>i.r.plan===stable[0].r.plan).slice(0,2):good.slice(1,2);
   return [baseline.map(i=>i.key),[latest.key]];
 }
 function calculate(items,name){
   if(!items.length)return null;
   const unique=new Set(items.map(x=>x.key));
   if(unique.size!==items.length||items.some(i=>!i.points||i.r.owner!==items[0].r.owner||
      !i.r.isolatedModels?.some(([model,a])=>model===name&&a.sample===i.s)))return null;
   const points=items.reduce((v,x)=>v+x.points,0);
   const sum=field=>items.reduce((v,x)=>v+x.s[field],0);
   const perPoint=sum('n')/points,rate=credits.get(name);
   const credit=rate?(sum('i')*rate[0]+sum('c')*rate[1]+sum('o')*rate[2])/1e6*100/points:null;
   const usd=sum('unknown')?null:sum('usd')*100/points;
   return {points,n:sum('n'),perPoint,week:perPoint*100,month:perPoint*433,credit,usd,
     monthlyUsd:usd==null?null:usd*4.33,cache:sum('c')+sum('i')?sum('c')/(sum('c')+sum('i')):null,
     grade:points<5?'低':points<20?'中等':'较高',
     mixed:items.reduce((n,i)=>n+i.mixed,0),gap:items.some(i=>i.gappy),partial:items.some(i=>!i.live)};
 }
 function delta(a,b){return a==null||b==null||a<=0?null:100*(b/a-1)}
 return {entries,calculate,modelNames,defaults,delta};
})();
if(typeof module!=='undefined'&&module.exports)module.exports=modelMath;
