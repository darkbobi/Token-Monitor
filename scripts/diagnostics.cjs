'use strict';
const fs=require('node:fs'),path=require('node:path');
const safe=v=>typeof v==='string'&&/^[a-zA-Z0-9._:-]{1,80}$/.test(v)?v:null;
const tiers=new Map(Object.entries({priority:'Fast',fast:'Fast',default:'Standard',standard:'Standard',ultrafast:'Ultrafast',flex:'Flex'}));
const tier=v=>tiers.get(v)||null;
function median(a){
 const r=a.filter(Number.isFinite).sort((x,y)=>x-y),m=r.length>>1;
 return r.length?(r.length%2?r[m]:(r[m-1]+r[m])/2):null;
}
function mark(a,p){
 if(!a||a.end)return;
 if(p.type==='item_completed'){
  if(/ToolCall|CommandExecution|FileChange|Search|ImageView|ImageGeneration/.test(p.item?.type||''))a.tools=true;
 }
 if(p.type==='model_reroute'||p.type==='model_rerouted'){
  a.rerouted=true;
  a.routeTo=safe(p.to_model||p.to);
 }
 if(p.type==='raw_response_completed'&&!p.guardian){
   const model=safe(p.model||p.usage_metadata?.model);
   const service=tier(p.service_tier||p.usage_metadata?.service_tier);
   if(model){a.reported=model;if(a.model&&model!==a.model)a.modelMismatch=true}
   if(service)a.reportedTier=service;
 }
}
function classify(msg,target){
 const s=msg.split('}: ').at(-1);
 const retry=target==='codex_core::responses_retry'&&/retrying response stream|waiting to retry|retrying sampling request|retrying stream/i.test(s);
 const forbidden=/http_status_code=403\b|\bstatus[ =:]+"?403\b|403 Forbidden/i.test(s)&&!/falling back to HTTP/i.test(s);
 const disconnect=/stream disconnected|stream connection failed|connection reset|tls handshake eof|failed to connect to Responses WebSocket|websocket closed|connection closed unexpectedly|os error 10054/i.test(s)&&!forbidden;
 return [+forbidden,+disconnect,+retry];
}
let cache;
function logs(home,now){
 if(cache&&now-cache.at>=0&&now-cache.at<4000)return cache;
 const next={at:now,ok:false,events:[],tags:new Map()};
 let db;
 try{
   const file=path.join(home,'logs_2.sqlite');
   if(!fs.existsSync(file))return next;
   db=new (require('node:sqlite').DatabaseSync)(file,{readOnly:true,timeout:120});
   db.exec('PRAGMA query_only=ON; PRAGMA busy_timeout=120;');
   db.exec('BEGIN');
   const last=db.prepare('SELECT max(id) AS n FROM logs').get().n||0;
   const prior=cache?.ok&&cache.home===home&&cache.last<=last?cache:null;
   const since=prior?.last||0;
   next.home=home;next.last=last;
   next.tags=new Map(prior?.tags);
   next.events=(prior?.events||[]).filter(r=>r.t>=now-86400000);
   if(last===since){next.ok=true;cache=next;return next}
   const tags=db.prepare("SELECT substr(feedback_log_body,1,520) h,substr(feedback_log_body,instr(feedback_log_body,'\"service_tier\"'),65) v FROM logs WHERE id>? AND target='feedback_tags' AND instr(feedback_log_body,'\"service_tier\"') ORDER BY id");
   for(const {h,v} of tags.iterate(since)){
     const id=h.match(/turn\.id="?([a-f0-9-]{36})/i)?.[1],mode=tier(v.match(/"service_tier"\s*:\s*"(\w+)"/)?.[1]);
     if(id&&mode)next.tags.set(id,mode);
   }
   const q=db.prepare("SELECT ts,thread_id,target,substr(feedback_log_body,-1000) b FROM logs WHERE id>? AND level IN ('WARN','ERROR') AND ts>=? AND target IN ('codex_core::responses_retry','codex_core::client','codex_core::session::startup_prewarm','codex_api::endpoint::responses_websocket','codex_api::sse::responses')");
   for(const r of q.iterate(since,Math.floor(now/1000)-86400)){
     const values=classify(r.b,r.target);
     const delay=r.b.match(/(?:retry_delay|delay)=([\d.]+)(ms|s)\b/);
     if(values.some(Boolean))next.events.push({t:r.ts*1000,values,thread:r.thread_id,delay:delay?Math.round(Number(delay[1])*(delay[2]==='s'?1000:1)):null});
   }
   next.ok=true;
 }catch{}finally{try{db?.close()}catch{}}
 cache=next;
 return next;
}
function counts(log,from,until,thread){
 if(!log.ok)return null;
 const result=[0,0,0];
 for(const r of log.events)if(r.t>=Math.floor(from/1000)*1000&&r.t<=until&&(!thread||r.thread===thread))r.values.forEach((n,i)=>result[i]+=n);
 return result;
}
function score(a,hist,now,log,thread,previous){
 const speed=a=>a.out>0&&(a.end||now)>a.start?a.out*1000/((a.end||now)-a.start):null;
 const mode=log.tags.get(a.id)||a.tier||null;
 const pool=hist.filter(b=>b.end<=a.start&&a.model&&a.effort&&b.model===a.model&&b.effort===a.effort&&!!b.tools===!!a.tools&&b.status==='done'&&speed(b)>0&&(!mode||!(log.tags.get(b.id)||b.tier)||(log.tags.get(b.id)||b.tier)===mode));
 const base=pool.slice(0,20),rates=base.map(speed),mid=median(rates),tt=median(base.map(b=>b.ttft));
 const rate=speed(a),delta=rate!=null&&mid>0?(rate/mid-1)*100:null;
 // Only completed, independent tasks can count toward a persistent slowdown.
 const recent=(a.status==='done'&&rate?[a,...pool]:pool).slice(0,3);
 let amber=0,red=0;
 for(const b of recent){
    const prev=pool.filter(p=>p.end<=b.start&&p!==b).slice(0,20);
    if(prev.length<5)break;
    const m=median(prev.map(speed)),r=speed(b);
    if(r>m*0.70+1e-9)break;
    amber++;
    if(r<=m*0.5+1e-9)red++;
 }
 const changes=(a.status==='done'&&rate?[a,...pool]:pool).slice(0,8).map(b=>{
    const prev=pool.filter(p=>p.end<=b.start&&p!==b).slice(0,20);
    return prev.length>=5?(speed(b)/median(prev.map(speed))-1)*100:null;
 });
 const flags=[];
 if(a.rerouted)flags.push('记录到模型重路由'+(a.routeTo?' → '+a.routeTo:''));
 if(a.modelMismatch)flags.push('返回模型标识与请求不同');
 if(a.reportedTier&&mode&&a.reportedTier!==mode)flags.push('返回档位与请求不同');
 if(previous?.model&&a.model&&previous.model!==a.model)flags.push('请求模型从 '+previous.model+' 切换');
 if(previous?.effort&&a.effort&&previous.effort!==a.effort)flags.push('推理强度从 '+previous.effort+' 切换');
 const prevTier=log.tags.get(previous?.id)||previous?.tier;
 if(prevTier&&mode&&prevTier!==mode)flags.push('请求档位从 '+prevTier+' 切换');
 return {changes,model:a.model||null,effort:a.effort||null,tools:!!a.tools,tier:mode,reported:a.reported||null,reportedTier:a.reportedTier||null,flags,
  rate,ttft:a.ttft??null,mid,tt,delta,samples:rates.length,rates:rates.reverse(),streak:amber,level:red===3?'red':amber===3?'amber':rates.length<5?'few':'ok',
  net:a.start>=now-86400000?counts(log,a.start,a.end||now,thread):null};
}
function report(s,records,thread,home){
 const now=Date.now(),log=logs(home,now),hist=[],seen=new Set();
 for(const source of records.values()){
   if(source.sub||source.account!==s?.account)continue;
   for(const a of source.turns||[]){
     if(!a.id||seen.has(a.id)||a.status!=='done'||a.model==='codex-auto-review')continue;
     seen.add(a.id);hist.push(a);
   }
 }
 hist.sort((a,b)=>b.end-a.end);
 return {netHour:counts(log,now-3600000,now),netDay:counts(log,now-86400000,now),at:log.at,
  turns:(s?.turns||[]).slice(0,2).map((a,i)=>score(a,hist,now,log,thread,s.turns[i+1]))};
}
module.exports={mark,report,score,safe,tier,classify,median,logs,counts};
