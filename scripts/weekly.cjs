'use strict';
// Inputs have already been restricted to one account by snapshot().
const DAY=86400000, WEEK=7*DAY, DRIFT=60000;
function buckets(series,now){
 const cycles=[];
 for(const q of series){
  const w=q.windows.find(w=>w.minutes===10080);
  if(!w?.reset||q.at>now+DRIFT||q.at> w.reset||q.at<w.reset-WEEK-DRIFT||q.at<now-28*DAY||!Number.isFinite(w.pct)||w.pct<0||w.pct>100)continue;
  let g=cycles.at(-1);
  if(!g||Math.abs(w.reset-g.anchor)>DRIFT){
   g={anchor:w.reset,rows:[]};cycles.push(g);
  }
  g.reset=w.reset;
  const prev=g.rows.at(-1);
  if(prev&&w.pct>prev.pct+3)g.rows=[];
  if(!g.rows.length||w.pct<g.rows.at(-1).pct)g.rows.push({at:q.at,pct:w.pct});
  g.last=q.at;g.pct=w.pct;g.source=q.source;
 }
 return cycles;
}
function intervals(g,events){
 const steps=[];
 let j=0,prev,total=0,cache=0,out=0;
 for(const row of g.rows){
  while(j<events.length&&events[j].t<=row.at){
   const e=events[j++];total+=e.i+e.o;cache+=e.c;out+=e.o;
  }
  if(prev&&row.pct<prev.pct){
   const diff=prev.pct-row.pct, tokens=total-prev.total;
   steps.push({at:row.at,from:prev.pct,to:row.pct,tokens,each:tokens/diff,cache:cache-prev.cache,out:out-prev.out});
  }
  prev={...row,total,cache,out};
 }
 return steps;
}
function stats(steps){
 const valid=steps.filter(v=>v.tokens>0&&v.from>v.to);
 const points=valid.reduce((a,x)=>a+x.from-x.to,0);
 const sum=valid.reduce((a,x)=>a+x.tokens,0);
 return {count:valid.length,points,unit:points?sum/points:null};
}
function weekly(series,events,now){
 const groups=buckets(series,now),g=groups.pop();
 if(!g||g.reset<=now)return null;
 const start=g.reset-WEEK;
 const current=intervals(g,events);
 const older=groups.filter(h=>h.last<g.rows[0].at&&h.last>=now-28*DAY&&Math.abs(h.reset-g.reset)>DRIFT).slice(-3);
 // Reject cycles with large holes in the local log instead of treating unseen activity as cheap tokens.
 const past=older.flatMap(h=>{
   const rows=intervals(h,events),valid=stats(rows);
   const spent=h.rows[0].pct-h.pct;
   return spent>0&&valid.points>=spent*.5?rows:[];
 });
 const a=stats(current),b=stats(past);
 const hasHistory=b.count>=3;
 const weight=hasHistory?Math.min(1,a.count/10):a.count?1:0;
 const unit=hasHistory?b.unit*(1-weight)+(a.unit||0)*weight:a.unit;
 const full=unit?unit*100:null,left=g.pct===0?0:unit?unit*g.pct:null;
 const local=events.filter(e=>e.t>=start&&e.t<=now);
 const used=local.reduce((s,e)=>s+e.i+e.o,0);
 const cached=local.reduce((s,e)=>s+e.c,0);
 const hours=(g.reset-now)/3600000;
 const first=g.rows[0],elapsed=(g.last-first.at)/DAY,spent=first.pct-g.pct;
 const recent=now-g.last<3600000;
 const pace=spent>=3&&elapsed>=.25&&recent?spent/elapsed:null;
 const eta=g.pct<=0?g.last:pace?g.last+DAY*g.pct/pace:null;
 const daily=left!=null&&hours>0?left*24/hours:null;
 const relevant=(hasHistory&&weight<1?past:[]).concat(current).filter(x=>x.tokens>0).map(x=>x.each).sort((a,b)=>a-b);
 const q=p=>relevant.length>=4?relevant[Math.floor(p*(relevant.length-1))]:null;
 const volatile=q(.25)>0&&q(.75)/q(.25)>3;
 const reliability=!unit?'无样本':!recent?'快照较旧':a.count<3?'低':a.count<10||volatile?'一般':'较稳定';
 return {minutes:10080,start,reset:g.reset,at:g.last,source:g.source,pct:g.pct,steps:current,
   total:used,cached,unit,full,left,estimate:left,daily,eta,pace,samples:a.count,
   current:a,history:b,weight,hasHistory,volatile,reliability,recent,
   basis:!unit?'等待样本':!hasHistory||weight>=1?'本周推算':weight?'历史 + 本周':'历史参考',
   points:g.rows.map(r=>({t:r.at,pct:r.pct}))};
}
module.exports={weekly,intervals,buckets,stats};
