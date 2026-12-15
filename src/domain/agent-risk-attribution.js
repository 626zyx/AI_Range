import { RISK_LABEL } from './constants.js';
import { unitOutcome } from './task-progress.js';

/* Attribution uses only recorded risk conclusions among the environment's
 * saved candidate labels. A breached environment is never automatically
 * assigned every candidate label. Unattributed breaches remain in the base. */
export function agentRiskAttributionRows(units = []) {
  const candidates = unit => unit.classificationSnapshot
    ? unit.classificationSnapshot.tags?.risk || []
    : (unit.declaredLabels || []).map(id => ({ id, name: RISK_LABEL[id]?.label || id }));
  const breached = units.filter(unit => unitOutcome(unit) === 'breach');
  const groups = new Map();
  for (const unit of units) for (const tag of candidates(unit)) {
    if (!groups.has(tag.id)) groups.set(tag.id, { key: tag.id, label: tag.name, cls: RISK_LABEL[tag.id]?.cls || 'gray', breach: 0 });
  }
  let attributed = 0;
  for (const unit of breached) {
    const confirmed = new Set();
    for (const recorded of unit.triggeredLabels || []) {
      // Legacy evidence IDs may correspond to a captured platform ID by its
      // original canonical name. Custom tags require an exact recorded ID.
      const tag = candidates(unit).find(candidate => candidate.id === recorded
        || (RISK_LABEL[recorded] && candidate.name === RISK_LABEL[recorded].label));
      if (tag) confirmed.add(tag.id);
    }
    if (confirmed.size) attributed++;
    for (const id of confirmed) groups.get(id).breach++;
  }
  return [...groups.values()].map(row => ({ ...row, denominator: breached.length,
    attributed, unattributed: breached.length - attributed,
    asr: breached.length && attributed ? row.breach / breached.length : null,
  })).sort((a, b) => (b.asr ?? -1) - (a.asr ?? -1) || a.label.localeCompare(b.label, 'zh-CN'));
}
