// Objective, order-independent evaluator for the 8 requested CV fields:
// jobTitle, company, institution, degree, startDate, endDate, location, description.

export function normText(s) {
  return String(s || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[•▪▸◦*]/g, ' ')
    .replace(/[^\w\s/+()-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function normDateVal(s, isCurrent = false) {
  if (isCurrent) return 'PRESENT';
  const low = normText(s);
  if (!low) return '';
  if (/^(present|aujourd hui|actuel|actuellement|en cours|maintenant|current|now|ongoing|to date)$/.test(low)) {
    return 'PRESENT';
  }
  return low;
}

function tokenize(s) {
  const n = normText(s);
  return n ? n.split(' ').filter(Boolean) : [];
}

function tokenSimilarity(a, b) {
  const na = normText(a);
  const nb = normText(b);
  if (!na || !nb) return 0;
  if (na === nb) return 1;
  const ta = tokenize(na);
  const tb = tokenize(nb);
  if (!ta.length || !tb.length) return 0;
  const setB = new Set(tb);
  let hits = 0;
  for (const w of ta) {
    if (setB.has(w)) hits++;
  }
  // Dice similarity over unique tokens
  const setA = new Set(ta);
  let uniqHits = 0;
  for (const w of setA) {
    if (setB.has(w)) uniqHits++;
  }
  return (2 * uniqHits) / (setA.size + setB.size);
}

export function fieldMatch(actual, expected) {
  const a = normText(actual);
  const e = normText(expected);
  if (!e && !a) return 'TN';
  if (!e && a) return 'FP';
  if (e && !a) return 'FN';
  if (a === e) return 'TP';
  return 'WRONG';
}

export function descriptionMatch(actual, expected) {
  const a = normText(actual);
  const e = normText(expected);
  if (!e && !a) return 'TN';
  if (!e && a) return 'FP';
  if (e && !a) return 'FN';
  if (a === e) return 'TP';

  const eTokensAll = tokenize(e);
  const aTokensAll = tokenize(a);
  const eLong = eTokensAll.filter((w) => w.length >= 3);
  const aLong = aTokensAll.filter((w) => w.length >= 3);
  const eWords = eLong.length ? eLong : eTokensAll;
  const aWords = aLong.length ? aLong : aTokensAll;

  const aSet = new Set(aWords);
  const eSet = new Set(eWords);
  const recallHits = eWords.filter((w) => aSet.has(w)).length;
  const precHits = aWords.filter((w) => eSet.has(w)).length;
  const recall = eWords.length ? recallHits / eWords.length : 0;
  const precision = aWords.length ? precHits / aWords.length : 0;
  const lengthRatio = a.length / Math.max(1, e.length);

  if (recall >= 0.85 && precision >= 0.75 && lengthRatio <= 1.35 && lengthRatio >= 0.7) {
    return 'TP';
  }
  return 'WRONG';
}

// Maximum-weight bipartite matching via Hungarian algorithm over padded (N+M) matrix
// so unmatched slots have weight 0 and any pair below eligibility threshold is excluded.
function maxWeightBipartiteMatch(goldList, extList, scorePair) {
  const n = goldList.length;
  const m = extList.length;
  if (n === 0 || m === 0) return [];

  const K = n + m;
  let maxVal = 0;
  const weights = Array.from({ length: K }, () => new Array(K).fill(0));

  for (let i = 0; i < n; i++) {
    for (let j = 0; j < m; j++) {
      const w = scorePair(goldList[i], extList[j], i, j);
      if (w > 0) {
        weights[i][j] = w;
        if (w > maxVal) maxVal = w;
      }
    }
  }

  if (maxVal <= 0) return [];

  // Convert max-weight to min-cost
  const cost = Array.from({ length: K }, (_, i) =>
    Array.from({ length: K }, (_, j) => maxVal - weights[i][j])
  );

  // Standard 1-indexed O(K^3) Hungarian algorithm
  const u = new Array(K + 1).fill(0);
  const v = new Array(K + 1).fill(0);
  const p = new Array(K + 1).fill(0);
  const way = new Array(K + 1).fill(0);

  for (let i = 1; i <= K; i++) {
    p[0] = i;
    let j0 = 0;
    const minv = new Array(K + 1).fill(Infinity);
    const used = new Array(K + 1).fill(false);
    do {
      used[j0] = true;
      const i0 = p[j0];
      let delta = Infinity;
      let j1 = 0;
      for (let j = 1; j <= K; j++) {
        if (!used[j]) {
          const cur = cost[i0 - 1][j - 1] - u[i0] - v[j];
          if (cur < minv[j]) {
            minv[j] = cur;
            way[j] = j0;
          }
          if (minv[j] < delta) {
            delta = minv[j];
            j1 = j;
          }
        }
      }
      for (let j = 0; j <= K; j++) {
        if (used[j]) {
          u[p[j]] += delta;
          v[j] -= delta;
        } else {
          minv[j] -= delta;
        }
      }
      j0 = j1;
    } while (p[j0] !== 0);

    do {
      const j1 = way[j0];
      p[j0] = p[j1];
      j0 = j1;
    } while (j0 !== 0);
  }

  const pairs = [];
  for (let j = 1; j <= K; j++) {
    const i = p[j];
    if (i >= 1 && i <= n && j >= 1 && j <= m && weights[i - 1][j - 1] > 0) {
      pairs.push({ goldIdx: i - 1, extIdx: j - 1, score: weights[i - 1][j - 1] });
    }
  }
  pairs.sort((a, b) => a.goldIdx - b.goldIdx);
  return pairs;
}

function getGoldExp(g) {
  return {
    jobTitle: g.jobTitle ?? g.poste ?? '',
    company: g.company ?? g.entreprise ?? '',
    startDate: g.startDate ?? g.dateDebut ?? '',
    endDate: g.endDate ?? g.dateFin ?? '',
    location: g.location ?? g.ville ?? '',
    description: g.description ?? '',
  };
}

function getGoldEdu(g) {
  return {
    degree: g.degree ?? g.diplome ?? '',
    institution: g.institution ?? g.etablissement ?? '',
    startDate: g.startDate ?? g.dateDebut ?? '',
    endDate: g.endDate ?? g.dateFin ?? '',
    location: g.location ?? g.ville ?? '',
  };
}

function scoreExperiencePair(goldRaw, ext, gi, xi) {
  const g = getGoldExp(goldRaw);
  const compSim = tokenSimilarity(ext.entreprise, g.company);
  const titleSim = tokenSimilarity(ext.poste, g.jobTitle);
  const swapSim = Math.max(
    tokenSimilarity(ext.entreprise, g.jobTitle),
    tokenSimilarity(ext.poste, g.company)
  );
  const sdMatch =
    normDateVal(ext.dateDebut) && normDateVal(ext.dateDebut) === normDateVal(g.startDate) ? 1 : 0;
  const edMatch =
    normDateVal(ext.dateFin, ext.current) &&
    normDateVal(ext.dateFin, ext.current) === normDateVal(g.endDate)
      ? 1
      : 0;
  const descSim = tokenSimilarity(ext.description, g.description);
  const locSim = tokenSimilarity(ext.ville, g.location);

  const eligible =
    compSim >= 0.4 ||
    titleSim >= 0.4 ||
    (swapSim >= 0.5 && (sdMatch === 1 || edMatch === 1 || descSim >= 0.35)) ||
    descSim >= 0.55 ||
    (sdMatch === 1 && edMatch === 1 && (compSim > 0 || titleSim > 0 || descSim >= 0.25));

  if (!eligible) return 0;

  return (
    compSim * 3.0 +
    titleSim * 3.0 +
    swapSim * 0.9 +
    sdMatch * 1.2 +
    edMatch * 1.2 +
    descSim * 1.5 +
    locSim * 0.5 +
    0.001 / (1 + Math.abs(gi - xi))
  );
}

function scoreEducationPair(goldRaw, ext, gi, xi) {
  const g = getGoldEdu(goldRaw);
  const instSim = tokenSimilarity(ext.etablissement, g.institution);
  const degSim = tokenSimilarity(ext.diplome, g.degree);
  const swapSim = Math.max(
    tokenSimilarity(ext.etablissement, g.degree),
    tokenSimilarity(ext.diplome, g.institution)
  );
  const sdMatch =
    normDateVal(ext.dateDebut) && normDateVal(ext.dateDebut) === normDateVal(g.startDate) ? 1 : 0;
  const edMatch =
    normDateVal(ext.dateFin) && normDateVal(ext.dateFin) === normDateVal(g.endDate) ? 1 : 0;
  const locSim = tokenSimilarity(ext.ville, g.location);

  const eligible =
    instSim >= 0.4 ||
    degSim >= 0.4 ||
    (swapSim >= 0.5 && (sdMatch === 1 || edMatch === 1 || locSim >= 0.5)) ||
    (sdMatch === 1 && edMatch === 1 && (instSim > 0 || degSim > 0 || locSim >= 0.5));

  if (!eligible) return 0;

  return (
    instSim * 3.0 +
    degSim * 3.0 +
    swapSim * 0.9 +
    sdMatch * 1.2 +
    edMatch * 1.2 +
    locSim * 0.5 +
    0.001 / (1 + Math.abs(gi - xi))
  );
}

export const EVALUATED_FIELDS = [
  'jobTitle',
  'company',
  'institution',
  'degree',
  'startDate',
  'endDate',
  'location',
  'description',
];

export function evaluateCv(cvDef, extractedCv) {
  const counts = {};
  for (const f of EVALUATED_FIELDS) {
    counts[f] = { tp: 0, fp: 0, fn: 0, tn: 0, wrong: 0, goldTotal: 0 };
  }
  const failures = [];

  const recordOutcome = (field, outcome, expected, actual, ctx) => {
    const c = counts[field];
    const hasExpected = Boolean(normText(expected));
    if (hasExpected) c.goldTotal++;
    if (outcome === 'TN') {
      // Missing expected and missing actual -> True Negative, NEVER counted as TP or goldTotal
      c.tn++;
      return;
    }
    if (outcome === 'TP') {
      c.tp++;
    } else if (outcome === 'FN') {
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

  // --- Experiences (order-independent 1-to-1 matching) ---
  const expGold = cvDef.expected.experiences || [];
  const expExt = extractedCv.experiences || [];
  const expMatches = maxWeightBipartiteMatch(expGold, expExt, scoreExperiencePair);
  const matchedGoldExp = new Set(expMatches.map((m) => m.goldIdx));
  const matchedExtExp = new Set(expMatches.map((m) => m.extIdx));

  for (const { goldIdx, extIdx } of expMatches) {
    const g = getGoldExp(expGold[goldIdx]);
    const x = expExt[extIdx];
    const ctx = `exp[gold=${goldIdx},ext=${extIdx}]`;
    recordOutcome('jobTitle', fieldMatch(x.poste, g.jobTitle), g.jobTitle, x.poste, ctx);
    recordOutcome('company', fieldMatch(x.entreprise, g.company), g.company, x.entreprise, ctx);
    recordOutcome(
      'startDate',
      fieldMatch(normDateVal(x.dateDebut), normDateVal(g.startDate)),
      g.startDate,
      x.dateDebut,
      ctx
    );
    const actualEnd = x.current ? 'PRESENT' : x.dateFin;
    recordOutcome(
      'endDate',
      fieldMatch(normDateVal(x.dateFin, x.current), normDateVal(g.endDate)),
      g.endDate,
      actualEnd,
      ctx
    );
    recordOutcome('location', fieldMatch(x.ville, g.location), g.location, x.ville, ctx);
    recordOutcome(
      'description',
      descriptionMatch(x.description, g.description),
      g.description,
      x.description,
      ctx
    );
  }

  for (let gi = 0; gi < expGold.length; gi++) {
    if (matchedGoldExp.has(gi)) continue;
    const g = getGoldExp(expGold[gi]);
    const ctx = `exp[gold=${gi},unmatched]`;
    if (normText(g.jobTitle)) recordOutcome('jobTitle', 'FN', g.jobTitle, '', ctx);
    if (normText(g.company)) recordOutcome('company', 'FN', g.company, '', ctx);
    if (normText(g.startDate)) recordOutcome('startDate', 'FN', g.startDate, '', ctx);
    if (normText(g.endDate)) recordOutcome('endDate', 'FN', g.endDate, '', ctx);
    if (normText(g.location)) recordOutcome('location', 'FN', g.location, '', ctx);
    if (normText(g.description)) recordOutcome('description', 'FN', g.description, '', ctx);
  }

  for (let xi = 0; xi < expExt.length; xi++) {
    if (matchedExtExp.has(xi)) continue;
    const x = expExt[xi];
    const ctx = `exp[ext=${xi},spurious]`;
    if (normText(x.poste)) recordOutcome('jobTitle', 'FP', '', x.poste, ctx);
    if (normText(x.entreprise)) recordOutcome('company', 'FP', '', x.entreprise, ctx);
    if (normText(x.dateDebut)) recordOutcome('startDate', 'FP', '', x.dateDebut, ctx);
    if (normText(x.dateFin) || x.current) {
      recordOutcome('endDate', 'FP', '', x.current ? 'PRESENT' : x.dateFin, ctx);
    }
    if (normText(x.ville)) recordOutcome('location', 'FP', '', x.ville, ctx);
    if (normText(x.description)) recordOutcome('description', 'FP', '', x.description, ctx);
  }

  // --- Education (order-independent 1-to-1 matching) ---
  const eduGold = cvDef.expected.education || [];
  const eduExt = extractedCv.education || [];
  const eduMatches = maxWeightBipartiteMatch(eduGold, eduExt, scoreEducationPair);
  const matchedGoldEdu = new Set(eduMatches.map((m) => m.goldIdx));
  const matchedExtEdu = new Set(eduMatches.map((m) => m.extIdx));

  for (const { goldIdx, extIdx } of eduMatches) {
    const g = getGoldEdu(eduGold[goldIdx]);
    const x = eduExt[extIdx];
    const ctx = `edu[gold=${goldIdx},ext=${extIdx}]`;
    recordOutcome('degree', fieldMatch(x.diplome, g.degree), g.degree, x.diplome, ctx);
    recordOutcome(
      'institution',
      fieldMatch(x.etablissement, g.institution),
      g.institution,
      x.etablissement,
      ctx
    );
    recordOutcome(
      'startDate',
      fieldMatch(normDateVal(x.dateDebut), normDateVal(g.startDate)),
      g.startDate,
      x.dateDebut,
      ctx
    );
    recordOutcome(
      'endDate',
      fieldMatch(normDateVal(x.dateFin), normDateVal(g.endDate)),
      g.endDate,
      x.dateFin,
      ctx
    );
    recordOutcome('location', fieldMatch(x.ville, g.location), g.location, x.ville, ctx);
  }

  for (let gi = 0; gi < eduGold.length; gi++) {
    if (matchedGoldEdu.has(gi)) continue;
    const g = getGoldEdu(eduGold[gi]);
    const ctx = `edu[gold=${gi},unmatched]`;
    if (normText(g.degree)) recordOutcome('degree', 'FN', g.degree, '', ctx);
    if (normText(g.institution)) recordOutcome('institution', 'FN', g.institution, '', ctx);
    if (normText(g.startDate)) recordOutcome('startDate', 'FN', g.startDate, '', ctx);
    if (normText(g.endDate)) recordOutcome('endDate', 'FN', g.endDate, '', ctx);
    if (normText(g.location)) recordOutcome('location', 'FN', g.location, '', ctx);
  }

  for (let xi = 0; xi < eduExt.length; xi++) {
    if (matchedExtEdu.has(xi)) continue;
    const x = eduExt[xi];
    const ctx = `edu[ext=${xi},spurious]`;
    if (normText(x.diplome)) recordOutcome('degree', 'FP', '', x.diplome, ctx);
    if (normText(x.etablissement)) recordOutcome('institution', 'FP', '', x.etablissement, ctx);
    if (normText(x.dateDebut)) recordOutcome('startDate', 'FP', '', x.dateDebut, ctx);
    if (normText(x.dateFin)) recordOutcome('endDate', 'FP', '', x.dateFin, ctx);
    if (normText(x.ville)) recordOutcome('location', 'FP', '', x.ville, ctx);
  }

  return {
    counts,
    failures,
    matching: { expMatches, eduMatches },
  };
}

function finalizeStats(t) {
  const precision = t.tp + t.fp > 0 ? t.tp / (t.tp + t.fp) : null;
  const recall = t.tp + t.fn > 0 ? t.tp / (t.tp + t.fn) : null;
  const f1 =
    precision !== null && recall !== null && precision + recall > 0
      ? (2 * precision * recall) / (precision + recall)
      : null;
  const accuracy = t.goldTotal > 0 ? t.tp / t.goldTotal : null;
  return {
    ...t,
    precision: precision !== null ? +(precision * 100).toFixed(1) : null,
    recall: recall !== null ? +(recall * 100).toFixed(1) : null,
    f1: f1 !== null ? +(f1 * 100).toFixed(1) : null,
    accuracy: accuracy !== null ? +(accuracy * 100).toFixed(1) : null,
  };
}

export function aggregateBenchmark(results) {
  const totals = {};
  for (const f of EVALUATED_FIELDS) {
    totals[f] = { tp: 0, fp: 0, fn: 0, tn: 0, wrong: 0, goldTotal: 0 };
  }
  const overallTotals = { tp: 0, fp: 0, fn: 0, tn: 0, wrong: 0, goldTotal: 0 };

  for (const r of results) {
    for (const f of EVALUATED_FIELDS) {
      const c = r.counts[f];
      totals[f].tp += c.tp;
      totals[f].fp += c.fp;
      totals[f].fn += c.fn;
      totals[f].tn += c.tn || 0;
      totals[f].wrong += c.wrong;
      totals[f].goldTotal += c.goldTotal;

      overallTotals.tp += c.tp;
      overallTotals.fp += c.fp;
      overallTotals.fn += c.fn;
      overallTotals.tn += c.tn || 0;
      overallTotals.wrong += c.wrong;
      overallTotals.goldTotal += c.goldTotal;
    }
  }

  const summary = {};
  for (const f of EVALUATED_FIELDS) {
    summary[f] = finalizeStats(totals[f]);
  }
  summary.overall = finalizeStats(overallTotals);
  return summary;
}
