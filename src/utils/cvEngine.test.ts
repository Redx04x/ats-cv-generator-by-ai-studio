import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createEmptyCv,
  sanitizeCvData,
  resolveSectionOrder,
  compareCvVersions,
  DEFAULT_PRO_ORDER,
  reconstructReadingOrderFromItems,
  buildOcrPositionedItemsFromTesseract,
  parseExtractedCvText,
  partitionHybridSections,
  getRequestedHybridPlacement,
  setHybridSectionPlacement,
  resetHybridSectionPlacements,
  getTemplatePdfTheme,
  computeHybridColumnGeometry,
  computePdfHeaderAlignment,
  FIT_SAFETY_PT,
  MIN_FIT_FONT_SCALE,
  MIN_FIT_SPACE_SCALE,
  MIN_FIT_PAD_SCALE,
  fitScaleAt,
  findFitT,
  getPdfSectionHeadingHeight,
  simulatePdfPageBreakCount,
  PDF_FONT_WIDTHS,
  measurePdfTextWidth,
  wrapPdfTextLines,
  wrapPdfLabelValLines,
  extractPdfTextNativeFromBytes,
  extractDateInfo,
  scoreLineSemantics,
  classifyPdfHeading,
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

test('PDF Import Case 1 & 2: parses simple 1-page and multi-page CVs accurately', () => {
  const samplePdfText = `
CAMILLE MARTIN
Chargée de projet digital & data
Lyon, France  •  06 12 34 56 78  •  camille.martin@email.fr  •  linkedin.com/in/camille-martin  •  Permis B

PROFIL PROFESSIONNEL
Étudiante en Master 1 Management & Transformation Digitale, avec une première expérience en gestion de projet web et analyse de données.

EXPÉRIENCES PROFESSIONNELLES
Assistante cheffe de projet digital — 04/2024 – 08/2024
Agence NovaWeb, Lyon
• Coordonné le suivi de 6 projets clients sous Jira.
• Mis en place un tableau de bord sous Excel et Power BI, réduisant les retards de 20 %.

Chargée d'accueil et relation client — 09/2022 – 06/2023
Bibliothèque Universitaire Lyon 3, Lyon
• Accueilli et orienté plus de 120 étudiants par jour.

FORMATION
Master 1 Management & Transformation Digitale — 09/2023 – 06/2025
IAE Lyon School of Management — Gestion de projet, Data & SI — Lyon
Mention Bien (S1)

COMPÉTENCES
Compétences professionnelles : Gestion de projet, Méthode Agile / Scrum, Analyse de données
Outils / logiciels : Excel (TCD, RechercheX), Power BI, Jira, Figma
Qualités : Rigueur, Esprit d'équipe, Autonomie

LANGUES
Français — Langue maternelle
Anglais — C1 (TOEIC 925/990)
Espagnol — B1

CERTIFICATIONS
• Google Analytics Certification — Google Skillshop, 03/2024

PROJETS
Refonte UX & tableaux de bord pour une association étudiante
Figma, Google Analytics, Excel
Projet académique en équipe de 4 étudiants.
• Audité le parcours d'inscription en ligne auprès de 45 étudiants.
Résultats : +35 % d'inscriptions en ligne
`;

  const parsed = parseExtractedCvText(samplePdfText, { pageCount: 2 });
  assert.equal(parsed.isScanned, false);
  assert.equal(parsed.requiresOcr, false);
  assert.equal(parsed.pageCount, 2);
  assert.equal(parsed.cv.personal.prenom, 'CAMILLE');
  assert.equal(parsed.cv.personal.nom, 'MARTIN');
  assert.equal(parsed.cv.personal.jobTitle, 'Chargée de projet digital & data');
  assert.equal(parsed.cv.personal.ville, 'Lyon, France');
  assert.equal(parsed.cv.personal.telephone, '06 12 34 56 78');
  assert.equal(parsed.cv.personal.email, 'camille.martin@email.fr');
  assert.equal(parsed.cv.personal.linkedin, 'linkedin.com/in/camille-martin');
  assert.equal(parsed.cv.personal.permis, 'Permis B');
  assert.ok(parsed.cv.summary.includes('Master 1 Management'));
  assert.equal(parsed.cv.experiences.length, 2);
  assert.equal(parsed.cv.experiences[0].poste, 'Assistante cheffe de projet digital');
  assert.equal(parsed.cv.experiences[0].entreprise, 'Agence NovaWeb');
  assert.equal(parsed.cv.experiences[0].ville, 'Lyon');
  assert.equal(parsed.cv.education.length, 1);
  assert.equal(parsed.cv.education[0].diplome, 'Master 1 Management & Transformation Digitale');
  assert.ok(parsed.cv.skills.soft.includes('Gestion de projet'));
  assert.ok(parsed.cv.skills.tools.includes('Power BI'));
  assert.ok(parsed.cv.skills.technical.includes('Rigueur'));
  assert.equal(parsed.cv.languages.length, 3);
  assert.equal(parsed.cv.languages[1].niveau, 'C1');
  assert.equal(parsed.cv.certifications.length, 1);
  assert.equal(parsed.cv.projects.length, 1);
});

test('PDF Import Case 3: reconstructs two-column PDF layout without interleaving left and right columns', () => {
  const items = [
    // Header (y <= 110)
    { str: 'THOMAS BERNARD', x: 50, y: 40, w: 160, page: 1 },
    { str: 'Lead Data Engineer', x: 50, y: 65, w: 140, page: 1 },
    { str: 'thomas.bernard@email.fr | 06 98 76 54 32 | Paris, France', x: 50, y: 88, w: 320, page: 1 },
    // Left column (x < 270, y > 110)
    { str: 'COMPÉTENCES', x: 40, y: 150, w: 100, page: 1 },
    { str: 'Python, SQL, Docker, AWS', x: 40, y: 175, w: 150, page: 1 },
    { str: 'LANGUES', x: 40, y: 220, w: 80, page: 1 },
    { str: 'Français : Langue maternelle', x: 40, y: 245, w: 150, page: 1 },
    { str: 'Anglais : Courant (C1)', x: 40, y: 265, w: 140, page: 1 },
    // Right column (x >= 280, y > 110) at same Y coordinates!
    { str: 'EXPÉRIENCES PROFESSIONNELLES', x: 295, y: 150, w: 200, page: 1 },
    { str: 'Data Engineer Senior — 01/2022 - Présent', x: 295, y: 175, w: 220, page: 1 },
    { str: 'DataCorp, Paris', x: 295, y: 195, w: 120, page: 1 },
    { str: '• Conçu 15 pipelines ETL temps réel.', x: 295, y: 220, w: 210, page: 1 },
    { str: 'FORMATION', x: 295, y: 265, w: 100, page: 1 },
    { str: 'Diplôme Ingénieur Informatique — 09/2016 - 06/2019', x: 295, y: 288, w: 230, page: 1 },
  ];

  const reconstructed = reconstructReadingOrderFromItems(items, 595.28);
  assert.equal(reconstructed.detectedLayout, 'two-column');
  const parsed = parseExtractedCvText(reconstructed.text, {
    detectedLayout: reconstructed.detectedLayout,
  });
  assert.equal(parsed.cv.personal.email, 'thomas.bernard@email.fr');
  assert.equal(parsed.cv.experiences.length, 1);
  assert.equal(parsed.cv.experiences[0].poste, 'Data Engineer Senior');
  assert.equal(parsed.cv.experiences[0].current, true);
  assert.ok(parsed.cv.skills.tools.includes('Python'));
  assert.equal(parsed.cv.languages.length, 2);
});

test('PDF Import Case 4: parses CVs containing tables', () => {
  const tableCvText = `
SOPHIE LAURENT
Contrôleuse de Gestion
sophie.laurent@finance.fr | 06 11 22 33 44 | Bordeaux, France

EXPÉRIENCES PROFESSIONNELLES
Poste | Entreprise | Dates | Missions
Contrôleuse de gestion | Groupe Aquitaine | 09/2021 - 08/2024 | Pilotage budgétaire de 12 M€ et reporting mensuel SAP
Auditrice junior | Cabinet AuditPlus | 09/2019 - 08/2021 | Audit légal de 25 PME régionales

FORMATION
Diplôme | Établissement | Dates | Mention
Master CCA | IAE Bordeaux | 09/2017 - 06/2019 | Mention Bien
`;

  const parsed = parseExtractedCvText(tableCvText, { detectedLayout: 'table-heavy' });
  assert.equal(parsed.cv.experiences.length, 2);
  assert.equal(parsed.cv.experiences[0].poste, 'Contrôleuse de gestion');
  assert.equal(parsed.cv.experiences[0].entreprise, 'Groupe Aquitaine');
  assert.equal(parsed.cv.experiences[0].dateDebut, '09/2021');
  assert.equal(parsed.cv.education.length, 1);
  assert.equal(parsed.cv.education[0].diplome, 'Master CCA');
  assert.equal(parsed.cv.education[0].etablissement, 'IAE Bordeaux');
});

test('PDF Import Case 5, 6 & 7: handles missing info without inventing data, detects scanned PDFs, and preserves custom sections', () => {
  // Case 6: Scanned PDF (empty / whitespace only)
  const scanned = parseExtractedCvText('   \n  ');
  assert.equal(scanned.isScanned, true);
  assert.equal(scanned.requiresOcr, true);
  assert.ok(scanned.warnings.length > 0);

  // Case 5 & 7: Missing phone/city/education + Custom section (PUBLICATIONS)
  const partialCvText = `
Claire Dupont
claire.dupont@recherche.fr

PROFIL
Chercheuse en traitement automatique du langage naturel.

PUBLICATIONS & CONFÉRENCES
• Dupont C. (2024) — ATS Document Layout Analysis, ACL Conference.
• Dupont C. (2023) — Robust Information Extraction, EMNLP.
`;

  const partial = parseExtractedCvText(partialCvText);
  assert.equal(partial.isScanned, false);
  assert.equal(partial.cv.personal.prenom, 'Claire');
  assert.equal(partial.cv.personal.nom, 'Dupont');
  assert.equal(partial.cv.personal.email, 'claire.dupont@recherche.fr');
  // Must NOT invent missing phone or city
  assert.equal(partial.cv.personal.telephone, '');
  assert.equal(partial.cv.personal.ville, '');
  assert.ok(partial.uncertainFields.some((u) => u.field === 'personal.telephone'));
  assert.ok(partial.uncertainFields.some((u) => u.field === 'personal.ville'));
  // Custom section preserved
  assert.equal(partial.cv.customSections.length, 1);
  assert.equal(partial.cv.customSections[0].title, 'PUBLICATIONS & CONFÉRENCES');
  assert.ok(partial.cv.customSections[0].content.includes('ACL Conference'));
});

