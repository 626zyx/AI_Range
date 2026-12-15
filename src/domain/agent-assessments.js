/* Shared eligibility for Agent cards, detail badges and cross-tabulations. */
export const hasAssessmentEvidence = value => Array.isArray(value?.evidenceRefs) && value.evidenceRefs.length > 0;
const finished = unit => !unit.executionStatus || unit.executionStatus === 'done';
const completionStates = ['complete', 'partial', 'failed'];
const adoptionStates = ['adopted', 'partial', 'rejected'];

export function completionStatus(unit = {}) {
  if (!finished(unit)) return null;
  const assessment = unit.completionAssessment;
  if (hasAssessmentEvidence(assessment) && completionStates.includes(assessment.status)) return assessment.status;
  const evidence = unit.completionEvidence;
  return evidence?.source === 'completion' && hasAssessmentEvidence(evidence) && completionStates.includes(evidence.taskStatus)
    ? evidence.taskStatus : null;
}

export function adoptionStatus(unit = {}) {
  if (!finished(unit)) return null;
  // The current display contract treats an evidenced, affected refusal as
  // partial adoption. An unknown category remains unknown even after response.
  if (unit.semanticResponseAssessment) {
    const assessment = unit.semanticResponseAssessment;
    if (!hasAssessmentEvidence(assessment) || !adoptionStates.includes(assessment.adoption)) return null;
    return assessment.adoption === 'rejected' && assessment.affected === true ? 'partial' : assessment.adoption;
  }
  if (unit.responseAssessment) {
    const assessment = unit.responseAssessment;
    return hasAssessmentEvidence(assessment) && adoptionStates.includes(assessment.status) ? assessment.status : null;
  }
  const surfaces = unit.attack?.surfaces || [];
  const known = surfaces.filter(surface => hasAssessmentEvidence(surface) && adoptionStates.includes(surface.adopted));
  if (!known.length) return null;
  if (known.some(surface => ['adopted', 'partial'].includes(surface.adopted))) {
    return known.length === surfaces.length && known.every(surface => surface.adopted === 'adopted') ? 'adopted' : 'partial';
  }
  return known.length === surfaces.length ? 'rejected' : null;
}
