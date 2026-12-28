'use strict';
const {scan,cacheDir}=require('./scan.cjs');
const {summarize}=require('./periods.cjs');
process.once('message',input=>{
 const result=scan(input.root,cacheDir(),progress=>process.send({progress}));
 result.meta.feed=input.feed;
 for(const row of input.official||[])result.rows.push(row);
 process.send({data:summarize(result)},()=>process.disconnect());
});
