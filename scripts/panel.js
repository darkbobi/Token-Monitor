'use strict';
const $=s=>document.getElementById(s);
const safe=x=>String(x??'—').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
const n=x=>Number.isFinite(x)?x.toLocaleString('en-US',{maximumFractionDigits:0}):'—';
const dec=x=>Number.isFinite(x)?x.toFixed(1):'—';
const compact=x=>!Number.isFinite(x)?'—':x>=1e8?(x/1e8).toFixed(2)+' 亿':x>=1e4?(x/1e4).toFixed(1)+' 万':n(x);
const pad=x=>String(x).padStart(2,'0'),clock=(t,seconds=false)=>{const d=new Date(t);return pad(d.getHours())+':'+pad(d.getMinutes())+(seconds?':'+pad(d.getSeconds()):'')};
const date=t=>{const d=new Date(t);return (d.getMonth()+1)+'/'+d.getDate()};
const stamp=t=>t?date(t)+' '+clock(t):'—';
const local=t=>{const d=new Date(t);return [d.getFullYear(),pad(d.getMonth()+1),pad(d.getDate())].join('-')};
const duration=x=>{if(!Number.isFinite(x))return '—';let v=Math.max(0,Math.floor(x/1000)),days=Math.floor(v/86400);return (days?days+'天 ':'')+(v>=3600?pad(Math.floor(v/3600)%24)+':':'')+pad(Math.floor(v/60)%60)+':'+pad(v%60)};
const sec=t=>Number.isFinite(t)?(t/1000).toFixed(2)+' 秒':'—';
const pct=x=>Number.isFinite(x)?dec(x)+'%':'—';
const delta=(v,b)=>b>0&&Number.isFinite(v)?(v/b-1)*100:null;
const change=d=>d==null?'—':(d>0?'+':'')+pct(d);
const sum=(a,k)=>a.reduce((s,r)=>s+(r[k]||0),0);
const total=a=>sum(a,'i')+sum(a,'o');
const C=['var(--accent)','var(--violet)','var(--sky)','#e2a05a','#d97c9c','#85929e'];
const paths=['M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z','M2 13h5l3-10 4 18 3-10 2 2h3','M12 2v10h10A10 10 0 1 1 12 2M16 2v6h6a9 9 0 0 0-6-6','M9 5h12M9 12h12M9 19h12M3 5h1M3 12h1M3 19h1','M2 8q10-9 20 0M5 12q7-6 14 0M8 16q4-3 8 0M12 20h.1','M3 7h6m4 0h8M3 17h10m4 0h4M9 4h4v6H9zM13 14h4v6h-4z','M20 10a8 8 0 1 0-1.5 7M20 4v6h-6','M4 4h16v16H4zM14 4v16','M4 10V4h6M14 4h6v6M4 14v6h6M14 20h6v-6'];
const icon=i=>'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="'+paths[i]+'"/></svg>';
const pages=['总览','性能','额度','任务','网络','设置'];
const defaults={theme:'auto',refresh:2,amber:30,red:50,streak:3,mini:false,precision:false};
let prefs={...defaults};try{Object.assign(prefs,JSON.parse(localStorage.monitor2||'{}'))}catch{}
let data,tab=0,which=0,acct='',taskId='',scope='day',netSpan='1',search='',model='',sub='main',from='',to='',paused=false,busy=false,pendingRefresh=false,last='',pinnedBar=null;
let drawKey='',lastCheck=0;
const thread=location.hash.slice(1).match(/^[a-f0-9]{20}$/)?.[0]||'';
const fmt=x=>prefs.precision?n(x):compact(x);
const store=()=>{try{localStorage.monitor2=JSON.stringify(prefs)}catch{}};
const title=(name,extra='')=>'<div class="between"><h2>'+name+'</h2>'+extra+'</div>';
const link=(name,i)=>'<button class="link" data-tab="'+i+'">'+name+' ↗</button>';
const chip=(t,c='')=>'<span class="chip '+c+'">'+safe(t)+'</span>';
const row=(a,b)=>'<div class="between gap"><small>'+a+'</small><b>'+b+'</b></div>';
const note=t=>'<p class="hint gap">'+t+'</p>';
const tip=t=>'<div class="tip mt">'+t+'</div>';
const seg=(key,options,cur)=>'<div class="seg">'+options.map(([k,v])=>'<button data-'+key+'="'+k+'" aria-pressed="'+(String(k)===String(cur))+'" class="'+(String(k)===String(cur)?'active':'')+'">'+v+'</button>').join('')+'</div>';
const select=(id,list,current,label)=>'<select id="'+id+'" aria-label="'+label+'">'+list.map(([k,v])=>'<option value="'+safe(k)+'"'+(current===k?' selected':'')+'>'+safe(v)+'</option>').join('')+'</select>';
const stats=list=>'<div class="stats mt '+(list.length===4?'four':list.length===3?'three':'')+'" style="--n:'+list.length+'">'+list.map(([label,value,color='',help=''])=>'<div title="'+safe(help)+'"><small>'+label+'</small><b class="'+color+'">'+value+'</b></div>').join('')+'</div>';
const table=(heads,rows,id='rows')=>rows.length?'<div class="tablebox" id="'+id+'"><table><thead><tr>'+heads.map(x=>'<th>'+x+'</th>').join('')+'</tr></thead><tbody>'+rows.map(r=>'<tr>'+r.map(c=>'<td>'+c+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>':'<p class="empty">此范围暂无记录</p>';
const track=(v,c)=>'<div class="track"><i style="background:'+c+';width:'+Math.max(0,Math.min(100,v))+'%"></i></div>';
function spark(values,color=C[0]){
 if(!values.length)return '<div class="empty">等待新数据</div>';
 let v=values.length===1?[values[0],values[0]]:values,hi=Math.max(1,...v);
 let shape=v.map((x,j)=>(j?'L':'M')+(j*500/(v.length-1)).toFixed(1)+' '+(83-x*75/hi).toFixed(1)).join(' ');
 return '<svg class="spark" viewBox="0 0 500 88" preserveAspectRatio="none" aria-label="趋势图" style="color:'+color+'"><defs><linearGradient id="fade" x1="0" y1="0" x2="0" y2="1"><stop stop-color="currentColor" stop-opacity=".27"/><stop offset="1" stop-color="currentColor" stop-opacity=".015"/></linearGradient></defs><path d="M0 12H500 M0 47H500 M0 83H500" stroke="var(--line)" stroke-dasharray="3 4"/><path d="'+shape+' L500 84H0Z" fill="url(#fade)"/><path d="'+shape+'" stroke="currentColor" fill="none" stroke-width="2.2" stroke-linejoin="round" vector-effect="non-scaling-stroke"/></svg>'
}
function bars(values,labels,id,base=0,suffix=''){
 const hi=Math.max(...values,1),ticks=new Set([0,1,2,3].map(j=>Math.round((values.length-1)*j/3)));
 if(!values.length)return note('暂无可比较样本');
 return '<div class="bars">'+values.map((v,i)=>{
  const tx=labels[i]+' · '+(suffix?dec(v)+suffix:n(v)+' tokens');
  return '<button aria-label="'+safe(tx)+'" title="'+safe(tx)+'" data-bar="'+safe(tx)+'" data-caption="'+id+'"><i class="'+(!v?'emptybar':'')+'" style="height:'+Math.max(1,v/hi*100)+'%"></i></button>'
 }).join('')+(base?'<span class="reference" style="bottom:'+base/hi*100+'%"></span>':'')+'</div><div class="axis">'+[...ticks].map(i=>'<span>'+safe(labels[i])+'</span>').join('')+'</div><div class="muted gap" id="'+id+'">'+safe(pinnedBar?.id===id?pinnedBar.label:'峰值 '+labels[values.indexOf(Math.max(...values))]+' · '+(suffix?dec(Math.max(...values))+suffix:n(Math.max(...values))+' tokens'))+'</div>'
}
function current(){
 const here=data.tasks.filter(t=>t.current);
 return here[which]||here[0]||data.tasks.find(t=>t.id===data.focus)
}
function health(t,d){
 const cut=a=>a<=-prefs.red?2:a<=-prefs.amber?1:0;
 let count=0,severe=0;
 for(const v of d.changes||[]){
  if(v==null||cut(v)===0)break;
  count++;if(cut(v)===2)severe++;else severe=-100
 }
 if(severe>=prefs.streak)return ['持续大幅降速','bad'];
 if(count>=prefs.streak)return ['持续降速','warn'];
 if(d.identity?.state==='different'||d.identity?.rerouted)return ['查看模型记录','warn'];
 if(d.flags.length)return ['配置有变化','warn'];
 if(d.samples<5)return ['基准积累中','muted'];
 if(d.delta!=null&&cut(d.delta)>0)return ['本轮偏慢','warn'];
 return ['未触发预警','']
}
function status(t){return {live:'进行中',done:'已完成',aborted:'已中止',incomplete:'记录不完整',stale:'长时间无更新'}[t.status]||'—'}
function modelLine(t){return '<div class="tags"><b>'+safe(t.model)+'</b>'+chip(t.effort||'推理未知','muted')+chip(t.tier||'档位未知','muted')+'</div>'}
function liveLine(t,d){
 const end=t.end||data.at,len=Math.max(1,Math.min(300000,t.elapsed)),start=end-len,win=Math.min(30000,len);
 const points=Array.from({length:81},(_,i)=>{
    let t1=start+len*i/80;
    return sum(d.requests.filter(x=>x.at<=t1&&x.at>t1-win),'o')*1000/win
 });
 return spark(points)+'<div class="axis"><span>'+clock(start,true)+'</span><span>输出趋势 · 含等待</span><span>'+clock(end,true)+'</span></div>'
}
function pick(t){
 const enabled=data.tasks.filter(v=>v.current).length>1;
 return '<div class="between">'+(t?modelLine(t):'<b>本机汇总</b>')+(enabled?seg('which',[[0,'本轮'],[1,'上一轮']],which):chip('最近任务','muted'))+'</div>'
}
function spanRows(){
 const now=new Date(data.at),begin=new Date(local(now)+'T00:00:00');
 if(scope==='week')begin.setDate(begin.getDate()-6);
 if(scope==='month')begin.setDate(1);
 const short=scope==='day',k=short?24:scope==='week'?7:now.getDate();
 const a=data.rows.filter(r=>r.t>=+begin),vals=Array(k).fill(0);
 const labels=vals.map((_,i)=>short?pad(i)+':00':date(+begin+i*86400000));
 for(const r of a){const i=short?new Date(r.t).getHours():Math.floor((r.t-begin)/86400000);if(i>=0&&i<k)vals[i]+=r.i+r.o}
 return {a,vals,labels}
}
function breakdown(a){
 const groups=new Map();for(const r of a)groups.set(r.model,(groups.get(r.model)||0)+r.i+r.o);
 const arr=[...groups].sort((x,y)=>y[1]-x[1]);
 return '<div class="track mt">'+arr.map(([m,v],i)=>'<i style="flex:'+v+';background:'+C[i%C.length]+'"></i>').join('')+'</div>'+arr.map(([m,v],i)=>'<div class="item"><i class="dot" style="background:'+C[i%C.length]+'"></i><span>'+safe(m)+'</span><b>'+n(v)+'</b><small>'+pct(v*100/total(a))+'</small></div>').join('')
}
function volume(v){
 if(v==null||!Number.isFinite(v))return '—';
 if(prefs.precision)return n(Math.round(v));
 return compact(v);
}
const weeklyWindow=()=>data.windows.find(x=>x.minutes===10080&&x.reset>data.at);
function dial(v){
 const segments=Array.from({length:72},(_,i)=>'<path d="M80 7V17" stroke="'+(i*100/72<v?'var(--accent)':'var(--gaugeBase)')+'" stroke-width="3" stroke-linecap="round" transform="rotate('+(i*5)+' 80 80)"/>').join('');
 return '<div class="dial"><svg aria-hidden="true" viewBox="0 0 160 160">'+segments+'</svg><div><b>'+v+'<em>%</em></b><small>周额度剩余</small></div></div>';
}
function weeklyHero(w,detail=false){
 const h=data.windows.find(v=>v.minutes===300&&v.reset>data.at);
 const linkTo=detail?link('返回总览',0):link('预测依据',2);
 const short=h?'<div class="shortrow"><span>5 小时剩余</span><b>'+h.pct+'%</b>'+track(h.pct,C[2])+'<small>'+stamp(h.reset)+' 重置</small></div>':'';
 if(!w)return '<section class="weekCard">'+title('整周 Token 预估',linkTo)+note('等待本周期的额度快照。当前没有可用的周额度记录。')+short+'</section>';
 const count=w.samples+(w.hasHistory&&w.weight<1?w.history.count:0);
 const badge=w.unit?chip(w.basis+' · '+count+' 组','muted'):'';
 const reset='<div class="between expiry"><span>'+stamp(w.reset)+' 重置</span><span data-clock="'+w.reset+'"></span></div>';
 const confidence=w.unit?'<span class="'+(!w.recent||w.samples<3?'warn':'muted')+'">可信度 · '+w.reliability+'</span>':'<span class="muted">等待额度变化</span>';
 return '<section class="weekCard">'+
 '<div class="between"><div class="flex"><h2>整周 Token 预估</h2>'+badge+'</div>'+linkTo+'</div>'+
 '<div class="weekBody"><div class="weekLead">'+
 '<div class="weekNumber" title="'+(w.full?n(Math.round(w.full)):'')+'">'+(w.full?'<em>约</em>'+volume(w.full):'待估算')+'</div>'+
 '<div class="weekNote">'+confidence+'<small>含缓存输入</small></div>'+
 '<div class="weekFacts"><div><small>预计还可用</small><strong class="good">'+volume(w.left)+'</strong></div><div><small>本周本机已用</small><strong>'+volume(w.total)+'</strong></div></div>'+
 '</div><div class="meterArea">'+dial(w.pct)+reset+'</div></div>'+
 '<div class="shortBox">'+short+'<div class="source"><span>'+(w.source==='official'?'官方快照':'日志快照')+' · '+stamp(w.at)+'</span><span>'+(w.recent?'百分比为记录值，Token 为估算':'快照超过 1 小时')+'</span></div></div></section>';
}
function rhythm(w){
 if(!w)return '';
 const elapsed=Math.max(0,Math.min(100,100*(data.at-w.start)/604800000)),used=100-w.pct;

 const timeLeft=(w.reset-data.at)/86400000;
 const timeWindow=timeLeft<1?'重置前还可用':'到重置前，平均每天可用';
 const dailyVal=timeLeft<1?w.left:w.daily;
 const stable=w.eta!=null;
 const shortage=w.eta<w.reset&&stable;
 const label=!w.pct?'额度已用完':!stable?'观察中':shortage?'消耗偏快':'可用到重置';
 const detail=!w.pct?'等待周额度重置。':!w.recent?'快照较旧，更新时间不足以判断当前节奏。':shortage?'按已观察到的消耗速度，预计 '+stamp(w.eta)+' 用完。':stable?'按本周平均速度推算，可用到下次重置。':'记录满 6 小时且消耗达到 3 个百分点后，再判断能否用到重置。';
 return '<section class="pace">'+title('用量节奏',chip(label,!w.pct||shortage?'warn':stable?'':'muted'))+
 '<div class="paceMetric"><small>'+timeWindow+' · 估算</small><div class="major">'+volume(dailyVal)+' <small>Token</small></div></div>'+
 '<div class="paceBars">'+row('本周时间已过',pct(elapsed))+track(elapsed,C[1])+row('周额度已用',pct(used))+track(used,C[0])+'</div>'+
 '<div class="paceFoot">'+note(detail)+'</div></section>';
}
function evidence(t,d){
 const v=d.identity||{state:'unknown',matches:[]};
 const name=safe(v.reported||v.route||t.model||'未知');
 const labels={
  same:'返回标识一致',different:'返回标识不同',reported:'已记录返回标识',
  route:'记录到重路由',associated:'仅有历史关联',ambiguous:'指纹对应多个标识',
  unseen:'首次见到此指纹',unknown:'实际模型未确认'
 };
 const status=labels[v.state]||labels.unknown;
 const tone=v.state==='same'?'':v.state==='different'||v.rerouted||v.changed?'warn':'muted';
 return {v,name,status,tone};
}
function modelStrip(t,d){
 const {v,name,status,tone}=evidence(t,d);
 return '<button class="idStrip" data-tab="1" title="查看模型证据和指纹记录"><span><small>'+(v.reported?'返回':v.route?'路由目标':'请求')+'</small><b>'+name+'</b></span><span class="'+(tone||'good')+'">'+status+' · 指纹 ↗</span></button>';
}
function identityPanel(t,d){
 const {v,name,status,tone}=evidence(t,d);
 const hint=v.reported?'响应元数据直接记录了模型名。名称不同可能来自别名、版本或路由变化。':
   v.rerouted?'客户端记录到了路由变化。尚未收到路由后的模型返回标识。':
   v.fp?'目前只有后端配置指纹。历史关联可以帮助比较，但无法仅凭指纹确定模型。':
   '本轮没有可用的主模型响应标识或系统指纹。请求配置、速度和上下文长度都无法单独确认实际模型。';
 const association=v.matches.length?v.matches.map(safe).join('、')+'（'+v.matchCount+' 个历史任务）':v.fp?'暂无已配对记录':'无指纹可比较';
 const context=v.context?n(v.context)+' tokens':'未提供';
 const spec=v.compatible==null?'无法对照':v.compatible?'与请求规格相符':'与目录规格不同';
 return '<section class="ident">'+title('模型指纹',chip(status,tone))+
 '<div class="idGrid"><div>'+row('请求模型',safe(t.model||'未记录'))+row('响应模型',safe(v.reported||'未提供'))+
 row('路由目标',safe(v.route||(v.rerouted?'记录到变更':'未记录')))+
 row('请求 / 返回档位',safe(t.tier||'未知')+' / '+safe(d.reportedTier||'未提供'))+
 '</div><div>'+row('系统指纹','<span class="mono">'+safe(v.fp||'未提供')+'</span>')+
 row('同指纹历史关联',association)+row('上下文窗口',context)+row('本机目录对照',spec+(v.compatibleCount>1?' · '+v.compatibleCount+' 个标识相符':''))+'</div></div>'+
 tip((v.changed?'<strong>观察到指纹变化。</strong> 后端配置可能有更新。<br>':'')+hint)+
 '<details><summary>如何判断当前使用的模型</summary>'+
 note('按本轮主响应的 model 和 system_fingerprint 字段比对。只用同账号历史中同一个响应同时出现的指纹与返回名称建立关联。自动审查记录不参与比对。')+
 note('上下文窗口来自本机日志，与本机模型目录的标称值或有效值比较。不同模型可以共用窗口规格，配置也可以覆盖它。')+
 note('指纹描述后端配置，不保证模型唯一性。'+(v.at?'最近一次主响应或路由记录于 '+stamp(v.at)+'。':''))+'</details></section>';
}

function taskHero(t,d){
 if(!t)return '<section class="speed">'+title('任务速度')+note('等待本机出现第一条任务用量记录。')+'</section>';
 const running=t.status==='live',end=t.end||data.at,win=Math.max(1,Math.min(60000,t.elapsed));
 const recent=d.requests.filter(r=>r.at>end-win-1);
 const rate=running?sum(recent,'o')*1000/win:t.rate,perM=running?total(recent)*60000/win:(t.input+t.output)*60000/Math.max(t.elapsed,1);
 const controls=data.tasks.filter(v=>v.current).length>1?seg('which',[[0,'本轮'],[1,'上一轮']],which):chip(t.current?'本轮':'最近任务','muted');
 return '<section class="speed">'+title(running?'近 60 秒输出均速':'任务全程输出均速',controls)+
 '<div class="between speedValue"><div class="metric">'+(t.n?dec(rate):'—')+'<small>tokens/s</small></div>'+chip(...health(t,d))+'</div>'+
 modelStrip(t,d)+'<div class="between speedModel gap"><small>推理 '+safe(t.effort)+' · '+safe(t.tier)+'</small><small>'+status(t)+' · '+duration(t.elapsed)+'</small></div>'+
 '<div class="grow gap">'+liveLine(t,d)+'</div>'+
 stats([['扣工具估速',dec(t.active)+'<small style="display:inline"> t/s</small>','good'],['用量 / 分钟',compact(perM),'',n(perM)],['任务累计',compact(t.input+t.output),'',n(t.input+t.output)]])+
 '<div class="between gap"><small>全程速度含工具与等待</small>'+link('性能明细',1)+'</div></section>';
}
function overview(t,d){
 const w=weeklyWindow();
 if(prefs.mini)return weeklyHero(w)+taskHero(t,d)+'<button data-action="compact">展开完整面板</button>';
 const {a,vals,labels}=spanRows(),i=sum(a,'i'),c=sum(a,'c'),o=sum(a,'o');
 const events=data.network?.filter(x=>x.t>=data.at-3600000);
 const net=events?['403','连接失败','重试'].map((label,j)=>label+' '+events.filter(x=>x.values[j]).length).join(' · '):'日志不可用';
 return '<div class="front">'+weeklyHero(w)+taskHero(t,d)+rhythm(w)+
 '<section class="usage">'+title('本机用量',seg('scope',[['day','今天'],['week','近 7 天'],['month','本月']],scope))+
 '<div class="major gap">'+n(total(a))+' <small>tokens</small></div>'+bars(vals,labels,'dayTip')+
 breakdown(a)+note('输入缓存命中率 '+(i?pct(100*c/i):'—')+' · 输出 '+n(o))+
 '<details><summary>输入与缓存明细</summary>'+stats([['未缓存输入',n(i-c)],['命中缓存',n(c)],['推理输出',n(sum(a,'r'))]])+note('缓存命中率指输入 Token 中重复利用的占比，与电脑内存占用无关。推理已计入输出。')+'</details></section></div>'+
 '<section class="between"><span>近一小时 <small> · '+net+'</small></span>'+link('网络诊断',4)+'</section>';
}
function quotaPage(){
 const w=weeklyWindow();
 if(!w)return weeklyHero(null,true);
 const steps=w.steps.slice().reverse();
 const points=w.current,prior=w.history;
 const fraction=Math.round(w.weight*100),history=w.hasHistory?100-fraction:0;
 const line=(label,sample,share)=>'<div class="evline"><span>'+label+'<small>'+sample.count+' 个区间 · '+sample.points+' 个百分点</small></span><b>'+volume(sample.unit)+'</b><span>'+share+'%</span></div>';
 const blend=w.unit?'<div class="mix"><div class="track"><i style="width:'+fraction+'%;background:var(--accent)"></i><i style="width:'+history+'%;background:var(--violet)"></i></div><div class="between"><small class="good">本周 '+fraction+'%</small><small class="violet">历史 '+history+'%</small></div></div>':'';
 const info='<section class="basis">'+title('整周预估怎么算',chip(w.unit?w.basis:'样本不足','muted'))+
 '<div class="evline captions"><span>记录范围</span><span>每 1% 用量</span><span>权重</span></div>'+
 line('本周期',points,fraction)+line('历史周期',prior,history)+blend+
 (w.unit?tip('<strong>'+volume(w.unit)+' × 100 ≈ '+volume(w.full)+' Token</strong><br>余量按每 1% 的估计值乘以剩余 '+w.pct+'% 计算。'):tip('等待本周首次有效变化，或至少 3 组有效的历史记录。'))+
 note('先按每个范围内的总用量除以总降幅，再按权重合并。只比较当前账号近 28 天内最多 3 个历史周期，剔除本机记录覆盖不到一半降幅的周期。本周每增加一个有效区间，权重提高 10 个百分点，达到 10 组后仅用本周。历史不足时只看本周。')+
 note('百分比有取整误差。模型、缓存、其他设备及未记录的用量都会改变折算结果。整周预估不代表官方固定上限。')+'</section>';
 const cycle='<section class="cycle">'+title('本周记录')+row('周期开始',stamp(w.start))+row('下次重置',stamp(w.reset))+row('本机累计',n(w.total))+row('其中缓存输入',n(w.cached))+row('本周平均消耗',w.pace==null?'样本不足':dec(w.pace)+' 个百分点 / 天')+note('周期开始时间按重置时间向前推 7 天。缓存输入已经计入累计。')+'</section>';
 return '<div class="front detailFront">'+weeklyHero(w,true)+rhythm(w)+info+cycle+'</div>'+
 '<section>'+title('周额度变化',steps.length?'<button data-action="quotaCSV">导出 CSV</button>':'')+
 table(['记录时间','剩余变化','区间 Token','每 1%','缓存率','输出'],steps.map(x=>[stamp(x.at),x.from+'% → '+x.to+'%',n(x.tokens),n(x.each),x.tokens>x.out?pct(x.cache*100/(x.tokens-x.out)):'—',n(x.out)]),'quotahist')+
 note('只计算额度变化时能配对的本机用量。最近一次下降之后新增的 Token 仍计入本机累计。预计余量由账户剩余百分比换算，不等于整周预估减本机累计。')+'</section>';
}
function requests(t,d){
 return '<section>'+title('请求批次',chip('有效计时 '+t.coverage+' / '+t.n,'muted'))+note('按用量增量分批。扣除已记录的工具时间，保留推理、网络和其他等待，无法精确测出纯模型速度。')+
 table(['时间','输入','缓存','输出','含推理','间隔','工具','估速 t/s'],d.requests.slice().reverse().map(r=>[clock(r.at,true),n(r.i),n(r.c),n(r.o),n(r.r),sec(r.ms),sec(r.toolMs),r.active?dec(r.o*1000/r.active):'—']),'requests')+'</section>'
}
function compare(t,d){
 const a=delta(t.active,d.activeBase);
 return '<div class="grid equal"><section>'+title('速度对比',chip(...health(t,d)))+
 stats([['全程速度 · t/s',dec(t.rate)],['历史中位数',d.samples>=5?dec(d.mid):'—'],['相对变化',d.samples>=5?change(d.delta):'—',d.delta<0?'warn':'good']])+
 bars(d.rates,d.rates.map((v,i)=>'前 '+(d.samples-i)+' 次'),'bench',d.mid,' t/s')+
 note('同类任务 '+d.samples+' / 20 · 虚线为中位数。按模型、推理强度、工具使用以及已知档位分组。')+
 '<div class="line"></div>'+row('扣除工具后估速',dec(t.active)+' t/s')+row('扣工具基准 · '+d.peers.length+' 条',d.activeBase?dec(d.activeBase)+' t/s · '+change(a):'样本不足')+
 note(d.similar?'优先匹配相近输出量和上下文长度。':'相似长度样本不足，使用同类有效计时批次所在任务。')+'</section>'+
 '<section>'+title('耗时分解',chip(status(t),'muted'))+
 stats([['首 Token 延迟',t.ttft!=null?sec(t.ttft):t.status==='live'?'完成后显示':'—'],['同类中位数',sec(d.tt)],['工具次数',n(t.tools)]])+
 '<div class="track mt"><i style="flex:'+Math.max(0,t.elapsed-t.toolMs)+';background:'+C[0]+'"></i><i style="flex:'+t.toolMs+';background:'+C[1]+'"></i></div>'+
 row('工具调用 · 已合并重叠区间','<span class="violet">'+sec(t.toolMs)+'</span>')+row('模型、网络及其余等待','<span class="good">'+sec(t.elapsed-t.toolMs)+'</span>')+
 row('总时长',duration(t.elapsed))+
 (d.flags.length?tip(safe(d.flags.join(' · '))):'')+'</section></div>'
}
function performancePage(t,d){
 if(!t)return '<section>没有可比较的本机记录。</section>';
 return identityPanel(t,d)+compare(t,d)+requests(t,d)+'<section>'+title('判断规则',link('调整阈值',5))+note('全程均速以任务开始到完成的总时间为分母。至少 5 条基准，连续 '+prefs.streak+' 个完成任务各自低于历史基准 '+prefs.amber+'% 或 '+prefs.red+'% 才亮黄灯或红灯。等待时间会影响判断，无法单凭速度确认限速。')+
 note('计时批次按相邻用量记录切分。扣工具后不足 0.25 秒、超过 180 秒或估速异常的批次会被排除。首 Token 延迟使用任务完成日志。')+'</section>'
}
function matching(){
 return data.tasks.filter(t=>(!search||[t.id,t.thread,t.place,t.model,t.effort,t.tier,t.sub?'子任务':'主任务',status(t),local(t.start)].join(' ').toLowerCase().includes(search.toLowerCase()))&&(!model||model===t.model)&&(!from||local(t.start)>=from)&&(!to||local(t.start)<=to)&&(sub==='all'||(sub==='here'?t.current:sub==='main'?!t.sub:t.sub)))
}
function taskPage(){
 const list=matching(),t=list.find(a=>a.id===taskId)||list.find(a=>a.current)||list[0],d=data.details[t?.id];
 const opts=[...new Set(data.tasks.map(x=>x.model).filter(Boolean))].map(x=>[x,x]);
 const days=new Map();
 for(const v of list){const k=local(v.start);days.set(k,(days.get(k)||0)+v.input+v.output)}
 const end=to?new Date(to+'T12:00:00'):new Date(),cut=+end-27*86400000;
 const hi=Math.max(1,...days.values());
 let html='<section>'+title('任务记录 · '+list.length+' 条','<button data-action="taskCSV">导出 CSV</button>')+
 '<div class="row mt"><input id="search" class="search" type="search" aria-label="搜索任务" placeholder="编号、会话、模型…" value="'+safe(search)+'">'+select('model',[['','全部模型'],...opts],model,'筛选模型')+select('sub',[['main','主任务'],['here','仅当前对话'],['sub','子任务与审查'],['all','全部记录']],sub,'任务类型')+'</div>'+
 '<div class="row gap"><input id="from" type="date" aria-label="起始日期" value="'+from+'"><span>至</span><input id="to" type="date" aria-label="截止日期" value="'+to+'"><button data-action="clear">清空筛选</button></div>'+
 note('点击时间查看批次。可从「主任务」切换到「仅当前对话」。日期按本机任务开始时间筛选。')+
 table(['时间','会话 · 任务','模型','总 Token','缓存率','估速 t/s','状态'],list.map(v=>['<button class="link" data-task="'+v.id+'">'+(t===v?'● ':'')+stamp(v.start)+'</button>',(v.current?'<span class="good">本对话</span>':v.thread)+' · '+v.id.slice(0,5),safe(v.model),n(v.input+v.output),v.input?pct(v.cached*100/v.input):'—',dec(v.active),status(v)]),'tasks')+'</section>';
 if(t)html+='<section>'+title('任务 '+t.id.slice(0,5),modelLine(t))+note((t.current?'本对话 ':'会话 ')+t.thread+' · 工作目录 '+safe(t.place)+(t.parent?' · 父会话 '+t.parent:'')+' · '+stamp(t.start)+' · '+status(t))+
 stats([['输入',fmt(t.input)],['其中缓存',fmt(t.cached)],['输出',fmt(t.output)],['其中推理',fmt(t.reason)]])+'</section>'+requests(t,d);
 return html+'<section>'+title('任务用量热力图','<small>截至 '+date(end)+' 的 28 天</small>')+'<div class="heat mt">'+Array.from({length:28},(_,j)=>{
 const t=cut+j*86400000,k=local(t),v=days.get(k)||0;
 return '<span title="'+k+' · '+n(v)+' tokens" style="background:color-mix(in srgb,var(--accent) '+(v?Math.round(15+45*Math.sqrt(v/hi)):0)+'%,var(--dim))">'+date(t)+'</span>'
 }).join('')+'</div>'+note('颜色越深，按任务开始日汇总的 Token 越多。总览按实际用量发生时间汇总。')+'</section>'
}
const networkNames=['HTTP 403','断连或连接失败','重试'];
function networkPage(){
 if(!data.network)return '<section>本机运行日志暂时不可用，不能判断是否发生网络异常。</section>';
 const logs=data.network.filter(e=>e.t>=data.at-Number(netSpan)*3600000),here=logs.filter(e=>e.here);
 const counts=a=>networkNames.map((name,i)=>[name,n(a.filter(x=>x.values[i]).length),a.some(x=>x.values[i])?'warn':'']);
 const count=netSpan==='1'?12:24,step=+netSpan*3600000/count;
 const values=Array(count).fill(0);for(const e of logs)values[Math.max(0,Math.min(count-1,count-1-Math.floor((data.at-e.t)/step)))]++;
 return '<section>'+title('网络事件 · 全机',seg('net',[['1','近 1 小时'],['24','近 24 小时']],netSpan))+stats(counts(logs))+bars(values,values.map((_,j)=>clock(data.at-(count-j)*step)),'networkTip',0,' 条')+
 '<div class="line"></div>'+title('当前对话','<small>同一时段</small>')+stats(counts(here))+note('仅统计模型请求日志。一条记录可能同时属于失败和重试，不能相加作为独立失败次数。')+'</section>'+
 '<section>'+title('事件时间线','<small>'+logs.length+' 条记录</small>')+
 table(['发生时间','类别','计划重试等待','范围'],logs.map(e=>[date(e.t)+' '+clock(e.t,true),networkNames.filter((_,i)=>e.values[i]).join(' · '),sec(e.delay),e.here?'当前对话':'其他 / 未关联']),'events')+
 note('本机日志没有可靠的链路延迟，不能据此归因到代理节点或服务端。')+'</section>'
}
function settings(){
 const ctrl=(a,b)=>'<div class="control"><label>'+a+'</label>'+b+'</div>';
 const input=(k,min,max)=>'<input type="number" aria-label="'+k+'" id="'+k+'" min="'+min+'" max="'+max+'" value="'+prefs[k]+'">';
 const check=k=>'<input aria-label="'+k+'" id="'+k+'" type="checkbox" '+(prefs[k]?'checked':'')+'>';
 return '<div class="grid equal"><section>'+title('显示与刷新')+
 ctrl('主题',select('theme',[['auto','跟随系统'],['light','浅色'],['dark','深色']],prefs.theme,'主题'))+
 ctrl('本机刷新间隔',select('refresh',['2','5','10','30'].map(x=>[x,x+' 秒']),String(prefs.refresh),'刷新间隔'))+
 ctrl('显示完整数字',check('precision'))+ctrl('精简侧栏','<button data-action="compact">进入精简模式</button>')+
 note('精简模式保留周额度预估与当前任务速度，点右上角图标展开。')+'</section>'+
 '<section>'+title('降速预警')+ctrl('黄色阈值 · %',input('amber',5,94))+ctrl('红色阈值 · %',input('red',6,95))+ctrl('连续完成次数',input('streak',2,8))+
 note('调整后自动保存，红色阈值必须高于黄色。按同类已完成任务的全程均速判断，单次波动不触发持续降速警报。')+'<div class="gap"><button data-action="defaults">恢复默认设置</button></div></section></div>'+
 '<section>'+title('数据来源与隐私',chip(data.persistent?'本机 SQLite':'临时模式',data.persistent?'':'warn'))+
 ctrl('当前统计账号',select('account',data.accounts.map(a=>[a.id,a.label+(a.online?' · 官方已连接':' · 本地记录')]),data.account,'统计账号'))+
 row('本机日志文件',n(data.files)+' 份')+row('解析异常',n(data.errors))+
 row('官方额度读取',data.officialAt?stamp(data.officialAt):'暂不可用')+
 note('账号由本机已有记录区分。切换只影响面板统计，不更改 Codex 登录。额度由官方客户端只读查询，每 3 分钟复核，并接收可用的变更通知。离线时展示最后一次快照。')+
 note('本机 SQLite 保留最近 90 天的额度快照，不保存对话文本。任务明细从现有日志读取，导出只含统计信息和可关联的摘要编号。若已安装桌面开关，双击「Token监测」可打开或停止监控。右上角电源按钮会关闭本机服务。')+'</section>'
}

function paint(force=false){
 document.documentElement.dataset.theme=prefs.theme==='auto'?(matchMedia('(prefers-color-scheme:dark)').matches?'dark':'light'):prefs.theme;
 document.body.classList.toggle('mini',prefs.mini);document.body.classList.toggle('full',prefs.precision);
 $('compact').innerHTML=icon(prefs.mini?8:7);$('reload').innerHTML=icon(6);
 if(!data)return;
 if(!force&&(document.activeElement?.matches('input,select')||getSelection()?.toString()))return;
 const held=['requests','tasks','events','quotahist','rows'].map(id=>[id,$(id)?.scrollTop||0,$(id)?.scrollLeft||0]);
 const opened=[...document.querySelectorAll('details')].map(x=>x.open);
 const t=current(),d=data.details[t?.id];
 const page=prefs.mini?0:tab;
 $('nav').innerHTML=pages.map((l,i)=>'<button data-tab="'+i+'" class="'+(i===page?'active':'')+'" aria-pressed="'+(i===page)+'">'+icon(i)+l+'</button>').join('');
 $('bar').innerHTML=page===1?pick(t):'';
 $('view').innerHTML=[overview,performancePage,quotaPage,taskPage,networkPage,settings][page](t,d);
 $('warning').textContent=(data.errors?'部分记录未能解析。':'')+(data.live?'':data.windows.length?'官方额度连接中或不可用，当前显示最近快照。':'尚未读到额度。')+(data.tasks.length&&!data.tasks.some(t=>t.current)?'':'');
 for(const [k,y,x] of held){const node=$(k);if(node){node.scrollTop=y;node.scrollLeft=x}}
 document.querySelectorAll('details').forEach((a,i)=>a.open=opened[i]||false);
 clocks()
}
function clocks(){document.querySelectorAll('[data-clock]').forEach(x=>{const ms=Number(x.dataset.clock)-Date.now();x.textContent=ms>0?'还剩 '+duration(ms):'等待新快照'})}
function download(rows,name){
 const csv=rows.map(r=>r.map(v=>{let s=String(v??'');if(typeof v==='string'&&/^[=+\-@]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"'}).join(',')).join('\r\n');
 const b=new Blob(['\ufeff',csv],{type:'text/csv;charset=utf-8'}),a=document.createElement('a');
 a.href=URL.createObjectURL(b);a.download=name+'-'+local(Date.now())+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),3000)
}
document.addEventListener('click',e=>{
 const node=e.target.closest('button');if(!node)return;
 const v=node.dataset;
 if(node.id==='shutdown')return;
 if(v.action==='refresh'){update(true);return}
 if(v.tab!=null){tab=+v.tab;pinnedBar=null;prefs.mini=false;window.scrollTo(0,0)}
 if(v.action==='compact'){prefs.mini=!prefs.mini;tab=0;window.scrollTo(0,0)}
 if(v.action==='defaults')prefs={...defaults};
 if(v.action==='clear'){model=search=from=to=taskId='';sub='main'}
 if(v.which!=null)which=+v.which;
 if(v.net){netSpan=v.net;pinnedBar=null}
 if(v.scope){scope=v.scope;pinnedBar=null}
 if(v.task){taskId=v.task;if($('requests'))$('requests').scrollTop=0}
 if(v.bar){pinnedBar={id:v.caption,label:v.bar};$(v.caption).textContent=v.bar;return}
 if(v.action==='taskCSV'){download([['日期','时刻','会话','任务','模型','推理','请求档位','类型','输入','缓存','输出','推理输出','首Token毫秒','工具毫秒','全程毫秒','扣工具估速','状态'],...matching().map(t=>[local(t.start),clock(t.start,true),t.thread,t.id,t.model,t.effort,t.tier,t.sub?'子任务':'主任务',t.input,t.cached,t.output,t.reason,t.ttft,t.toolMs,t.elapsed,t.active,status(t)])],'Codex-tasks');return}
 if(v.action==='quotaCSV'){download([['日期','时间','原剩余百分比','新剩余百分比','区间Token','缓存','输出'],...(data.windows.find(x=>x.minutes===10080)?.steps||[]).map(x=>[local(x.at),clock(x.at,true),x.from,x.to,x.tokens,x.cache,x.out])],'Codex-quota');return}
 store();paint(true)
});
document.addEventListener('input',e=>{
 const a=e.target;
 if(a.id==='search'&&!e.isComposing){search=a.value;const p=a.selectionStart;paint(true);$('search').focus({preventScroll:true});$('search').setSelectionRange(p,p)}
});
document.addEventListener('change',e=>{
 const a=e.target,x=a.value;
 switch(a.id){
 case 'theme':prefs.theme=x;break;
 case 'refresh':prefs.refresh=+x;break;
 case 'precision':prefs.precision=a.checked;break;
 case 'amber':case 'red':case 'streak':
  if(!a.checkValidity()||!x||(a.id==='amber'&&+x>=prefs.red)||(a.id==='red'&&+x<=prefs.amber)){a.value=prefs[a.id];a.setCustomValidity('请输入有效范围，黄色阈值需低于红色。');a.reportValidity();a.setCustomValidity('');return}
  prefs[a.id]=+x;break;
 case 'account':acct=x;taskId='';which=0;search=model=from=to='';sub='main';update(true);return;
 case 'model':model=x;break;
 case 'sub':sub=x;taskId='';break;
 case 'from':from=x;break;
 case 'to':to=x;break;
 default:return
 }
 store();paint(true)
});
async function update(force=false){
 if(ended||document.hidden)return;
 if(busy){if(force)pendingRefresh=true;return}busy=true;
 try{
  const res=await fetch('/usage',{headers:{'X-Token-Monitor':'local','X-Monitor-Thread':thread,'X-Monitor-Account':acct},signal:AbortSignal.timeout(12000)});
  if(!res.ok)throw Error('offline');
  const fresh=await res.json();if(ended)return;
  const t=fresh.tasks.find(x=>x.id===fresh.focus)||fresh.tasks[0];
  const k=[t?.id,t?.status,JSON.stringify(fresh.details[t?.id]?.identity),t?.n,t?.tools,fresh.rows.length,fresh.tasks.length,fresh.network?.length,fresh.account,fresh.officialAt,fresh.live,fresh.windows.map(w=>[w.at,w.pct,w.samples,w.total].join(',')).join(':'),Math.floor(fresh.at/60000),fresh.errors].join('|');
  data=fresh;lastCheck=Date.now();
  if(force||k!==last||((prefs.mini||tab<2)&&t?.status==='live')){if(force||!(document.activeElement?.matches('input,select')||getSelection()?.toString())){paint(force);last=k}}
  $('connection').textContent='监控中';$('connection').className='';$('checked').textContent='检查于 '+clock(data.at,true);
 }catch(err){
  if(ended)return;lastCheck=Date.now();
  $('connection').textContent='未连接';$('connection').className='off';
  $('warning').textContent='无法更新面板。在 Codex 输入 $token-monitor 重新连接。'+(data?' 正在显示旧记录。':'');
  last=''
 }finally{busy=false;if(pendingRefresh){pendingRefresh=false;update(true)}}
}
window.addEventListener('hashchange',()=>location.reload());
matchMedia('(prefers-color-scheme:dark)').addEventListener('change',()=>paint(true));
const desktop=location.hash==='#desktop';
let ended=false,watcher,idleAt=0;
function command(action){
 return fetch('/'+action,{method:'POST',headers:{'X-Token-Monitor':'local'},keepalive:true});
}
function showStopped(){
 if(ended)return;
 ended=true;watcher?.close();clearInterval(timer);data=null;
 document.querySelector('main').innerHTML='<section><h2>监控已关闭</h2><p>在 Codex 调用 $token-monitor 或使用已安装的桌面开关重新打开。现在可以关闭此窗口。</p></section>';
 if(desktop)window.close();
}
function watch(){
 if(ended||watcher||document.hidden)return;
 watcher=new EventSource('/lifecycle');
 watcher.onmessage=e=>{if(e.data==='stopped')showStopped()};
}
$('shutdown').onclick=async()=>{
 try{const res=await command('stop');if(res.ok)showStopped();else throw Error()}
 catch{if(!ended)$('warning').textContent='无法确认服务状态，请检查本机连接。'}
};
document.addEventListener('visibilitychange',()=>{if(!document.hidden){watch();update(true)}});
window.addEventListener('pagehide',()=>{
 watcher?.close();watcher=null;
 if(desktop&&!ended)command('release').catch(()=>{});
});
window.addEventListener('pageshow',e=>{if(e.persisted){watch();update(true)}});
const timer=setInterval(()=>{
 if(ended)return;
 if(document.hidden){
   if(data&&Date.now()-idleAt>45000){
     idleAt=Date.now();fetch('/idle',{headers:{'X-Token-Monitor':'local'}}).catch(()=>{});
   }
   return;
 }
 clocks();
 if(Date.now()-lastCheck>=prefs.refresh*1000-150)update()
},1000);
paint();watch();update(true);
