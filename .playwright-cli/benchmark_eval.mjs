// Objective evaluator for the 8 requested CV fields

function norm(s) {
  return String(s || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[•▪▸◦\*]/g, ' ')
    .replace(/[^\w\s/+()-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function normDateVal(s, isCurrent = false) {
  if (isCurrent) return 'PRESENT';
  const low = norm(s);
  if (!low) return '';
  if (/^(present|aujourd hui|actuel|actuellement|en cours|maintenant|current|now|ongoing|to date)$/.test(low)) {
    return 'PRESENT';
  }
  return low;
}

function fieldMatch(actual, expected) {
  const a = norm(actual);
  const e = norm(expected);
  if (!e && !a) return 'TN';
  if (!e && a) return 'FP';
  if (e && !a) return 'FN';
  if (a === e) return 'TP';
  // For description, allow minor line-break/hyphenation normalization while checking full content coverage
  return 'WRONG';
}

function descriptionMatch(actual, expected) {
  const a = norm(actual);
  const e = norm(expected);
  if (!e && !a) return 'TN';
  if (!e && a) return 'FP';
  if (e && !a) return 'FN';
  if (a === e) return 'TP';
  // Check if all expected tokens >= 3 chars appear in order / high overlap AND no spurious header leakage
  const eWords = e.split(' ').filter((w) => w.length >= 3);
  const aWords = new Set(a.split(' '));
  const hitCount = eWords.filter((w) => aWords.has(w)).length;
  const recall = eWords.length ? hitCount / eWords.length : 1;
  const lengthRatio = a.length / Math.max(1, e.length);
  if (recall >= 0.85 && lengthRatio <= 1.35 && lengthRatio >= 0.7) return 'TP';
  return 'WRONG';
}

export function evaluateCv(cvDef, extractedCv) {
  const fields = [
    'jobTitle',
    'company',
    'institution',
    'degree',
    'startDate',
    'endDate',
    'location',
    'description',
  ];
  const counts = {};
  for (const f of fields) {
    counts[f] = { tp: 0, fp: 0, fn: 0, wrong: 0, goldTotal: 0 };
  }
  const failures = [];

  const recordOutcome = (field, outcome, expected, actual, ctx) => {
    const c = counts[field];
    if (expected) c.goldTotal++;
    if (outcome === 'TP') c.tp++;
    else if (outcome === 'FN') {
      c.fn++;
      failures.push({ cvId: cvDef.id, field, kind: 'MISSING', expected, actual, ctx });
    } else if (outcome === 'FP') {
      c.fp++;
      failures.push({ cvId: cvDef.id, field, kind: 'SPURIOUS', expected, actual, ctx });
    } else if (outcome === 'WRONG') {
      c.fp++;
      c.fn++;
      c.wrong++;
      failures.push({ cvId: cvDef.id, field, kind: 'INCORRECT', expected, actual, ctx });
    }
  };

  const expGold = cvDef.expected.experiences || [];
  const expExt = extractedCv.experiences || [];
  const maxExp = Math.max(expGold.length, expExt.length);

  for (let i = 0; i < maxExp; i++) {
    const g = expGold[i];
    const x = expExt[i];
    const ctx = `exp[${i}]`;
    if (!g && x) {
      // Spurious extra experience entry
      if (x.poste) recordOutcome('jobTitle', 'FP', '', x.poste, ctx);
      if (x.entreprise) recordOutcome('company', 'FP', '', x.entreprise, ctx);
      if (x.dateDebut) recordOutcome('startDate', 'FP', '', x.dateDebut, ctx);
      if (x.dateFin || x.current) recordOutcome('endDate', 'FP', '', x.current ? 'PRESENT' : x.dateFin, ctx);
      if (x.ville) recordOutcome('location', 'FP', '', x.ville, ctx);
      if (x.description) recordOutcome('description', 'FP', '', x.description, ctx);
      continue;
    }
    if (g && !x) {
      if (g.jobTitle) recordOutcome('jobTitle', 'FN', g.jobTitle, '', ctx);
      if (g.company) recordOutcome('company', 'FN', g.company, '', ctx);
      if (g.startDate) recordOutcome('startDate', 'FN', g.startDate, '', ctx);
      if (g.endDate) recordOutcome('endDate', 'FN', g.endDate, '', ctx);
      if (g.location) recordOutcome('location', 'FN', g.location, '', ctx);
      if (g.description) recordOutcome('description', 'FN', g.description, '', ctx);
      continue;
    }

    recordOutcome('jobTitle', fieldMatch(x.poste, g.jobTitle), g.jobTitle, x.poste, ctx);
    recordOutcome('company', fieldMatch(x.entreprise, g.company), g.company, x.entreprise, ctx);
    recordOutcome('startDate', fieldMatch(normDateVal(x.dateDebut), normDateVal(g.startDate)), g.startDate, x.dateDebut, ctx);
    recordOutcome('endDate', fieldMatch(normDateVal(x.dateFin, x.current), normDateVal(g.endDate)), g.endDate, x.current ? 'PRESENT' : x.dateFin, ctx);
    recordOutcome('location', fieldMatch(x.ville, g.location), g.location, x.ville, ctx);
    recordOutcome('description', descriptionMatch(x.description, g.description), g.description, x.description, ctx);
  }

  const eduGold = cvDef.expected.education || [];
  const eduExt = extractedCv.education || [];
  const maxEdu = Math.max(eduGold.length, eduExt.length);

  for (let i = 0; i < maxEdu; i++) {
    const g = eduGold[i];
    const x = eduExt[i];
    const ctx = `edu[${i}]`;
    if (!g && x) {
      if (x.diplome) recordOutcome('degree', 'FP', '', x.diplome, ctx);
      if (x.etablissement) recordOutcome('institution', 'FP', '', x.etablissement, ctx);
      if (x.dateDebut) recordOutcome('startDate', 'FP', '', x.dateDebut, ctx);
      if (x.dateFin) recordOutcome('endDate', 'FP', '', x.dateFin, ctx);
      if (x.ville) recordOutcome('location', 'FP', '', x.ville, ctx);
      continue;
    }
    if (g && !x) {
      if (g.degree) recordOutcome('degree', 'FN', g.degree, '', ctx);
      if (g.institution) recordOutcome('institution', 'FN', g.institution, '', ctx);
      if (g.startDate) recordOutcome('startDate', 'FN', g.startDate, '', ctx);
      if (g.endDate) recordOutcome('endDate', 'FN', g.endDate, '', ctx);
      if (g.location) recordOutcome('location', 'FN', g.location, '', ctx);
      continue;
    }

    recordOutcome('degree', fieldMatch(x.diplome, g.degree), g.degree, x.diplome, ctx);
    recordOutcome('institution', fieldMatch(x.etablissement, g.institution), g.institution, x.etablissement, ctx);
    recordOutcome('startDate', fieldMatch(normDateVal(x.dateDebut), normDateVal(g.startDate)), g.startDate, x.dateDebut, ctx);
    recordOutcome('endDate', fieldMatch(normDateVal(x.dateFin), normDateVal(g.endDate)), g.endDate, x.dateFin, ctx);
    recordOutcome('location', fieldMatch(x.ville, g.location), g.location, x.ville, ctx);
  }

  return { counts, failures };
}

export function aggregateBenchmark(results) {
  const fields = [
    'jobTitle',
    'company',
    'institution',
    'degree',
    'startDate',
    'endDate',
    'location',
    'description',
  ];
  const totals = {};
  for (const f of fields) {
    totals[f] = { tp: 0, fp: 0, fn: 0, wrong: 0, goldTotal: 0 };
  }
  for (const r of results) {
    for (const f of fields) {
      totals[f].tp += r.counts[f].tp;
      totals[f].fp += r.counts[f].fp;
      totals[f].fn += r.counts[f].fn;
      totals[f].wrong += r.counts[f].wrong;
      totals[f].goldTotal += r.counts[f].goldTotal;
    }
  }
  const summary = {};
  for (const f of fields) {
    const t = totals[f];
    const precision = t.tp + t.fp > 0 ? t.tp / (t.tp + t.fp) : null;
    const recall = t.tp + t.fn > 0 ? t.tp / (t.tp + t.fn) : null;
    const accuracy = t.goldTotal > 0 ? t.tp / t.goldTotal : null;
    summary[f] = {
      ...t,
      precision: precision !== null ? +(precision * 100).toFixed(1) : null,
      recall: recall !== null ? +(recall * 100).toFixed(1) : null,
      accuracy: accuracy !== null ? +(accuracy * 100).toFixed(1) : null,
    };
  }
  return summary;
}
