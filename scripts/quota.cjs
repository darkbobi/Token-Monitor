'use strict';
const {spawn}=require('node:child_process'),path=require('node:path'),fs=require('node:fs'),os=require('node:os');
const key=id=>require('node:crypto').createHash('sha256').update(String(id).toLowerCase()).digest('hex').slice(0,20);
const mapWin=w=>({minutes:w.windowDurationMins,pct:Math.min(100,Math.max(0,100-w.usedPercent)),reset:w.resetsAt*1000||0});
function start(callback){
 let proc,timer,watchdog,retry,closing=false,failures=0,id=10,pending=false,account=null;
 function reset(){clearInterval(timer);clearTimeout(watchdog);pending=false}
 function stop(){closing=true;clearTimeout(retry);reset();proc?.stdin.end();proc?.kill()}
 function connect(){
   const appFile=path.join(__dirname,'codex-path.txt');
   const installed=fs.existsSync(appFile)?fs.readFileSync(appFile,'utf8').trim():'';
   let cmd=path.isAbsolute(installed)&&path.basename(installed).toLowerCase()==='codex.exe'&&fs.existsSync(installed)?installed:'codex.exe';
   if(!path.isAbsolute(cmd)&&process.platform==='win32'){
    cmd=process.env.PATH.split(';').filter(p=>path.isAbsolute(p)).map(p=>path.join(p,'codex.exe')).find(p=>fs.existsSync(p));
   }
   if(!cmd)return;
   const child=proc=spawn(cmd,['app-server','--listen','stdio://'],{cwd:__dirname,stdio:['pipe','pipe','ignore'],windowsHide:true});
   const send=(method,params,id)=>{if(child.stdin.writable)child.stdin.write(JSON.stringify({method,params,id})+'\n')};
   function timeout(){clearTimeout(watchdog);watchdog=setTimeout(()=>child.kill(),25000)}
   function poll(){if(pending||closing)return;pending=true;send('account/rateLimits/read',{},++id);timeout()}
   let ready=false;
   child.on('error',()=>{});child.stdin.on('error',()=>{});
   child.on('close',()=>{if(proc!==child)return;reset();if(!closing)retry=setTimeout(connect,Math.min(900000,60000*2**Math.min(failures++,4)))});
   require('node:readline').createInterface({input:child.stdout}).on('line',line=>{
    if(proc!==child||closing)return;
    let x;try{x=JSON.parse(line)}catch{return}
    if(x.id===1&&x.result&&!ready){ready=true;send('initialized',{});poll();timer=setInterval(poll,180000);return}
    const notice=x.method==='account/rateLimits/updated';
    if(x.method==='account/updated'){account=null;poll();return}
    if(!notice&&x.id!==id)return;
    if(!notice){clearTimeout(watchdog);pending=false}
    const r=notice?x.params:x.result;
    const lim=r?.rateLimitsByLimitId?.codex||r?.rateLimits;
    if(!lim||(lim.limitId&&lim.limitId!=='codex'))return;
    const windows=[lim.primary,lim.secondary].filter(w=>w&&w.windowDurationMins>0&&Number.isFinite(w.usedPercent)).map(mapWin);
    if(!windows.length)return;
    failures=0;
    if(!notice)account=r.accountId?key(r.accountId):null;
    if(notice&&!account)return;
    callback({windows,account,at:Date.now(),source:'official'});
   });
   send('initialize',{clientInfo:{name:'local_token_monitor',title:'Token Monitor',version:'3.1.0'}},1);timeout();
 }
 connect();return stop;
}
function history(dir){
 let db,read,write,flush,compact;
 const seen=new Map();
 try{
  fs.mkdirSync(dir,{recursive:true});
  db=new (require('node:sqlite').DatabaseSync)(path.join(dir,'monitor.sqlite'));
  db.exec('PRAGMA busy_timeout=600; CREATE TABLE IF NOT EXISTS snapshots (acct TEXT, at INTEGER, source TEXT, windows TEXT, PRIMARY KEY(acct,at,source))');
  db.prepare('DELETE FROM snapshots WHERE at<?').run(Date.now()-90*86400000);
  write=db.prepare('INSERT OR IGNORE INTO snapshots VALUES (?,?,?,?)');
  read=db.prepare('SELECT at,source,windows FROM snapshots WHERE acct=? ORDER BY at');
  flush=db.prepare('DELETE FROM snapshots WHERE at<?');
 }catch{db=null}
 function save(acct,list){
   if(!db)return false;
   try{
    const fresh=list.filter(q=>q?.at>Date.now()-90*86400000&&q.windows.length&&!seen.has(acct+'-'+q.at+q.source));
    if(!fresh.length)return true;
    db.exec('BEGIN IMMEDIATE');
    for(const q of fresh)write.run(acct,q.at,q.source||'log',JSON.stringify(q.windows));
    if(!compact||Date.now()-compact>86400000){flush.run(Date.now()-90*86400000);compact=Date.now()}
    db.exec('COMMIT');
    fresh.forEach(q=>seen.set(acct+'-'+q.at+q.source,1));return true;
   }catch{try{db.exec('ROLLBACK')}catch{}return false}
 }
 function get(acct){
   try{return read.all(acct).map(q=>({...q,windows:JSON.parse(q.windows)}))}catch{return []}
 }
 return {save,get,close:()=>db?.close()};
}
module.exports={start,key,history};
if(require.main===module){
 const deadline=setTimeout(()=>{console.log('no result');stop()},24000);
 const stop=start(q=>{console.log({source:q.source,accountLinked:!!q.account,windows:q.windows});clearTimeout(deadline);stop()});
}
