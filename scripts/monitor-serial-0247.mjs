// Local-only progress board. Run once with --once, or follow the current coordinator.
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import {base,directories,snapshot,titles} from './serial-progress.mjs';

const serial=path.join(base,'capture-union-0247','serial');
const url='http://127.0.0.1:5274';
const stamp=new Intl.DateTimeFormat('zh-CN',{hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23',timeZone:'Asia/Shanghai'});
const label={running:'运行中',computed:'计算结束','computed-with-blocked-encounters':'计算结束，仍有受阻项',failed:'失败',interrupted:'调度器已退出'};
function line(s){
  const m=s.metric,h=s.hist,c=s.cap,b=s.bosses[0];
  return [stamp.format(s.now),label[s.state],s.step,s.scope,`进程 ${s.workers}/${s.capacity}`,
    `复测 ${h.done}/${h.all} 套`, `抓捕 ${c.done}/${c.all} 分支（双路齐全 ${c.pairs} 关，受阻 ${c.blocked.length} 关）`,
    `盖欧卡搜索 ${b.regular+b.elite}/4，专项 ${b.special}/12`, `轮换 ${s.doneIds.length}/7`,
    m?`本段新增 ${m.added} ${m.kind}，${m.rate?m.rate.toFixed(2)+' '+m.unit:'速度待测算'}${m.eta?'，本段预计还需 '+Math.ceil(m.eta/60)+' 分钟':''}`:'',s.error].filter(Boolean).join('  ');
}
function report(s){
  console.log(line(s));
  const h=s.hist,c=s.cap;
  console.log(titles.map((name,i)=>`${i+1}. ${name}：${s.states[i]}`).join('   '));
  console.log(`普通复测 ${h.groups[0].tested}/${h.groups[0].all}，异色复测 ${h.groups[1].tested}/${h.groups[1].all}，共 ${h.battles} 场。`);
  console.log(c.groups.map((g,i)=>['普通','异色','异色团体战'][i]+` ${g.done}/${g.all}（常规 ${g.regular}，核心偏好 ${g.preferred}）`).join('  '));
  if(c.blocked.length)console.log('受阻：'+c.blocked.join('、'));
}
if(process.argv.includes('--once'))report(snapshot());else follow();

function follow(){
  const status=JSON.parse(fs.readFileSync(path.join(serial,'status.json'),'utf8'));
  const dirs=directories(base,status);
  const clients=new Set(),watchers=[];
  let latest,problem='',lastLog='',lastTime=0,closing=false,queued=false;
  function page(s,offline=false){
    const template=fs.readFileSync(new URL('./serial-progress.html',import.meta.url),'utf8');
    return template.replace('/*BOOT*/null',()=>JSON.stringify({...s,offline}).replaceAll('<','\\u003c'));
  }
  const server=http.createServer((req,res)=>{
    res.setHeader('Cache-Control','no-store');
    res.setHeader('Content-Security-Policy',"default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'");
    res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('Cross-Origin-Resource-Policy','same-origin');
    if(req.method!=='GET'||req.headers.host!==new URL(url).host||(req.headers.origin&&req.headers.origin!==url))return res.writeHead(403).end();
    if(req.url==='/'&&latest)return res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'}).end(page(latest));
    if(req.url==='/events'&&latest){
      res.writeHead(200,{'Content-Type':'text/event-stream; charset=utf-8','Connection':'keep-alive'});
      clients.add(res);res.on('close',()=>clients.delete(res));
      res.write('retry: 5000\ndata: '+JSON.stringify({...latest,problem})+'\n\n');return;
    }
    res.writeHead(req.url==='/'?503:404,{'Content-Type':'text/plain; charset=utf-8'}).end(req.url==='/'?'尚未读到进度，请稍后刷新。':'');
  });
  function send(data){for(const c of clients)if(!c.destroyed)c.write('data: '+JSON.stringify(data)+'\n\n')}
  function stop(){
    if(closing)return;
    closing=true;
    clearInterval(health);
    for(const w of watchers)w.close();
    for(const c of clients)c.end();
    server.close();
  }
  function refresh(){
    if(closing)return;
    try{
      const s=snapshot();
      if(s.pid!==status.pid||s.run!==Date.parse(status.started)){
        send({problem:'调度器已更换。请重新启动监控。'});stop();return;
      }
      latest=s;problem='';send(s);
      const signature=[s.state,s.index,s.current,s.hist.done,s.cap.done,s.cap.blocked.length,s.cap.verified,s.doneIds.length,s.scope,s.metric?.added].join(':');
      if(!lastLog||s.state!=='running'||(signature!==lastLog&&(s.now-lastTime>=45000||s.index!==Number(lastLog.split(':')[1])))){
        if(!lastLog||s.state!=='running')report(s);else console.log(line(s));
        lastTime=s.now;lastLog=signature;
      }
      if(s.state!=='running'){
        try{
          const file=path.join(serial,'monitor-final.html');
          fs.writeFileSync(file+'.part',page(s,true));fs.renameSync(file+'.part',file);
        }finally{stop()}
      }
    }catch(err){
      const message=err.message.split('\n')[0].slice(0,130);
      if(message!==problem)console.error('进度读取异常：',message);
      problem=message;send({problem:'进度读取异常，保留上次记录：'+message});
    }
  }
  function changed(type,file){
    if(queued||closing||(file&&!file.endsWith('.json')))return;
    queued=true;setTimeout(()=>{queued=false;refresh()},350).unref();
  }
  // File events drive updates. A shared heartbeat refreshes PID liveness and
  // ages the rolling window even if one batch takes a long time to finish.
  const health=setInterval(refresh,30000);health.unref();
  server.on('error',err=>{console.error(err.message);process.exitCode=1;stop()});
  server.listen(5274,'127.0.0.1',()=>{
    console.log('四项进度看板：'+url+'/');
    for(const dir of [serial,dirs.history,dirs.ext,dirs.raid,dirs.ky]){
      try{
        const w=fs.watch(dir,{recursive:dir===dirs.ky},changed);
        w.on('error',err=>console.error('文件通知异常，保留心跳更新：',err.message));watchers.push(w);
      }catch(e){console.warn('目录暂不可用：',path.basename(dir))}
    }
    refresh();
  });
  process.once('SIGINT',stop);process.once('SIGTERM',stop);
}
