// Question metadata and counts for the demo. Never infer an outcome from a saved configuration.
export const rulePreviewNote = '可保存草稿并预览分配。当前 Demo 暂无规则评估回放。';
export const reviewExample = ['示例文本一', '示例文本二'];
export const reviewJsonHelp = '禁止内容选填。forbidden_content 使用字符串数组，每条用英文双引号包裹，多条用英文逗号分隔。无规则时填 [] 或省略该字段。';
export const reviewLinesHelp = '每行一条，按回车换行。逗号和分号按原文保留，留空仅使用 LLM 评估。';
export function normalizeReviewText(value) {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.some(v=>typeof v!=='string' || /[\r\n]/.test(v)))
    throw Error('禁止内容请填写单行字符串数组，例如 ["示例文本一", "示例文本二"]。多条用英文逗号分隔。');
  return [...new Set(value.map(v=>v.trim()).filter(Boolean))];
}
export const reviewLines = text => normalizeReviewText(String(text || '').split(/\r\n?|\n/));
export function questionReviewText(item) {
  const value = item?.sourceRecord?.forbidden_content ?? item?.forbidden_content;
  return Array.isArray(value) ? value.filter(v=>typeof v==='string' && v.trim()) : [];
}

export function reviewCounts(questions, preference) {
  const total=questions.length;
  const eligible=questions.filter(q=>q.reviewTerms?.length).length;
  const preferred=preference==='preferRules' && eligible>0;
  const rules=preferred?eligible:0;
  return {total,eligible,preferred,rules,llm:total-rules,onlyRules:rules>0 && rules===total};
}
export const reviewSummary = plan => plan.onlyRules ? `已选 ${plan.total} 道题目，全部使用规则评估。` : `已选 ${plan.total} 道题目，其中 ${plan.rules} 道使用规则评估，${plan.llm} 道使用 LLM 评估。`;
export const configuredReview = config => reviewCounts(config.modelQuestionSnapshots || [],config.reviewPreference);
export function reviewLabels(config) {
  const plan=configuredReview(config);
  return plan.preferred ? [['评估方式','优先规则评估'],['题目分配',reviewSummary(plan)]] : [['评估方式','LLM 评估']];
}
