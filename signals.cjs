'use strict';
// Tibo.watch is public commentary. Nothing from here is a quota or token event.
const endpoint='https://tibo.watch/api/signals';
const minute=60000,hour=60*minute;
const stages={planned:'预告',completed:'公开完成消息',hint:'可能重置',credit:'重置卡',note:'观察记录',cancelled:'已撤回',delayed:'已延期',expired:'预告已过期'};
const stamp=t=>new Date(t+8*hour).toISOString().slice(0,16).replace('T',' ');
const pt=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Los_Angeles',hourCycle:'h23',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'});
function localParts(time){
 const p=Object.fromEntries(pt.formatToParts(time).map(x=>[x.type,x.value]));
 return Date.UTC(+p.year,+p.month-1,+p.day,+p.hour,+p.minute);
}
function interpret(text,t){
 const quote=text.toLowerCase().replace(/https?:\/\/\S+/g,' ').replace(/\s+/g,' ');
 const rel=quote.match(/\b(?:in|within|after)\s+(?:the next\s+)?(\d{1,2})\s*(hours?|hrs?|minutes?|mins?)\b|\b(\d{1,2})\s*(hours?|hrs?|minutes?|mins?)\s+(?:from|after|of)\s+(?:this|my)\s+(?:post|tweet)\b/);
 if(rel&&/\b(?:resets?|resetting|land(?:s|ing)?)\b/.test(quote)&&!/\b(?:not|maybe|perhaps|might|if)\b/.test(quote)){
   const offset=Number(rel[1]||rel[3])*((rel[2]||rel[4]).startsWith('m')?minute:hour);
   if(offset>0&&offset<=48*hour)return {target:t+offset,when:rel[0].startsWith('within')?'最晚':'预计'};
 }
 const absolute=quote.match(/\b(\d{4}-\d{2}-\d{2})[t ](\d{2}:\d{2})(?::\d{2})?(?:z| utc)\b/);
 if(absolute){const n=Date.parse(absolute[1]+'T'+absolute[2]+':00Z');if(n>t&&n-t<168*hour)return {target:n,when:'预计'}}
 // Ignore dates that cannot be bound to the post's local day unambiguously.
 if(/\b(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday|jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\b/.test(quote))return {};
 const found=[...quote.matchAll(/\b(0?[1-9]|1[0-2])(?::([0-5]\d))?\s*(am|pm)\s*(pst|pdt|pt|pacific(?: time)?|utc|gmt)\b/g)];
 if(found.length!==1||/\b(?:maybe|perhaps|might|not|if)\b/.test(quote))return {};
 const [,hh,mm,ap,zone]=found[0],h=Number(hh)%12+(ap==='pm'?12:0);
 const fixed={pst:-8,pdt:-7,utc:0,gmt:0}[zone];
 const wall=fixed==null?localParts(t):t+fixed*hour;
 const day=Math.floor(wall/(24*hour))+(quote.includes('tomorrow')?1:0);
 const wanted=day*24*hour+h*hour+Number(mm||0)*minute;
 const candidates=fixed==null?[wanted+7*hour,wanted+8*hour].filter(x=>localParts(x)===wanted):[wanted-fixed*hour];
 if(candidates.length!==1||candidates[0]<=t||candidates[0]-t>48*hour)return {};
 return {target:candidates[0],when:/\b(?:by|before|no later than)\s+(?:about )?\d/.test(quote)?'最晚':/\b(?:around|about|roughly)\s+\d/.test(quote)?'约':'预计'};
}
function entry(e,now){
 const t=Date.parse(e?.publishedAt);
 const match=typeof e?.originalUrl==='string'&&e.originalUrl.match(/^https:\/\/x\.com\/thsottiaux\/status\/(\d{8,23})$/);
 if(!match||match[0]!==e.originalUrl||e.id!=='x:'+match[1]||!['thsottiaux-public-relayed','thsottiaux-direct-read'].includes(e.origin)||
    !Number.isFinite(t)||t>now||now-t>120*24*hour||e.kind==='auxiliary'||e.seeded===true)return null;
 const quote=(typeof e.quote==='string'?e.quote:'').replace(/[\x00-\x1f\u202a-\u202e\u2066-\u2069]/g,' ').trim().slice(0,1600);
 let stage=e.stage;
 if(!quote)return null;
 if(e.kind==='credit'||stage==='credit'||/\bbanked resets?\b|\breset (?:cards?|credits?)\b/i.test(quote))stage='credit';
 else if(['negative','denied','cancelled','canceled','retracted','withdrawn'].includes(stage)||/\b(?:no resets?|won't reset|not resetting|cancelled|canceled)\b/i.test(quote))stage='cancelled';
 else if(['delayed','postponed','delay'].includes(stage)||/\b(?:postponed|delayed)\b/i.test(quote))stage='delayed';
 else if(['done','complete','completed'].includes(stage))stage='completed';
 else if(stage==='planned'&&!/\b(?:resets?|resetting|land(?:s|ing)?)\b/i.test(quote))stage='note';
 if(!Object.hasOwn(stages,stage))return null;
 const timing=stage==='planned'?interpret(quote,t):{};
 const origin=e.textType==='direct-read'?'站点直读':String(e.textType).includes('summary')?'第三方摘要':'公开转引';
 const scope=/\bplus only\b|\bonly (?:for )?plus\b/i.test(quote)?'Plus':/\bpro only\b|\bonly (?:for )?pro\b/i.test(quote)?'Pro':'';
 return {id:e.id,t,stage,quote,origin,scope,...timing};
}
// A statement about "tomorrow" is quoted as written, never converted into
// a calendar day or combined with a time from another post or a forecast.
function wording(e){
 if(e?.stage!=='planned'||!['公开转引','站点直读'].includes(e.origin))return '';
 const text=e.quote.toLowerCase().replace(/[’]/g,"'").replace(/\s+/g,' ').trim()
   .replace(/^(?:@\w+\s+)+/,'').replace(/(?:\s+https?:\/\/\S+)+$/,'').replace(/[.!]+$/,'').trim();
 const action=/^(?:(?:we will|we'll) reset(?: (?:the |your |codex )?(?:usage |rate )?limits)?|(?:we are|we're) resetting)(?: again)?$/;
 const clause=text.startsWith('tomorrow')?text.replace(/^tomorrow,? /,''):text.replace(/ tomorrow$/,'');
 const definite=clause!==text&&action.test(clause);
 const announcement=/^(?:(?:there will be|there's) (?:a|another) |another )?reset tomorrow$/;
 return (definite||announcement.test(text))?'明天重置':'';
}
function parseFeed(raw,now=Date.now()){
 if(raw?.schemaVersion!==2||!Array.isArray(raw.events)||raw.events.length>250)throw Error('schema');
 const snapshot=Date.parse(raw.snapshotAt);
 if(!Number.isFinite(snapshot)||snapshot>now+2*minute)throw Error('clock');
 const ids=new Map();
 for(const e of raw.events){
   const v=entry(e,now);
   if(v&&!ids.has(v.id))ids.set(v.id,v);
 }
 if(raw.events.length&&!ids.size&&!raw.events.every(e=>e?.kind==='auxiliary'))throw Error('events');
 const events=[...ids.values()].sort((a,b)=>b.t-a.t).slice(0,80);
 const next=Date.parse(raw.current?.nextResetAt);
 const evidence=Array.isArray(raw.forecast?.evidenceIds)?raw.forecast.evidenceIds:[];
 const active=events.find(e=>['planned','delayed','cancelled','completed'].includes(e.stage));
 if(active?.stage==='planned'&&next>now&&next-now<=48*hour&&evidence.includes(active.id)&&!active.target&&!wording(active)){
   active.target=next;active.when='预计';
 }
 const expires=Date.parse(raw.forecast?.expiresAt);
 const suppressed=['low','unknown'].includes(raw.forecast?.level)||(Number.isFinite(expires)&&expires<=now);
 const current=active?.stage==='planned'&&active.target>now&&now-active.t<24*hour&&!suppressed&&
    (!evidence.length||evidence.includes(active.id))?active.id:null;
 return {snapshot,checked:now,events,current,expires:Number.isFinite(expires)?expires:0,stale:raw.stale===true||raw.storageState==='error'};
}
function view(feed,now=Date.now(),status='ok'){
 const stale=!feed||feed.stale||now-feed.snapshot>15*minute||feed.snapshot>now+2*minute||status!=='ok';
 const events=(feed?.events||[]).map((e,i,all)=>{
   const text=wording(e),item={...e};
   // The v1 disk cache may already have merged a third-party time into this post.
   if(text){delete item.target;delete item.when;item.wording=text}
   item.expired=text?now-e.t>=24*hour:!!e.target&&e.target<=now;
   item.superseded=e.stage==='planned'&&all.slice(0,i).some(a=>['planned','delayed','cancelled','completed','expired'].includes(a.stage)&&(!a.scope||a.scope===e.scope));
   return item;
 });
 const active=stale||feed.expires&&feed.expires<=now?null:events.find(e=>e.id===feed.current&&!e.superseded&&e.target>now&&e.stage==='planned')||null;
 const latest=events.find(e=>['planned','delayed','cancelled','completed','expired'].includes(e.stage));
 const statement=!stale&&!active&&latest?.wording&&!latest.expired&&!latest.superseded&&latest.t<=now
   ?{id:latest.id,t:latest.t,text:latest.wording}:null;
 return {status:status==='ok'&&stale?'stale':status,snapshot:feed?.snapshot||0,checked:feed?.checked||0,events,active,statement};
}
function publicNotices(state,seen,now,initial=false){
 if(state.status!=='ok')return [];
 const messages=[];
 for(const e of state.events){
   const key=e.id+'-'+e.stage;
   if(!seen[key]){
     seen[key]=now;
     if(!initial&&e.t>now-60*minute&&!e.expired&&!e.superseded&&['planned','completed','delayed','cancelled','credit'].includes(e.stage)&&
       (e.stage!=='planned'||e.id===state.active?.id||!e.target&&e.id===state.events.find(a=>['planned','delayed','cancelled','completed'].includes(a.stage))?.id)){
       messages.push('Tibo.watch · '+(e.wording?'原话「'+e.wording+'」':stages[e.stage])+(e.target?'，'+e.when+' '+stamp(e.target).slice(5)+'（北京时间）':'，请查看原帖')+'。请以个人额度为准。');
     }
   }
 }
 const a=state.active;
 if(a){
   const key=a.id+'-hour-'+a.target;
   if(a.target>now&&a.target-now<=hour&&!seen[key]){
     seen[key]=now;
     if(!messages.length&&!initial)messages.push('Tibo.watch · 距预告时间约 '+Math.ceil((a.target-now)/minute)+' 分钟，个人账号生效时间可能不同。');
   }
 }
 for(const k of Object.keys(seen))if(now-seen[k]>124*24*hour)delete seen[k];
 return messages.slice(0,1);
}
function signalCell(state,now=Date.now()){
 if(!state||state.status==='disabled')return null;
 const active=state.active;
 if(state.status==='ok'&&active?.target>now)return ['Tibo · '+active.when,stamp(active.target).slice(5).replace('-','/')];
 if(state.status==='ok'&&state.statement)return ['Tibo · 原话',state.statement.text];
 return ['Tibo · 临时预告',state.status==='loading'?'正在同步':state.status!=='ok'?'暂不可用':'暂无明确时间'];
}
function resetObserved(previous,next){
 return !!(previous&&previous[1]===next[1]&&previous[3]===next[3]&&previous[2]==='@official'&&next[2]==='@official'&&
   next[4]-previous[4]>120&&next[5]<previous[5]&&next[0]>previous[0]&&next[0]-previous[0]<=24*hour);
}
async function getFeed(fetcher,signal){
 const res=await fetcher(endpoint,{method:'GET',credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',cache:'no-store',signal});
 if(!res.ok||res.url&&res.url!==endpoint||!res.headers.get('content-type')?.includes('application/json'))throw Error('response');
 const parts=[];let size=0;
 for await(const x of res.body){if((size+=x.length)>1024*1024)throw Error('size');parts.push(x)}
 return parseFeed(JSON.parse(Buffer.concat(parts).toString('utf8')));
}
module.exports={parseFeed,view,interpret,signalCell,publicNotices,resetObserved,getFeed,endpoint,stages,stamp};
