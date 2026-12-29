'use strict';
const crypto=require('node:crypto'),fs=require('node:fs'),path=require('node:path');
const {version}=require('./package.json');
const {channels,filename,verifyManifest}=require('./updates.cjs');
if(process.argv[2]==='--check-bridge'){
 const msg=verifyManifest(fs.readFileSync(process.argv[3],'utf8'),fs.readFileSync('release-public.pem'),channels['win32-x64']);
 if(msg.version!=='1.4.0')throw Error('Wrong bridge version');
 process.exit(0);
}
const dir=path.resolve(process.argv[2]);
const key=crypto.createPrivateKey({key:Buffer.from(process.env.RELEASE_KEY||'','base64'),format:'der',type:'pkcs8'});
const mode=process.argv[3];
if(process.argv.length>4||(mode&&!['--windows-only','--mac-only'].includes(mode)))throw Error('Invalid signing mode');
const targets=mode==='--windows-only'?[channels['win32-x64']]:
 mode==='--mac-only'?[channels['darwin-arm64'],channels['darwin-x64']]:Object.values(channels);
for(const target of targets){
 const name=filename(version,target);
 const data=fs.readFileSync(path.join(dir,name));
 if(data.length<30000000)throw Error('Installer unexpectedly small');
 const sha256=crypto.createHash('sha256').update(data).digest('hex');
 const payload=JSON.stringify({product:'CodexQuota-'+target.key,version,bytes:data.length,sha256});
 const signature=crypto.sign(null,Buffer.from(payload),key).toString('base64');
 const msg=JSON.stringify({payload,signature},null,2)+'\n';
 verifyManifest(msg,undefined,target);
 fs.writeFileSync(path.join(dir,'update-'+target.key+'.json'),msg);
 console.log(name,sha256);
}