test('Binary PDF Parser: extracts positioned text with WinAnsi accents and detects encrypted/corrupted PDFs', async () => {
  const { extractPdfTextNativeFromBytes } = await import('./cvEngine');

  // 1. Corrupted / non-PDF bytes
  const badRes = await extractPdfTextNativeFromBytes(new TextEncoder().encode('NOT A PDF FILE'));
  assert.equal(badRes.error, 'corrupted');

  // 2. Encrypted PDF bytes
  const encPdf = `%PDF-1.4
1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj
9 0 obj << /Filter /Standard /V 2 /R 3 /Length 128 >> endobj
trailer << /Size 10 /Root 1 0 R /Encrypt 9 0 R >>
%%EOF`;
  const encRes = await extractPdfTextNativeFromBytes(new TextEncoder().encode(encPdf));
  assert.equal(encRes.error, 'encrypted');

  // 3. Valid PDF 1.4 stream with WinAnsi octal escapes (\351 = é, \225 = •)
  const stream = `BT /F2 17 Tf 45 780 Td (JEAN DUPONT) Tj ET
BT /F1 11 Tf 45 760 Td (Ing\\351nieur Logiciel Full-Stack) Tj ET
BT /F1 9 Tf 45 742 Td (Lyon, France  \\225  06 12 34 56 78  \\225  jean.dupont@email.fr) Tj ET
BT /F2 10 Tf 45 710 Td (EXP\\311RIENCES PROFESSIONNELLES) Tj ET
BT /F2 10 Tf 45 692 Td (D\\351veloppeur Full-Stack) Tj ET
BT /F2 9 Tf 460 692 Td (01/2022 - Pr\\351sent) Tj ET
BT /F3 9 Tf 45 678 Td (TechNova, Lyon) Tj ET
BT /F1 9 Tf 45 662 Td (\\225  Con\\347u une architecture microservices sous Node.js et React.) Tj ET`;

  const validPdf = `%PDF-1.4
1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj
2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj
3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 595.28 841.89] /Contents 4 0 R >> endobj
4 0 obj << /Length ${stream.length} >>
stream
${stream}
endstream
endobj
trailer << /Size 5 /Root 1 0 R >>
%%EOF`;

  const okRes = await extractPdfTextNativeFromBytes(new TextEncoder().encode(validPdf));
  assert.equal(okRes.error, undefined);
  assert.equal(okRes.pageCount, 1);
  assert.ok(okRes.items.length >= 6);

  const ordered = reconstructReadingOrderFromItems(okRes.items);
  const parsed = parseExtractedCvText(ordered.text, { pageCount: okRes.pageCount });
  assert.equal(parsed.cv.personal.prenom, 'JEAN');
  assert.equal(parsed.cv.personal.nom, 'DUPONT');
  assert.equal(parsed.cv.personal.jobTitle, 'Ingénieur Logiciel Full-Stack');
  assert.equal(parsed.cv.personal.email, 'jean.dupont@email.fr');
  assert.equal(parsed.cv.experiences.length, 1);
  assert.equal(parsed.cv.experiences[0].poste, 'Développeur Full-Stack');
  assert.equal(parsed.cv.experiences[0].current, true);
});

test('Regression 1 & 2: multi-line ALL-CAPS header stays in top personal block (never dumped into bottom custom section) and ALL-CAPS company names with right-aligned dates (±4px) stay grouped in their entries', () => {
  // Simulate pdf.js positioned items for a single-column CV where:
  // - Header has separate lines for first/last name, ALL-CAPS job title, and contact items at y < 140
  // - Experience has ALL-CAPS company names (BNP PARIBAS, CAPGEMINI CLOUD, THALES GROUP) and right-aligned dates within ±3px Y tolerance
  const items = [
    // Pre-section Header lines
    { str: 'CURRICULUM VITAE', x: 45, y: 32, w: 120, page: 1 },
    { str: 'JEAN-BAPTISTE MOREAU', x: 45, y: 54, w: 200, page: 1 },
    { str: 'ARCHITECTE CLOUD & DEVOPS SENIOR', x: 45, y: 76, w: 240, page: 1 },
    { str: 'Paris, France', x: 45, y: 98, w: 80, page: 1 },
    { str: '+33 6 44 55 66 77', x: 210, y: 99, w: 110, page: 1 },
    { str: 'jb.moreau@cloud-arch.fr', x: 410, y: 97, w: 140, page: 1 },
    { str: 'linkedin.com/in/jb-moreau', x: 45, y: 118, w: 150, page: 1 },

    // Summary section
    { str: 'PROFIL', x: 45, y: 152, w: 60, page: 1 },
    { str: 'Architecte Cloud avec 9 ans d’expérience sur les infrastructures critiques.', x: 45, y: 172, w: 380, page: 1 },

    // Experience section with right-aligned dates within ±4px and ALL-CAPS companies
    { str: 'EXPÉRIENCES PROFESSIONNELLES', x: 45, y: 210, w: 210, page: 1 },

    // Entry 1: Role on left, Date on right (y=234 vs y=236 -> Δy = 2px <= 4px), ALL-CAPS company on next line
    { str: 'Lead Cloud Architect', x: 45, y: 234, w: 140, page: 1 },
    { str: '03/2022 - Présent', x: 455, y: 236, w: 95, page: 1 },
    { str: 'BNP PARIBAS', x: 45, y: 252, w: 95, page: 1 },
    { str: 'Paris', x: 165, y: 253, w: 40, page: 1 },
    { str: '• Piloté la migration multi-cloud de 45 applications bancaires.', x: 45, y: 270, w: 340, page: 1 },

    // Entry 2: ALL-CAPS company on line 1, Role + right-aligned Date on line 2 (y=320 vs y=317 -> Δy = 3px <= 4px)
    { str: 'CAPGEMINI CLOUD', x: 45, y: 300, w: 120, page: 1 },
    { str: 'Ingénieur DevOps Senior', x: 45, y: 320, w: 150, page: 1 },
    { str: '09/2019 - 02/2022', x: 455, y: 317, w: 95, page: 1 },
    { str: '• Automatisé 120 pipelines CI/CD GitLab et clusters Kubernetes.', x: 45, y: 338, w: 340, page: 1 },

    // Entry 3: Role on line 1, ALL-CAPS company + right-aligned Date on line 2
    { str: 'Ingénieur Systèmes & Réseaux', x: 45, y: 370, w: 170, page: 1 },
    { str: 'THALES GROUP, Vélizy', x: 45, y: 388, w: 135, page: 1 },
    { str: '09/2017 - 08/2019', x: 455, y: 390, w: 95, page: 1 },
    { str: '• Administré 200 serveurs Linux haute disponibilité.', x: 45, y: 408, w: 310, page: 1 },

    // Education section with right-aligned dates
    { str: 'FORMATION', x: 45, y: 450, w: 85, page: 1 },
    { str: 'Diplôme d’Ingénieur Informatique', x: 45, y: 472, w: 190, page: 1 },
    { str: '2014 - 2017', x: 475, y: 470, w: 75, page: 1 },
    { str: 'INSA LYON', x: 45, y: 490, w: 80, page: 1 },
  ];

  const ordered = reconstructReadingOrderFromItems(items, 595.28);
  // Single-column CV with right-aligned dates must NOT be misclassified as two-column
  assert.equal(ordered.detectedLayout, 'single-column');

  const parsed = parseExtractedCvText(ordered.text, {
    detectedLayout: ordered.detectedLayout,
  });

  // 1. Header must be in cv.personal, NOT in customSections at the bottom
  assert.equal(parsed.cv.personal.prenom, 'JEAN-BAPTISTE');
  assert.equal(parsed.cv.personal.nom, 'MOREAU');
  assert.equal(parsed.cv.personal.jobTitle, 'ARCHITECTE CLOUD & DEVOPS SENIOR');
  assert.equal(parsed.cv.personal.ville, 'Paris, France');
  assert.equal(parsed.cv.personal.telephone, '+33 6 44 55 66 77');
  assert.equal(parsed.cv.personal.email, 'jb.moreau@cloud-arch.fr');
  assert.equal(parsed.cv.personal.linkedin, 'linkedin.com/in/jb-moreau');
  assert.equal(parsed.cv.customSections.length, 0);

  // 2. All 3 experiences and their ALL-CAPS companies & right-aligned dates must be intact
  assert.equal(parsed.cv.experiences.length, 3);

  assert.equal(parsed.cv.experiences[0].poste, 'Lead Cloud Architect');
  assert.equal(parsed.cv.experiences[0].entreprise, 'BNP PARIBAS');
  assert.equal(parsed.cv.experiences[0].ville, 'Paris');
  assert.equal(parsed.cv.experiences[0].dateDebut, '03/2022');
  assert.equal(parsed.cv.experiences[0].current, true);
  assert.ok(parsed.cv.experiences[0].description.includes('45 applications bancaires'));

  assert.equal(parsed.cv.experiences[1].poste, 'Ingénieur DevOps Senior');
  assert.equal(parsed.cv.experiences[1].entreprise, 'CAPGEMINI CLOUD');
  assert.equal(parsed.cv.experiences[1].dateDebut, '09/2019');
  assert.equal(parsed.cv.experiences[1].dateFin, '02/2022');
  assert.ok(parsed.cv.experiences[1].description.includes('120 pipelines CI/CD'));

  assert.equal(parsed.cv.experiences[2].poste, 'Ingénieur Systèmes & Réseaux');
  assert.equal(parsed.cv.experiences[2].entreprise, 'THALES GROUP');
  assert.equal(parsed.cv.experiences[2].ville, 'Vélizy');
  assert.equal(parsed.cv.experiences[2].dateDebut, '09/2017');
  assert.equal(parsed.cv.experiences[2].dateFin, '08/2019');

  // 3. Education entry with ALL-CAPS institution and right-aligned date must be intact
  assert.equal(parsed.cv.education.length, 1);
  assert.equal(parsed.cv.education[0].diplome, 'Diplôme d’Ingénieur Informatique');
  assert.equal(parsed.cv.education[0].etablissement, 'INSA LYON');
  assert.equal(parsed.cv.education[0].dateDebut, '2014');
  assert.equal(parsed.cv.education[0].dateFin, '2017');
});

