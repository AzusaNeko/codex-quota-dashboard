'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {pipeline}=require('node:stream/promises');
const {Readable,Transform}=require('node:stream');
const {spawn}=require('node:child_process');
const repo='AzusaNeko/codex-quota-dashboard';
const releases='https://github.com/'+repo+'/releases/';
const publicKey=fs.readFileSync(path.join(__dirname,'ci-public.pem'));
const versionPattern=/^(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})$/;
const maxSize=400*1024*1024;
const channels={
 'win32-x64':{key:'win-x64',ext:'.exe'},
 'darwin-arm64':{key:'mac-arm64',ext:'.dmg'},
 'darwin-x64':{key:'mac-x64',ext:'.dmg'}
};
function channelFor(platform,arch){
 const result=channels[platform+'-'+arch];
 if(!result)throw Error('Unsupported platform');
 return result;
}
// Linux can run the CLI tests and the web dashboard, but never an installer.
const channel=process.platform==='linux'?null:channelFor(process.platform,process.arch);
const filename=(v,target=channel)=>'CodexQuota-'+v+'-'+target.key+target.ext;
function newer(v,current){
 if(!versionPattern.test(v)||!versionPattern.test(current))return false;
 const a=v.split('.').map(Number),b=current.split('.').map(Number);
 for(let j=0;j<3;j++)if(a[j]!==b[j])return a[j]>b[j];
 return false;
}
function verifyManifest(text,key=publicKey,target=channel){
 const {payload,signature}=JSON.parse(text);
 if(typeof payload!=='string'||typeof signature!=='string'||
    !crypto.verify(null,Buffer.from(payload),key,Buffer.from(signature,'base64')))throw Error('signature');
 const m=JSON.parse(payload);
 if(m.product!=='CodexQuota-'+target.key||typeof m.version!=='string'||!versionPattern.test(m.version)||
    !Number.isSafeInteger(m.bytes)||m.bytes<1||m.bytes>maxSize||typeof m.sha256!=='string'||!(/^[0-9a-f]{64}$/).test(m.sha256))throw Error('manifest');
 return m;
}
function verifyFile(file,m){
 if(!fs.existsSync(file)||fs.statSync(file).size!==m.bytes)return false;
 const fd=fs.openSync(file,'r'),buf=Buffer.alloc(1024*1024),hash=crypto.createHash('sha256');
 try{
   let n;while((n=fs.readSync(fd,buf,0,buf.length,null))>0)hash.update(buf.subarray(0,n));
   return hash.digest('hex')===m.sha256;
 }finally{fs.closeSync(fd)}
}
function allowed(raw){
 const u=new URL(raw);
 return u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&
   ['github.com','api.github.com','release-assets.githubusercontent.com','objects.githubusercontent.com','github-releases.githubusercontent.com'].includes(u.hostname);
}
async function request(fetcher,url,signal){
 const r=await fetcher(url,{signal,cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer'});
 if(!r.ok||!allowed(r.url||url))throw Error('HTTP '+r.status);
 return r;
}
async function manifest(fetcher){
 const r=await request(fetcher,releases+'latest/download/update-'+channel.key+'.json',AbortSignal.timeout(30000));
 const chunks=[];let bytes=0;
 for await(const c of r.body){bytes+=c.length;if(bytes>16384)throw Error('size');chunks.push(c)}
 return verifyManifest(Buffer.concat(chunks).toString('utf8'));
}
async function download(fetcher,dir,m,onProgress,target=channel){
 fs.mkdirSync(dir,{recursive:true});
 const name=filename(m.version,target),file=path.join(dir,name);
 if(verifyFile(file,m))return file;
 const temp=file+'.'+crypto.randomUUID()+'.part';
 const r=await request(fetcher,releases+'download/v'+m.version+'/'+name,AbortSignal.timeout(15*60*1000));
 let received=0,pct=-1;
 const limit=new Transform({transform(chunk,_,done){
   received+=chunk.length;
   if(received>m.bytes)return done(Error('size'));
   const p=Math.floor(100*received/m.bytes);
   if(p!==pct){pct=p;onProgress(p)}
   done(null,chunk);
 }});
 try{
   await pipeline(Readable.fromWeb(r.body),limit,fs.createWriteStream(temp,{flags:'wx'}));
   if(!verifyFile(temp,m))throw Error('hash');
   fs.renameSync(temp,file);
   return file;
 }finally{fs.rmSync(temp,{force:true})}
}
function createUpdater({dir,version,fetcher,changed,launch}){
 let stage='idle',info='',pending,locked=false;
 function status(){return {stage,info,version,next:pending?.m.version||''}}
 function set(value,text){stage=value;info=text;changed(status())}
 async function check(){
   if(locked||stage==='ready'||stage==='installing')return status();
   locked=true;
   try{
     set('checking','正在检查 GitHub 正式版…');
     const m=await manifest(fetcher);
     if(!newer(m.version,version)){set('current','已是最新正式版');return status()}
     set('downloading','正在下载 '+m.version);
     const file=await download(fetcher,dir,m,p=>set('downloading','下载 '+m.version+' · '+p+'%'));
     pending={file,m};set('ready','新版 '+m.version+(channel.ext==='.dmg'?' 已验证，点击打开镜像后拖入「应用程序」':' 已验证，可立即重启更新或退出时安装'));
   }catch(e){
     set('error',['manifest','signature','hash','size'].includes(e.message)?'更新验证失败，已阻止安装':'暂时无法获取更新，请稍后重试');
   }finally{locked=false}
   return status();
 }
 async function install(reopen){
   if(!pending||locked||stage!=='ready')return false;
   locked=true;
   try{
     if(!verifyFile(pending.file,pending.m))throw Error('hash');
     set('installing','正在启动安装程序…');
     const args=channel.ext==='.dmg'?[]:['/S','/UPDATE',...(reopen?['/REOPEN']:[])];
     if(!launch&&channel.ext!=='.exe')throw Error('Unsupported installer');
     if(launch)await launch(pending.file,args);
     else await new Promise((resolve,reject)=>{
       const proc=spawn(pending.file,args,{detached:true,stdio:'ignore',windowsHide:true});
       proc.once('error',reject);
       proc.once('spawn',()=>{proc.unref();resolve()});
     });
     return true;
   }catch{
     pending=null;set('error','无法验证或启动更新，已保留当前版本');return false;
   }finally{locked=false}
 }
 return {status,check,install};
}
module.exports={channelFor,channels,createUpdater,verifyManifest,verifyFile,newer,allowed,download,manifest,filename,releases};
