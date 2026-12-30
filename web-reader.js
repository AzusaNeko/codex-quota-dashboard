async function readState(force){
 const res=await fetch(force?'/refresh':'/data',{method:force?'POST':'GET',headers:{'X-Quota':'1'},signal:AbortSignal.timeout(12000)});
 if(!res.ok)throw Error('Local dashboard unavailable');
 return res.json();
}