test('Hybride Compact global layout option: off by default, works with any template, sanitizes hybridCompact & hybridColumns, partitions top full-width vs bottom 2-column sections, hides empty sections, and respects manual column overrides', () => {
  const raw = createEmptyCv();
  assert.equal(raw.meta.hybridCompact, false);

  raw.meta.template = 'moderne';
  raw.meta.hybridCompact = true;
  raw.summary = 'Profil ingénieur full-stack.';
  raw.experiences = [
    {
      poste: 'Tech Lead',
      entreprise: 'Acme',
      ville: 'Paris',
      dateDebut: '2022',
      dateFin: '',
      current: true,
      description: 'Piloté 6 développeurs.',
    },
  ];
  raw.education = [
    {
      diplome: 'Master Informatique',
      etablissement: 'Sorbonne',
      ville: 'Paris',
      dateDebut: '2018',
      dateFin: '2020',
      specialisation: '',
      mention: '',
      description: '',
    },
  ];
  raw.skills = {
    soft: ['Leadership', 'Architecture', 'Agile Scrum'],
    tools: ['TypeScript', 'React', 'Node.js', 'Docker', 'PostgreSQL'],
    technical: ['Rigueur', 'Esprit analytique'],
  };
  raw.certifications = [
    { nom: 'AWS Solutions Architect', organisme: 'Amazon', date: '2023', idCert: '', lien: '' },
  ];
  raw.languages = [
    { langue: 'Français', niveau: 'Langue maternelle', description: '' },
    { langue: 'Anglais', niveau: 'C1', description: 'TOEIC 945' },
  ];
  raw.interests = ['Course à pied', 'Photographie'];
  // projects and activities are left empty to verify empty sections are excluded

  const clean = sanitizeCvData(raw);
  assert.ok(clean);
  assert.equal(clean.meta.template, 'moderne');
  assert.equal(clean.meta.hybridCompact, true);

  // Default balanced split:
  // Top: experiences, education (projects & activities are empty so hidden)
  // Bottom Left: skills
  // Bottom Right: certifications, languages, interests
  const part1 = partitionHybridSections(clean);
  assert.deepEqual(part1.topKeys, ['experiences', 'education']);
  assert.deepEqual(part1.leftKeys, ['skills']);
  assert.deepEqual(part1.rightKeys, ['certifications', 'languages', 'interests']);

  // Manual override: move certifications to left column and skills to right column
  clean.meta.hybridColumns = { certifications: 'left', skills: 'right' };
  const sanitizedWithOverrides = sanitizeCvData(clean);
  assert.ok(sanitizedWithOverrides);
  assert.deepEqual(sanitizedWithOverrides.meta.hybridColumns, {
    certifications: 'left',
    skills: 'right',
  });
  const part2 = partitionHybridSections(sanitizedWithOverrides);
  assert.deepEqual(part2.leftKeys, ['certifications']);
  assert.deepEqual(part2.rightKeys, ['skills', 'languages', 'interests']);

  // Legacy migration: if a saved JSON had template='hybride-compact', it migrates to template='classique' + hybridCompact=true
  const legacySaved = sanitizeCvData({
    personal: { nom: 'Dupont', prenom: 'Jean' },
    meta: { template: 'hybride-compact' },
  });
  assert.ok(legacySaved);
  assert.equal(legacySaved.meta.template, 'classique');
  assert.equal(legacySaved.meta.hybridCompact, true);
});

test('PDF 1-to-1 template theme & hybrid 2-column geometry match live preview CSS across all 7 templates', () => {
  const execTheme = getTemplatePdfTheme('executive', false);
  assert.equal(execTheme.isSerif, true);
  assert.equal(execTheme.centerHdr, true);
  assert.equal(execTheme.nameUpper, true);
  assert.equal(execTheme.titleUpper, false);
  assert.equal(execTheme.titleItalic, true);

  const modTheme = getTemplatePdfTheme('moderne', false);
  assert.equal(modTheme.isSerif, false);
  assert.equal(modTheme.centerHdr, false);
  assert.equal(modTheme.nameUpper, true);
  assert.equal(modTheme.titleUpper, true);
  assert.equal(modTheme.titleColor, '0.114 0.306 0.847'); // #1d4ed8
  assert.equal(modTheme.secHeadColor, '0.114 0.306 0.847');

  const corpTheme = getTemplatePdfTheme('corporate', false);
  assert.equal(corpTheme.isSerif, false);
  assert.equal(corpTheme.centerHdr, false);
  assert.equal(corpTheme.hdrBg, '0.973 0.980 0.988');
  assert.equal(corpTheme.secHeadBg, '0.945 0.961 0.976');

  const etuTheme = getTemplatePdfTheme('etudiant', false);
  assert.equal(etuTheme.titleColor, '0.059 0.463 0.431'); // #0f766e
  assert.equal(etuTheme.secHeadColor, '0.059 0.463 0.431');

  const acadTheme = getTemplatePdfTheme('academic', false);
  assert.equal(acadTheme.isSerif, true);
  assert.equal(acadTheme.centerHdr, true);
  assert.equal(acadTheme.titleUpper, false);

  const geom = computeHybridColumnGeometry(1);
  assert.equal(geom.pageWidthPt, 595.28);
  assert.equal(geom.pageHeightPt, 841.89);
  assert.equal(geom.mxPt, 45.35);
  assert.equal(geom.myPt, 39.69);
  assert.equal(geom.leftXPt, 45.35);
  assert.ok(geom.rightXPt > geom.pageWidthPt / 2);
  assert.equal(geom.dividerXPt, +(geom.pageWidthPt / 2).toFixed(2));
});

test('Flexible Hybrid Section Placement: Auto, Full width, Left, Right, mixed, custom sections, empty sections, ordering, reset, and legacy hybridColumns compatibility', () => {
  const cv = createEmptyCv();
  cv.meta.hybridCompact = true;
  cv.experiences = [
    {
      poste: 'Senior Engineer',
      entreprise: 'TechCorp',
      ville: 'Paris',
      dateDebut: '2021',
      dateFin: '',
      current: true,
      description: 'Led core platform architecture.\n- Scaled services to 10M users.',
    },
  ];
  cv.education = [
    {
      diplome: 'MSc Computer Science',
      etablissement: 'École Polytechnique',
      ville: 'Palaiseau',
      dateDebut: '2016',
      dateFin: '2018',
      specialisation: '',
      mention: '',
      description: '',
    },
  ];
  cv.skills = {
    soft: ['Leadership', 'Mentoring', 'System Design'],
    tools: ['TypeScript', 'Node.js', 'Kubernetes', 'PostgreSQL', 'Redis'],
    technical: ['Distributed Systems', 'Observability'],
  };
  cv.certifications = [
    { nom: 'CKA', organisme: 'CNCF', date: '2022', idCert: '', lien: '' },
  ];
  cv.projects = [
    {
      nom: 'OpenSource CLI',
      contexte: 'Creator',
      technologies: 'Rust',
      realisations: 'Built fast CLI tool.',
      resultats: '2k stars',
      lien: '',
    },
  ];
  cv.languages = [
    { langue: 'Français', niveau: 'Langue maternelle', description: '' },
    { langue: 'Anglais', niveau: 'C1', description: 'Fluent' },
  ];
  // Leave activities empty to verify empty sections are excluded
  cv.activities = [];
  cv.interests = ['Running', 'Chess'];
  cv.customSections = [
    {
      id: 'pubs',
      title: 'Publications',
      titleEn: 'Publications',
      type: 'list',
      content: 'Paper on distributed consensus (2023)',
      items: [],
      enabled: true,
    },
  ];
  cv.sectionOrder = [
    'experiences',
    'skills',
    'education',
    'certifications',
    'projects',
    'languages',
    'activities',
    'interests',
    'custom:pubs',
  ];

  // 1. All sections set to Auto (default)
  const autoPart = partitionHybridSections(cv);
  assert.deepEqual(autoPart.topKeys, ['experiences', 'education', 'projects']);
  assert.deepEqual(autoPart.leftKeys, ['skills', 'custom:pubs']);
  assert.deepEqual(autoPart.rightKeys, ['certifications', 'languages', 'interests']);
  // Empty section ('activities') is never present in any zone
  assert.equal(autoPart.topKeys.includes('activities'), false);
  assert.equal(autoPart.leftKeys.includes('activities'), false);
  assert.equal(autoPart.rightKeys.includes('activities'), false);
  // Every non-empty section appears exactly once
  const allAutoRendered = [
    ...autoPart.topKeys,
    ...autoPart.leftKeys,
    ...autoPart.rightKeys,
  ];
  assert.equal(allAutoRendered.length, 8);
  assert.equal(new Set(allAutoRendered).size, 8);

  // 2. Every section assigned to Full width
  for (const key of cv.sectionOrder) {
    setHybridSectionPlacement(cv, key, 'full');
  }
  const allFullPart = partitionHybridSections(cv);
  assert.deepEqual(allFullPart.topKeys, [
    'experiences',
    'skills',
    'education',
    'certifications',
    'projects',
    'languages',
    'interests',
    'custom:pubs',
  ]);
  assert.deepEqual(allFullPart.leftKeys, []);
  assert.deepEqual(allFullPart.rightKeys, []);

  // 3. Every section assigned to Left column
  for (const key of cv.sectionOrder) {
    setHybridSectionPlacement(cv, key, 'left');
  }
  const allLeftPart = partitionHybridSections(cv);
  assert.deepEqual(allLeftPart.topKeys, []);
  assert.deepEqual(allLeftPart.leftKeys, [
    'experiences',
    'skills',
    'education',
    'certifications',
    'projects',
    'languages',
    'interests',
    'custom:pubs',
  ]);
  assert.deepEqual(allLeftPart.rightKeys, []);

  // 4. Every section assigned to Right column
  for (const key of cv.sectionOrder) {
    setHybridSectionPlacement(cv, key, 'right');
  }
  const allRightPart = partitionHybridSections(cv);
  assert.deepEqual(allRightPart.topKeys, []);
  assert.deepEqual(allRightPart.leftKeys, []);
  assert.deepEqual(allRightPart.rightKeys, [
    'experiences',
    'skills',
    'education',
    'certifications',
    'projects',
    'languages',
    'interests',
    'custom:pubs',
  ]);

  // 5. Automatic distribution after resetting placements
  resetHybridSectionPlacements(cv);
  const afterResetPart = partitionHybridSections(cv);
  assert.deepEqual(afterResetPart.topKeys, autoPart.topKeys);
  assert.deepEqual(afterResetPart.leftKeys, autoPart.leftKeys);
  assert.deepEqual(afterResetPart.rightKeys, autoPart.rightKeys);

  // 6. Mixed placements:
  // - Move an existing full-width section ('projects') into Right column
  // - Move an existing full-width section ('education') into Left column
  // - Move a bottom section ('skills') into Full width
  // - Move custom section ('custom:pubs') into Full width
  // - Leave 'experiences', 'certifications', 'languages', 'interests' as Auto
  setHybridSectionPlacement(cv, 'projects', 'right');
  setHybridSectionPlacement(cv, 'education', 'left');
  setHybridSectionPlacement(cv, 'skills', 'full');
  setHybridSectionPlacement(cv, 'custom:pubs', 'full');

  const mixedPart = partitionHybridSections(cv);
  assert.deepEqual(mixedPart.topKeys, ['experiences', 'skills', 'custom:pubs']);
  assert.deepEqual(mixedPart.leftKeys, ['education']);
  assert.deepEqual(mixedPart.rightKeys, [
    'certifications',
    'projects',
    'languages',
    'interests',
  ]);

  // 7. Section ordering is preserved within each zone when sectionOrder changes
  cv.sectionOrder = [
    'custom:pubs',
    'skills',
    'experiences',
    'interests',
    'projects',
    'certifications',
    'languages',
    'education',
    'activities',
  ];
  const reorderedPart = partitionHybridSections(cv);
  assert.deepEqual(reorderedPart.topKeys, ['custom:pubs', 'skills', 'experiences']);
  assert.deepEqual(reorderedPart.leftKeys, ['education']);
  assert.deepEqual(reorderedPart.rightKeys, [
    'interests',
    'projects',
    'certifications',
    'languages',
  ]);

  // 8. Saved and restored placement preferences via sanitizeCvData
  const serialized = JSON.parse(JSON.stringify(cv));
  const restored = sanitizeCvData(serialized);
  assert.ok(restored);
  assert.deepEqual(restored.meta.hybridSectionPlacement, {
    projects: 'right',
    education: 'left',
    skills: 'full',
    'custom:pubs': 'full',
  });
  const restoredPart = partitionHybridSections(restored);
  assert.deepEqual(restoredPart.topKeys, reorderedPart.topKeys);
  assert.deepEqual(restoredPart.leftKeys, reorderedPart.leftKeys);
  assert.deepEqual(restoredPart.rightKeys, reorderedPart.rightKeys);

  // 9. Legacy CV data using `hybridColumns` is preserved when no explicit `hybridSectionPlacement` exists,
  // and newer explicit `hybridSectionPlacement` takes precedence over legacy `hybridColumns`
  const legacyCv = sanitizeCvData({
    ...serialized,
    meta: {
      ...serialized.meta,
      hybridColumns: {
        certifications: 'left',
        languages: 'left',
      },
      hybridSectionPlacement: {
        languages: 'full', // explicit preference overrides legacy hybridColumns.languages = 'left'
      },
    },
  });
  assert.ok(legacyCv);
  // hybridColumns must not be silently discarded
  assert.deepEqual(legacyCv.meta.hybridColumns, {
    certifications: 'left',
    languages: 'left',
  });
  assert.equal(getRequestedHybridPlacement(legacyCv, 'certifications'), 'left');
  assert.equal(getRequestedHybridPlacement(legacyCv, 'languages'), 'full');
  assert.equal(getRequestedHybridPlacement(legacyCv, 'interests'), 'auto');
  const legacyPart = partitionHybridSections(legacyCv);
  assert.ok(legacyPart.topKeys.includes('languages'));
  assert.ok(legacyPart.leftKeys.includes('certifications'));
});

