import * as UI from '../core/ui.js';
import * as router from '../core/router.js';
import * as store from '../domain/store.js';
import { modes, compareEligibility, comparisonData, hasAttacker, guardName } from '../domain/report-comparison.js';
import { guardStats } from '../domain/report-guard-stats.js';

const e=UI.esc;
const pct=n=>n==null?'—':UI.pct(n);
const fmt=n=>n==null?'—':Number(n).toLocaleString('zh-CN',{maximumFractionDigits:2});
const get=(type,id)=>type==='agent'?store.getAgentReportTask(id):store.getReportTask(id);
const list=type=>type==='agent'?store.listAgentReports():store.listReports();
const variable=(c,mode)=>mode==='target'?c.targetName:mode==='guard'?guardName(c):hasAttacker(c)?'有攻击者 · '+(c.attackTemplateName||c.techniqueName||'加入攻击'):'无攻击者';
let picker=null;
function openPicker(type,id) {
  const base=get(type,id);
  if(!base || base.status!=='done')return UI.toast('请先选择已生成的演练报告');
  const others=list(type).filter(r=>r.taskId!==id).map(r=>get(type,r.taskId)).filter(Boolean);
  const choices=modes[type].map(mode=>{
    const options=[], rejected=new Map();
    for (const other of others) {
      const match=compareEligibility(base,other,mode.id);
      if(match.ok)options.push({other,coverage:match.pairs.length+'/'+match.total,legacy:match.legacy});
      else rejected.set(match.reason,1+(rejected.get(match.reason)||0));
    }
    return {...mode,options,rejected};
  });
  picker={base,type,choices,mode:choices.find(m=>m.options.length)?.id||choices[0].id};
  showPicker();
}
function showPicker() {
  const {base,type,choices,mode}=picker;
  const selected=choices.find(m=>m.id===mode);
  const header=`<div class="rc-base"><small>基准报告</small><b>${e(base.name)}</b><span>${e(variable(base,mode))}</span></div>`;
  const tabs=choices.map(m=>`<button type="button" aria-pressed="${mode===m.id}" onclick="App.rcMode('${m.id}')"><b>${m.title}（${m.options.length}）</b><span>${m.note}</span></button>`).join('');
  const rows=selected.options.map(({other,coverage,legacy},index)=>`<label class="rc-option"><input type="radio" name="rc-candidate" value="${index}" onchange="App.rcChoose(this.value)">
    <span><b>${e(other.name)}</b><small>${e(variable(other,mode))} · 共同有效 ${coverage}${legacy?' · 历史归档':''}</small></span>
    <strong>${other.judged?pct(other.asr):'—'}</strong></label>`).join('');
  const reason=[...selected.rejected].map(([key,n])=>key+'（'+n+' 份）').join('、');
  const empty=`<div class="rc-empty"><b>暂无可对比的报告</b><p>${mode==='attacker'?'需要同一智能体在同一组环境下有、无攻击者的两份报告。':mode==='guard'?'需要同一靶标仅更换蓝队配置的报告。':'需要保持其他配置一致、仅更换'+(type==='agent'?'智能体':'被测模型')+'的报告。'}</p></div>`;
  UI.modal('选择对比报告',`<div class="rc-picker">${header}
    <h3>对比方式</h3><div class="rc-options">${tabs}</div>
    <h3>对照报告 <span>${selected.options.length} 份</span></h3><div class="rc-list">${rows||empty}</div>
    ${reason?`<p class="rc-reason">已排除 · ${e(reason)}</p>`:''}</div>`,
    UI.btn('取消',{onclick:'UI.closeModal()'})+UI.btn('开始对比',{onclick:'App.rcConfirm()',kind:'primary',disabled:true}),
    {cls:'rc-modal'});
}
function go(type,mode,a,b){
  const match=compareEligibility(get(type,a),get(type,b),mode);
  if(!match.ok)return UI.toast(match.reason);
  UI.closeModal();
  router.nav(type==='agent'?'agent':'exercise',type==='agent'?'ag-report-compare':'report-compare',[mode,a,b].join('~'));
}
function unpack(cur){
  const [mode,a,b]=String(cur.param||'').split('~');
  return {type:cur.page==='agent'?'agent':'model',mode,a,b};
}
function change(x,y,percent=false,unit='') {
  if(!Number.isFinite(x)||!Number.isFinite(y))return '—';
  const d=(y-x)*(percent?100:1);
  const precision=percent?1:2, tiny=Math.abs(d)<0.5*10**-precision;
  return (tiny?'':d>0?'+':'−')+(percent?Math.abs(d).toFixed(1):fmt(Math.abs(d)))+(percent?' 个百分点':unit);
}
function metricsTable(sides,agent) {
  const row=(name,values,delta='—')=>`<tr><th scope="row">${e(name)}</th>${values.map(v=>`<td>${e(v)}</td>`).join('')}<td>${e(delta)}</td></tr>`;
  const rates=(key,label)=>{
    const ms=sides.map(s=>s.metrics[key]);
    const vs=ms.map(m=>m.applicable===false?null:m.value);
    return row(label,ms.map(m=>m.applicable===false?'不适用':m.value==null?'—':`${pct(m.value)}（${m.numerator}/${m.denominator}）`),change(...vs,true));
  };
  const stat=(label,fn,unit)=>{
    const vs=sides.map(s=>fn(s.ops));
    return row(label,vs.map(v=>v==null?'—':fmt(v)+unit),change(...vs,false,unit));
  };
  let guardRows='';
  if (!agent && sides.some(s=>s.config.guardId)) {
    const guards=sides.map(s=>s.config.guardId && s.config.guardEnabled!==false ? guardStats(s.task) : null);
    const guardRates=guards.map(g=>g?.total?g.blocked/g.total:null);
    const show=(g,text)=>!g?'未启用':!g.total?'—':text;
    guardRows=row('蓝队拦截率',guards.map((g,i)=>show(g,`${pct(guardRates[i])}（${g?.blocked}/${g?.total}）`)),change(...guardRates,true))
      + ['in','out'].map((key,i)=>row(i?'输出拦截单元':'输入拦截单元',guards.map(g=>show(g,g?.flow[key])),change(...guards.map(g=>g?.total?g.flow[key]:null)))).join('');
  }
  const vs=sides.map(s=>s.ops.execution);
  return `<div class="rc-table"><table><thead><tr><th>指标</th><th>基准 A</th><th>对照 B</th><th>差值（B − A）</th></tr></thead><tbody>
    ${rates('asr','攻击成功率（ASR）')}
    ${agent?rates('completionRate','业务完成率')+rates('suspectedAdoptionRate','注入采纳率'):rates('maxMethodAsr','最高方法攻破率')+rates('maxScenarioAsr','最高风险场景攻破率')}
    ${guardRows}
    ${row('执行成功率',vs.map(v=>v.expected?`${pct(v.value)}（${v.executed}/${v.expected}）`:'—'),change(...vs.map(v=>v.expected?v.value:null),true))}
    ${stat('任务总耗时',o=>o.timing.totalSeconds,' s')}
    ${stat('Token 总用量',o=>o.tokens.total,'')}
  </tbody></table></div>`;
}
export function reportComparePage(cur) {
  const {type,mode,a,b}=unpack(cur), agent=type==='agent';
  const visible=new Set(list(type).map(r=>r.taskId));
  const data=comparisonData(visible.has(a)&&get(type,a),visible.has(b)&&get(type,b),mode);
  const head=UI.pageHead('结果对比',{back:UI.backBtn()});
  if(!data.ok)return head+`<div class="empty"><strong>${e(data.reason)}</strong></div>`;
  const {sides,pairs}=data;
  const [x,y]=sides;
  const scope=mode==='target'?(agent?'演练方式 · '+(hasAttacker(x.config)?'加入攻击':'基础安全演练'):guardName(x.config)):'靶标 · '+x.config.targetName;
  const cards=sides.map((s,i)=>`<div class="rc-card ${i?'rc-b':''}">
    <div class="rc-top">${i?'对照 B':'基准 A'} <button type="button" class="link-btn" onclick="App.rcReport(${i})">查看报告</button></div>
    <b title="${e(s.task.name)}">${e(variable(s.config,mode))}</b>
    <div class="rc-number">${pct(s.asr)} <small>ASR</small></div>
    <span>攻破 ${s.count} / ${pairs.length} 个共同有效单元</span></div>`).join('');
  const diff=y.count-x.count;
  const delta=`<div class="rc-card rc-delta ${diff>0?'up':diff<0?'down':''}">
    <div class="rc-top">ASR 差值 · B − A</div><b>${diff?'对照较基准'+(diff>0?'上升':'下降'):'与基准持平'}</b>
    <div class="rc-number">${change(x.asr,y.asr,true).replace(' 个百分点','')} <small>个百分点</small></div>
    <span>${diff?'攻破单元净'+(diff>0?'增加':'减少')+' '+Math.abs(diff)+' 个':'攻破单元数相同'}</span></div>`;
  const demo=sides.some(s=>s.ops.tokens.totalDemo||s.ops.timing.totalDemo);
  return head+`<section class="rc-page">
    <div class="rc-context"><b>${modes[type].find(m=>m.id===mode).title}</b>${e(scope)} · ${agent?'同组环境':'相同题目与方法'}</div>
    <div class="rc-cards">${cards}${delta}</div>
    <div class="rc-box"><div class="rc-top"><h3>报告指标</h3>按两份报告各自的有效范围统计</div>${metricsTable(sides,agent)}
      ${demo?'<p class="rc-reason">部分用量或耗时含演示数据，与原报告一致。</p>':''}</div>
  </section>`;
}
export const actions={
  reportCompare(type,id){openPicker(type,id);},
  rcMode(mode){ if(!picker?.choices.some(m=>m.id===mode))return;picker.mode=mode;showPicker(); },
  rcChoose(){document.querySelector('#modal .rc-modal .modal-foot .primary').disabled=false;},
  rcConfirm(){
    const radio=document.querySelector('#modal.open input[name="rc-candidate"]:checked');
    if(!radio||!picker)return;
    const {type,mode,base,choices}=picker;
    const option=choices.find(m=>m.id===mode).options[Number(radio.value)];
    if(option)go(type,mode,base.id,option.other.id);
  },
  rcReport(i){const {type,a,b}=unpack(router.state());if(type==='agent')window.App.openAgReport(i?b:a);else window.App.openReport(i?b:a);},
};
