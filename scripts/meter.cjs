'use strict';
const fs=require('node:fs'), path=require('node:path'),os=require('node:os');
const http=require('node:http');
const home=process.env.CODEX_HOME||path.join(os.homedir(),'.codex');
const analytics=require('./analytics.cjs'),quotaApi=require('./quota.cjs');
const records=new Map(),diag=require('./diagnostics.cjs');
const threadKey=id=>require('node:crypto').createHash('sha256').update(id.toLowerCase()).digest('hex').slice(0,20);
const defaultKey=process.env.CODEX_THREAD_ID?threadKey(process.env.CODEX_THREAD_ID):'';
function track(state,t,p){
  state.turns??=[];
  if(p.type==='task_started'){
    if(state.turns[0]?.id===p.turn_id&&p.turn_id)return;
    if(state.turns[0]&&!state.turns[0].end){
      const old=state.turns[0];old.end=old.points.at(-1)?.t||old.start;old.status='incomplete';
    }
    state.turns.unshift({id:p.turn_id,start:t,end:0,status:'live',spans:[],points:[],out:0,tools:false});

  }else{
    const a=state.turns.find(x=>!p.turn_id||x.id===p.turn_id);
    if(a){if(Number.isFinite(p.time_to_first_token_ms)&&p.time_to_first_token_ms>=0)a.ttft=p.time_to_first_token_ms;a.end=t;a.status=p.type==='task_complete'?'done':'aborted'}
  }
}
function expose(s){
  return (s?.turns||[]).slice(0,2).map(({start,end,points,status})=>({start,end,points,status}));
}
const host='127.0.0.1',port=47683, origin='http://'+host+':'+port;
const zero=()=>({i:0,c:0,o:0,n:0});
function add(a,b){for(const k of ['i','c','o','n']) a[k]+=b[k]}
const identity=require('./identity.cjs');
function token(state,e){
  const t=Date.parse(e.timestamp);
  const notice=e.method==='model/rerouted'||e.type==='model/rerouted';
  const params=e.params||e.payload;
  if(notice&&(!params?.turnId||params.threadId&&params.threadId!==state.tid))return;
  const p=notice?{...params,type:'model/rerouted'}:e.payload;
  if(!Number.isFinite(t)||!p)return;
  if(e.type==='session_meta'){
    state.account=p.creator_account_id?threadKey(String(p.creator_account_id)):null;
    state.place=threadKey(p.cwd||'unknown').slice(0,6);
    state.parent=p.parent_thread_id?threadKey(p.parent_thread_id):null;
    state.sub=!!p.parent_thread_id||!!p.source?.subagent;
    return;
  }
  if(e.type==='turn_context'){
    state.model=typeof p.model==='string'&&/^[a-zA-Z0-9._:-]{1,80}$/.test(p.model)?p.model:'未标明';
    const a=state.turns?.[0];
    if(a&&!a.end&&(!p.turn_id||p.turn_id===a.id)){a.model=diag.safe(p.model);a.effort=diag.safe(p.effort);a.tier=diag.tier(p.service_tier)}
    return;
  }
  if(!notice&&e.type!=='event_msg')return;
  if(p.type==='task_started'){
   track(state,t,p);
   identity.observe(state.turns?.[0],p,t);
   return;
  }
  const turnRef=state.turns?.[0];
  if(p.type==='model/rerouted'&&p.threadId&&p.threadId!==state.tid)return;
  identity.observe(turnRef,p,t);
  if(['task_complete','turn_aborted'].includes(p.type))return track(state,t,p);
  if(p.type!=='token_count'){
   const a=state.turns?.[0];
   if(a&&!a.end&&p.type==='item_completed'&&Number.isFinite(p.started_at_ms)&&Number.isFinite(p.completed_at_ms)){
     const kind=p.item?.type;
     const role=/ToolCall|CommandExecution|FileChange|Search|ImageView|ImageGeneration|^Extension$/.test(kind)?'tool':/Reasoning|AgentMessage/.test(kind)?'model':null;
     if(role&&p.started_at_ms>=a.start-250&&p.completed_at_ms>=p.started_at_ms){
       a.spans.push([p.started_at_ms,p.completed_at_ms,role]);if(role==='tool')a.tools=true;
     }
   }
   if(p.type==='item_completed')return diag.mark(a,p);
   return;
  }
  const l=p.rate_limits;
  if(l&&(!l.limit_id||l.limit_id==='codex')&&t>=(state.quota?.at||0)){
    const windows=[l.primary,l.secondary].filter(q=>q&&Number.isFinite(q.used_percent)&&q.window_minutes>0).map(q=>({pct:Math.max(0,Math.min(100,100-q.used_percent)),minutes:Number(q.window_minutes),reset:Number(q.resets_at)*1000||0}));
    if(windows.length){state.quota={at:t,windows,source:'log'};(state.history??=[]).push(state.quota)}
  }
  const u=p.info?.total_token_usage;
  if(!u||!Number.isSafeInteger(u.total_tokens))return;
  const last=state.last;
  if(last?.total_tokens===u.total_tokens)return;
  const prev=last&&last.total_tokens<u.total_tokens?last:null;
  const diff=k=>Math.max(0,(Number(u[k])||0)-(Number(prev?.[k])||0));
  const i=diff('input_tokens'),o=diff('output_tokens'),c=Math.min(i,diff('cached_input_tokens'));
  state.last=u;
  if(!i&&!o)return;
  const turn=state.turns?.[0];
  const point={t,i,c,o,r:Math.min(o,diff('reasoning_output_tokens')),model:state.model};
  (state.points??=[]).push(point);
  if(turn&&!turn.end&&t>=turn.start){turn.out+=o;turn.points.push(point)}
  const key=Math.floor(t/3600000)+'|'+state.model;
  const row=state.rows[key]??={...zero(),model:state.model,t};
  row.t=Math.max(row.t,t);add(row,{i,c,o,n:1});
}
// Read only complete lines. Ignore chat bodies, tool output and binary attachments.
function scan(file,state){
  const fd=fs.openSync(file,'r');
  try{
    const stat=fs.fstatSync(fd);
    if(!state||state.ino!==stat.ino||state.offset>stat.size)state={offset:0,ino:stat.ino,model:'未标明',rows:{}};
    state.tid=path.basename(file).match(/([a-f0-9-]{36})\.jsonl$/i)?.[1];
    const buf=Buffer.allocUnsafe(256*1024);
    let pos=state.offset,head=Buffer.alloc(0),skip=false;
    while(pos<stat.size){
      const n=fs.readSync(fd,buf,0,Math.min(stat.size-pos,buf.length),pos);
      if(!n)break;
      let start=0;
      while(start<n){
        let end=buf.subarray(0,n).indexOf(10,start);
        const done=end>=0;if(!done)end=n;
        if(!skip){
          const part=buf.subarray(start,end);
          if(head.length+part.length>2*1024*1024)skip=true;
          else if(head.length)head=Buffer.concat([head,part]);
          else head=done?part:Buffer.from(part);
          if(!skip&&(head.length>=180||done)){
            const prefix=head.toString('utf8',0,180);
            if(!/"(?:session_meta|turn_context|token_count|task_started|task_complete|turn_aborted|item_completed|model_reroute|model_rerouted|model\/rerouted|response_completed|response\.completed|raw_response_completed)"/.test(prefix))skip=true;
          }
        }
        if(done){
          if(!skip&&head.length){try{token(state,JSON.parse(head.toString('utf8')))}catch{state.errors=(state.errors||0)+1}}
          state.offset=pos+end+1;head=Buffer.alloc(0);skip=false;
        }
        start=end+1;
      }
      pos+=n;
    }
    return state;
  }finally{fs.closeSync(fd)}
}
function collect(){
  const files=new Map();let errors=0;
  function visit(dir){
    let ls;try{ls=fs.readdirSync(dir,{withFileTypes:true})}catch(e){if(e.code!=='ENOENT')errors++;return}
    for(const f of ls){
      const file=path.join(dir,f.name);
      if(f.isDirectory())visit(file);
      if(f.isFile()&&/^rollout-.*\.jsonl$/i.test(f.name)&&!files.has(f.name))files.set(f.name,file);
    }
  }
  visit(path.join(home,'sessions'));visit(path.join(home,'archived_sessions'));
  for(const file of records.keys())if(!files.has(file))records.delete(file);
  let quota=null;const rows=[];
  for(const [name,file] of files){
    let s=records.get(name);
    try{
      if(!s||fs.statSync(file).size!==s.offset){s=scan(file,s);records.set(name,s)}
    }catch{errors++}
    if(!s)continue;
    const tid=name.match(/([a-f0-9-]{36})\.jsonl$/i)?.[1];
    if(!tid)continue;
    s.tid=tid;s.key=threadKey(tid);
    errors+=s.errors||0;
    if(s.quota&&(!quota||s.quota.at>quota.at))quota=s.quota;
    rows.push(...Object.values(s.rows));
  }
  return {at:Date.now(),quota,errors,rows,files:files.size};
}
function taskData(key,full=false){
  if(!key)return [];
  for(const [name,s] of records){
    const id=name.match(/([a-f0-9-]{36})\.jsonl$/i)?.[1];
    if(id&&threadKey(id)===key)return full?{tasks:expose(s),diagnostics:diag.report(s,records,id,home)}:expose(s);
  }
  return [];
}
function serve(){
  const manual=process.env.TOKEN_MONITOR_MANUAL==='1';
  let active=Date.now(),snap,store,stop,shutdown=false,release;
  const watchers=new Set();
  let official=null,cache=new Map(),lastScan=0;
  function enable(){
    if(store)return;
    store=quotaApi.history(path.join(process.env.LOCALAPPDATA||os.homedir(),'CodexTokenMonitor'));
    stop=quotaApi.start(q=>{if(shutdown)return;official=q;cache.clear();if(q.account)store.save(q.account,[q])});
  }
  function finish(){
    if(shutdown)return;
    shutdown=true;clearTimeout(release);
    for(const client of watchers)client.end('data: stopped\n\n');
    stop?.();store?.close();server.close();
    setTimeout(()=>process.exit(0),500).unref();
  }
  process.once('SIGTERM',finish);process.once('SIGINT',finish);process.on('exit',()=>{if(!shutdown)stop?.()});
  const server=http.createServer((req,res)=>{
    const h=req.headers;
    res.setHeader('Cache-Control','no-store');
    res.setHeader('Content-Security-Policy',"default-src 'none'; style-src 'unsafe-inline'; script-src 'self'; connect-src 'self'; img-src data:; frame-ancestors 'none'; base-uri 'none'");
    res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('Referrer-Policy','no-referrer');
    res.setHeader('Cross-Origin-Resource-Policy','same-origin');
    if(h.host!==host+':'+port||(h.origin&&h.origin!==origin)){res.writeHead(403);return res.end()}
    if(shutdown){res.writeHead(503);return res.end()}
    if(req.method==='POST'&&h['x-token-monitor']==='local'&&(!h['sec-fetch-site']||h['sec-fetch-site']==='same-origin')){
      if(req.url==='/stop'){
        res.setHeader('Connection','close');res.end('stopping');finish();return;
      }
      if(req.url==='/release'&&manual){
        clearTimeout(release);release=setTimeout(finish,2500);res.end('ok');return;
      }
    }
    if(req.method!=='GET'){res.writeHead(403);return res.end()}
    if(req.url==='/lifecycle'&&h['sec-fetch-site']==='same-origin'){
      clearTimeout(release);active=Date.now();
      res.writeHead(200,{'Content-Type':'text/event-stream'});res.write(': ready\n\n');
      watchers.add(res);res.once('close',()=>watchers.delete(res));return;
    }
    if(req.url==='/idle'&&h['x-token-monitor']==='local'){active=Date.now();res.end('ok');return}
    function send(type,data){
      if(type==='application/json'&&data.length>10000&&/\bgzip\b/.test(h['accept-encoding']||'')){
        data=require('node:zlib').gzipSync(data,{level:1});res.setHeader('Content-Encoding','gzip');res.setHeader('Vary','Accept-Encoding')
      }
      res.writeHead(200,{'Content-Type':type+'; charset=utf-8'});res.end(data)}
    try{
      if(req.url==='/health')return send('text/plain','token-monitor-v4');
      if(req.url==='/')return send('text/html',fs.readFileSync(path.join(__dirname,'panel.html')));
      if(req.url==='/panel.css')return send('text/css',fs.readFileSync(path.join(__dirname,'panel.css')));
      if(req.url==='/tray'&&h['x-token-monitor']==='local'){
        enable();active=Date.now();
        if(!snap||active-lastScan>1300){snap=collect();lastScan=active;cache.clear()}
        const acc=official?.account||[...records.values()].find(s=>s.key===defaultKey)?.account;
        const most=[...records.values()].filter(s=>s.account===acc&&s.quota).map(s=>s.quota).concat(official?.account===acc&&official?[official]:[]).sort((a,b)=>b.at-a.at)[0];
        return send('application/json',JSON.stringify({windows:most?.windows||[],at:most?.at,thread:defaultKey}));
      }
      if(req.url==='/panel.js')return send('text/javascript',fs.readFileSync(path.join(__dirname,'panel.js')));
      if(req.url==='/usage'&&h['x-token-monitor']==='local'&&(!h['sec-fetch-site']||h['sec-fetch-site']==='same-origin')){
        enable();active=Date.now();
        if(!snap||active-lastScan>1300){snap=collect();lastScan=active;cache.clear()}
        const key=h['x-monitor-thread']||defaultKey;
        const account=h['x-monitor-account']||'';
        const k=key+':'+account;
        if(!cache.has(k)){
          if(cache.size>=3)cache.clear();
          cache.set(k,JSON.stringify(analytics.snapshot(records,key,account,home,official,store,snap)));
        }
        return send('application/json',cache.get(k));
      }
      res.writeHead(404);res.end();
    }catch{res.writeHead(500);res.end()}
  });
  server.on('error',e=>{console.error(e.code);process.exit(1)});
  server.listen(port,host,()=>console.log(origin+'/'));
  setInterval(()=>{if(Date.now()-active>(manual?120000:900000))finish()},30000).unref();
}
if(require.main===module){
  if(process.argv.includes('--check')){
    const s=collect(),out=zero();for(const row of s.rows)add(out,row);
    console.log({files:s.files,errors:s.errors,rows:s.rows.length,...out,total:out.i+out.o,quota:s.quota?.windows});
  }else serve();
}
module.exports={token,scan,collect,taskData,threadKey,expose,records};
