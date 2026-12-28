'use strict';
const fs=require('node:fs'),path=require('node:path');
const read=name=>fs.readFileSync(path.join(__dirname,name),'utf8').replaceAll('\r\n','\n');
module.exports=()=>read('index.html')
 .replace('/*PROJECT_CSS*/',()=>read('project.css'))
 .replace('/*PROJECT_JS*/',()=>read('project-math.cjs')+'\n'+read('project-ui.js'))
 .replace('/*COMPARISON_STYLE*/',()=>read('comparison.css'))
 .replace('/*COMPARISON_JS*/',()=>read('comparison.cjs')+'\n'+read('comparison-ui.js'));
