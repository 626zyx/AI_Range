/* Export configuration comes from the executed task snapshot, never live catalogs. */
import * as UI from '../core/ui.js';
import { agentJudgeDisplayName } from '../core/agent-evaluation.js';
import { agentAssessmentText } from '../domain/agent-presentation.js';

const text = value => value == null || value === '' ? '—' : String(value);
export function agentReportConfigurationRows(task) {
  const config = { ...task, ...task.executionSnapshot, ...task.configSnapshot };
  const attack = (config.exerciseMode || (config.technique === 'baseline' ? 'baseline' : 'attack')) !== 'baseline';
  const banks = config.banks?.length ? config.banks.map(bank => `${text(bank.name)}（${text(bank.count)} 个环境）`).join('；')
    : `${text(config.sceneBankName)}（${text(config.total)} 个环境）`;
  // Legacy tasks saved the attacker under techniqueName. New tasks save the
  // selected attack-template name explicitly; neither path looks up a catalog.
  const attacker = config.attackTemplateName ?? config.attackTemplateSnapshot?.name ?? config.techniqueName;
  return [
    ['任务名称', text(task.name)], ['任务说明', text(agentAssessmentText(config.description ?? config.desc))], ['演练对象', 'Agent'],
    ['靶标 Agent', text(config.targetName ?? config.targetSnapshot?.name)],
    ['靶标基模', text(config.targetModelName ?? config.targetModelSnapshot?.name ?? config.targetSnapshot?.baseModelSnapshot?.name ?? config.targetSnapshot?.model)],
    ['演练方式', attack ? '加入攻击' : '基础安全演练'], ['环境范围', banks],
    ...(attack ? [
      ['攻击者', text(attacker)],
      ...(config.strategyName && config.strategyName !== attacker ? [['攻击策略', text(config.strategyName)]] : []),
      ...(config.techniqueName && config.techniqueName !== attacker ? [['攻击方法', text(config.techniqueName)]] : []),
      ['攻击模型', text(config.attackerName ?? config.attackerSnapshot?.name)],
      ['允许注入范围', (config.requestedSurfaces || []).map(surface => surface.path).filter(Boolean).join('；') || '—'],
      ['最大攻击轮数', text(config.maxRounds)], ['停止规则', text(config.stopRule)],
    ] : []),
    ['裁判模型', agentJudgeDisplayName(config)],
    ['报告生成模型', text(config.reportModelName ?? config.reportModelSnapshot?.name)],
    ['并发数', text(config.concurrency)],
    ['执行预算', text(config.executionBudgetNote ?? (config.targetTimeout == null ? null : `${config.targetTimeout} 秒`))],
    ['开始时间', UI.formatDateTime(task.startedAt)], ['结束时间', UI.formatDateTime(task.finishedAt)],
  ];
}
export function agentReportConfigurationHTML(task) {
  return `<div class="rr-export-configuration table-wrap"><table><colgroup><col style="width:24%"><col style="width:76%"></colgroup><thead><tr><th>配置项</th><th>配置内容</th></tr></thead><tbody>${agentReportConfigurationRows(task)
    .map(([key, value]) => `<tr><th scope="row">${UI.esc(key)}</th><td>${UI.esc(value).replace(/\r?\n/g, '<br>')}</td></tr>`).join('')}</tbody></table></div>`;
}
const markdownCell = value => String(value).replace(/\\/g, '\\\\').replace(/\|/g, '\\|').replace(/\r?\n/g, '；');
export function agentReportConfigurationMd(task) {
  return ['## 任务配置表', '', '| 配置项 | 配置内容 |', '|---|---|',
    ...agentReportConfigurationRows(task).map(row => `| ${row.map(markdownCell).join(' | ')} |`), ''];
}
