'use strict';
const fs=require('node:fs');
const {view,getFeed,publicNotices}=require('./signals.cjs');
function monitor({file,fetcher,enabled,alerts,publish,notify,offline=false}){
 let prefs={enabled,alerts},cache={seen:{},initialized:false},status='disabled',inflight,lastAttempt=0;
 let nextAttempt=0,delay=0;
 try{
   const disk=JSON.parse(fs.readFileSync(file,'utf8'));
   if(disk.version===1&&Array.isArray(disk.feed?.events)&&disk.feed.events.length<=80&&Number.isFinite(disk.feed.snapshot)&&disk.seen&&typeof disk.seen==='object'&&
     disk.feed.events.every(e=>typeof e.quote==='string'&&/^x:\d{8,23}$/.test(e.id)&&Number.isFinite(e.t)&&
      (!e.target||Number.isFinite(e.target))&&(!e.when||['最晚','预计','约'].includes(e.when))&&(!e.scope||['Plus','Pro'].includes(e.scope))))cache=disk;
 }catch{}
 function persist(){
   try{fs.writeFileSync(file+'.tmp',JSON.stringify({...cache,version:1}),{mode:0o600});fs.renameSync(file+'.tmp',file)}catch{}
 }
 function state(now=Date.now()){
   return prefs.enabled?view(cache.feed,now,status):view(null,now,'disabled');
 }
 function display(){
   const now=Date.now(),s=state(now);
   if(s.status==='ok'){
     const n=Object.keys(cache.seen).length;
     const notices=publicNotices(s,cache.seen,now,!cache.initialized);
     if(prefs.alerts)for(const notice of notices)notify(notice);
     if(!cache.initialized||Object.keys(cache.seen).length!==n){cache.initialized=true;persist()}
   }
   publish(s);
 }
 async function sync(force=false){
   if(!prefs.enabled||offline||inflight)return;
   const now=Date.now();
   if(now<nextAttempt&&(!force||now-lastAttempt<60000))return;
   lastAttempt=now;
   const request=inflight=new AbortController();
   const timeout=setTimeout(()=>request.abort(),15000);
   try{
     const feed=await getFeed(fetcher,request.signal);
     if(inflight!==request||!prefs.enabled)return;
     if(feed.snapshot<(cache.feed?.snapshot||0))throw Error('older');
     cache.feed=feed;
     status='ok';delay=0;nextAttempt=Date.now()+300000;
     display();persist();
   }catch{
     if(inflight!==request||!prefs.enabled)return;
     delay=Math.min(Math.max(300000,delay*2),3600000);
     status='offline';nextAttempt=Date.now()+delay;display();
   }finally{clearTimeout(timeout);if(inflight===request)inflight=null}
 }
 function set(on,push){
   prefs={enabled:on,alerts:push};
   if(!on){
     inflight?.abort();inflight=null;status='disabled';cache.initialized=false;nextAttempt=0;
   }else if(status==='disabled'){
     status=offline?'offline':'loading';if(!offline)sync();
   }
   display();
 }
 const timer=setInterval(()=>{if(!prefs.enabled)return;display();sync()},30000);
 timer.unref();set(enabled,alerts);
 return {state,set,sync,close(){clearInterval(timer);inflight?.abort();inflight=null}};
}
module.exports={monitor};