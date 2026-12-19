'use strict';
const path=require('node:path'),http=require('node:http'),{spawn}=require('node:child_process');
const url='http://127.0.0.1:47683/';
function check(){
 return new Promise(resolve=>{
  const req=http.get(url+'health',r=>{
    let data='';r.on('data',b=>{if(data.length<64)data+=b});
    r.on('end',()=>resolve(data==='token-monitor-v4'?'running':'occupied'));
    r.on('error',()=>resolve('occupied'));
  });
  req.setTimeout(4000,()=>req.destroy());
  req.on('error',err=>resolve(err.code==='ECONNREFUSED'?'closed':'occupied'));
 })
}
(async()=>{
 const s=await check();
 if(s==='closed'){
  const child=spawn(process.execPath,[path.join(__dirname,'meter.cjs')],{cwd:__dirname,detached:true,windowsHide:true,stdio:'ignore'});
  child.unref();
 }
 for(let n=0;n<24;n++){
   const state=await check();
   if(state==='running'){const id=process.env.CODEX_THREAD_ID;
     console.log(url+(id?'#'+require('./meter.cjs').threadKey(id):''));return}
   if(state==='occupied')break;
   await new Promise(r=>setTimeout(r,200));
 }
 console.error('Unable to start local token monitor on 127.0.0.1:47683');process.exitCode=1;
})();
