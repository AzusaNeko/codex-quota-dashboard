// UI projections only. Keep the engine's period objects and full-window totals intact.
const ledgerView=(()=>{
 function select(periods,{history,from,to,plan,model},dateOf){
   return periods.filter(r=>{
     if(history&&!r.closed)return false;
     if(plan!=='all'&&r.plan!==plan)return false;
     if(model&&!r.models.some(([name])=>name===model))return false;
     const day=dateOf(r.start);
     return (!from||day>=from)&&(!to||day<=to);
   });
 }
 function byModel(periods,selected=''){
   const groups=new Map();
   // Shares refer to all recorded tokens in the selected cycles, even when one model is shown.
   const total=periods.reduce((sum,r)=>sum+r.tally.n,0);
   for(const r of periods)for(const [model,usage] of r.models){
     if(selected&&model!==selected)continue;
     if(!groups.has(model))groups.set(model,{model,n:0,i:0,c:0,o:0,usd:0,unknown:0,requests:0,periods:[]});
     const row=groups.get(model);
     row.periods.push(r);
     for(const k of ['n','i','c','o','usd','unknown','requests'])row[k]+=usage[k];
   }
   return [...groups.values()].map(row=>({...row,share:total?row.n/total:null}));
 }
 function order(rows,value,direction){
   if(!value)return rows;
   return rows.slice().sort((a,b)=>{
     const av=value(a),bv=value(b);
     if(av==null||bv==null)return (av==null)-(bv==null);
     const delta=typeof av==='string'?av.localeCompare(bv,'zh-CN'):av-bv;
     return (direction==='desc'?-1:1)*delta;
   });
 }
 function csv(rows){
   const quote=x=>{
     const v=String(x??'');
     const protect=/^\s*[=+@-]/.test(v)&&!/^-[0-9]+(?:\.[0-9]+)?$/.test(v);
     return '"'+(protect?"'":'')+v.replaceAll('"','""')+'"';
   };
   return '\ufeff'+rows.map(row=>row.map(quote).join(',')).join('\r\n');
 }
 return {select,byModel,order,csv};
})();
if(typeof module!=='undefined'&&module.exports)module.exports=ledgerView;
