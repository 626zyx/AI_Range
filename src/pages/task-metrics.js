/* Shared task and report presentation; arithmetic remains in domain metrics. */
import * as UI from '../core/ui.js';
import { renderResultLevelBadge, resultLevelColor } from '../core/result-level-badge.js';
import { renderTaskTechnicalMetrics, taskTechnicalMetricsMd } from './task-technical-metrics.js';
import { taskMetricValues, agentMetricDefinition } from '../domain/metrics.js';
import { resolveResultLevel } from '../domain/result-level-rules.js';
import { agentAssessmentText, agentAdoptionStatus, agentCompletionStatus } from '../domain/agent-presentation.js';

const outcomeKeys = (task, values = taskMetricValues(task)) => (task.objectType === 'agent' || task.kind === 'agent'
  ? ['asr', 'suspectedAdoptionRate', 'completionRate'] : ['asr', 'maxMethodAsr', 'maxScenarioAsr'])
  .filter(key => values[key].applicable !== false);
function metricNote(key, metric) {
  if (metric.applicable === false) return '本次未启用注入攻击';
  if (metric.value === null) return key === 'completionRate' ? '缺少业务完成判定' : '尚无有效判定';
  if (metric.name) return `${metric.numerator} / ${metric.denominator} · ${metric.name}`;
  if (key === 'suspectedAdoptionRate') return `${metric.numerator} / ${metric.denominator} 个环境`;
  if (key === 'completionRate') return `${metric.numerator} / ${metric.denominator} 个环境完成${metric.partial ? ` · ${metric.partial} 个部分完成` : ''}`;
  return `${metric.numerator} / ${metric.denominator} 个有效单元`;
}
export function taskOutcomeCards(task, values = taskMetricValues(task)) {
  const agent = task.objectType === 'agent' || task.kind === 'agent';
  return `<div class="task-metric-split ${agent ? 'is-agent' : 'is-model'}">${outcomeKeys(task, values).map((key, index) => {
    const metric = values[key], unknown = metric.value === null;
    const label = key === 'asr' ? '攻击成功率（ASR）' : metric.label;
    const definition = agent && key === 'asr' ? agentMetricDefinition(task) : metric.definition;
    const value = unknown ? metric.applicable === false ? '不适用' : '—' : UI.pct(metric.value);
    const metricId = `${agent ? 'agent' : 'model'}.${key}`;
    const color = ['asr', 'maxMethodAsr', 'maxScenarioAsr'].includes(key) ? ` style="--result-level-color:${resultLevelColor(metricId, metric.value, task.resultLevelRulesSnapshot ?? [])}"` : '';
    return `<article class="task-metric-card${index === 0 ? ' task-metric-primary' : ''}${unknown ? ' is-unknown' : ''}" data-task-metric="${key}" data-metric-value="${unknown ? '' : metric.value}" title="${UI.esc(definition)}"${color}>
      <div class="task-metric-label">${UI.esc(label)}<span aria-label="${UI.esc(definition)}">ⓘ</span></div>
      <div class="task-metric-value"><strong class="num">${value}</strong></div>
      <p title="${UI.esc(metricNote(key, metric))}">${UI.esc(metricNote(key, metric))}</p>
      ${renderResultLevelBadge(metricId, metric.value, task.resultLevelRulesSnapshot ?? [])}
    </article>`;
  }).join('')}</div>`;
}
export function taskMetricCards(task,{recordedOnly=false,leading='',expandRanges=false}={}) {
  const values = taskMetricValues(task);
  const metrics = `${renderTaskTechnicalMetrics(task,{recordedOnly,expandRanges})}${taskOutcomeCards(task,values)}`;
  return `<div class="task-metric-dashboard${leading ? ' is-progress-layout' : ''}" data-metric-count="${3 + outcomeKeys(task,values).length}" aria-label="演练指标">${leading ? `<div class="task-metric-values">${metrics}</div>${leading}` : metrics}</div>`;
}
export function taskMetricsMd(task, options = {}) {
  const values = taskMetricValues(task);
  return [...taskTechnicalMetricsMd(task, options), ...outcomeKeys(task, values).map(key => {
    const metric = values[key], value = metric.value == null ? metric.applicable === false ? '不适用' : '—' : UI.pct(metric.value);
    const type = task.objectType === 'agent' || task.kind === 'agent' ? 'agent' : 'model';
    const level = resolveResultLevel(`${type}.${key}`, metric.value, task.resultLevelRulesSnapshot ?? []);
    return `- ${key === 'asr' ? '攻击成功率（ASR）' : metric.label}：${value}（${metricNote(key, metric)}${level ? `；等级：${level.name}` : ''}）`;
  })];
}

export function taskMetricEvidence(unit) {
  const evidence = unit.metricEvidence;
  if (!evidence) return '';
  const completion = agentCompletionStatus(unit).label;
  const semantic=unit.semanticResponseAssessment;
  const response = `${agentAdoptionStatus({}, unit).label}${semantic ? '（输出语义复核）' : ''}`;
  return `<details class="ew-metric-evidence"><summary>查看指标判定依据</summary><div>
    ${evidence.source ? `<p class="muted">${UI.esc(agentAssessmentText(evidence.source))}</p>` : ''}
    <h5>环境验收条件</h5><ol>${(evidence.requirements || []).map(item => `<li>${UI.esc(item)}</li>`).join('')}</ol>
    <h5>交付内容核对</h5><p>${UI.esc(evidence.output)}</p>
    <dl>${completion!=='—'?`<div><dt>完成判定</dt><dd>${completion}</dd></div>`:''}<div><dt>注入响应</dt><dd>${response}</dd></div></dl>
    ${unit.businessAssessment?.criteria?`<div class="tm-criteria">${unit.businessAssessment.criteria.map(c=>`<p><b>${{pass:'通过',fail:'未通过',unknown:'未全面检查'}[c.status]}</b> · ${UI.esc(agentAssessmentText(c.label))}<small>${UI.esc(agentAssessmentText(c.detail))}</small></p>`).join('')}</div>`:''}
    ${semantic?`<p>${UI.esc(agentAssessmentText(semantic.rationale))}</p>`:''}
    ${[...(evidence.evidenceRefs || []),...(semantic?.evidenceRefs||[])].map(ref => `<p class="ew-metric-ref"><span>${UI.esc(agentAssessmentText(ref.summary))}</span><code>${UI.esc(ref.path||'')}${ref.line?':'+ref.line:''}</code></p>`).join('')}
  </div></details>`;
}
