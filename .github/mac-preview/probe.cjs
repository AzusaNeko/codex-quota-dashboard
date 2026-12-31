'use strict';
// Prepare only the disposable, offline UI probe. The delivery image has
// already been built, mounted, smoke-tested and uploaded by the workflow.
const fs=require('node:fs'),assert=require('node:assert/strict');
const read=f=>fs.readFileSync(f,'utf8');
const rust='src-tauri/src/main.rs',bridge='dist/web/bridge.js';
const arm='"test" if a.state::<State>().smoke=>{';
const source=read(rust);
assert.equal(source.split(arm).length,2);
fs.writeFileSync(rust,source.replace(arm,arm+`
    if name=="WINDOW-EXPANDED" || name=="WINDOW-COMPACT" {
      let mode=if name=="WINDOW-EXPANDED"{1}else{0};
      a.run_on_main_thread(move||{
        extern "C" {fn quota_window_proof(expanded:i32);}
        unsafe {quota_window_proof(mode)};
      }).map_err(|err|err.to_string())?;
    }
`));
const entry="if(window.__quotaTest)window.addEventListener('DOMContentLoaded',async()=>{";
const original=read(bridge);
assert.equal(original.split(entry).length,2);
fs.writeFileSync(bridge,original.split(entry)[0]+entry+`
  const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
  const log=s=>window.__TAURI__.core.invoke('ui',{op:'test',args:[s]});
  try{
    for(let i=0;i<120&&!document.querySelector('#rows tr');i++)await wait(100);
    if(!document.querySelector('#rows tr'))throw Error('Missing fixture');
    await document.fonts.ready;
    const button=document.getElementById('railToggle');
    for(const expanded of [true,false]){
      if(button.getAttribute('aria-expanded')!==String(expanded))button.click();
      await wait(800);
      const side=document.getElementById('sidebar').getBoundingClientRect();
      const brand=document.querySelector('.brand').getBoundingClientRect();
      const main=document.querySelector('header.top').getBoundingClientRect();
      const stage=expanded?'expanded':'compact';
      if(Math.abs(side.right-main.left)>1||side.width<96||brand.top<35||
         (side.width>150)!==expanded||main.top!==0)throw Error('Layout '+stage);
      await log('LAYOUT '+stage+' width='+side.width+' brand='+brand.top+' page='+main.left);
      await log('WINDOW-'+stage.toUpperCase());
      await wait(2400);
    }
    await log('PASS');
  }catch(e){await log('FAIL '+e.message)}
});`);
const base=read('smoke-desktop.cjs').split('const timer=setTimeout(');
assert.equal(base.length,2);
fs.writeFileSync('dist/preview-fixture.cjs',base[0]+`
const guard=setTimeout(()=>proc.kill(),45000);
proc.on('exit',code=>{
 clearTimeout(guard);
 const lines=fs.readFileSync(path.join(dir,'result.log'),'utf8');
 console.log(lines);
 fs.writeFileSync(path.join(process.env.QUOTA_PROOF_DIR,'metrics.log'),lines);
 assert.equal(code,0);assert(lines.includes('PASS')&&!lines.includes('FAIL'));
 for(const mode of ['expanded','compact']){
   const proof=fs.readFileSync(path.join(process.env.QUOTA_PROOF_DIR,mode+'.txt'),'utf8');
   fs.appendFileSync(path.join(process.env.QUOTA_PROOF_DIR,'metrics.log'),proof);
   assert(proof.includes('native=true'));
   const layout=lines.split('\\n').find(x=>x.startsWith('LAYOUT '+mode+' '));
   const width=Number(layout.match(/width=([.0-9]+)/)[1]),top=Number(layout.match(/brand=([.0-9]+)/)[1]);
   for(const label of ['close','minimize','zoom']){
     const line=proof.split('\\n').find(x=>x.startsWith(mode+' '+label+' '));
     assert(line&&line.includes('visible=true enabled=true'),mode+' '+label);
     const box=Object.fromEntries(line.split(' ').slice(4).map(k=>k.split('=')));
     assert(+box.x + +box.width<=width && +box.y + +box.height<=top,'bounds '+line);
   }
 }
 console.log('PASS: all three AppKit buttons are visible, enabled and within the reserved area in both layouts');
});`);
