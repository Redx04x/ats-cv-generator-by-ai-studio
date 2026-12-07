import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluateCv, aggregateBenchmark, descriptionMatch } from './benchmark_eval.mjs';

test('Order-independent evaluator: reordered entries match by identity without cascading false failures', () => {
  const cvDef = {
    id: 'REORDER-1',
    expected: {
      experiences: [
        {
          jobTitle: 'Senior Engineer',
          company: 'Alpha Corp',
          startDate: '01/2022',
          endDate: 'PRESENT',
          location: 'Paris',
          description: 'Built core platform APIs.',
        },
        {
          jobTitle: 'Software Developer',
          company: 'Beta Labs',
          startDate: '06/2019',
          endDate: '12/2021',
          location: 'Lyon',
          description: 'Maintained web frontend.',
        },
      ],
      education: [
        {
          degree: 'MSc Computer Science',
          institution: 'EPFL',
          startDate: '2017',
          endDate: '2019',
          location: 'Lausanne',
        },
        {
          degree: 'BSc Mathematics',
          institution: 'Sorbonne',
          startDate: '2014',
          endDate: '2017',
          location: 'Paris',
        },
      ],
    },
  };

  // Extracted entries appear in reversed order + one extra spurious experience at index 0
  const extracted = {
    experiences: [
      {
        poste: 'Bénévole Festival',
        entreprise: 'Asso Locale',
        dateDebut: '2018',
        dateFin: '2018',
        current: false,
        ville: 'Nantes',
        description: 'Accueil public',
      },
      {
        poste: 'Software Developer',
        entreprise: 'Beta Labs',
        dateDebut: '06/2019',
        dateFin: '12/2021',
        current: false,
        ville: 'Lyon',
        description: 'Maintained web frontend.',
      },
      {
        poste: 'Senior Engineer',
        entreprise: 'Alpha Corp',
        dateDebut: '01/2022',
        dateFin: '',
        current: true,
        ville: 'Paris',
        description: 'Built core platform APIs.',
      },
    ],
    education: [
      {
        diplome: 'BSc Mathematics',
        etablissement: 'Sorbonne',
        dateDebut: '2014',
        dateFin: '2017',
        ville: 'Paris',
      },
      {
        diplome: 'MSc Computer Science',
        etablissement: 'EPFL',
        dateDebut: '2017',
        dateFin: '2019',
        ville: 'Lausanne',
      },
    ],
  };

  const res = evaluateCv(cvDef, extracted);
  assert.equal(res.counts.jobTitle.tp, 2);
  assert.equal(res.counts.jobTitle.fp, 1); // only spurious entry
  assert.equal(res.counts.jobTitle.fn, 0);
  assert.equal(res.counts.company.tp, 2);
  assert.equal(res.counts.company.fp, 1);
  assert.equal(res.counts.institution.tp, 2);
  assert.equal(res.counts.institution.fp, 0);
  assert.equal(res.counts.degree.tp, 2);
  assert.equal(res.counts.degree.fn, 0);

  const agg = aggregateBenchmark([res]);
  assert.equal(agg.jobTitle.precision, 66.7);
  assert.equal(agg.jobTitle.recall, 100);
  assert.equal(agg.jobTitle.f1, 80);
  assert.equal(agg.institution.f1, 100);
});

test('Evaluator never counts missing expected fields as TP or goldTotal', () => {
  const cvDef = {
    id: 'MISSING-GOLD',
    expected: {
      experiences: [
        {
          jobTitle: 'Analyst',
          company: 'Acme',
          startDate: '2020',
          endDate: '2021',
          location: '', // Intentionally absent in gold
          description: '',
        },
      ],
      education: [
        {
          degree: 'Licence',
          institution: 'Paris 1',
          startDate: '', // Intentionally absent in gold
          endDate: '2019',
          location: '',
        },
      ],
    },
  };

  const extractedBothEmpty = {
    experiences: [
      {
        poste: 'Analyst',
        entreprise: 'Acme',
        dateDebut: '2020',
        dateFin: '2021',
        current: false,
        ville: '',
        description: '',
      },
    ],
    education: [
      {
        diplome: 'Licence',
        etablissement: 'Paris 1',
        dateDebut: '',
        dateFin: '2019',
        ville: '',
      },
    ],
  };

  const res = evaluateCv(cvDef, extractedBothEmpty);
  assert.equal(res.counts.location.tp, 0);
  assert.equal(res.counts.location.goldTotal, 0);
  assert.equal(res.counts.location.tn, 2);
  assert.equal(res.counts.startDate.tp, 1); // only from exp[0], NOT edu[0]
  assert.equal(res.counts.startDate.goldTotal, 1);
  assert.equal(res.counts.startDate.tn, 1);
  assert.equal(res.counts.description.tp, 0);
  assert.equal(res.counts.description.goldTotal, 0);
  assert.equal(res.counts.description.tn, 1);

  const agg = aggregateBenchmark([res]);
  assert.equal(agg.location.precision, null);
  assert.equal(agg.location.recall, null);
  assert.equal(agg.location.f1, null);
  assert.equal(agg.description.f1, null);
  assert.equal(agg.startDate.tp, 1);

  // Short description mismatch cannot falsely pass when tokens are < 3 chars
  assert.equal(descriptionMatch('dev', 'qa'), 'WRONG');
});

test('Evaluator aligns entry when company and jobTitle are swapped and scores both as INCORRECT', () => {
  const cvDef = {
    id: 'SWAP-1',
    expected: {
      experiences: [
        {
          jobTitle: 'Product Manager',
          company: 'Qonto',
          startDate: '2021',
          endDate: 'PRESENT',
          location: 'Paris',
          description: 'Scaled B2B banking onboarding.',
        },
      ],
      education: [],
    },
  };

  const extractedSwapped = {
    experiences: [
      {
        poste: 'Qonto',
        entreprise: 'Product Manager',
        dateDebut: '2021',
        dateFin: '',
        current: true,
        ville: 'Paris',
        description: 'Scaled B2B banking onboarding.',
      },
    ],
    education: [],
  };

  const res = evaluateCv(cvDef, extractedSwapped);
  assert.equal(res.counts.jobTitle.wrong, 1);
  assert.equal(res.counts.company.wrong, 1);
  assert.equal(res.counts.startDate.tp, 1);
  assert.equal(res.counts.endDate.tp, 1);
  assert.equal(res.counts.location.tp, 1);
  assert.equal(res.counts.description.tp, 1);
});
