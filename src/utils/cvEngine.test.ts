import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createEmptyCv,
  sanitizeCvData,
  resolveSectionOrder,
  compareCvVersions,
  DEFAULT_PRO_ORDER,
} from './cvEngine';

test('backward compatibility: sanitizes legacy v1/v2 CV data without losing fields', () => {
  const legacyJson = {
    personal: {
      nom: 'Martin',
      prenom: 'Alexandre',
      jobTitle: 'Chef de Projet Digital',
      ville: 'Paris, France',
      telephone: '06 45 89 12 30',
      email: 'alexandre.martin@email.fr',
    },
    summary: 'Chef de projet digital orienté résultats.',
    experiences: [
      {
        poste: 'Chef de Projet',
        entreprise: 'Horizon',
        ville: 'Paris',
        dateDebut: '01/2023',
        dateFin: '',
        current: true,
        description: 'Supervisé 3 grands comptes.',
      },
    ],
    skills: {
      soft: ['Gestion de projet'],
      tools: ['Jira'],
      technical: ['Rigueur'],
    },
    meta: {
      mode: 'professionnel',
      template: 'classique',
      theme: 'dark',
      cvLang: 'fr',
    },
  };

  const sanitized = sanitizeCvData(legacyJson);
  assert.ok(sanitized);
  assert.equal(sanitized.personal.nom, 'Martin');
  assert.equal(sanitized.experiences.length, 1);
  assert.equal(sanitized.experiences[0].current, true);
  assert.equal(sanitized.meta.template, 'classique');
  assert.deepEqual(sanitized.sectionOrder, DEFAULT_PRO_ORDER);
  assert.deepEqual(sanitized.customSections, []);
});

test('custom sections and custom section ordering survive sanitization', () => {
  const raw = {
    personal: { nom: 'Dupont', prenom: 'Claire' },
    customSections: [
      {
        id: 'pub1',
        title: 'Publications scientifiques',
        titleEn: 'Scientific Publications',
        type: 'entries',
        enabled: true,
        content: '',
        items: [
          {
            title: 'Deep Learning for ATS Parsing',
            subtitle: 'IEEE Transactions',
            location: 'Paris',
            dateDebut: '2025',
            dateFin: '',
            description: 'Published peer-reviewed article.',
          },
        ],
      },
    ],
    sectionOrder: ['experiences', 'custom:pub1', 'education', 'skills'],
    meta: { mode: 'professionnel', template: 'academic' },
  };

  const cv = sanitizeCvData(raw);
  assert.ok(cv);
  assert.equal(cv.customSections.length, 1);
  assert.equal(cv.customSections[0].id, 'pub1');
  assert.equal(cv.customSections[0].type, 'entries');
  assert.equal(cv.customSections[0].items.length, 1);
  assert.equal(cv.meta.template, 'academic');
  assert.equal(cv.sectionOrder[0], 'experiences');
  assert.equal(cv.sectionOrder[1], 'custom:pub1');
  assert.equal(cv.sectionOrder[2], 'education');
  // Remaining built-in sections are automatically appended without loss
  assert.ok(cv.sectionOrder.includes('languages'));
  assert.ok(cv.sectionOrder.includes('interests'));
});

test('resolveSectionOrder removes deleted custom sections and appends new ones', () => {
  const customs = [
    {
      id: 'vol1',
      title: 'Bénévolat',
      titleEn: 'Volunteering',
      type: 'paragraph' as const,
      content: 'Croix-Rouge',
      items: [],
      enabled: true,
    },
  ];
  const order = resolveSectionOrder(
    'professionnel',
    ['custom:deleted_id', 'skills', 'experiences'],
    customs
  );
  assert.equal(order[0], 'skills');
  assert.equal(order[1], 'experiences');
  assert.ok(!order.includes('custom:deleted_id'));
  assert.equal(order[order.length - 1], 'custom:vol1');
});

test('compareCvVersions accurately detects added, removed, modified, and unchanged content', () => {
  const cvA = createEmptyCv();
  cvA.personal.nom = 'Martin';
  cvA.personal.prenom = 'Alexandre';
  cvA.personal.jobTitle = 'Chef de Projet';
  cvA.summary = 'Résumé initial';
  cvA.skills.tools = ['Jira', 'Trello'];

  const cvB = createEmptyCv();
  cvB.personal.nom = 'Martin'; // unchanged
  cvB.personal.prenom = 'Alexandre'; // unchanged
  cvB.personal.jobTitle = 'Directeur de Projet Senior'; // modified
  cvB.personal.ville = 'Lyon, France'; // added
  cvB.summary = 'Résumé initial'; // unchanged
  cvB.skills.tools = ['Jira', 'Linear']; // Trello removed, Linear added
  cvB.customSections.push({
    id: 'awards',
    title: 'Distinctions',
    titleEn: 'Awards',
    type: 'list',
    content: 'Prix Innovation 2025',
    items: [],
    enabled: true,
  });
  cvB.sectionOrder = resolveSectionOrder('professionnel', ['skills', 'experiences'], cvB.customSections);

  const diff = compareCvVersions(cvA, cvB);
  assert.equal(diff.orderChanged, true);
  assert.ok(diff.totalAdded >= 3); // ville, Linear, customSection awards
  assert.ok(diff.totalRemoved >= 1); // Trello
  assert.ok(diff.totalModified >= 1); // jobTitle
  assert.ok(diff.totalUnchanged >= 3); // nom, prenom, summary, Jira
});