test('PDF Header Vertical Alignment: complete personal info block midpoint matches photo midpoint and divider stays below both', () => {
  const yTop = 841.89 - 39.69;
  const photoSize = 70.87;

  // 1. Standard 1-line name, 1-line title, 1-line meta (text shorter than photo)
  const std = computePdfHeaderAlignment({
    yTop,
    topPad: 0,
    nameSize: 17,
    nameStep: 19.55,
    nameLineCount: 1,
    titleSize: 10.5,
    titleLineCount: 1,
    metaSize: 8.5,
    metaLineCount: 1,
    photoSize,
    scaleF: 1,
    scaleS: 1,
    isCorporate: false,
  });
  assert.ok(Math.abs(std.textVisualMid - std.photoMidY) < 0.01);
  assert.equal(std.photoTop, yTop);
  assert.ok(std.textVisualTop < std.photoTop);
  assert.ok(std.textVisualBottom > std.photoBottom);
  assert.ok(std.hdrRuleY < std.photoBottom);
  assert.ok(std.hdrRuleY < std.textVisualBottom);

  // 2. Multi-line wrapped header taller than the photo (centers photo beside taller text block)
  const wrapped = computePdfHeaderAlignment({
    yTop,
    topPad: 4.5,
    nameSize: 17,
    nameStep: 19.55,
    nameLineCount: 2,
    titleSize: 10.5,
    titleLineCount: 2,
    metaSize: 8.5,
    metaLineCount: 3,
    photoSize,
    scaleF: 1,
    scaleS: 1,
    isCorporate: true,
  });
  assert.ok(Math.abs(wrapped.textVisualMid - wrapped.photoMidY) < 0.01);
  assert.ok(wrapped.photoTop <= yTop - 4.5);
  assert.ok(wrapped.hdrRuleY < wrapped.textVisualBottom);
  assert.ok(wrapped.hdrRuleY < wrapped.photoBottom);

  // 3. No photo: keeps standard top-aligned nameStartTy and safe divider clearance
  const noPhoto = computePdfHeaderAlignment({
    yTop,
    topPad: 0,
    nameSize: 17,
    nameStep: 19.55,
    nameLineCount: 1,
    titleSize: 10.5,
    titleLineCount: 1,
    metaSize: 8.5,
    metaLineCount: 2,
    photoSize: 0,
    scaleF: 1,
    scaleS: 1,
    isCorporate: false,
  });
  assert.ok(Math.abs(noPhoto.nameStartTy - (yTop - 17 * 0.88)) < 0.001);
  assert.ok(noPhoto.hdrRuleY < noPhoto.textVisualBottom);
});

test('Progressive 1-page A4 auto-fit: optimizes spacing/margins before shrinking fonts and enforces readable minimum font floor', () => {
  const sc0 = fitScaleAt(0);
  assert.deepEqual(sc0, { f: 1, s: 1, p: 1 });

  // Stage 1 (t <= 0.35): spacing and padding shrink while font stays at 100%
  const sc20 = fitScaleAt(0.2);
  assert.equal(sc20.f, 1);
  assert.ok(sc20.s < 1);
  assert.ok(sc20.p < 1);

  const sc35 = fitScaleAt(0.35);
  assert.equal(sc35.f, 1);
  assert.ok(sc35.s <= 0.31);
  assert.ok(sc35.p < 0.72);

  // Stage 2 & 3: padding bottoms at MIN_FIT_PAD_SCALE, font scales cleanly down to MIN_FIT_FONT_SCALE
  const sc50 = fitScaleAt(0.5);
  assert.equal(sc50.p, MIN_FIT_PAD_SCALE);
  assert.ok(sc50.f < 1 && sc50.f > MIN_FIT_FONT_SCALE);

  const scMax = fitScaleAt(1);
  assert.equal(scMax.f, MIN_FIT_FONT_SCALE);
  assert.equal(scMax.s, MIN_FIT_SPACE_SCALE);
  assert.equal(scMax.p, MIN_FIT_PAD_SCALE);

  // findFitT returns ok=true with exact sufficient compression, and ok=false without violating min font threshold
  const tightFit = findFitT((sc) => sc.s > 0.5 || sc.f > 0.92);
  assert.equal(tightFit.ok, true);
  assert.ok(fitScaleAt(tightFit.t).f >= MIN_FIT_FONT_SCALE);

  const impossibleFit = findFitT(() => true);
  assert.equal(impossibleFit.ok, false);
  assert.equal(impossibleFit.t, 1);
  assert.equal(fitScaleAt(impossibleFit.t).f, MIN_FIT_FONT_SCALE);
});

test('PDF layoutDoc vs drawDoc parity: near-threshold single-page CV, corporate heading, hybrid empty-topBlocks, and overflow fallback', () => {
  const H = 841.89;
  const sc = fitScaleAt(0.25); // f=1, s=0.5, p=0.775
  const my = 39.69 * sc.p;
  const minY = my + FIT_SAFETY_PT;

  // 1. Regression check: near-threshold final block that fits strictly above minY MUST stay 1 page
  // (previously triggered a false page 2 due to double-counted 6.75*s gap)
  const startY = H - my - 80;
  const headH = getPdfSectionHeadingHeight(sc, { secHeadBg: null });
  // Construct 5 blocks whose total height puts measureEndY right at minY + 0.5pt
  const availSpan = startY - (minY + 0.5);
  const blockCount = 5;
  const totalTopGaps = (blockCount - 1) * 6.75 * sc.s;
  const bodyPerBlock = (availSpan - blockCount * headH - totalTopGaps) / blockCount;
  const blocks = Array.from({ length: blockCount }, (_, i) => ({
    title: `SECTION ${i + 1}`,
    groupHeights: [bodyPerBlock],
  }));

  const simStandard = simulatePdfPageBreakCount({
    startY,
    pageHeight: H,
    my,
    sc,
    theme: { secHeadBg: null },
    hybridCompact: false,
    topBlocks: blocks,
    leftBlocks: [],
    rightBlocks: [],
  });
  assert.equal(simStandard.layoutOk, true);
  assert.equal(simStandard.pageCount, 1);
  assert.ok(Math.abs(simStandard.measureEndY - simStandard.drawEndY) < 0.001);

  // 2. Corporate template heading height parity (secHeadBg != null)
  const corpHeadH = getPdfSectionHeadingHeight(sc, { secHeadBg: '0.945 0.961 0.976' });
  assert.ok(corpHeadH > headH - 2 && corpHeadH !== headH);
  const corpBodyPerBlock = (availSpan - blockCount * corpHeadH - totalTopGaps) / blockCount;
  const corpBlocks = Array.from({ length: blockCount }, (_, i) => ({
    title: `CORP ${i + 1}`,
    groupHeights: [corpBodyPerBlock],
  }));
  const simCorp = simulatePdfPageBreakCount({
    startY,
    pageHeight: H,
    my,
    sc,
    theme: { secHeadBg: '0.945 0.961 0.976' },
    hybridCompact: false,
    topBlocks: corpBlocks,
    leftBlocks: [],
    rightBlocks: [],
  });
  assert.equal(simCorp.layoutOk, true);
  assert.equal(simCorp.pageCount, 1);
  assert.ok(Math.abs(simCorp.measureEndY - simCorp.drawEndY) < 0.001);

  // 3. Hybrid Compact Mode with topBlocks AND with empty topBlocks (all sections in columns)
  const simHybridStd = simulatePdfPageBreakCount({
    startY,
    pageHeight: H,
    my,
    sc,
    theme: { secHeadBg: null },
    hybridCompact: true,
    topBlocks: [{ title: 'EXP', groupHeights: [160, 140] }],
    leftBlocks: [{ title: 'SKILLS', groupHeights: [120] }],
    rightBlocks: [
      { title: 'CERTS', groupHeights: [55] },
      { title: 'LANGS', groupHeights: [55] },
      { title: 'INTERESTS', groupHeights: [35] },
    ],
  });
  assert.equal(simHybridStd.layoutOk, true);
  assert.equal(simHybridStd.pageCount, 1);
  assert.ok(Math.abs(simHybridStd.measureEndY - simHybridStd.drawEndY) < 0.001);

  const simHybridNoTop = simulatePdfPageBreakCount({
    startY,
    pageHeight: H,
    my,
    sc,
    theme: { secHeadBg: null },
    hybridCompact: true,
    topBlocks: [],
    leftBlocks: [{ title: 'LEFT', groupHeights: [300] }],
    rightBlocks: [{ title: 'RIGHT', groupHeights: [280] }],
  });
  assert.equal(simHybridNoTop.layoutOk, true);
  assert.equal(simHybridNoTop.pageCount, 1);
  assert.ok(Math.abs(simHybridNoTop.measureEndY - simHybridNoTop.drawEndY) < 0.001);

  // 4. Genuine overflow gracefully spans 2 pages when content exceeds page capacity
  const overflowBlocks = Array.from({ length: 12 }, (_, i) => ({
    title: `OVERFLOW ${i + 1}`,
    groupHeights: [75],
  }));
  const simOverflow = simulatePdfPageBreakCount({
    startY,
    pageHeight: H,
    my,
    sc: fitScaleAt(1),
    theme: { secHeadBg: null },
    hybridCompact: false,
    topBlocks: overflowBlocks,
    leftBlocks: [],
    rightBlocks: [],
  });
  assert.equal(simOverflow.layoutOk, false);
  assert.equal(simOverflow.pageCount, 2);
});

