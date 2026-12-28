'use strict';
// Native-sized raster icons, generated without npm dependencies.
const fs=require('node:fs'),path=require('node:path'),z=require('node:zlib');
const root=process.argv[2],icons=path.join(root,'CodexQuota.iconset');
fs.mkdirSync(icons,{recursive:true});
function uint(i){const out=Buffer.alloc(4);out.writeUInt32BE(i);return out}
function chunk(type,payload){
 const buf=Buffer.concat([Buffer.from(type),payload]);
 return Buffer.concat([uint(payload.length),buf,uint(z.crc32(buf))]);
}
function draw(size,template){
 const raw=Buffer.alloc((size*4+1)*size);
 const segment=(x,y,c,a,b)=>Math.hypot(x-c,y-Math.max(a,Math.min(y,b)))<=12;
 for(let row=0;row<size;row++)for(let col=0;col<size;col++){
   const x=(col+.5)*256/size,y=(row+.5)*256/size;
   const r=Math.hypot(Math.max(0,Math.abs(x-128)-62),Math.max(0,Math.abs(y-128)-62));
   const bars=segment(x,y,74,130,176)||segment(x,y,128,74,176)||segment(x,y,182,104,176);
   const k=row*(size*4+1)+1+4*col;
   if(template){
     if(bars||r>99&&r<117)raw[k+3]=255;
   }else if(r<=45){
     raw[k]=bars?255:61-y*.14;raw[k+1]=bars?255:152-y*.37;
     raw[k+2]=bars?255:255-y*.18;raw[k+3]=255;
     if(Math.hypot(x-74,y-80)<14){raw[k]=129;raw[k+1]=251;raw[k+2]=233}
   }
 }
 return Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),chunk('IHDR',Buffer.concat([uint(size),uint(size),Buffer.from([8,6,0,0,0])])),chunk('IDAT',z.deflateSync(raw)),chunk('IEND',Buffer.alloc(0))]);
}
for(const scale of [1,2]){
 const suffix=scale===2?'@2x':'';
 for(const n of [16,32,128,256,512])fs.writeFileSync(path.join(icons,'icon_'+n+'x'+n+suffix+'.png'),draw(n*scale,false));
 fs.writeFileSync(path.join(root,'trayTemplate'+suffix+'.png'),draw(18*scale,true));
}