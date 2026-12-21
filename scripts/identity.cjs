'use strict';
const fs=require('node:fs'),path=require('node:path');
const model=v=>typeof v==='string'&&/^[a-z0-9][a-z0-9_.:-]{0,79}$/i.test(v)?v:null;
const fingerprint=v=>typeof v==='string'&&/^fp_[A-Za-z0-9_-]{1,96}$/.test(v)?v:null;
function observe(a,p,time){
 const tiers={priority:'Fast',fast:'Fast',default:'Standard',standard:'Standard',ultrafast:'Ultrafast',flex:'Flex'};
 if(!a||a.end||!p||p.guardian!=null&&p.guardian!==false||p.is_guardian||p.is_review)return;
 if((p.turn_id&&p.turn_id!==a.id)||(p.turnId&&p.turnId!==a.id)||time<a.start)return;
 if(p.type==='task_started'||p.type==='token_count'){
   const n=p.info?.model_context_window??p.model_context_window;
   if(Number.isSafeInteger(n)&&n>0)a.contextLimit=n;
   return;
 }
 if(['model/rerouted','model_reroute','model_rerouted'].includes(p.type)){
   a.rerouted=true;
   a.routeTo=model(p.toModel||p.to_model||p.to);
   a.routeAt=time;
   a.lastResponse=null;a.reported=null;a.reportedTier=null;
   return;
 }
 if(!['raw_response_completed','response.completed','response_completed'].includes(p.type))return;
 const r=p.response||p.raw_response||{},u=p.usage_metadata||{};
 if(r.guardian||u.guardian||r.is_review||r.status&&r.status!=='completed')return;
 const name=model(r.model)||model(p.model)||model(u.model);
 if(name==='codex-auto-review')return;
 const fp=fingerprint(r.system_fingerprint)||fingerprint(p.system_fingerprint)||fingerprint(u.system_fingerprint)||
   fingerprint(r.systemFingerprint)||fingerprint(p.systemFingerprint);
 if(a.routeAt&&time<a.routeAt||a.lastResponse&&time<a.lastResponse.at)return;
 if(fp&&a.lastFingerprint&&fp!==a.lastFingerprint)a.fpChanged=true;
 if(fp)a.lastFingerprint=fp;
 if(name&&a.model&&a.model!==name)a.modelMismatch=true;
 // An unlabeled response must not inherit another response's ID or model.
 a.lastResponse={fp,name,at:time};
 a.reported=name;
 const returnedTier=r.service_tier||p.service_tier||u.service_tier;
 a.reportedTier=Object.hasOwn(tiers,returnedTier)?tiers[returnedTier]:null;
 if(fp&&name){
   a.pairs??=[];
   if(a.pairs.length<32&&!a.pairs.some(x=>x.fp===fp&&x.name===name))a.pairs.push({fp,name});
 }
}
let cached;
function catalog(home){
 if(cached&&cached.home===home&&Date.now()-cached.at<60000)return cached.items;
 const items=[];
 try{
   const file=path.join(home,'models_cache.json');
   if(fs.statSync(file).size>8*1024*1024)throw Error('size');
   const list=JSON.parse(fs.readFileSync(file,'utf8')).models;
   for(const m of list){
     const n=m.context_window,p=m.effective_context_window_percent;
     if(!model(m.slug)||!Number.isSafeInteger(n)||n<=0)continue;
     items.push({model:m.slug,limit:n,effective:p>0&&p<=100?Math.floor(n*p/100):n});
   }
 }catch{}
 cached={home,at:Date.now(),items};return items;
}
function inspect(a,hist,home){
 const latest=a.lastResponse,fp=latest?.fp||null,reported=latest?.name||null;
 const matches=new Set();let count=0,previous=null;
 if(!a.sub)for(const b of hist){
   if(b===a||b.end>a.start||b.status!=='done'||b.model==='codex-auto-review')continue;
   if(!previous&&b.model===a.model&&b.lastResponse?.fp)previous=b.lastResponse.fp;
   if(!fp)continue;
   const paired=(b.pairs||[]).filter(x=>x.fp===fp);
   if(paired.length){count++;for(const x of paired)matches.add(x.name)}
 }
 const models=catalog(home),limit=a.contextLimit||null;
 const options=limit?models.filter(x=>x.limit===limit||x.effective===limit):[];
 const known=models.find(x=>x.model===a.model);
 const compatibility=limit&&known?options.some(x=>x.model===a.model):null;
 const changed=!!a.fpChanged||!!(fp&&previous&&previous!==fp);
 let state='unknown';
 if(reported)state=!a.model?'reported':reported===a.model?'same':'different';
 else if(a.rerouted)state='route';
 else if(fp)state=matches.size===1?'associated':matches.size>1?'ambiguous':'unseen';
 return {state,reported,fp,at:latest?.at||a.routeAt||null,changed,route:a.routeTo||null,
   rerouted:!!a.rerouted,priorDifferent:!!a.modelMismatch,matchCount:count,matches:[...matches].slice(0,5),
   context:limit,compatible:compatibility,compatibleCount:models.length&&limit?options.length:null};
}
module.exports={observe,inspect};