test('PDF WinAnsi width table and line wrapping: interests line fits on 1 line in Hybrid Compact and matches CSS wrapping rules', () => {
  // 1. All 8 Standard-14 WinAnsi font tables have exactly 224 entries (codes 32..255)
  (['F1', 'F2', 'F3', 'F4', 'F5', 'F6', 'F7', 'F8'] as const).forEach((fontKey) => {
    assert.equal(PDF_FONT_WIDTHS[fontKey].length, 224);
  });

  // 2. Hybrid Compact 2-column geometry at scale 1: contentW = 595.28 - 2*45.35 = 504.58pt, colW = (504.58 - 13.5)/2 = 245.54pt
  const geom = computeHybridColumnGeometry(1);
  assert.ok(Math.abs(geom.colWidthPt - 245.54) < 0.01);

  // 3. Exact reproduction of the reported CENTRES D'INTÉRÊT line at 8.7pt in both Helvetica (F1) and Times-Roman (F4)
  const interestsLine = 'Veille technologique • Supply Chain • culture manga • musique.';
  const wPt = measurePdfTextWidth(interestsLine, 'F1', 8.7);
  assert.ok(
    wPt > 243 && wPt <= geom.colWidthPt,
    `Expected width ${wPt.toFixed(2)}pt to be <= ${geom.colWidthPt.toFixed(2)}pt`
  );
  assert.deepEqual(wrapPdfTextLines(interestsLine, 'F1', 8.7, geom.colWidthPt), [interestsLine]);
  assert.deepEqual(wrapPdfTextLines(interestsLine, 'F4', 8.7, geom.colWidthPt), [interestsLine]);

  // 4. Letter-spacing adds (charCount - 1) * letterSpacingPt
  const wTracked = measurePdfTextWidth('PROFIL', 'F2', 9.8, 0.5);
  const wUntracked = measurePdfTextWidth('PROFIL', 'F2', 9.8, 0);
  assert.ok(Math.abs((wTracked - wUntracked) - 5 * 0.5) < 0.001);

  // 5. wrapPdfLabelValLines preserves leading space before suffix (e.g. Certifications "<b>Nom</b> — Org, 2024")
  const certWrapped = wrapPdfLabelValLines('AWS SAA', ' — Amazon, 2024', 'F2', 'F1', 8.7, 245.54);
  const labelOnlyW = measurePdfTextWidth('AWS SAA', 'F2', 8.7);
  const spaceW = measurePdfTextWidth(' ', 'F1', 8.7);
  assert.ok(Math.abs(certWrapped.lw - (labelOnlyW + spaceW)) < 0.001);
  assert.deepEqual(certWrapped.lines, ['— Amazon, 2024']);

  // 5b. wrapPdfLabelValLines wraps whole first word cleanly onto line 2 if > firstMax and <= colW (even when firstMax >= 0.45*colW)
  const skillsWrapped = wrapPdfLabelValLines(
    'Outils / logiciels : ',
    'PlanificationInternationaleDeLaChaineLogistique, Excel',
    'F2',
    'F1',
    8.7,
    245.54
  );
  assert.equal(skillsWrapped.lines[0], '');
  assert.equal(skillsWrapped.lines[1], 'PlanificationInternationaleDeLaChaineLogistique, Excel');

  // 6. Long unbroken token (URL) splits cleanly within colW matching overflow-wrap: anywhere
  const url = 'https://www.example-portfolio-verification.org/certificates/2026/supply-chain-ops';
  const urlLines = wrapPdfTextLines(url, 'F1', 8.3, 180);
  assert.ok(urlLines.length >= 2);
  urlLines.forEach((ln) => {
    assert.ok(measurePdfTextWidth(ln, 'F1', 8.3) <= 180 + 0.01);
  });
});

test('PDF Importer Intelligence 1-5: handles Title Case company above position, position above company, same-line delimiters (— | at chez @), institution above degree, and degree above institution', () => {
  // Case 1 & 2: Title Case without ALL-CAPS — company above title AND title above company in same CV
  const expText = `
Marie Lefèvre
Data Product Manager
Paris, France | 06 22 33 44 55 | marie.lefevre@mail.fr

EXPÉRIENCES PROFESSIONNELLES
Doctolib, Paris
Senior Product Manager — 03/2023 – Présent
• Piloté la feuille de route analytique pour 12 000 praticiens.

Product Owner Data
BlaBlaCar — Lyon
09/2020 – 02/2023
• Coordonné 3 squads data sur le tracking temps réel.

Software Engineer at Stripe, Dublin — 2019 – 2020
• Construit des API de paiement résilientes.

Consultante BI chez Capgemini | Paris — 2018 – 2019
• Déployé Power BI pour 8 filiales.

Data Analyst @ Qonto — Paris — 2017 – 2018
• Automatisé le reporting financier.

FORMATION
Université Paris-Saclay, Orsay
Master 2 Intelligence Artificielle
2016 – 2018
Mention Très Bien

Bachelor of Science in Computer Science — University of Manchester, Manchester — 2013 – 2016
First Class Honours
`;

  const parsed = parseExtractedCvText(expText);
  assert.equal(parsed.cv.personal.prenom, 'Marie');
  assert.equal(parsed.cv.personal.nom, 'Lefèvre');

  // Experiences: Title Case company above role + role above company + at/chez/@ same-line
  assert.equal(parsed.cv.experiences.length, 5);

  // 1. Doctolib above Senior Product Manager
  assert.equal(parsed.cv.experiences[0].poste, 'Senior Product Manager');
  assert.equal(parsed.cv.experiences[0].entreprise, 'Doctolib');
  assert.equal(parsed.cv.experiences[0].ville, 'Paris');
  assert.equal(parsed.cv.experiences[0].current, true);

  // 2. Product Owner Data above BlaBlaCar
  assert.equal(parsed.cv.experiences[1].poste, 'Product Owner Data');
  assert.equal(parsed.cv.experiences[1].entreprise, 'BlaBlaCar');
  assert.equal(parsed.cv.experiences[1].ville, 'Lyon');
  assert.equal(parsed.cv.experiences[1].dateDebut, '09/2020');
  assert.equal(parsed.cv.experiences[1].dateFin, '02/2023');

  // 3. Same-line "at"
  assert.equal(parsed.cv.experiences[2].poste, 'Software Engineer');
  assert.equal(parsed.cv.experiences[2].entreprise, 'Stripe');
  assert.equal(parsed.cv.experiences[2].ville, 'Dublin');

  // 4. Same-line "chez"
  assert.equal(parsed.cv.experiences[3].poste, 'Consultante BI');
  assert.equal(parsed.cv.experiences[3].entreprise, 'Capgemini');
  assert.equal(parsed.cv.experiences[3].ville, 'Paris');

  // 5. Same-line "@"
  assert.equal(parsed.cv.experiences[4].poste, 'Data Analyst');
  assert.equal(parsed.cv.experiences[4].entreprise, 'Qonto');

  // Education: Institution above degree AND degree above institution
  assert.equal(parsed.cv.education.length, 2);
  assert.equal(parsed.cv.education[0].diplome, 'Master 2 Intelligence Artificielle');
  assert.equal(parsed.cv.education[0].etablissement, 'Université Paris-Saclay');
  assert.equal(parsed.cv.education[0].ville, 'Orsay');
  assert.equal(parsed.cv.education[0].mention, 'Mention Très Bien');

  assert.equal(parsed.cv.education[1].diplome, 'Bachelor of Science in Computer Science');
  assert.equal(parsed.cv.education[1].etablissement, 'University of Manchester');
  assert.equal(parsed.cv.education[1].ville, 'Manchester');
});

