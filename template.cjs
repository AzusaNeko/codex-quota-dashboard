'use strict';
const fs=require('node:fs'),path=require('node:path');
const read=name=>fs.readFileSync(path.join(__dirname,name),'utf8').replaceAll('\r\n','\n');
function build(desktop=false){
 const styles=['dashboard.css','charts.css','tables.css','project.css','comparison.css','calendar.css'];
 const scripts=['motion.js','ledger-view.cjs','dashboard.js','charts.js','tables.js','comparison.cjs','comparison-ui.js','project-math.cjs','usage-view.cjs','usage-chart.js','usage-table.js','project-calendar.cjs','project-map.js','project-ui.js','calendar.js'];
 if(desktop){
   styles.push('signals.css','titlebar.css','appearance.css');
   scripts.push('appearance.js','desktop-controls.js','signals-ui.js');
 }
 styles.push('motion.css','project-map.css');
 const runtime=desktop
   ? 'const readState=force=>window.quotaDesktop.read(force,data?.meta.updated);'
   : read('web-reader.js');
 const js=["'use strict';",runtime,...scripts.map(read),'initDashboard();'].join('\n');
 const scriptTag=desktop?'<script src="./bridge.js"></script><script src="./renderer.js"></script>':'<script>\n'+js+'\n</script>';
 // Keep the local web page and standalone snapshots self-contained, including the favicon.
 const html=read('index.html')
   .replace(/assets\/swift\/\d+\.png/g,name=>'data:image/png;base64,'+fs.readFileSync(path.join(__dirname,name),'base64'))
   .replace('/*STYLES*/',()=>styles.map(read).join('\n'))
   .replace('<script>/*SCRIPTS*/</script>',()=>scriptTag);
 if(html.includes('/*STYLES*/')||html.includes('/*SCRIPTS*/')||!html.includes(scriptTag))throw Error('Invalid dashboard template');
 return {html,js};
}
module.exports=()=>build().html;
module.exports.desktop=()=>build(true);
