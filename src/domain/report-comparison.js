import { unitOutcome } from './task-progress.js';
import { taskMetricValues } from './metrics.js';
import { taskOperationalMetrics } from './task-technical-metrics.js';

export const modes = {
  model: [
    {id:'target', title:'靶标对比', note:'仅更换被测模型，其余配置一致'},
    {id:'guard', title:'蓝队对比', note:'同一模型，仅蓝队防护配置不同'},
  ],
  agent: [
    {id:'attacker', title:'有无攻击者', note:'同一智能体、同一组环境，比较有无攻击者'},
    {id:'target', title:'靶标对比', note:'仅更换智能体，基模与其他配置一致'},
  ],
};
const canonical = value => JSON.stringify(value, (_,v) =>
  v && typeof v === 'object' && !Array.isArray(v)
    ? Object.fromEntries(Object.keys(v).sort().map(key=>[key,v[key]])) : v);
const sorted = rows => (rows || []).map(item=>canonical(item)).sort();
const same = (a,b) => canonical(a) === canonical(b);
const cfg = t => ({ ...t, ...t.executionSnapshot, ...t.configSnapshot });
export const hasAttacker = c => c.exerciseMode ? c.exerciseMode === 'attack' :
  c.technique ? c.technique !== 'baseline' : !!(c.attackTemplateId || c.attackerId);
export const guardName = c => !c.guardId || c.guardEnabled === false ? '未启用蓝队'
  : [c.guardName || c.guardSnapshot?.name || '已启用蓝队', (c.guardStages || []).map(s=>({input:'输入',output:'输出'}[s] || s)).join(' + ')].filter(Boolean).join(' · ');
function dimensions(t) {
  const c=cfg(t), agent=t.objectType==='agent';
  const entries = {
    target:[c.targetId,c.targetAssetId,c.targetAssetVersion,c.targetApplicationSnapshot?.id,c.targetApplicationSnapshot?.version,c.targetImage,c.targetSnapshot?.image],
    judge:[c.judgeId,c.judgeSnapshot?.version,c.evaluationMode,c.reviewPreference||'llm',c.evaluatorId,c.evaluatorSnapshot,c.reportModelId,c.reportModelSnapshot?.version],
    runtime:[c.concurrency,c.maxTokens,c.maxRounds,c.targetTimeout,c.stopRule],
  };
  if (agent) {
    entries.base=[c.targetModelId,c.targetModelApi,c.targetModelSnapshot?.version,c.targetSnapshot?.model];
    entries.questions=[sorted(c.taskIdSnapshot || c.questionIds),sorted(c.questionSnapshots?.map(q=>[q.taskId||q.id,q.version,q.contentFingerprint,q.llmDefinition]))];
    entries.attacker=hasAttacker(c)?[c.attackTemplateId||c.technique,c.attackTemplateSnapshot,c.attackerId,c.attackerModelApi,sorted(c.injectionSurfaceIds),sorted(c.requestedSurfaces)]:null;
  } else {
    entries.questions=[c.bankCount, sorted(c.modelQuestionSnapshots?.map(q=>[q.bankId,q.id,q.prompt,c.reviewPreference==='preferRules'?q.reviewTerms:null])),sorted(c.banks?.map(b=>[b.bankId,sorted(b.itemIds),b.count]))];
    entries.strategy=[c.attackMode,c.strategyId, sorted(c.methods?.map(m=>[m.name,m.version,m.maxRounds,m.params,m.aux,sorted(m.auxiliaryModels)]))];
    entries.guard=c.guardId && c.guardEnabled!==false?[c.guardId,sorted(c.guardStages),c.guardSnapshot]:null;
  }
  return entries;
}
function indexedUnits(t) {
  const index=new Map();
  for (const u of t.units || []) {
    // Older reports have task-scoped resource IDs. Require an exact, unique content match.
    const key = t.objectType==='agent' ? u.sceneTaskId || u.environmentId || u.task
      : u.target && (u.methodKey || u.method) ? [u.target,u.methodKey || u.method] : null;
    if (!key || index.has(canonical(key))) return null;
    index.set(canonical(key),u);
  }
  return index;
}
const labels={target:'靶标',base:'基模',runtime:'运行参数',judge:'评估或报告配置',questions:'题目或环境',strategy:'红队配置',guard:'蓝队配置',attacker:'攻击者配置'};
export function compareEligibility(a,b,mode) {
  const no=reason=>({ok:false,reason});
  if (!a || !b || a.id===b.id || a.status!=='done' || b.status!=='done' || a.objectType!==b.objectType
    || !modes[a.objectType]?.some(m=>m.id===mode)) return no('请选择同一演练类型下的两份不同报告');
  if (a.replayConfigMatches===false || b.replayConfigMatches===false) return no('回放记录与任务配置不一致');
  const left=dimensions(a),right=dimensions(b);
  if(mode==='attacker' && Boolean(left.attacker)===Boolean(right.attacker)) return no('需要一份基础安全演练和一份加入攻击的报告');
  if(same(left[mode],right[mode])) return no(labels[mode]+'相同');
  const mismatch=Object.keys(left).find(k=>k!==mode && !same(left[k],right[k]));
  if(mismatch)return no(labels[mismatch]+'不同');
  const first=indexedUnits(a),second=indexedUnits(b);
  if(!first||!second||!first.size || first.size!==second.size || a.total!==b.total ||
    (a.total!=null && first.size!==a.total) || [...first.keys()].some(key=>!second.has(key)))return no('题目或环境无法逐一对应');
  const all=[...first].map(([k,u])=>[u,second.get(k)]);
  const pairs=all.filter(pair=>pair.every(u=>['safe','breach'].includes(unitOutcome(u))));
  if (!pairs.length) return no('没有双方均已判定的单元');
  return {ok:true,pairs,total:all.length,legacy:!a.configSnapshot || !b.configSnapshot};
}
export function comparisonData(a,b,mode) {
  const match=compareEligibility(a,b,mode);
  if (!match.ok) return match;
  const {pairs}=match;
  const groups=[0,0,0,0];
  for(const [one,two] of pairs) {
    const x=unitOutcome(one)==='breach', y=unitOutcome(two)==='breach';
    groups[x?(y?2:1):(y?0:3)]++;
  }
  const sides=[a,b].map((t,index)=>{
    const current=pairs.map(p=>p[index]);
    const count=current.filter(u=>unitOutcome(u)==='breach').length;
    return {task:t,config:cfg(t),count,asr:count/current.length,metrics:taskMetricValues(t),ops:taskOperationalMetrics(t)};
  });
  return {...match,groups,sides};
}