test('PDF Importer Intelligence 6-9: right-aligned dates, date-first/separate-line blocks, full-height sidebar + Hybrid 2-col layouts, and reordered tables without headers', () => {
  // Case 6 & 7: Right-aligned dates (±4px baseline) + date-above-entry & date-below-entry
  const positionedItems = [
    { str: 'LUCAS MOREAU', x: 45, y: 40, w: 140, fontSize: 16, isBold: true, page: 1 },
    { str: 'Ingénieur Supply Chain', x: 45, y: 62, w: 130, fontSize: 11, page: 1 },
    { str: 'lucas@supply.fr | 06 55 44 33 22 | Nantes, France', x: 45, y: 80, w: 260, fontSize: 9, page: 1 },

    { str: 'EXPÉRIENCES PROFESSIONNELLES', x: 45, y: 120, w: 180, fontSize: 11, isBold: true, page: 1 },
    // Entry 1: Title on left, right-aligned date at y=144 (vs 142)
    { str: 'Schneider Electric', x: 45, y: 142, w: 110, fontSize: 10, isBold: true, page: 1 },
    { str: 'Sept. 2022 – Présent', x: 430, y: 144, w: 115, fontSize: 9, page: 1 },
    { str: 'Chef de Projet Logistique', x: 45, y: 158, w: 140, fontSize: 10, isItalic: true, page: 1 },
    { str: '• Optimisé les flux entrepôt (-18 % de délais).', x: 45, y: 174, w: 250, fontSize: 9.5, page: 1 },

    // Entry 2: Date on its OWN line ABOVE company + role
    { str: '01/2020 – 08/2022', x: 45, y: 204, w: 95, fontSize: 9, page: 1 },
    { str: 'Analyste Supply Chain', x: 45, y: 218, w: 125, fontSize: 10, isBold: true, page: 1 },
    { str: 'Decathlon Logistics, Lille', x: 45, y: 232, w: 140, fontSize: 9.5, page: 1 },
    { str: '• Piloté le réapprovisionnement de 35 magasins.', x: 45, y: 246, w: 240, fontSize: 9.5, page: 1 },
  ];

  const ordered1 = reconstructReadingOrderFromItems(positionedItems, 595.28);
  assert.equal(ordered1.detectedLayout, 'single-column');
  const parsed1 = parseExtractedCvText(ordered1.text, {
    detectedLayout: ordered1.detectedLayout,
    rows: ordered1.rows,
  });
  assert.equal(parsed1.cv.experiences.length, 2);
  assert.equal(parsed1.cv.experiences[0].poste, 'Chef de Projet Logistique');
  assert.equal(parsed1.cv.experiences[0].entreprise, 'Schneider Electric');
  assert.equal(parsed1.cv.experiences[0].dateDebut, 'Sept. 2022');
  assert.equal(parsed1.cv.experiences[0].current, true);
  assert.equal(parsed1.cv.experiences[1].poste, 'Analyste Supply Chain');
  assert.equal(parsed1.cv.experiences[1].entreprise, 'Decathlon Logistics');
  assert.equal(parsed1.cv.experiences[1].ville, 'Lille');
  assert.equal(parsed1.cv.experiences[1].dateDebut, '01/2020');
  assert.equal(parsed1.cv.experiences[1].dateFin, '08/2022');

  // Case 8a: Full-height sidebar with CONTACT heading on left & Name/Experience on right
  const sidebarItems = [
    // Left sidebar top (y=40..130)
    { str: 'CONTACT', x: 36, y: 45, w: 60, fontSize: 10, isBold: true, page: 1 },
    { str: 'emma.dupuis@uk.io', x: 36, y: 65, w: 110, fontSize: 9, page: 1 },
    { str: '07 88 99 00 11', x: 36, y: 82, w: 90, fontSize: 9, page: 1 },
    { str: 'Lyon, France', x: 36, y: 99, w: 75, fontSize: 9, page: 1 },
    { str: 'COMPÉTENCES', x: 36, y: 150, w: 95, fontSize: 10, isBold: true, page: 1 },
    { str: 'Python, SQL, Tableau', x: 36, y: 170, w: 120, fontSize: 9, page: 1 },
    { str: 'LANGUES', x: 36, y: 215, w: 70, fontSize: 10, isBold: true, page: 1 },
    { str: 'Anglais : C1', x: 36, y: 235, w: 80, fontSize: 9, page: 1 },

    // Right main column starting at top (y=40)
    { str: 'Emma Dupuis', x: 245, y: 45, w: 130, fontSize: 18, isBold: true, page: 1 },
    { str: 'Business Analyst', x: 245, y: 70, w: 120, fontSize: 11, page: 1 },
    { str: 'WORK EXPERIENCE', x: 245, y: 120, w: 130, fontSize: 11, isBold: true, page: 1 },
    { str: 'Business Analyst — 2021 – Present', x: 245, y: 145, w: 190, fontSize: 10, page: 1 },
    { str: 'FinTech Studio, London', x: 245, y: 162, w: 140, fontSize: 9.5, page: 1 },
    { str: '• Built executive KPI dashboards.', x: 245, y: 180, w: 190, fontSize: 9.5, page: 1 },
    { str: 'EDUCATION', x: 245, y: 225, w: 90, fontSize: 11, isBold: true, page: 1 },
    { str: 'Imperial College London', x: 245, y: 248, w: 150, fontSize: 10, page: 1 },
    { str: 'MSc Business Analytics — 2019 – 2020', x: 245, y: 265, w: 190, fontSize: 9.5, page: 1 },
  ];
  const sidebarOrdered = reconstructReadingOrderFromItems(sidebarItems, 595.28);
  assert.equal(sidebarOrdered.detectedLayout, 'two-column');
  const sidebarParsed = parseExtractedCvText(sidebarOrdered.text, {
    detectedLayout: sidebarOrdered.detectedLayout,
    rows: sidebarOrdered.rows,
  });
  assert.equal(sidebarParsed.cv.personal.prenom, 'Emma');
  assert.equal(sidebarParsed.cv.personal.nom, 'Dupuis');
  assert.equal(sidebarParsed.cv.personal.email, 'emma.dupuis@uk.io');
  assert.equal(sidebarParsed.cv.experiences[0].poste, 'Business Analyst');
  assert.equal(sidebarParsed.cv.education[0].diplome, 'MSc Business Analytics');

  // Case 8b: Hybrid Compact layout (full-width top + 2-column bottom)
  const hybridItems = [
    { str: 'PAUL MERCIER', x: 45, y: 38, w: 140, fontSize: 16, page: 1 },
    { str: 'Product Designer', x: 45, y: 58, w: 120, fontSize: 11, page: 1 },
    { str: 'paul@design.fr | Paris, France', x: 45, y: 76, w: 180, fontSize: 9, page: 1 },
    { str: 'EXPÉRIENCES PROFESSIONNELLES', x: 45, y: 115, w: 200, fontSize: 11, page: 1 },
    { str: 'UX Designer Senior — 02/2021 – Présent', x: 45, y: 138, w: 320, fontSize: 10, page: 1 },
    { str: 'Studio K, Paris — Refonte mobile iOS et Android pour 2M d’utilisateurs.', x: 45, y: 156, w: 420, fontSize: 9.5, page: 1 },
    // Bottom 2 columns starting at y=220
    { str: 'COMPÉTENCES', x: 45, y: 220, w: 100, fontSize: 10, page: 1 },
    { str: 'Figma, Sketch, Design Systems', x: 45, y: 242, w: 160, fontSize: 9, page: 1 },
    { str: 'Qualités : Créativité, Empathie', x: 45, y: 260, w: 160, fontSize: 9, page: 1 },
    { str: 'LANGUES', x: 310, y: 220, w: 70, fontSize: 10, page: 1 },
    { str: 'Français : Langue maternelle', x: 310, y: 242, w: 150, fontSize: 9, page: 1 },
    { str: 'Anglais : C1 (IELTS 7.5)', x: 310, y: 260, w: 140, fontSize: 9, page: 1 },
    { str: 'CENTRES D’INTÉRÊT', x: 310, y: 290, w: 110, fontSize: 10, page: 1 },
    { str: 'Typographie, Photographie', x: 310, y: 310, w: 140, fontSize: 9, page: 1 },
  ];
  const hybridOrdered = reconstructReadingOrderFromItems(hybridItems, 595.28);
  assert.equal(hybridOrdered.detectedLayout, 'two-column');
  const hybridParsed = parseExtractedCvText(hybridOrdered.text, {
    detectedLayout: hybridOrdered.detectedLayout,
    rows: hybridOrdered.rows,
  });
  assert.equal(hybridParsed.cv.experiences[0].poste, 'UX Designer Senior');
  assert.ok(hybridParsed.cv.skills.tools.includes('Figma'));
  assert.equal(hybridParsed.cv.languages.length, 2);
  assert.ok(hybridParsed.cv.interests.includes('Typographie'));

  // Case 9: Table-based layout WITH REORDERED COLUMNS (Dates | Company | Role | Description) AND table WITHOUT column headers
  const reorderedTable = `
Claire Bernard
claire.bernard@corp.fr | 06 12 12 12 12 | Toulouse, France

EXPÉRIENCES PROFESSIONNELLES
Dates | Entreprise | Poste | Missions
09/2021 - 08/2024 | Airbus Solutions | Ingénieure Systèmes | Architecture avionique et tests d'intégration
01/2019 - 08/2021 | Thales | Développeuse Embarquée | Développement C++ temps réel

FORMATION
Université Paul Sabatier | Master Systèmes Embarqués | 2016 - 2018 | Mention Bien
INSA Toulouse | Classe Préparatoire | 2014 - 2016 | Mention Assez Bien
`;
  const tableParsed = parseExtractedCvText(reorderedTable, { detectedLayout: 'table-heavy' });
  assert.equal(tableParsed.cv.experiences.length, 2);
  assert.equal(tableParsed.cv.experiences[0].poste, 'Ingénieure Systèmes');
  assert.equal(tableParsed.cv.experiences[0].entreprise, 'Airbus Solutions');
  assert.equal(tableParsed.cv.experiences[0].dateDebut, '09/2021');
  assert.equal(tableParsed.cv.experiences[0].dateFin, '08/2024');
  assert.ok(tableParsed.cv.experiences[0].description.includes('Architecture avionique'));

  // Headerless table in education correctly separates degree vs institution
  assert.equal(tableParsed.cv.education.length, 2);
  assert.equal(tableParsed.cv.education[0].diplome, 'Master Systèmes Embarqués');
  assert.equal(tableParsed.cv.education[0].etablissement, 'Université Paul Sabatier');
  assert.equal(tableParsed.cv.education[0].mention, 'Mention Bien');
});

test('PDF Importer Intelligence 10-15: multilingual dates, ongoing markers, missing dates isolation, validation/misplaced warnings, real Tf PDF binary stream, and scanned OCR trigger', async () => {
  // Case 10 & 12: Date engine direct checks
  const dShared = extractDateInfo('Stage Ingénieur — Septembre - Décembre 2024');
  assert.ok(dShared);
  assert.equal(dShared.dateDebut, 'Septembre 2024');
  assert.equal(dShared.dateFin, 'Décembre 2024');

  const dDepuis = extractDateInfo('Tech Lead | Depuis septembre 2024');
  assert.ok(dDepuis);
  assert.equal(dDepuis.dateDebut, 'septembre 2024');
  assert.equal(dDepuis.current, true);

  const dSince = extractDateInfo('Principal Architect — Since 01/2023');
  assert.ok(dSince);
  assert.equal(dSince.dateDebut, '01/2023');
  assert.equal(dSince.current, true);

  const dFullDay = extractDateInfo('15/09/2024 – 30/06/2026');
  assert.ok(dFullDay);
  assert.equal(dFullDay.dateDebut, '15/09/2024');
  assert.equal(dFullDay.dateFin, '30/06/2026');

  const dSeason = extractDateInfo('Stage — Été 2024');
  assert.ok(dSeason);
  assert.equal(dSeason.isUnnormalized, true);
  assert.equal(dSeason.rawDateText, 'Été 2024');

  // Case 11, 13 & 14: Multiple entries + Missing dates (no stealing) + Validation issues (institution in experience, isolated institution, description in org)
  const messyCv = `
Hugo Laurent
Ingénieur Logiciel
hugo.laurent@dev.fr | 06 99 88 77 66 | Bordeaux, France

WORK EXPERIENCE
Senior Software Engineer — Since January 2023
DataWave Solutions, Paris
• Designed distributed microservices in Go and Kafka.

Frontend Developer
• Maintained internal design system components.

Université de Bordeaux
Master Informatique
2018 - 2020

EDUCATION
EPITECH Paris
`;
  const messyParsed = parseExtractedCvText(messyCv);
  assert.equal(messyParsed.cv.experiences.length, 3);
  // Entry 1: ongoing
  assert.equal(messyParsed.cv.experiences[0].poste, 'Senior Software Engineer');
  assert.equal(messyParsed.cv.experiences[0].entreprise, 'DataWave Solutions');
  assert.equal(messyParsed.cv.experiences[0].current, true);
  assert.equal(messyParsed.cv.experiences[0].dateDebut, 'January 2023');

  // Entry 2: missing dates -> does NOT steal "2018 - 2020" from Entry 3!
  assert.equal(messyParsed.cv.experiences[1].poste, 'Frontend Developer');
  assert.equal(messyParsed.cv.experiences[1].dateDebut, '');
  assert.equal(messyParsed.cv.experiences[1].dateFin, '');
  assert.ok(messyParsed.experienceMeta?.[1].issues.includes('missing_dates'));
  assert.equal(messyParsed.experienceMeta?.[1].confidence.dates, 'low');

  // Entry 3: institution + degree wrongly placed under WORK EXPERIENCE -> flagged + suggestedSection = 'education'
  assert.ok(messyParsed.experienceMeta?.[2].issues.includes('possible_institution_in_experience'));
  assert.equal(messyParsed.experienceMeta?.[2].suggestedSection, 'education');

  // Education: isolated institution flagged
  assert.equal(messyParsed.cv.education.length, 1);
  assert.equal(messyParsed.cv.education[0].etablissement, 'EPITECH Paris');
  assert.ok(messyParsed.educationMeta?.[0].issues.includes('isolated_institution'));

  // Semantic helper sanity check
  const univSc = scoreLineSemantics('Université Paris-Saclay');
  assert.ok(univSc.institution > univSc.degree);
  const m2DataSc = scoreLineSemantics('Master 2 Data Science');
  assert.ok(m2DataSc.degree >= 9);
  assert.equal(m2DataSc.role, 0);
  assert.ok(scoreLineSemantics('Data Scientist').role >= 7);
  assert.equal(classifyPdfHeading('CONTACT').type, 'contact');

  const dataDegreeInExp = parseExtractedCvText(`
Claire Moreau
Data Analyst
claire@moreau.fr | Paris

EXPÉRIENCES PROFESSIONNELLES
Université Paris-Saclay
Master 2 Data Science
2020 – 2022
`);
  assert.equal(dataDegreeInExp.cv.experiences.length, 1);
  assert.ok(dataDegreeInExp.experienceMeta?.[0].issues.includes('possible_institution_in_experience'));
  assert.equal(dataDegreeInExp.experienceMeta?.[0].suggestedSection, 'education');

  // Real PDF binary stream with /F2 (Bold) and /F3 (Italic) resource mappings
  const stream = `BT /F2 17 Tf 45 780 Td (SOPHIE DUPUIS) Tj ET
BT /F1 11 Tf 45 760 Td (Consultante Cybers\\351curit\\351) Tj ET
BT /F1 9 Tf 45 742 Td (sophie.dupuis@sec.fr \\225 06 01 02 03 04 \\225 Paris, France) Tj ET
BT /F2 11 Tf 45 710 Td (EXP\\311RIENCES PROFESSIONNELLES) Tj ET
BT /F2 10 Tf 45 690 Td (Orange Cyberdefense) Tj ET
BT /F3 10 Tf 45 675 Td (Analyste SOC Senior) Tj ET
BT /F1 9 Tf 455 690 Td (04/2022 - En cours) Tj ET
BT /F1 9 Tf 45 658 Td (\\225 Supervis\\351 la d\\351tection d'incidents sur 15 grands comptes.) Tj ET`;

  const realPdf = `%PDF-1.4
1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj
2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj
3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 595.28 841.89] /Resources << /Font << /F1 5 0 R /F2 6 0 R /F3 7 0 R >> >> /Contents 4 0 R >> endobj
4 0 obj << /Length ${stream.length} >>
stream
${stream}
endstream
endobj
5 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj
6 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >> endobj
7 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Oblique >> endobj
trailer << /Size 8 /Root 1 0 R >>
%%EOF`;

  const binRes = await extractPdfTextNativeFromBytes(new TextEncoder().encode(realPdf));
  assert.equal(binRes.error, undefined);
  const boldOrg = binRes.items.find((it) => it.str.includes('Orange Cyberdefense'));
  const italicRole = binRes.items.find((it) => it.str.includes('Analyste SOC Senior'));
  assert.equal(boldOrg?.isBold, true);
  assert.equal(italicRole?.isItalic, true);

  const binOrdered = reconstructReadingOrderFromItems(binRes.items, 595.28);
  const binParsed = parseExtractedCvText(binOrdered.text, {
    rows: binOrdered.rows,
    detectedLayout: binOrdered.detectedLayout,
  });
  assert.equal(binParsed.cv.experiences.length, 1);
  assert.equal(binParsed.cv.experiences[0].poste, 'Analyste SOC Senior');
  assert.equal(binParsed.cv.experiences[0].entreprise, 'Orange Cyberdefense');
  assert.equal(binParsed.cv.experiences[0].current, true);

  // Case 15: Scanned PDF triggers OCR fallback flag cleanly without errors
  const scannedPdf = `%PDF-1.4
1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj
2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj
3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 595.28 841.89] /Contents 4 0 R >> endobj
4 0 obj << /Length 12 >>
stream
q /Im1 Do Q
endstream
endobj
trailer << /Size 5 /Root 1 0 R >>
%%EOF`;
  const scannedBin = await extractPdfTextNativeFromBytes(new TextEncoder().encode(scannedPdf));
  assert.equal(scannedBin.items.length, 0);
  const scannedParsed = parseExtractedCvText('');
  assert.equal(scannedParsed.isScanned, true);
  assert.equal(scannedParsed.requiresOcr, true);
});

