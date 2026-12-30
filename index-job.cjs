'use strict';
const {scan,cacheDir,dashboardCache}=require('./scan.cjs');
const {summarize}=require('./periods.cjs');
process.once('message',input=>{
 const result=scan(input.root,cacheDir(),progress=>process.send({progress}));
 result.meta.feed=input.feed;
 for(const row of input.official||[])result.rows.push(row);
 const data=summarize(result);
 if(process.env.QUOTA_DATA)dashboardCache(input.root,process.env.QUOTA_DATA,'desktop').write(data);
 process.send({data},()=>process.disconnect());
});
