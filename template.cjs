'use strict';
const fs=require('node:fs'),path=require('node:path');
const read=name=>fs.readFileSync(path.join(__dirname,name),'utf8').replaceAll('\r\n','\n');
function build(desktop=false,platform=''){
 const mac=desktop&&platform==='darwin';
 const styles=['dashboard.css','charts.css','tables.css','project.css','comparison.css','calendar.css'];
 const scripts=['motion.js','ledger-view.cjs','dashboard.js','charts.js','tables.js','comparison.cjs','comparison-ui.js','project-math.cjs','usage-view.cjs','usage-chart.js','usage-table.js','project-calendar.cjs','project-map.js','project-ui.js','calendar.js'];
 if(desktop){
   styles.push('signals.css');
   scripts.push('appearance.js');
   if(!mac){
     styles.push('titlebar.css');
     scripts.push('titlebar.js');
   }
   styles.push('appearance.css');
   scripts.push('desktop-controls.js','signals-ui.js');
 }
 styles.push('motion.css','project-map.css');
 // Both Mac architectures are staged by Node on macOS. Emit the platform
 // sheet in the document head, before the first frame, never into snapshots.
 if(mac){
   styles.push('macos.css');
   scripts.push('macos.js');
 }
 const runtime=desktop
   ? 'const readState=force=>window.quotaDesktop.read(force,data?.meta.updated);'
   : read('web-reader.js');
 const js=["'use strict';",runtime,...scripts.map(read),'initDashboard();'].join('\n');
 const scriptTag=desktop?'<script src="./bridge.js"></script><script src="./renderer.js"></script>':'<script>\n'+js+'\n</script>';
 // Keep the local web page and standalone snapshots self-contained, including the favicon.
 let html=read('index.html')
   .replace(/assets\/swift\/\d+\.png/g,name=>'data:image/png;base64,'+fs.readFileSync(path.join(__dirname,name),'base64'))
   .replace('/*STYLES*/',()=>styles.map(read).join('\n'))
   .replace('<script>/*SCRIPTS*/</script>',()=>scriptTag);
 if(mac)html=html.replace('<html lang="zh-CN">','<html lang="zh-CN" data-platform="macos">')
   .replace('name="color-scheme" content="light"','name="color-scheme" content="light dark"');
 if(html.includes('/*STYLES*/')||html.includes('/*SCRIPTS*/')||!html.includes(scriptTag))throw Error('Invalid dashboard template');
 return {html,js};
}
module.exports=()=>build().html;
module.exports.desktop=(platform=process.platform)=>build(true,platform);