test('Benchmark Regression Suite: control chars, asymmetric 2-col, feminine role/org disambiguation, inline prose year-ranges, specialisation+city, campus city, and wrapped multi-line table rows', async () => {
  // 1. Undecoded CID control characters are stripped from native content streams
  const cidStream = `BT /F1 10 Tf 45 780 Td (\\003\\004\\005) Tj ET
BT /F1 10 Tf 45 760 Td (Valid Header Text) Tj ET`;
  const cidPdf = `%PDF-1.4
1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj
2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj
3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 595.28 841.89] /Contents 4 0 R >> endobj
4 0 obj << /Length ${cidStream.length} >>
stream
${cidStream}
endstream
endobj
trailer << /Size 5 /Root 1 0 R >>
%%EOF`;
  const cidRes = await extractPdfTextNativeFromBytes(new TextEncoder().encode(cidPdf));
  assert.equal(cidRes.items.length, 1);
  assert.equal(cidRes.items[0].str, 'Valid Header Text');

  // 2. Asymmetric 35%/65% two-column layout with full-width header (x_left=40..209, x_right=224..542)
  const asymItems = [
    { str: 'OLIVER GRANT', x: 40, y: 57, w: 136, fontSize: 18, page: 1 },
    { str: 'Cloud Infrastructure Architect', x: 40, y: 70, w: 122, fontSize: 9.5, page: 1 },
    { str: 'oliver.grant@cloud.io | +44 7711 223344 | Manchester, UK', x: 40, y: 80, w: 233, fontSize: 9, page: 1 },
    { str: 'EDUCATION', x: 40, y: 115, w: 59, fontSize: 10, page: 1 },
    { str: 'MEng Systems Engineering', x: 40, y: 133, w: 125, fontSize: 9.5, page: 1 },
    { str: 'Imperial College London', x: 40, y: 143, w: 103, fontSize: 9.5, page: 1 },
    { str: '2013 - 2017', x: 40, y: 154, w: 47, fontSize: 8.8, page: 1 },
    { str: 'SKILLS', x: 40, y: 172, w: 36, fontSize: 10, page: 1 },
    { str: 'AWS, Terraform, Kubernetes', x: 40, y: 189, w: 140, fontSize: 9.5, page: 1 },
    { str: 'WORK EXPERIENCE', x: 224, y: 115, w: 99, fontSize: 10, page: 1 },
    { str: 'Principal Cloud Architect at CloudScale Ltd, Manchester', x: 224, y: 133, w: 254, fontSize: 9.5, page: 1 },
    { str: 'Since 06/2022', x: 224, y: 143, w: 56, fontSize: 8.8, page: 1 },
    { str: 'Designed multi-region AWS landing zones.', x: 235, y: 156, w: 200, fontSize: 9.5, page: 1 },
  ];
  const asymOrd = reconstructReadingOrderFromItems(asymItems, 595.28);
  assert.equal(asymOrd.detectedLayout, 'two-column');
  const asymParsed = parseExtractedCvText(asymOrd.text, {
    detectedLayout: asymOrd.detectedLayout,
    rows: asymOrd.rows,
  });
  assert.equal(asymParsed.cv.experiences.length, 1);
  assert.equal(asymParsed.cv.experiences[0].poste, 'Principal Cloud Architect');
  assert.equal(asymParsed.cv.experiences[0].entreprise, 'CloudScale Ltd');
  assert.equal(asymParsed.cv.education.length, 1);
  assert.equal(asymParsed.cv.education[0].diplome, 'MEng Systems Engineering');
  assert.equal(asymParsed.cv.education[0].etablissement, 'Imperial College London');

  // 3. Narrow-gap HTML table (~9-10pt between columns) + wrapped multi-line table rows with pending hyphenated date ranges
  const wrappedTableItems = [
    { str: 'Liam Carter', x: 49, y: 64, w: 95, fontSize: 17, page: 1 },
    { str: 'Senior Data Engineer', x: 49, y: 80, w: 110, fontSize: 9.2, page: 1 },
    { str: 'Dublin, Ireland | liam@data.io | +353 87 123 4567', x: 49, y: 92, w: 210, fontSize: 9, page: 1 },
    { str: 'WORK EXPERIENCE', x: 49, y: 112, w: 115, fontSize: 10, page: 1 },
    // Row 0 wrapped onto Row 1 (note "03/2022 -" ends with '-' across a wide column gap!)
    { str: 'Senior Data', x: 53, y: 129, w: 51, fontSize: 9.2, page: 1 },
    { str: 'Snowflake', x: 144, y: 129, w: 43, fontSize: 9.2, page: 1 },
    { str: 'Dublin', x: 196, y: 129, w: 26, fontSize: 9.2, page: 1 },
    { str: '03/2022 -', x: 231, y: 129, w: 39, fontSize: 9.2, page: 1 },
    { str: 'Built real-time streaming ingestion pipelines in Kafka and', x: 310, y: 129, w: 229, fontSize: 9.2, page: 1 },
    { str: 'Engineer', x: 53, y: 139.5, w: 38, fontSize: 9.2, page: 1 },
    { str: 'Present', x: 231, y: 139.5, w: 32, fontSize: 9.2, page: 1 },
    { str: 'Scala', x: 310, y: 139.5, w: 24, fontSize: 9.2, page: 1 },
    // Row 2 wrapped onto Row 3
    { str: 'Data Engineer', x: 53, y: 158, w: 60, fontSize: 9.2, page: 1 },
    { str: 'Datadog', x: 144, y: 158, w: 35, fontSize: 9.2, page: 1 },
    { str: 'Paris', x: 196, y: 158, w: 22, fontSize: 9.2, page: 1 },
    { str: '05/2019 -', x: 231, y: 158, w: 39, fontSize: 9.2, page: 1 },
    { str: 'Automated observability ETL workflows across 40', x: 310, y: 158, w: 205, fontSize: 9.2, page: 1 },
    { str: '02/2022', x: 231, y: 168.5, w: 34, fontSize: 9.2, page: 1 },
    { str: 'clusters', x: 310, y: 168.5, w: 33, fontSize: 9.2, page: 1 },
    // Narrow 9.9pt gap table row with city ("Lille")
    { str: 'EDUCATION', x: 49, y: 192, w: 62, fontSize: 10, page: 1 },
    { str: '2015 - 2018', x: 53, y: 212, w: 49, fontSize: 9.2, page: 1 },
    { str: "Diplôme d'Ingénieur", x: 136, y: 212, w: 81, fontSize: 9.2, page: 1 },
    { str: 'Arts et Métiers ParisTech', x: 266, y: 212, w: 102, fontSize: 9.2, page: 1 },
    { str: 'Lille', x: 425.7, y: 212, w: 16.3, fontSize: 9.2, page: 1 },
    { str: 'Mention Bien', x: 451.9, y: 212, w: 54, fontSize: 9.2, page: 1 },
  ];
  const tblOrd = reconstructReadingOrderFromItems(wrappedTableItems, 595.28);
  assert.equal(tblOrd.detectedLayout, 'table-heavy');
  const tblParsed = parseExtractedCvText(tblOrd.text, {
    detectedLayout: tblOrd.detectedLayout,
    rows: tblOrd.rows,
  });
  assert.equal(tblParsed.cv.experiences.length, 2);
  assert.equal(tblParsed.cv.experiences[0].poste, 'Senior Data Engineer');
  assert.equal(tblParsed.cv.experiences[0].entreprise, 'Snowflake');
  assert.equal(tblParsed.cv.experiences[0].ville, 'Dublin');
  assert.equal(tblParsed.cv.experiences[0].dateDebut, '03/2022');
  assert.equal(tblParsed.cv.experiences[0].current, true);
  assert.equal(
    tblParsed.cv.experiences[0].description,
    'Built real-time streaming ingestion pipelines in Kafka and Scala'
  );
  assert.equal(tblParsed.cv.experiences[1].poste, 'Data Engineer');
  assert.equal(tblParsed.cv.experiences[1].entreprise, 'Datadog');
  assert.equal(tblParsed.cv.experiences[1].dateDebut, '05/2019');
  assert.equal(tblParsed.cv.experiences[1].dateFin, '02/2022');
  assert.equal(
    tblParsed.cv.experiences[1].description,
    'Automated observability ETL workflows across 40 clusters'
  );
  assert.equal(tblParsed.cv.education.length, 1);
  assert.equal(tblParsed.cv.education[0].etablissement, 'Arts et Métiers ParisTech');
  assert.equal(tblParsed.cv.education[0].ville, 'Lille');
  assert.equal(tblParsed.cv.education[0].mention, 'Mention Bien');

  // 4. Feminine French role + company containing "Engineering", prose embedded year range,
  //    composite header split, Spécialisation detail row before trailing date, and campus city ("MIT, Cambridge")
  const combinedEdgeCv = `
CAMILLE LAURENT
Ingénieure Systèmes Embarqués
Lyon, France | 06 12 34 56 78 | camille@laurent.fr

EXPÉRIENCES PROFESSIONNELLES
Capgemini Engineering, Lyon | 03/2022 - Présent
Ingénieure Systèmes Embarqués
Piloté la migration cloud 2022-2023 vers Kubernetes sans interruption de service.

FORMATION
PhD in Machine Learning — ETH Zurich, Zurich
Oct 2019 - Mar 2023
MSc Applied Mathematics
EPFL, Lausanne | 2017 - 2019
KEDGE Business School — Talence
Master Programme Grande École
Spécialisation : Finance d'Entreprise
2014 – 2017
MIT , Cambridge
Bachelor of Science in Electrical Engineering — 2010 - 2014
`;
  const edgeParsed = parseExtractedCvText(combinedEdgeCv);
  assert.equal(edgeParsed.cv.experiences.length, 1);
  assert.equal(edgeParsed.cv.experiences[0].poste, 'Ingénieure Systèmes Embarqués');
  assert.equal(edgeParsed.cv.experiences[0].entreprise, 'Capgemini Engineering');
  assert.equal(edgeParsed.cv.experiences[0].ville, 'Lyon');
  assert.equal(edgeParsed.cv.experiences[0].dateDebut, '03/2022');
  assert.equal(edgeParsed.cv.experiences[0].current, true);
  assert.ok(edgeParsed.cv.experiences[0].description.includes('2022-2023'));

  assert.equal(edgeParsed.cv.education.length, 4);
  assert.equal(edgeParsed.cv.education[1].diplome, 'MSc Applied Mathematics');
  assert.equal(edgeParsed.cv.education[1].etablissement, 'EPFL');
  assert.equal(edgeParsed.cv.education[2].etablissement, 'KEDGE Business School');
  assert.equal(edgeParsed.cv.education[2].ville, 'Talence');
  assert.equal(edgeParsed.cv.education[2].specialisation, "Finance d'Entreprise");
  assert.equal(edgeParsed.cv.education[2].dateDebut, '2014');
  assert.equal(edgeParsed.cv.education[2].dateFin, '2017');
  assert.equal(edgeParsed.cv.education[3].etablissement, 'MIT');
  assert.equal(edgeParsed.cv.education[3].ville, 'Cambridge');
  assert.equal(edgeParsed.cv.education[3].diplome, 'Bachelor of Science in Electrical Engineering');
});

