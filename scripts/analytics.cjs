'use strict';
const D=require('./diagnostics.cjs'),{key}=require('./quota.cjs');
const DAY=86400000;
const F=require('./identity.cjs');
function union(spans,from,to){
 let total=0,cursor=from;
 for(const [start,end] of spans){
   const a=Math.max(start,cursor),b=Math.min(end,to);
   if(b>a){total+=b-a;cursor=b}
 }
 return total;
}
function measure(a,now){
 const end=a.end||now,elapsed=Math.max(1,end-a.start);
 const spans=(a.spans||[]).slice().sort((x,y)=>x[0]-y[0]),tools=spans.filter(x=>x[2]==='tool');
 let start=a.start,input=0,cached=0,output=0,reason=0,measured=0,denom=0,coverage=0;
 const requests=[];
 for(const p of a.points){
   const ms=p.t-start,toolMs=union(tools,start,p.t);
   const span=ms-toolMs;
   // Never interpret a buffered token event as a sub-millisecond generation.
   const valid=span>=250&&p.o>0&&ms>0&&span<=180000&&p.o*1000/span<600;
   if(valid){measured+=p.o;denom+=span;coverage++}
   input+=p.i;cached+=p.c;output+=p.o;reason+=p.r||0;
   requests.push({at:p.t,i:p.i,c:p.c,o:p.o,r:p.r,ms,toolMs,active:valid?span:null});
   start=p.t;
 }
 const toolMs=union(tools,a.start,end);
 return {elapsed,toolMs,tools:tools.length,input,cached,output,reason,requests,coverage,measured,denom,
    active:denom?measured*1000/denom:null,rate:output?output*1000/elapsed:null};
}
function dedup(sources){
 const owners=new Map(),events=[];
 const ordered=sources.slice().sort((a,b)=>Number(a.sub)-Number(b.sub));
 for(const s of ordered){
   for(const p of s.points||[]){
    const fingerprint=[p.t,p.i,p.c,p.o,p.model].join('|');
    if(owners.has(fingerprint)&&owners.get(fingerprint)!==s.key)continue;
    owners.set(fingerprint,s.key);events.push(p)
   }
 }
 return events.sort((a,b)=>a.t-b.t)
}
function forecast(series,events,now){
 const out=[];
 const latest=series.at(-1);
 if(!latest)return out;
 for(const w of latest.windows){
  const start=w.reset-w.minutes*60000;
  const f={...w,start,at:latest.at,source:latest.source,points:[],steps:[],low:null,high:null,estimate:null,eta:null};
  out.push(f);
  if(!w.reset||w.reset<=now)continue;
  let index=0,total=0,c=0,o=0;
  while(index<events.length&&events[index].t<start)index++;
  let prev=null;
  for(const q of series){
   if(q.at<start||q.at>w.reset)continue;
   const item=q.windows.find(y=>y.minutes===w.minutes&&y.reset===w.reset);
   if(!item)continue;
   while(index<events.length&&events[index].t<=q.at){
     const e=events[index++];total+=e.i+e.o;c+=e.c;o+=e.o;
   }
   const p={t:q.at,pct:item.pct,total,c,o};
   if(prev&&item.pct===prev.pct)continue;
   if(prev&&item.pct>prev.pct){if(item.pct-prev.pct<=3)continue;f.points=[];f.steps=[];prev=null}
   if(prev&&item.pct<prev.pct){
    const diff=prev.pct-item.pct;
    f.steps.push({at:q.at,from:prev.pct,to:item.pct,tokens:total-prev.total,each:(total-prev.total)/diff,cache:c-prev.c,out:o-prev.o})
   }
   f.points.push(p);prev=p;
  }
  f.total=total;
  const valid=f.steps.filter(v=>v.tokens>0).map(v=>v.each).sort((a,b)=>a-b);
  f.samples=valid.length;
  const from=f.points[0];
  if(valid.length>=3&&from&&from.pct>w.pct){
   f.unit=D.median(valid);
   f.estimate=f.unit*w.pct;
   f.low=valid[Math.floor((valid.length-1)*.25)]*w.pct;
   f.high=valid[Math.ceil((valid.length-1)*.75)]*w.pct;
   // Forecast by active half-hours, with full inactive hours kept in calendar time.
   const bins=new Set(events.filter(e=>e.t>=from.t&&e.t<=latest.at).map(e=>Math.floor(e.t/1800000)));
   if(bins.size>=3&&latest.at-from.t>=3600000){
    f.activeHours=0.5*bins.size*w.pct/(from.pct-w.pct);
    const endAt=from.t+(latest.at-from.t)*from.pct/(from.pct-w.pct);
    f.eta=Math.max(latest.at,endAt);
   }
  }
  if(!w.pct){f.estimate=0;f.eta=latest.at}
 }
 return out;
}
function snapshot(records,thread,account,home,official,store,snap){
 const now=Date.now(),all=[...records.values()].filter(s=>s.key);
 const target=all.find(s=>s.key===thread);
 const accounts=[...new Set(all.map(s=>s.account||'local'))];
 if(official?.account&&!accounts.includes(official.account))accounts.push(official.account);
 const acct=accounts.includes(account)?account:target?.account||official?.account||accounts[0]||'local';
 const sources=all.filter(s=>(s.account||'local')===acct);
 const events=dedup(sources),history=sources.flatMap(s=>s.history||[]);
 if(official?.account===acct)history.push(official);
 const persistent=store.save(acct,history);
 const series=(persistent?store.get(acct):history).sort((a,b)=>a.at-b.at);
 const windows=forecast(series,events,now).filter(w=>w.minutes!==10080);
 const week=require('./weekly.cjs').weekly(series,events,now);
 if(week)windows.push(week);
 const measured=new Map();
 const log=D.logs(home,now),seen=new Set(),hist=[],tasks=[],rows=new Map();
 for(const e of events){
  const t=Math.floor(e.t/3600000)*3600000,k=t+'-'+e.model;
  let row=rows.get(k);
  if(!row){row={t,model:e.model,i:0,c:0,o:0,r:0,n:0};rows.set(k,row)}
  row.i+=e.i;row.c+=e.c;row.o+=e.o;row.r+=e.r||0;row.n++;
 }
 for(const s of sources.slice().sort((a,b)=>Number(a.sub)-Number(b.sub))){
   for(const [index,a] of (s.turns||[]).entries()){
    if(!a.id||seen.has(a.id))continue;seen.add(a.id);
    const sub=!!s.sub||a.model==='codex-auto-review';
    if(!sub&&a.status==='done')hist.push(a);
    const metrics=measure(a,now);measured.set(a,metrics);
    const {requests,...compact}=metrics;
    const status=a.status==='live'&&now-(a.points.at(-1)?.t||a.start)>3600000?'stale':a.status;
    tasks.push({id:key(a.id).slice(0,12),thread:s.key.slice(0,6),place:s.place,sub,parent:s.parent?.slice(0,6),current:s.key===thread,index,status,
      start:a.start,end:a.end,model:a.model,effort:a.effort,tier:log.tags.get(a.id)||a.tier,ttft:a.ttft??null,n:requests.length,
      ...compact,_s:s,_a:a,_requests:requests})
   }
 }
 tasks.sort((a,b)=>b.start-a.start);hist.sort((a,b)=>b.end-a.end);
 const current=tasks.find(t=>t.current)||tasks.find(t=>!t.sub&&t.status==='live')||tasks.find(t=>!t.sub)||tasks[0];
 const timeline=log.ok?log.events.map(e=>({t:e.t,values:e.values,delay:e.delay,here:e.thread===target?.tid})).sort((a,b)=>b.t-a.t):null;
 const seriesByTask={};
 const detailed=new Set([current,...tasks.filter(t=>t.current).slice(0,2)]);
 for(const t of tasks){
   const {_s:s,_a:a,_requests:req}=t;
   delete t._s;delete t._a;delete t._requests;
   // Only the two comparison views need per-task peer scoring.
   if(!detailed.has(t)){seriesByTask[t.id]={requests:req};continue}
   const d=D.score(a,hist,now,log,s.tid,s.turns[t.index+1]);
   const recent=hist.filter(b=>b.end<=a.start&&b.model===a.model&&b.effort===a.effort&&!!b.tools===!!a.tools&&(!t.tier||!(log.tags.get(b.id)||b.tier)||(log.tags.get(b.id)||b.tier)===t.tier)&&b.out>0).slice(0,30);
   const candidates=recent.filter(b=>{const x=measured.get(b);return x.active&&x.coverage>=b.points.length*.5&&x.output>=60});
   const matched=candidates.filter(b=>{
    const x=measured.get(b);
    return Math.abs(Math.log2((x.output+1)/(t.output+1)))<=2&&Math.abs(Math.log2((x.input/b.points.length+1000)/(t.input/Math.max(t.n,1)+1000)))<=1.6
   });
   const group=(matched.length>=5?matched:candidates).slice(0,20);
   const activeRates=group.map(b=>measured.get(b).active);
   seriesByTask[t.id]={...d,identity:F.inspect(a,hist,home),requests:req,peers:activeRates,similar:matched.length>=5,
      activeBase:activeRates.length>=5?D.median(activeRates):null};
 }
 return {at:now,files:sources.length,errors:snap.errors,persistent,windows,rows:[...rows.values()],tasks,details:seriesByTask,focus:current?.id,
    accounts:accounts.map((a,i)=>({id:a,label:'账号 '+(i+1),online:a===official?.account})),account:acct,
    live:official?.account===acct&&now-official.at<240000,officialAt:official?.account===acct?official.at:null,
    network:timeline,checked:log.at};
}
module.exports={snapshot,measure,dedup,forecast,union};
