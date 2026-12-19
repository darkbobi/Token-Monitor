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
function limits(w,i,short=false){
 const expired=w.reset&&w.reset<=Date.now(),color=w.pct<15?'var(--warn)':C[i%2];
 return '<div class="quotaRow"><div class="between"><b>'+(w.minutes===300?'5 小时':w.minutes===10080?'每周':w.minutes+' 分钟')+'剩余</b><span class="major" style="color:'+color+'">'+(expired?'—':w.pct+'%')+'</span></div>'+track(expired?0:w.pct,color)+'<div class="between"><small>'+stamp(w.reset)+' 重置</small><small data-clock="'+w.reset+'"></small></div></div>'
}
function quotaCard(){
 return '<section>'+title('订阅额度',link('预测',2))+(data.windows.map(limits).join('')||note('没有可用的额度记录'))+note((data.live?'官方接口已连接':'本地快照')+(data.windows.length?' · '+(data.windows[0].source==='official'?'官方读取':'日志快照')+' '+stamp(data.windows[0].at):''))+'</section>'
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
function hero(t,d){
 const running=t.status==='live',end=t.end||data.at,window=Math.min(60000,t.elapsed);
 const recent=d.requests.filter(r=>r.at>end-window-1);
 const rate=running?sum(recent,'o')*1000/window:t.rate,perM=running?total(recent)*60000/window:(t.input+t.output)*60000/t.elapsed;
 return '<section class="hero">'+title(running?'近 60 秒输出均速':'任务全程输出均速',chip(...health(t,d)))+
 '<div class="between mt"><div class="metric">'+(t.n?dec(rate):'—')+'<small>tokens/s</small></div><small>'+status(t)+' · '+duration(t.elapsed)+'</small></div>'+
 '<div class="grow gap">'+liveLine(t,d)+'</div>'+
 stats([['扣工具估速',dec(t.active)+'<small style="display:inline"> t/s</small>','good'],['用量 / 分钟',compact(perM),'',n(perM)],['任务累计',compact(t.input+t.output),'',n(t.input+t.output)]])+
 '<div class="between gap"><small>含工具与等待 · 数值按批次更新</small>'+link('性能明细',1)+'</div></section>'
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
function overview(t,d){
 const {a,vals,labels}=spanRows(),i=sum(a,'i'),c=sum(a,'c'),o=sum(a,'o');
 const events=data.network?.filter(x=>x.t>=data.at-3600000);
 const net=events?['403','连接失败','重试'].map((label,j)=>label+' '+events.filter(x=>x.values[j]).length).join(' · '):'日志不可用';
 return '<div class="grid">'+(t?hero(t,d):'<section>尚无任务数据</section>')+quotaCard()+'</div>'+
 (prefs.mini?'<button data-action="compact">展开完整面板</button>':
 '<section>'+title('本机用量',seg('scope',[['day','今天'],['week','近 7 天'],['month','本月']],scope))+
 '<div class="grid mt"><div><span class="major">'+n(total(a))+'</span> <small>tokens</small>'+bars(vals,labels,'dayTip')+'</div><div>'+breakdown(a)+
 note('缓存命中 '+(i?pct(100*c/i):'—')+' · 输出 '+n(o))+'</div></div>'+
 '<details><summary>输入与缓存明细</summary>'+stats([['未缓存输入',n(i-c)],['命中缓存',n(c)],['推理输出',n(sum(a,'r'))]])+note('推理已包含在输出中。主任务与独立子任务均计入，去除跨会话重复的相同时间用量记录。')+'</details></section>'+
 '<section class="between"><span>近一小时 <small> · '+net+'</small></span>'+link('网络诊断',4)+'</section>')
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
 row('总时长',duration(t.elapsed))+'<div class="line"></div>'+row('请求模型',safe(t.model))+row('返回模型',safe(d.reported||'未提供'))+row('请求 / 返回档位',safe(t.tier)+' / '+safe(d.reportedTier||'未提供'))+row('推理强度',safe(t.effort))+
 tip(d.flags.length?safe(d.flags.join(' · ')):'未观察到明确的重路由记录。服务端未提供标识时，无法确认实际路由。')+'</section></div>'
}
function performancePage(t,d){
 if(!t)return '<section>没有可比较的本机记录。</section>';
 return compare(t,d)+requests(t,d)+'<section>'+title('判断规则',link('调整阈值',5))+note('全程均速以任务开始到完成的总时间为分母。至少 5 条基准，连续 '+prefs.streak+' 个完成任务各自低于历史基准 '+prefs.amber+'% 或 '+prefs.red+'% 才亮黄灯或红灯。等待时间会影响判断，无法单凭速度确认限速。')+
 note('计时批次按相邻用量记录切分。扣工具后不足 0.25 秒、超过 180 秒或估速异常的批次会被排除。首 Token 延迟使用任务完成日志。')+'</section>'
}
function quotaPage(){
 const w=data.windows.find(x=>x.minutes===10080);
 let result='';
 if(w&&w.reset>data.at){
 const v=w.points,used=100-w.pct,past=Math.min(100,Math.max(0,(data.at-w.start)*100/(7*86400000)));
 result='<section>'+title('本周消耗进度',chip('已用 '+used+'%',used>past?'warn':''))+
 '<div class="mt">'+row('周期已过',pct(past))+track(past,C[1])+row('额度已用',pct(used))+track(used,C[0])+'</div>'+
 note('周期 '+stamp(w.start)+' 至 '+stamp(w.reset)+' · 时间进度按 7 天估算。')+row('本周期本机用量',n(w.total))+'</section>';
 }
 let html='<div class="grid equal">'+quotaCard()+result+'</div>';
 if(!w||w.reset<=data.at)return html+'<section>等待新的周额度记录，暂不预测。</section>';
 const label=w.samples>=10?'已有 '+w.samples+' 组样本':'早期估计 · '+w.samples+' 组样本';
 const eta=w.eta?(w.eta>=w.reset?'按近期节奏可用到重置':'预计 '+stamp(w.eta)+' 前后用完'):'时间样本不足';
 const steps=w.steps.slice().reverse();
 return html+'<section>'+title('剩余用量预测',chip(label,w.samples>=10?'':'warn'))+
 (w.unit?stats([['每 1% · 中位数',compact(w.unit)],['剩余可用 Token',compact(w.estimate),'good'],['折算整周 Token',compact(w.unit*100)]])+
 tip('<strong>'+eta+'</strong>'+(w.activeHours?' · 约余 '+dec(w.activeHours)+' 个活跃小时':'')+'<br>按历史中间一半样本折算，剩余约 '+compact(w.low)+'～'+compact(w.high)+' Token。'):
 note('至少需要 3 个有效的周额度变化区间，目前只显示实测进度。'))+
 note('用量按两次周额度变化间的本机 Token 除以百分点估计，含缓存。耗尽日期按周期内已观测的平均日历速度外推，活跃时间按有记录的半小时段折算。其他设备、共享额度和任务类型都可能造成偏差，结果不代表固定配额或活动资格。')+
 '</section><section>'+title('周额度变化','<button data-action="quotaCSV">导出 CSV</button>')+
 table(['记录时间','剩余变化','区间 Token','每 1%','缓存率','输出'],steps.map(x=>[stamp(x.at),x.from+'% → '+x.to+'%',n(x.tokens),n(x.each),x.tokens>x.out?pct(x.cache*100/(x.tokens-x.out)):'—',n(x.out)]),'quotahist')+
 note('只比较同一重置周期。额度百分比会取整，短区间的误差较大。')+'</section>'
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
 note('精简模式保留任务速度和额度，可用右上角图标展开。')+'</section>'+
 '<section>'+title('降速预警')+ctrl('黄色阈值 · %',input('amber',5,94))+ctrl('红色阈值 · %',input('red',6,95))+ctrl('连续完成次数',input('streak',2,8))+
 note('调整后自动保存，红色阈值必须高于黄色。按同类已完成任务的全程均速判断，单次波动不触发持续降速警报。')+'<div class="gap"><button data-action="defaults">恢复默认设置</button></div></section></div>'+
 '<section>'+title('数据来源与隐私',chip(data.persistent?'本机 SQLite':'临时模式',data.persistent?'':'warn'))+
 ctrl('当前统计账号',select('account',data.accounts.map(a=>[a.id,a.label+(a.online?' · 官方已连接':' · 本地记录')]),data.account,'统计账号'))+
 row('本机日志文件',n(data.files)+' 份')+row('解析异常',n(data.errors))+
 row('官方额度读取',data.officialAt?stamp(data.officialAt):'暂不可用')+
 note('账号由本机已有记录区分。切换只影响面板统计，不更改 Codex 登录。额度由官方客户端只读查询，每 3 分钟复核，并接收可用的变更通知。离线时展示最后一次快照。')+
 note('本机 SQLite 保留最近 90 天的额度快照，不保存对话文本。任务明细从现有日志读取，导出只含统计信息和匿名编号。可手动运行技能 scripts 目录里的 TokenTray.exe 开启 Windows 托盘，双击托盘图标打开独立窗口。关闭面板并停止托盘后，服务空闲 15 分钟会退出。')+'</section>'
}

function paint(force=false){
 document.documentElement.dataset.theme=prefs.theme==='auto'?(matchMedia('(prefers-color-scheme:dark)').matches?'dark':'light'):prefs.theme;
 document.body.classList.toggle('mini',prefs.mini);
 $('compact').innerHTML=icon(prefs.mini?8:7);$('reload').innerHTML=icon(6);
 if(!data)return;
 if(!force&&(document.activeElement?.matches('input,select')||getSelection()?.toString()))return;
 const held=['requests','tasks','events','quotahist','rows'].map(id=>[id,$(id)?.scrollTop||0,$(id)?.scrollLeft||0]);
 const opened=[...document.querySelectorAll('details')].map(x=>x.open);
 const t=current(),d=data.details[t?.id];
 const page=prefs.mini?0:tab;
 $('nav').innerHTML=pages.map((l,i)=>'<button data-tab="'+i+'" class="'+(i===page?'active':'')+'" aria-pressed="'+(i===page)+'">'+icon(i)+l+'</button>').join('');
 $('bar').innerHTML=page<2?pick(t):'';
 $('view').innerHTML=[overview,performancePage,quotaPage,taskPage,networkPage,settings][page](t,d);
 $('warning').textContent=(data.errors?'部分记录未能解析。':'')+(data.live?'':data.windows.length?'官方额度连接中或不可用，当前显示最近快照。':'尚未读到额度。')+(data.tasks.length&&!data.tasks.some(t=>t.current)?' 未匹配当前对话，展示所选账号最近任务。':'');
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
 if(busy){if(force)pendingRefresh=true;return}busy=true;
 try{
  const res=await fetch('/usage',{headers:{'X-Token-Monitor':'local','X-Monitor-Thread':thread,'X-Monitor-Account':acct},signal:AbortSignal.timeout(12000)});
  if(!res.ok)throw Error('offline');
  const fresh=await res.json();
  const t=fresh.tasks.find(x=>x.current)||fresh.tasks[0];
  const k=[t?.id,t?.status,t?.n,t?.tools,fresh.rows.length,fresh.tasks.length,fresh.network?.length,fresh.account,fresh.officialAt,fresh.live,fresh.windows[0]?.at,Math.floor(fresh.at/60000),fresh.errors].join('|');
  data=fresh;lastCheck=Date.now();
  if(force||k!==last||((prefs.mini||tab<2)&&t?.status==='live')){if(force||!(document.activeElement?.matches('input,select')||getSelection()?.toString())){paint(force);last=k}}
  $('connection').textContent='监控中';$('connection').className='';$('checked').textContent='检查于 '+clock(data.at,true);
 }catch(err){
  $('connection').textContent='未连接';$('connection').className='off';
  $('warning').textContent='无法更新面板。在 Codex 输入 $token-monitor 重新连接。'+(data?' 正在显示旧记录。':'');
  last=''
 }finally{busy=false;if(pendingRefresh){pendingRefresh=false;update(true)}}
}
window.addEventListener('hashchange',()=>location.reload());
matchMedia('(prefers-color-scheme:dark)').addEventListener('change',()=>paint(true));
document.addEventListener('visibilitychange',()=>{if(!document.hidden)update(true)});
setInterval(()=>{clocks();if(Date.now()-lastCheck>=(document.hidden?30000:prefs.refresh*1000)-150)update()},1000);
paint();update(true);