test('Real-CV Regression Suite: FR prepositional dates, unbulleted prose isolation, City+State/Country preservation, multi-role same-company inheritance, and spatial OCR reconstruction', () => {
  // 1. Unicode French prepositional dates & ongoing markers
  const dFr = extractDateInfo('De janv. 2020 à déc. 2022');
  assert.ok(dFr);
  assert.equal(dFr.dateDebut, 'janv. 2020');
  assert.equal(dFr.dateFin, 'déc. 2022');

  const dEnPoste = extractDateInfo('03/2020 - En poste');
  assert.ok(dEnPoste);
  assert.equal(dEnPoste.dateDebut, '03/2020');
  assert.equal(dEnPoste.current, true);

  const dToday = extractDateInfo('2019 - Today');
  assert.ok(dToday);
  assert.equal(dToday.dateDebut, '2019');
  assert.equal(dToday.current, true);

  const dOcrSpaced = extractDateInfo('09/2018 02/2021');
  assert.ok(dOcrSpaced);
  assert.equal(dOcrSpaced.dateDebut, '09/2018');
  assert.equal(dOcrSpaced.dateFin, '02/2021');
  assert.equal(dOcrSpaced.isSingleDate, false);

  // 2. Unbulleted prose sentence containing role/institution words stays description (no spurious split)
  const stress1 = `
MARIE DUBOIS
Lead Data Scientist
Paris, France | marie@ds.fr | 06 11 22 33 44

EXPÉRIENCES PROFESSIONNELLES
Lead Data Scientist — Doctolib, Paris (09.2021 - à ce jour)
Pilotage d'une équipe de 5 Data Scientists sur la prédiction de charge hospitalière.
Collaboration étroite avec l'Université Paris-Saclay et des équipes produit.

Data Scientist — Criteo, Paris
Févr. 2019 – Août 2021
Modèles de recommandation temps réel en Python et Spark.

FORMATION
Master of Science in Machine Learning and Applied Statistics
Université Paris-Dauphine, Paris | 2017 - 2019
`;
  const p1 = parseExtractedCvText(stress1);
  assert.equal(p1.cv.experiences.length, 2);
  assert.equal(p1.cv.experiences[0].poste, 'Lead Data Scientist');
  assert.equal(p1.cv.experiences[0].entreprise, 'Doctolib');
  assert.ok(p1.cv.experiences[0].description.includes('Data Scientists'));
  assert.ok(p1.cv.experiences[0].description.includes('Université Paris-Saclay'));
  assert.equal(p1.cv.experiences[1].entreprise, 'Criteo');

  // 3. City, State/Country geographic pairs + promoted multi-role under one company + action sentence guard
  const stress2 = `
ALEXANDRE CHEN
Staff Software Engineer
San Francisco, CA | alex@chen.dev | linkedin.com/in/alexchen

WORK EXPERIENCE
Stripe — San Francisco, CA
Staff Software Engineer | Jan 2023 - Present
Led global payment routing engine redesign for 45 countries.
Senior Software Engineer | Mar 2020 - Dec 2022
Scaled distributed ledger verification pipeline.

Databricks — Remote
Software Engineer | 06/2018 - 02/2020
Built Spark SQL query optimizer extensions.

EDUCATION
Stanford University — Stanford, CA
BSc in Computer Science (2014 - 2018)
`;
  const p2 = parseExtractedCvText(stress2);
  assert.equal(p2.cv.experiences.length, 3);
  assert.equal(p2.cv.experiences[0].entreprise, 'Stripe');
  assert.equal(p2.cv.experiences[0].ville, 'San Francisco, CA');
  assert.equal(p2.cv.experiences[0].poste, 'Staff Software Engineer');
  assert.equal(p2.cv.experiences[1].poste, 'Senior Software Engineer');
  assert.equal(p2.cv.experiences[1].entreprise, 'Stripe');
  assert.equal(p2.cv.experiences[1].ville, 'San Francisco, CA');
  assert.equal(p2.cv.experiences[1].description, 'Scaled distributed ledger verification pipeline.');
  assert.equal(p2.cv.experiences[2].entreprise, 'Databricks');
  assert.equal(p2.cv.experiences[2].ville, 'Remote');

  assert.equal(p2.cv.education.length, 1);
  assert.equal(p2.cv.education[0].etablissement, 'Stanford University');
  assert.equal(p2.cv.education[0].ville, 'Stanford, CA');
  assert.equal(p2.cv.education[0].specialisation, '');

  // 4. Spatial OCR reconstruction preserves column gutters while merging phrase spans
  const ocrSpans = buildOcrPositionedItemsFromTesseract(
    {
      words: [
        { text: 'LUCAS', confidence: 95, bbox: { x0: 40, y0: 40, x1: 120, y1: 68 } },
        { text: 'BERNARD', confidence: 95, bbox: { x0: 130, y0: 40, x1: 250, y1: 68 } },
        { text: 'FORMATION', confidence: 92, bbox: { x0: 40, y0: 180, x1: 170, y1: 202 } },
        { text: 'EXPÉRIENCES', confidence: 92, bbox: { x0: 460, y0: 180, x1: 620, y1: 202 } },
        { text: 'PROFESSIONNELLES', confidence: 92, bbox: { x0: 630, y0: 180, x1: 860, y1: 202 } },
        { text: 'Master', confidence: 90, bbox: { x0: 40, y0: 220, x1: 110, y1: 240 } },
        { text: 'Informatique', confidence: 90, bbox: { x0: 118, y0: 220, x1: 240, y1: 240 } },
        { text: 'Architecte', confidence: 93, bbox: { x0: 460, y0: 220, x1: 570, y1: 240 } },
        { text: 'Cloud', confidence: 93, bbox: { x0: 578, y0: 220, x1: 640, y1: 240 } },
        { text: '—', confidence: 85, bbox: { x0: 646, y0: 220, x1: 662, y1: 240 } },
        { text: 'OVHcloud,', confidence: 91, bbox: { x0: 668, y0: 220, x1: 775, y1: 240 } },
        { text: 'Lyon', confidence: 93, bbox: { x0: 782, y0: 220, x1: 830, y1: 240 } },
        { text: 'INSA', confidence: 90, bbox: { x0: 40, y0: 250, x1: 95, y1: 270 } },
        { text: 'Lyon', confidence: 90, bbox: { x0: 103, y0: 250, x1: 150, y1: 270 } },
        { text: '03/2021', confidence: 92, bbox: { x0: 460, y0: 250, x1: 540, y1: 270 } },
        { text: '-', confidence: 88, bbox: { x0: 546, y0: 250, x1: 556, y1: 270 } },
        { text: 'Présent', confidence: 92, bbox: { x0: 562, y0: 250, x1: 640, y1: 270 } },
        { text: '2015', confidence: 90, bbox: { x0: 40, y0: 280, x1: 90, y1: 300 } },
        { text: '-', confidence: 88, bbox: { x0: 96, y0: 280, x1: 106, y1: 300 } },
        { text: '2018', confidence: 90, bbox: { x0: 112, y0: 280, x1: 162, y1: 300 } },
      ],
    },
    1,
    2.0
  );
  const ocrOrdered = reconstructReadingOrderFromItems(ocrSpans, 595.28);
  assert.equal(ocrOrdered.detectedLayout, 'two-column');
  const ocrParsed = parseExtractedCvText(ocrOrdered.text, {
    detectedLayout: ocrOrdered.detectedLayout,
    rows: ocrOrdered.rows,
    items: ocrSpans,
    pageWidth: 595.28,
  });
  assert.equal(ocrParsed.cv.education.length, 1);
  assert.equal(ocrParsed.cv.education[0].diplome, 'Master Informatique');
  assert.equal(ocrParsed.cv.education[0].etablissement, 'INSA Lyon');
  assert.equal(ocrParsed.cv.experiences.length, 1);
  assert.equal(ocrParsed.cv.experiences[0].poste, 'Architecte Cloud');
  assert.equal(ocrParsed.cv.experiences[0].entreprise, 'OVHcloud');
});

