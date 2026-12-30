// A native preview follows the controls. Only completed edits write window.json.
const stripAppearance=(()=>{
 const markup='<section class="stripSettings"><div class="between"><h3>悬浮窗外观</h3>'+
   '<button id="stylePreview" class="link" aria-pressed="false">桌面预览</button></div>'+
   '<label class="between line">背景模式<select id="stripMode"><option value="system">跟随系统</option><option value="light">浅色半透明</option><option value="dark">深色半透明</option><option value="clear">完全透明</option><option value="solid">纯色背景</option></select></label>'+
   '<label class="between line">背景不透明度<span class="stripSlider"><input id="stripOpacity" type="range" min="0" max="100" step="1" value="75" aria-label="背景不透明度"><output id="opacityValue" for="stripOpacity">75%</output></span></label>'+
   '<label class="between line" id="stripTextRow" hidden>透明背景文字<select id="stripText"><option value="dark">深色文字</option><option value="light">浅色文字</option></select></label>'+
   '<label class="between line">背景模糊<input id="stripBlur" type="checkbox" class="settingCheck"></label>'+
   '<p id="styleHint" role="status">仅调整背景，文字与图标保持清晰。模糊效果取决于系统支持。</p></section>';
 let active=false,frame=0,editing=false,opacity=75;
 function read(){
   return {mode:$('stripMode').value,opacity,text:$('stripText').value,blur:$('stripBlur').checked};
 }
 function refresh(){
   const style=read(),fixed=style.mode==='clear'||style.mode==='solid';
   const n=fixed?(style.mode==='clear'?0:100):opacity;
   $('stripOpacity').disabled=fixed;
   $('stripOpacity').value=n;$('opacityValue').value=n+'%';
   $('stripTextRow').hidden=n!==0;
   $('stripBlur').disabled=n===0||n===100;
   $('stylePreview').setAttribute('aria-pressed',String(active));
   $('stylePreview').textContent=active?'结束预览':'桌面预览';
   $('styleHint').textContent=n===0?'透明区域仍可拖动。请按桌面背景选择文字颜色。':
     n===100?'纯色不使用模糊效果。':'仅调整背景，文字和图标保持清晰。模糊效果取决于系统支持。';
 }
 function sync(a){
   if(!$('stripMode')||editing)return;
   $('stripMode').value=a?.mode||'system';
   $('stripText').value=a?.text||'dark';
   $('stripBlur').checked=!!a?.blur;
   opacity=a?.opacity??75;refresh();
 }
 function preview(show){
   active=show;
   if($('stripMode'))refresh();
   cancelAnimationFrame(frame);
   if(!show){window.quotaDesktop.preview(null);return}
   frame=requestAnimationFrame(async()=>{
     if(!active||!$('stripMode'))return;
     try{
       const warning=await window.quotaDesktop.preview(read());
       if(active&&warning&&$('styleHint'))$('styleHint').textContent=warning;
     }catch{if($('styleHint'))$('styleHint').textContent='无法预览悬浮窗，请重新打开设置。'}
   });
 }
 function bind(){
   active=editing=false;
   sync();
   $('stylePreview').onclick=()=>preview(!active);
   $('stripOpacity').oninput=e=>{editing=true;opacity=Number(e.target.value);preview(true)};
   for(const id of ['stripMode','stripText','stripOpacity','stripBlur']){
     $(id).onchange=async()=>{
       if(id==='stripOpacity')opacity=Number($('stripOpacity').value);
       editing=false;preview(true);
       await changeOption('appearance',read());
     };
   }
 }
 $('modal').addEventListener('close',()=>{
   if(active)preview(false);
   editing=false;
 });
 return {markup,bind,sync};
})();
