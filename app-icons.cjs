'use strict';
const fs=require('node:fs'),path=require('node:path');
const assets=path.join(__dirname,'assets','swift');
const png=size=>path.join(assets,size+'.png');

// Use the original size-specific artwork so the shell can pick a native
// image for the current DPI. ICO uses a zero dimension to denote 256 px.
function windowsIcon(){
 const sizes=[16,20,24,32,40,48,64,96,128,256];
 const header=Buffer.alloc(6+sizes.length*16);
 header.writeUInt16LE(1,2);
 header.writeUInt16LE(sizes.length,4);
 let offset=header.length;
 const images=sizes.map((size,index)=>{
   const image=fs.readFileSync(png(size));
   const entry=6+index*16;
   header[entry]=header[entry+1]=size===256?0:size;
   header.writeUInt16LE(1,entry+4);
   header.writeUInt16LE(32,entry+6);
   header.writeUInt32LE(image.length,entry+8);
   header.writeUInt32LE(offset,entry+12);
   offset+=image.length;
   return image;
 });
 return Buffer.concat([header,...images]);
}

module.exports=function stageIcons(dist,tauri){
 const iconset=path.join(dist,'CodexQuota.iconset');
 fs.mkdirSync(iconset,{recursive:true});
 fs.mkdirSync(tauri,{recursive:true});
 for(const size of [16,32,128,256,512]){
   fs.copyFileSync(png(size),path.join(iconset,`icon_${size}x${size}.png`));
   fs.copyFileSync(png(size*2),path.join(iconset,`icon_${size}x${size}@2x.png`));
 }
 fs.writeFileSync(path.join(tauri,'icon.ico'),windowsIcon());
 fs.copyFileSync(png(256),path.join(tauri,'icon.png'));
 // macOS applies its own light/dark menu bar tint to this alpha mask.
 fs.copyFileSync(path.join(assets,'tray-template.png'),path.join(tauri,'tray.png'));
};
