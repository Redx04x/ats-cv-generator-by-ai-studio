/**
 * Pure logic engine for Générateur de CV ATS Professionnel
 * Covers data migration, sanitization, custom sections, section ordering,
 * version comparison diffing, photo optimization metrics, and ATS scoring.
 */

export interface CustomSectionEntry {
  title: string;
  subtitle: string;
  location: string;
  dateDebut: string;
  dateFin: string;
  description: string;
}

export interface CustomSection {
  id: string;
  title: string;
  titleEn: string;
  type: 'paragraph' | 'list' | 'entries';
  content: string;
  items: CustomSectionEntry[];
  enabled: boolean;
}

export interface CvPhoto {
  dataUrl: string;
  jpegUrl?: string;
  enabled: boolean;
  position: 'left' | 'right';
  shape: 'circle' | 'square';
  source: string;
  crop: { nx: number; ny: number; k: number } | null;
  format?: 'jpeg' | 'webp';
  quality?: number;
  width?: number;
  height?: number;
  byteSize?: number;
}

export interface CvData {
  personal: {
    nom: string;
    prenom: string;
    jobTitle: string;
    ville: string;
    telephone: string;
    email: string;
    linkedin: string;
    portfolio: string;
    github: string;
    permis: string;
    mobilite: string;
  };
  optionalEnabled: {
    linkedin: boolean;
    portfolio: boolean;
    github: boolean;
    permis: boolean;
    mobilite: boolean;
  };
  summary: string;
  experiences: Array<{
    poste: string;
    entreprise: string;
    ville: string;
    dateDebut: string;
    dateFin: string;
    current: boolean;
    description: string;
  }>;
  education: Array<{
    diplome: string;
    etablissement: string;
    ville: string;
    dateDebut: string;
    dateFin: string;
    specialisation: string;
    mention: string;
    description: string;
  }>;
  skills: {
    technical: string[];
    tools: string[];
    soft: string[];
  };
  languages: Array<{
    langue: string;
    niveau: string;
    description: string;
  }>;
  certifications: Array<{
    nom: string;
    organisme: string;
    date: string;
    idCert: string;
    lien: string;
  }>;
  projects: Array<{
    nom: string;
    contexte: string;
    technologies: string;
    realisations: string;
    resultats: string;
    lien: string;
  }>;
  activities: Array<{
    fonction: string;
    organisation: string;
    ville: string;
    dateDebut: string;
    dateFin: string;
    description: string;
  }>;
  interests: string[];
  customSections: CustomSection[];
  sectionOrder: string[];
  photo: CvPhoto;
  offerText: string;
  meta: {
    mode: 'professionnel' | 'etudiant';
    template:
      | 'classique'
      | 'moderne'
      | 'etudiant'
      | 'executive'
      | 'corporate'
      | 'academic'
      | 'ats-minimal';
    theme: 'dark' | 'light';
    cvLang: 'fr' | 'en';
    autoFit: boolean;
    schemaVersion: number;
  };
}

export const ALLOWED_TEMPLATES = [
  'classique',
  'moderne',
  'etudiant',
  'executive',
  'corporate',
  'academic',
  'ats-minimal',
] as const;

export const CEFR_LEVELS = [
  'A1',
  'A2',
  'B1',
  'B2',
  'C1',
  'C2',
  'Langue maternelle',
] as const;

export const DEFAULT_PRO_ORDER = [
  'experiences',
  'skills',
  'education',
  'certifications',
  'projects',
  'languages',
  'activities',
  'interests',
];

export const DEFAULT_STUDENT_ORDER = [
  'education',
  'projects',
  'experiences',
  'certifications',
  'skills',
  'languages',
  'activities',
  'interests',
];

export function createEmptyCv(
  theme: 'dark' | 'light' = 'dark',
  lang: 'fr' | 'en' = 'fr'
): CvData {
  return {
    personal: {
      nom: '',
      prenom: '',
      jobTitle: '',
      ville: '',
      telephone: '',
      email: '',
      linkedin: '',
      portfolio: '',
      github: '',
      permis: '',
      mobilite: '',
    },
    optionalEnabled: {
      linkedin: true,
      portfolio: false,
      github: false,
      permis: false,
      mobilite: false,
    },
    summary: '',
    experiences: [],
    education: [],
    skills: { technical: [], tools: [], soft: [] },
    languages: [],
    certifications: [],
    projects: [],
    activities: [],
    interests: [],
    customSections: [],
    sectionOrder: [...DEFAULT_PRO_ORDER],
    photo: {
      dataUrl: '',
      jpegUrl: '',
      enabled: false,
      position: 'right',
      shape: 'circle',
      source: '',
      crop: null,
      format: 'jpeg',
      quality: 0.9,
      width: 0,
      height: 0,
      byteSize: 0,
    },
    offerText: '',
    meta: {
      mode: 'professionnel',
      template: 'executive',
      theme,
      cvLang: lang,
      autoFit: true,
      schemaVersion: 3,
    },
  };
}

function strVal(v: unknown, max: number): string {
  if (typeof v === 'number' && Number.isFinite(v)) v = String(v);
  return typeof v === 'string' ? v.slice(0, max) : '';
}

function strList(v: unknown, maxItems: number, maxLen: number): string[] {
  if (!Array.isArray(v)) return [];
  return v
    .filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
    .slice(0, maxItems)
    .map((x) => x.slice(0, maxLen));
}

export function resolveSectionOrder(
  mode: 'professionnel' | 'etudiant',
  storedOrder: unknown,
  customSections: CustomSection[]
): string[] {
  const baseDefault =
    mode === 'etudiant' ? DEFAULT_STUDENT_ORDER : DEFAULT_PRO_ORDER;
  const validBuiltins = new Set(DEFAULT_PRO_ORDER);
  const validCustoms = new Set(customSections.map((c) => 'custom:' + c.id));
  const result: string[] = [];
  const seen = new Set<string>();

  if (Array.isArray(storedOrder)) {
    for (const rawKey of storedOrder) {
      if (typeof rawKey !== 'string') continue;
      if (
        (validBuiltins.has(rawKey) || validCustoms.has(rawKey)) &&
        !seen.has(rawKey)
      ) {
        seen.add(rawKey);
        result.push(rawKey);
      }
    }
  }

  for (const bKey of baseDefault) {
    if (!seen.has(bKey)) {
      seen.add(bKey);
      result.push(bKey);
    }
  }

  for (const cs of customSections) {
    const cKey = 'custom:' + cs.id;
    if (!seen.has(cKey)) {
      seen.add(cKey);
      result.push(cKey);
    }
  }

  return result;
}

export function sanitizeCvData(data: unknown): CvData | null {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return null;
  const d = data as Record<string, unknown>;
  const known = [
    'personal',
    'summary',
    'experiences',
    'education',
    'skills',
    'languages',
    'certifications',
    'projects',
    'activities',
    'interests',
    'customSections',
    'photo',
    'meta',
  ];
  if (!known.some((k) => Object.prototype.hasOwnProperty.call(d, k))) {
    return null;
  }

  const out = createEmptyCv();
  // Backward-compatible default template for migrated v1/v2 data
  out.meta.template = 'classique';

  if (d.personal && typeof d.personal === 'object') {
    const p = d.personal as Record<string, unknown>;
    (Object.keys(out.personal) as Array<keyof CvData['personal']>).forEach(
      (k) => {
        out.personal[k] = strVal(p[k], 300);
      }
    );
  }

  if (d.optionalEnabled && typeof d.optionalEnabled === 'object') {
    const oe = d.optionalEnabled as Record<string, unknown>;
    (
      Object.keys(
        out.optionalEnabled
      ) as Array<keyof CvData['optionalEnabled']>
    ).forEach((k) => {
      if (k in oe) out.optionalEnabled[k] = Boolean(oe[k]);
    });
  }

  out.summary = strVal(d.summary, 4000);

  if (Array.isArray(d.experiences)) {
    out.experiences = d.experiences
      .slice(0, 60)
      .filter((it): it is Record<string, unknown> => Boolean(it && typeof it === 'object'))
      .map((it) => ({
        poste: strVal(it.poste, 300),
        entreprise: strVal(it.entreprise, 300),
        ville: strVal(it.ville, 300),
        dateDebut: strVal(it.dateDebut, 100),
        dateFin: strVal(it.dateFin, 100),
        current: Boolean(it.current),
        description: strVal(it.description, 4000),
      }));
  }

  if (Array.isArray(d.education)) {
    out.education = d.education
      .slice(0, 60)
      .filter((it): it is Record<string, unknown> => Boolean(it && typeof it === 'object'))
      .map((it) => ({
        diplome: strVal(it.diplome, 300),
        etablissement: strVal(it.etablissement, 300),
        ville: strVal(it.ville, 300),
        dateDebut: strVal(it.dateDebut, 100),
        dateFin: strVal(it.dateFin, 100),
        specialisation: strVal(it.specialisation, 300),
        mention: strVal(it.mention, 300),
        description: strVal(it.description, 4000),
      }));
  }

  if (Array.isArray(d.certifications)) {
    out.certifications = d.certifications
      .slice(0, 60)
      .filter((it): it is Record<string, unknown> => Boolean(it && typeof it === 'object'))
      .map((it) => ({
        nom: strVal(it.nom, 300),
        organisme: strVal(it.organisme, 300),
        date: strVal(it.date, 100),
        idCert: strVal(it.idCert, 200),
        lien: strVal(it.lien, 400),
      }));
  }

  if (Array.isArray(d.projects)) {
    out.projects = d.projects
      .slice(0, 60)
      .filter((it): it is Record<string, unknown> => Boolean(it && typeof it === 'object'))
      .map((it) => ({
        nom: strVal(it.nom, 300),
        contexte: strVal(it.contexte, 2000),
        technologies: strVal(it.technologies, 400),
        realisations: strVal(it.realisations, 4000),
        resultats: strVal(it.resultats, 400),
        lien: strVal(it.lien, 400),
      }));
  }

  if (Array.isArray(d.activities)) {
    out.activities = d.activities
      .slice(0, 60)
      .filter((it): it is Record<string, unknown> => Boolean(it && typeof it === 'object'))
      .map((it) => ({
        fonction: strVal(it.fonction, 300),
        organisation: strVal(it.organisation, 300),
        ville: strVal(it.ville, 300),
        dateDebut: strVal(it.dateDebut, 100),
        dateFin: strVal(it.dateFin, 100),
        description: strVal(it.description, 4000),
      }));
  }

  if (Array.isArray(d.languages)) {
    out.languages = d.languages
      .slice(0, 60)
      .filter((it): it is Record<string, unknown> => Boolean(it && typeof it === 'object'))
      .map((it) => {
        const niv = strVal(it.niveau, 60);
        return {
          langue: strVal(it.langue, 150),
          niveau: (CEFR_LEVELS as readonly string[]).includes(niv) ? niv : 'B1',
          description: strVal(it.description, 300),
        };
      });
  }

  if (d.skills && typeof d.skills === 'object') {
    const sk = d.skills as Record<string, unknown>;
    out.skills.technical = strList(sk.technical, 80, 120);
    out.skills.tools = strList(sk.tools, 80, 120);
    out.skills.soft = strList(sk.soft, 80, 120);
  }

  out.interests = strList(d.interests, 40, 160);

  if (Array.isArray(d.customSections)) {
    const seenIds = new Set<string>();
    out.customSections = d.customSections
      .slice(0, 25)
      .filter((cs): cs is Record<string, unknown> => Boolean(cs && typeof cs === 'object'))
      .map((cs, idx) => {
        let id = strVal(cs.id, 40).replace(/[^A-Za-z0-9_-]/g, '');
        if (!id || seenIds.has(id)) id = 'cs_' + idx + '_' + Date.now().toString(36);
        seenIds.add(id);
        const rawType = strVal(cs.type, 20);
        const type: CustomSection['type'] =
          rawType === 'list' || rawType === 'entries' ? rawType : 'paragraph';
        const items: CustomSectionEntry[] = Array.isArray(cs.items)
          ? cs.items
              .slice(0, 40)
              .filter((it): it is Record<string, unknown> => Boolean(it && typeof it === 'object'))
              .map((it) => ({
                title: strVal(it.title, 300),
                subtitle: strVal(it.subtitle, 300),
                location: strVal(it.location, 200),
                dateDebut: strVal(it.dateDebut, 100),
                dateFin: strVal(it.dateFin, 100),
                description: strVal(it.description, 4000),
              }))
          : [];
        const title = strVal(cs.title, 120) || 'Section personnalisée';
        return {
          id,
          title,
          titleEn: strVal(cs.titleEn, 120) || title,
          type,
          content: strVal(cs.content, 6000),
          items,
          enabled: cs.enabled === undefined ? true : Boolean(cs.enabled),
        };
      });
  }

  if (d.meta && typeof d.meta === 'object') {
    const m = d.meta as Record<string, unknown>;
    if (m.mode === 'etudiant' || m.mode === 'professionnel') {
      out.meta.mode = m.mode;
    }
    if (
      typeof m.template === 'string' &&
      (ALLOWED_TEMPLATES as readonly string[]).includes(m.template)
    ) {
      out.meta.template = m.template as CvData['meta']['template'];
    }
    if (m.theme === 'light' || m.theme === 'dark') {
      out.meta.theme = m.theme;
    }
    if (m.cvLang === 'en' || m.cvLang === 'fr') {
      out.meta.cvLang = m.cvLang;
    }
    if (typeof m.autoFit === 'boolean') {
      out.meta.autoFit = m.autoFit;
    }
  }

  out.sectionOrder = resolveSectionOrder(
    out.meta.mode,
    d.sectionOrder,
    out.customSections
  );

  out.offerText = strVal(d.offerText, 20000);

  return out;
}

/* ---------- CV Version Comparison Engine ---------- */
export type DiffStatus = 'added' | 'removed' | 'modified' | 'unchanged';

export interface FieldDiff {
  label: string;
  status: DiffStatus;
  valA: string;
  valB: string;
}

export interface SectionDiffSummary {
  key: string;
  title: string;
  status: DiffStatus;
  addedCount: number;
  removedCount: number;
  modifiedCount: number;
  unchangedCount: number;
  details: FieldDiff[];
}

export interface CvComparisonResult {
  totalAdded: number;
  totalRemoved: number;
  totalModified: number;
  totalUnchanged: number;
  orderChanged: boolean;
  orderA: string[];
  orderB: string[];
  sections: SectionDiffSummary[];
}

function diffScalar(label: string, a: string, b: string): FieldDiff {
  const va = (a || '').trim();
  const vb = (b || '').trim();
  if (!va && !vb) return { label, status: 'unchanged', valA: '', valB: '' };
  if (!va && vb) return { label, status: 'added', valA: '', valB: vb };
  if (va && !vb) return { label, status: 'removed', valA: va, valB: '' };
  if (va === vb) return { label, status: 'unchanged', valA: va, valB: vb };
  return { label, status: 'modified', valA: va, valB: vb };
}

function diffStringList(
  categoryLabel: string,
  listA: string[],
  listB: string[]
): FieldDiff[] {
  const results: FieldDiff[] = [];
  const normA = new Map<string, string>();
  const normB = new Map<string, string>();
  listA.forEach((s) => {
    const t = s.trim();
    if (t) normA.set(t.toLowerCase(), t);
  });
  listB.forEach((s) => {
    const t = s.trim();
    if (t) normB.set(t.toLowerCase(), t);
  });

  for (const [k, vB] of normB.entries()) {
    if (!normA.has(k)) {
      results.push({
        label: categoryLabel,
        status: 'added',
        valA: '',
        valB: vB,
      });
    } else {
      const vA = normA.get(k)!;
      results.push({
        label: categoryLabel,
        status: vA === vB ? 'unchanged' : 'modified',
        valA: vA,
        valB: vB,
      });
    }
  }
  for (const [k, vA] of normA.entries()) {
    if (!normB.has(k)) {
      results.push({
        label: categoryLabel,
        status: 'removed',
        valA: vA,
        valB: '',
      });
    }
  }
  return results;
}

export function compareCvVersions(cvA: CvData, cvB: CvData): CvComparisonResult {
  const sections: SectionDiffSummary[] = [];

  const summarize = (
    key: string,
    title: string,
    details: FieldDiff[]
  ): SectionDiffSummary => {
    let addedCount = 0;
    let removedCount = 0;
    let modifiedCount = 0;
    let unchangedCount = 0;
    for (const d of details) {
      if (!d.valA && !d.valB && d.status === 'unchanged') continue;
      if (d.status === 'added') addedCount++;
      else if (d.status === 'removed') removedCount++;
      else if (d.status === 'modified') modifiedCount++;
      else unchangedCount++;
    }
    let status: DiffStatus = 'unchanged';
    if (addedCount > 0 && removedCount === 0 && modifiedCount === 0 && unchangedCount === 0) {
      status = 'added';
    } else if (removedCount > 0 && addedCount === 0 && modifiedCount === 0 && unchangedCount === 0) {
      status = 'removed';
    } else if (addedCount > 0 || removedCount > 0 || modifiedCount > 0) {
      status = 'modified';
    }
    return {
      key,
      title,
      status,
      addedCount,
      removedCount,
      modifiedCount,
      unchangedCount,
      details: details.filter((d) => Boolean(d.valA || d.valB)),
    };
  };

  // 1. Personal Info
  const pFields: Array<[keyof CvData['personal'], string]> = [
    ['prenom', 'Prénom'],
    ['nom', 'Nom'],
    ['jobTitle', 'Poste ciblé'],
    ['ville', 'Ville'],
    ['telephone', 'Téléphone'],
    ['email', 'Email'],
    ['linkedin', 'LinkedIn'],
    ['portfolio', 'Portfolio'],
    ['github', 'GitHub'],
    ['permis', 'Permis'],
    ['mobilite', 'Mobilité'],
  ];
  sections.push(
    summarize(
      'personal',
      'État civil & coordonnées',
      pFields.map(([k, label]) =>
        diffScalar(label, cvA.personal[k], cvB.personal[k])
      )
    )
  );

  // 2. Summary
  sections.push(
    summarize('summary', 'Profil professionnel', [
      diffScalar('Résumé', cvA.summary, cvB.summary),
    ])
  );

  // 3. Experiences
  const maxExp = Math.max(cvA.experiences.length, cvB.experiences.length);
  const expDiffs: FieldDiff[] = [];
  for (let i = 0; i < maxExp; i++) {
    const eA = cvA.experiences[i];
    const eB = cvB.experiences[i];
    const strA = eA
      ? [eA.poste, eA.entreprise, eA.dateDebut, eA.current ? 'Présent' : eA.dateFin, eA.description]
          .filter(Boolean)
          .join(' | ')
      : '';
    const strB = eB
      ? [eB.poste, eB.entreprise, eB.dateDebut, eB.current ? 'Présent' : eB.dateFin, eB.description]
          .filter(Boolean)
          .join(' | ')
      : '';
    const label =
      (eB && (eB.poste || eB.entreprise)) ||
      (eA && (eA.poste || eA.entreprise)) ||
      `Expérience #${i + 1}`;
    expDiffs.push(diffScalar(label, strA, strB));
  }
  sections.push(summarize('experiences', 'Expériences professionnelles', expDiffs));

  // 4. Education
  const maxEdu = Math.max(cvA.education.length, cvB.education.length);
  const eduDiffs: FieldDiff[] = [];
  for (let i = 0; i < maxEdu; i++) {
    const eA = cvA.education[i];
    const eB = cvB.education[i];
    const strA = eA
      ? [eA.diplome, eA.etablissement, eA.dateDebut, eA.dateFin, eA.specialisation, eA.mention]
          .filter(Boolean)
          .join(' | ')
      : '';
    const strB = eB
      ? [eB.diplome, eB.etablissement, eB.dateDebut, eB.dateFin, eB.specialisation, eB.mention]
          .filter(Boolean)
          .join(' | ')
      : '';
    const label =
      (eB && (eB.diplome || eB.etablissement)) ||
      (eA && (eA.diplome || eA.etablissement)) ||
      `Formation #${i + 1}`;
    eduDiffs.push(diffScalar(label, strA, strB));
  }
  sections.push(summarize('education', 'Formation', eduDiffs));

  // 5. Skills
  const skillDiffs: FieldDiff[] = [
    ...diffStringList('Compétence pro.', cvA.skills.soft, cvB.skills.soft),
    ...diffStringList('Outil', cvA.skills.tools, cvB.skills.tools),
    ...diffStringList('Qualité', cvA.skills.technical, cvB.skills.technical),
  ];
  sections.push(summarize('skills', 'Compétences', skillDiffs));

  // 6. Languages
  const maxLang = Math.max(cvA.languages.length, cvB.languages.length);
  const langDiffs: FieldDiff[] = [];
  for (let i = 0; i < maxLang; i++) {
    const lA = cvA.languages[i];
    const lB = cvB.languages[i];
    const strA = lA ? [lA.langue, lA.niveau, lA.description].filter(Boolean).join(' — ') : '';
    const strB = lB ? [lB.langue, lB.niveau, lB.description].filter(Boolean).join(' — ') : '';
    const label = (lB && lB.langue) || (lA && lA.langue) || `Langue #${i + 1}`;
    langDiffs.push(diffScalar(label, strA, strB));
  }
  sections.push(summarize('languages', 'Langues', langDiffs));

  // 7. Custom Sections
  const mapA = new Map(cvA.customSections.map((c) => [c.id, c]));
  const mapB = new Map(cvB.customSections.map((c) => [c.id, c]));
  const allCustomIds = new Set([...mapA.keys(), ...mapB.keys()]);
  const customDiffs: FieldDiff[] = [];
  for (const cid of allCustomIds) {
    const cA = mapA.get(cid);
    const cB = mapB.get(cid);
    const ser = (c?: CustomSection) => {
      if (!c || !c.enabled) return '';
      if (c.type === 'entries') {
        return c.items
          .map((it) => [it.title, it.subtitle, it.dateDebut, it.dateFin, it.description].filter(Boolean).join(' | '))
          .join(' ; ');
      }
      return c.content;
    };
    const label = (cB && cB.title) || (cA && cA.title) || cid;
    customDiffs.push(diffScalar(label, ser(cA), ser(cB)));
  }
  if (customDiffs.length > 0) {
    sections.push(summarize('customSections', 'Sections personnalisées', customDiffs));
  }

  let totalAdded = 0;
  let totalRemoved = 0;
  let totalModified = 0;
  let totalUnchanged = 0;
  for (const s of sections) {
    totalAdded += s.addedCount;
    totalRemoved += s.removedCount;
    totalModified += s.modifiedCount;
    totalUnchanged += s.unchangedCount;
  }

  const orderA = cvA.sectionOrder || DEFAULT_PRO_ORDER;
  const orderB = cvB.sectionOrder || DEFAULT_PRO_ORDER;
  const orderChanged = orderA.join(',') !== orderB.join(',');

  return {
    totalAdded,
    totalRemoved,
    totalModified,
    totalUnchanged,
    orderChanged,
    orderA,
    orderB,
    sections,
  };
}

/* =========================================================================
   PDF SPATIAL READING-ORDER & INTELLIGENT CV EXTRACTION ENGINE
   ========================================================================= */

export interface PdfPositionedTextItem {
  str: string;
  x: number;
  y: number; // Top-down normalized coordinate (0 = top of page)
  w?: number;
  h?: number;
  page: number;
}

export type ConfidenceLevel = 'high' | 'medium' | 'low';

export interface ExtractionFieldConfidence {
  field: string;
  label: string;
  confidence: ConfidenceLevel;
  reason?: string;
}

export interface ParsedCvExtractionResult {
  cv: CvData;
  isScanned: boolean;
  requiresOcr: boolean;
  charCount: number;
  pageCount: number;
  detectedLayout: 'single-column' | 'two-column' | 'table-heavy' | 'scanned';
  overallConfidence: ConfidenceLevel;
  fieldConfidences: Record<string, ConfidenceLevel>;
  uncertainFields: ExtractionFieldConfidence[];
  warnings: string[];
  rawText: string;
}

/**
 * Reconstructs natural reading order from positioned PDF text items across pages.
 * Handles single-column, two-column layouts, and tabular rows.
 */
export function reconstructReadingOrderFromItems(
  items: PdfPositionedTextItem[],
  pageWidth = 595.28
): { text: string; detectedLayout: 'single-column' | 'two-column' | 'table-heavy' | 'scanned' } {
  const cleanItems = items
    .map((it) => ({
      ...it,
      str: (it.str || '').replace(/\s+/g, ' ').trim(),
    }))
    .filter((it) => it.str.length > 0);

  if (cleanItems.length === 0) {
    return { text: '', detectedLayout: 'scanned' };
  }

  const byPage = new Map<number, PdfPositionedTextItem[]>();
  for (const it of cleanItems) {
    const p = it.page || 1;
    if (!byPage.has(p)) byPage.set(p, []);
    byPage.get(p)!.push(it);
  }

  let twoColPages = 0;
  let tableRowsCount = 0;
  const pageTexts: string[] = [];

  const sortedPages = Array.from(byPage.keys()).sort((a, b) => a - b);

  for (const p of sortedPages) {
    const pItems = byPage.get(p)!;
    // Detect if page has a two-column split below header (y > 110)
    const bodyItems = pItems.filter((it) => it.y > 110);
    const midX = pageWidth * 0.46;
    const gutterMin = pageWidth * 0.36;
    const gutterMax = pageWidth * 0.54;

    let leftCount = 0;
    let rightCount = 0;
    let crossingGutter = 0;

    for (const it of bodyItems) {
      const w = it.w || it.str.length * 4.5;
      const endX = it.x + w;
      if (it.x < gutterMin && endX > gutterMax) {
        crossingGutter++;
      } else if (it.x < midX) {
        leftCount++;
      } else if (it.x >= midX) {
        rightCount++;
      }
    }

    const isTwoColumn =
      bodyItems.length >= 6 &&
      leftCount >= 3 &&
      rightCount >= 3 &&
      crossingGutter <= Math.floor(bodyItems.length * 0.15);

    if (isTwoColumn) {
      twoColPages++;
      const headerItems = pItems.filter((it) => it.y <= 110);
      const leftCol = bodyItems.filter((it) => it.x < midX);
      const rightCol = bodyItems.filter((it) => it.x >= midX);

      const hLines = groupIntoLines(headerItems);
      const lLines = groupIntoLines(leftCol);
      const rLines = groupIntoLines(rightCol);

      pageTexts.push(
        [...hLines.lines, ...lLines.lines, ...rLines.lines].join('\n')
      );
      tableRowsCount += hLines.tableRows + lLines.tableRows + rLines.tableRows;
    } else {
      const grouped = groupIntoLines(pItems);
      pageTexts.push(grouped.lines.join('\n'));
      tableRowsCount += grouped.tableRows;
    }
  }

  const detectedLayout =
    twoColPages > 0
      ? 'two-column'
      : tableRowsCount >= 3
      ? 'table-heavy'
      : 'single-column';

  return {
    text: pageTexts.join('\n\n'),
    detectedLayout,
  };
}

function groupIntoLines(items: PdfPositionedTextItem[]): {
  lines: string[];
  tableRows: number;
} {
  if (!items.length) return { lines: [], tableRows: 0 };
  const sorted = [...items].sort((a, b) =>
    Math.abs(a.y - b.y) <= 4 ? a.x - b.x : a.y - b.y
  );

  const rowGroups: PdfPositionedTextItem[][] = [];
  for (const it of sorted) {
    const lastGroup = rowGroups[rowGroups.length - 1];
    if (lastGroup && Math.abs(lastGroup[0].y - it.y) <= 4.5) {
      lastGroup.push(it);
    } else {
      rowGroups.push([it]);
    }
  }

  let tableRows = 0;
  const lines: string[] = [];
  for (const group of rowGroups) {
    group.sort((a, b) => a.x - b.x);
    if (group.length >= 3) {
      // Check if distinct columns (table row)
      let distinctCols = 1;
      for (let i = 1; i < group.length; i++) {
        const prev = group[i - 1];
        const prevEnd = prev.x + (prev.w || prev.str.length * 4.5);
        if (group[i].x - prevEnd > 24) distinctCols++;
      }
      if (distinctCols >= 3) {
        tableRows++;
        lines.push(group.map((g) => g.str).join(' | '));
        continue;
      }
    }
    let lineStr = '';
    for (let i = 0; i < group.length; i++) {
      if (i === 0) {
        lineStr = group[i].str;
      } else {
        const prev = group[i - 1];
        const prevEnd = prev.x + (prev.w || prev.str.length * 4.5);
        const gap = group[i].x - prevEnd;
        lineStr += (gap > 28 ? ' — ' : ' ') + group[i].str;
      }
    }
    lines.push(lineStr.trim());
  }

  return { lines, tableRows };
}

const KNOWN_TOOLS_LIST = [
  'Excel', 'Power BI', 'Tableau', 'Jira', 'Trello', 'Asana', 'Notion', 'Confluence',
  'Figma', 'Sketch', 'Adobe XD', 'Photoshop', 'Illustrator', 'InDesign', 'Canva',
  'Git', 'GitHub', 'GitLab', 'Docker', 'Kubernetes', 'AWS', 'Azure', 'GCP',
  'Python', 'JavaScript', 'TypeScript', 'React', 'Angular', 'Vue', 'Node.js',
  'Java', 'C#', 'C++', 'PHP', 'SQL', 'PostgreSQL', 'MySQL', 'MongoDB',
  'SAP', 'Salesforce', 'HubSpot', 'Google Analytics', 'Word', 'PowerPoint',
  'Outlook', 'Teams', 'Slack', 'Linux', 'AutoCAD', 'SolidWorks', 'MATLAB', 'SPSS', 'R'
];

const KNOWN_QUALITIES_LIST = [
  'rigueur', 'rigoureux', 'rigoureuse', 'autonomie', 'autonome',
  "esprit d'équipe", "travail d'équipe", 'travail en équipe', 'communication',
  'organisation', "sens de l'organisation", 'adaptabilité', 'curiosité',
  'créativité', 'leadership', 'proactivité', 'réactivité', 'écoute',
  'empathie', 'ponctualité', 'persévérance', 'esprit critique', "esprit d'analyse",
  'teamwork', 'team spirit', 'autonomy', 'attention to detail', 'adaptability',
  'problem solving', 'critical thinking', 'time management', 'analytical thinking',
  'creativity', 'proactivity', 'reliability'
];

function normHeading(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/^[\d]+[\.\)\-\s]+/, '')
    .replace(/[^a-z0-9\s&\/']/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function classifyHeading(line: string): {
  type:
    | 'summary'
    | 'experiences'
    | 'education'
    | 'skills'
    | 'tools'
    | 'qualities'
    | 'languages'
    | 'certifications'
    | 'projects'
    | 'activities'
    | 'interests'
    | 'custom'
    | null;
  rawTitle: string;
} {
  const trimmed = line.trim();
  if (!trimmed || trimmed.length > 68) return { type: null, rawTitle: '' };
  // Avoid matching sentences or bullet points or lines with dates/emails
  if (/^[•\-\*–—]/.test(trimmed)) return { type: null, rawTitle: '' };
  if (/@/.test(trimmed) || /\b(19|20)\d{2}\b/.test(trimmed)) {
    return { type: null, rawTitle: '' };
  }
  if (trimmed.includes('|') && trimmed.split('|').length >= 3) {
    return { type: null, rawTitle: '' };
  }

  const clean = normHeading(trimmed.replace(/:$/, ''));
  if (!clean || clean.length < 3) return { type: null, rawTitle: '' };

  const exactMap: Record<
    string,
    | 'summary'
    | 'experiences'
    | 'education'
    | 'skills'
    | 'tools'
    | 'qualities'
    | 'languages'
    | 'certifications'
    | 'projects'
    | 'activities'
    | 'interests'
  > = {
    profil: 'summary',
    'profil professionnel': 'summary',
    resume: 'summary',
    'resume professionnel': 'summary',
    'a propos': 'summary',
    objectif: 'summary',
    'objectif professionnel': 'summary',
    profile: 'summary',
    'professional profile': 'summary',
    summary: 'summary',
    'professional summary': 'summary',
    'executive summary': 'summary',
    'about me': 'summary',
    objective: 'summary',

    experience: 'experiences',
    experiences: 'experiences',
    'experience professionnelle': 'experiences',
    'experiences professionnelles': 'experiences',
    'parcours professionnel': 'experiences',
    'emplois et stages': 'experiences',
    stages: 'experiences',
    'work experience': 'experiences',
    'professional experience': 'experiences',
    'employment history': 'experiences',
    'career history': 'experiences',
    'work history': 'experiences',

    formation: 'education',
    formations: 'education',
    education: 'education',
    'education & formation': 'education',
    'education and training': 'education',
    diplomes: 'education',
    'diplomes et formations': 'education',
    etudes: 'education',
    'parcours academique': 'education',
    'academic background': 'education',
    qualifications: 'education',

    competences: 'skills',
    'competences cles': 'skills',
    'competences techniques': 'skills',
    'competences professionnelles': 'skills',
    'savoir faire': 'skills',
    skills: 'skills',
    'technical skills': 'skills',
    'core competencies': 'skills',
    'key skills': 'skills',
    expertise: 'skills',

    outils: 'tools',
    logiciels: 'tools',
    'outils & logiciels': 'tools',
    'outils et logiciels': 'tools',
    'outils informatiques': 'tools',
    technologies: 'tools',
    tools: 'tools',
    'tools & software': 'tools',
    software: 'tools',

    qualites: 'qualities',
    'savoir etre': 'qualities',
    'soft skills': 'qualities',
    strengths: 'qualities',

    langues: 'languages',
    'competences linguistiques': 'languages',
    languages: 'languages',

    certifications: 'certifications',
    certification: 'certifications',
    certificats: 'certifications',
    'certifications & formations': 'certifications',
    'licenses & certifications': 'certifications',
    'certifications and licenses': 'certifications',

    projets: 'projects',
    'projets academiques': 'projects',
    'projets personnels': 'projects',
    'projets & realisations': 'projects',
    projects: 'projects',
    'key projects': 'projects',
    'academic projects': 'projects',

    activites: 'activities',
    'activites & engagement associatif': 'activities',
    'activites / engagement associatif': 'activities',
    'engagement associatif': 'activities',
    benevolat: 'activities',
    'vie associative': 'activities',
    activities: 'activities',
    'activities / volunteering': 'activities',
    volunteering: 'activities',
    'volunteer experience': 'activities',
    'extracurricular activities': 'activities',

    "centres d'interet": 'interests',
    'centres d interet': 'interests',
    interets: 'interests',
    loisirs: 'interests',
    hobbies: 'interests',
    interests: 'interests',
    'hobbies & interests': 'interests',
  };

  if (exactMap[clean]) {
    return { type: exactMap[clean], rawTitle: trimmed.replace(/:$/, '').trim() };
  }

  // Custom section detection for explicit uppercase or numbered headings
  const customPatterns = [
    'publications',
    'publications & conferences',
    'conferences',
    'distinctions',
    'prix',
    'prix & distinctions',
    'recompenses',
    'brevets',
    'references',
    'awards',
    'honors',
    'honours',
    'honors & awards',
    'patents',
    'publications and conferences',
    'research',
    'recherche',
    'enseignements',
    'teaching',
    'affiliations',
  ];
  if (customPatterns.includes(clean)) {
    return {
      type: 'custom',
      rawTitle: trimmed.replace(/^[\d]+[\.\)\-\s]+/, '').replace(/:$/, '').trim(),
    };
  }

  // Also detect ALL-CAPS standalone short headers (2 to 45 chars, no lowercase letters) as custom sections if they appear after the header block
  const lettersOnly = trimmed.replace(/[^A-Za-zÀ-ÖØ-öø-ÿ]/g, '');
  if (
    lettersOnly.length >= 4 &&
    trimmed.length <= 42 &&
    trimmed === trimmed.toUpperCase() &&
    !/\d{3,}/.test(trimmed) &&
    !trimmed.includes('@') &&
    trimmed.split(/\s+/).length <= 5
  ) {
    return {
      type: 'custom',
      rawTitle: trimmed.replace(/^[\d]+[\.\)\-\s]+/, '').replace(/:$/, '').trim(),
    };
  }

  return { type: null, rawTitle: '' };
}

function mapLanguageLevel(text: string): { niveau: string; extra: string } {
  const s = text.trim();
  const low = s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

  let niveau = 'B2';
  if (/\b(langue maternelle|maternelle|natif|native|mother tongue)\b/.test(low)) {
    niveau = 'Langue maternelle';
  } else if (/\bc2\b/.test(low) || /\b(bilingue|bilingual|mastery)\b/.test(low)) {
    niveau = 'C2';
  } else if (
    /\bc1\b/.test(low) ||
    /\b(courant|fluent|avance|advanced|professionnel complet|full professional)\b/.test(low)
  ) {
    niveau = 'C1';
  } else if (
    /\bb2\b/.test(low) ||
    /\b(intermediaire avance|upper intermediate|operationnel|professionnel|working proficiency)\b/.test(low)
  ) {
    niveau = 'B2';
  } else if (
    /\bb1\b/.test(low) ||
    /\b(intermediaire|intermediate| Threshold|usuel)\b/.test(low)
  ) {
    niveau = 'B1';
  } else if (
    /\ba2\b/.test(low) ||
    /\b(elementaire|elementary|pre-intermediate|scolaire)\b/.test(low)
  ) {
    niveau = 'A2';
  } else if (/\ba1\b/.test(low) || /\b(debutant|beginner|notions|basic)\b/.test(low)) {
    niveau = 'A1';
  }

  // Extract score or note like TOEIC 925, IELTS 7.5, TOEFL
  const extraParts: string[] = [];
  const examMatch = /\b(TOEIC|TOEFL|IELTS|Cambridge|CLES|DELE|Goethe)[^,;)]*/i.exec(s);
  if (examMatch) extraParts.push(examMatch[0].trim());

  const parenMatch = /\(([^)]+)\)/.exec(s);
  if (parenMatch) {
    const inside = parenMatch[1].trim();
    if (
      !/^(a1|a2|b1|b2|c1|c2|langue maternelle|native|fluent|courant|bilingue)$/i.test(
        inside
      ) &&
      !extraParts.includes(inside)
    ) {
      extraParts.push(inside);
    }
  }

  return { niveau, extra: extraParts.join(' — ') };
}

const DATE_TOKEN =
  '(?:(?:0?[1-9]|1[0-2])\\/(?:19|20)\\d{2}|(?:janv(?:ier)?|f[eé]vr(?:ier)?|mars|avr(?:il)?|mai|juin|juil(?:let)?|ao[uû]t|sept(?:embre)?|oct(?:obre)?|nov(?:embre)?|d[eé]c(?:embre)?|jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\\.?\\s+(?:19|20)\\d{2}|(?:19|20)\\d{2})';
const CURRENT_TOKEN =
  "(?:pr[eé]sent|aujourd'hui|actuel(?:lement)?|en cours|current|present|now|ongoing)";
const DATE_RANGE_REGEX = new RegExp(
  `(${DATE_TOKEN})\\s*(?:[-–—]|\\b(?:au|[aà]|to|until)\\b)\\s*(${DATE_TOKEN}|${CURRENT_TOKEN})`,
  'i'
);
const SINGLE_DATE_REGEX = new RegExp(`^(${DATE_TOKEN})$`, 'i');

function extractDateRangeFromLine(line: string): {
  dateDebut: string;
  dateFin: string;
  current: boolean;
  rest: string;
} | null {
  const m = DATE_RANGE_REGEX.exec(line);
  if (m) {
    const d1 = m[1].trim();
    const d2 = m[2].trim();
    const isCur = new RegExp(`^${CURRENT_TOKEN}$`, 'i').test(d2);
    const rest = (line.slice(0, m.index) + ' ' + line.slice(m.index + m[0].length))
      .replace(/\s*[|—–·•]\s*$/, '')
      .replace(/^\s*[|—–·•]\s*/, '')
      .trim();
    return {
      dateDebut: d1,
      dateFin: isCur ? '' : d2,
      current: isCur,
      rest,
    };
  }
  return null;
}

/**
 * Intelligent CV parser that converts extracted PDF text into a structured CvData object
 * with field-level confidence scores and warnings for uncertain fields.
 */
export function parseExtractedCvText(
  rawText: string,
  options: {
    pageCount?: number;
    detectedLayout?: 'single-column' | 'two-column' | 'table-heavy' | 'scanned';
    theme?: 'dark' | 'light';
    uiLang?: 'fr' | 'en';
  } = {}
): ParsedCvExtractionResult {
  const pageCount = options.pageCount || 1;
  const theme = options.theme || 'dark';
  const uiLang = options.uiLang || 'fr';

  const normalizedText = (rawText || '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(/\u00A0/g, ' ');

  const nonSpaceChars = normalizedText.replace(/\s+/g, '').length;
  const cv = createEmptyCv(theme, uiLang);

  if (nonSpaceChars < 20) {
    return {
      cv,
      isScanned: true,
      requiresOcr: true,
      charCount: nonSpaceChars,
      pageCount,
      detectedLayout: 'scanned',
      overallConfidence: 'low',
      fieldConfidences: {},
      uncertainFields: [],
      warnings: [
        uiLang === 'en'
          ? 'This PDF contains no selectable text (scanned or image-based document). Run OCR to extract text.'
          : 'Ce PDF ne contient aucun texte sélectionnable (document scanné ou image). Lancez la reconnaissance optique (OCR) pour extraire le texte.',
      ],
      rawText: normalizedText,
    };
  }

  // Detect CV language (FR vs EN)
  const lowerAll = normalizedText.toLowerCase();
  const enScore =
    (/\b(experience|education|skills|summary|projects|languages)\b/g.exec(lowerAll) ? 2 : 0) +
    (/\b(managed|developed|coordinated|designed|university|degree)\b/i.test(lowerAll) ? 2 : 0);
  const frScore =
    (/\b(exp[eé]riences?|formation|comp[eé]tences|profil|langues|projets)\b/i.test(lowerAll) ? 2 : 0) +
    (/\b(stage|alternance|universit[eé]|dipl[oô]me|responsable|gestion)\b/i.test(lowerAll) ? 2 : 0);
  cv.meta.cvLang = enScore > frScore ? 'en' : 'fr';

  const rawLines = normalizedText
    .split('\n')
    .map((l) => l.replace(/\s+/g, ' ').trim())
    .filter((l) => l.length > 0);

  const fieldConfidences: Record<string, ConfidenceLevel> = {};
  const uncertainFields: ExtractionFieldConfidence[] = [];
  const warnings: string[] = [];

  // 1. Segment lines into header block + sections
  interface RawSectionBlock {
    type:
      | 'header'
      | 'summary'
      | 'experiences'
      | 'education'
      | 'skills'
      | 'tools'
      | 'qualities'
      | 'languages'
      | 'certifications'
      | 'projects'
      | 'activities'
      | 'interests'
      | 'custom';
    title: string;
    lines: string[];
  }

  const blocks: RawSectionBlock[] = [{ type: 'header', title: 'Header', lines: [] }];
  let seenFirstSection = false;

  for (let i = 0; i < rawLines.length; i++) {
    const line = rawLines[i];
    const h = classifyHeading(line);
    // Avoid classifying the very first line (candidate name) as a custom section
    if (h.type && (i > 0 || h.type !== 'custom')) {
      seenFirstSection = true;
      blocks.push({ type: h.type, title: h.rawTitle, lines: [] });
    } else {
      blocks[blocks.length - 1].lines.push(line);
    }
  }

  // 2. Extract Contact Info (search header first, fallback to whole text for email/phone/links)
  const headerLines = blocks[0].lines;
  const headerJoined = headerLines.join('\n');
  const searchPool = headerJoined + '\n' + normalizedText;

  // Email
  const emailMatch = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/.exec(searchPool);
  if (emailMatch) {
    cv.personal.email = emailMatch[0].toLowerCase();
    fieldConfidences['personal.email'] = 'high';
  } else {
    fieldConfidences['personal.email'] = 'low';
    uncertainFields.push({
      field: 'personal.email',
      label: uiLang === 'en' ? 'Email' : 'Email',
      confidence: 'low',
      reason: uiLang === 'en' ? 'No email address detected' : 'Aucune adresse email détectée',
    });
  }

  // Phone
  const phoneRegex =
    /(?:(?:\+|00)\d{1,3}[\s.-]?)?(?:\(0\)|0)?[1-9](?:[\s.-]?\d{2}){4}|\+\d{1,3}[\s.-]?\d{2,4}[\s.-]?\d{3,4}[\s.-]?\d{3,4}|\(\d{3}\)\s*\d{3}[-\s]\d{4}/g;
  let phoneFound = '';
  let pm: RegExpExecArray | null;
  while ((pm = phoneRegex.exec(searchPool)) !== null) {
    const candidate = pm[0].trim();
    // Ensure not a year range like 2020 - 2024
    if (!/^(19|20)\d{2}\s*[-–]\s*(19|20)\d{2}$/.test(candidate) && candidate.replace(/\D/g, '').length >= 9) {
      phoneFound = candidate;
      break;
    }
  }
  if (phoneFound) {
    cv.personal.telephone = phoneFound;
    fieldConfidences['personal.telephone'] = 'high';
  } else {
    fieldConfidences['personal.telephone'] = 'low';
    uncertainFields.push({
      field: 'personal.telephone',
      label: uiLang === 'en' ? 'Phone' : 'Téléphone',
      confidence: 'low',
      reason: uiLang === 'en' ? 'No phone number detected' : 'Aucun numéro de téléphone détecté',
    });
  }

  // LinkedIn, GitHub, Portfolio
  const linkedinMatch = /(?:https?:\/\/)?(?:www\.)?linkedin\.com\/(?:in|pub)\/[A-Za-z0-9_-]+\/?/i.exec(searchPool);
  if (linkedinMatch) {
    cv.personal.linkedin = linkedinMatch[0].replace(/^https?:\/\/(www\.)?/i, '');
    cv.optionalEnabled.linkedin = true;
    fieldConfidences['personal.linkedin'] = 'high';
  }
  const githubMatch = /(?:https?:\/\/)?(?:www\.)?github\.com\/[A-Za-z0-9_-]+\/?/i.exec(searchPool);
  if (githubMatch) {
    cv.personal.github = githubMatch[0].replace(/^https?:\/\/(www\.)?/i, '');
    cv.optionalEnabled.github = true;
    fieldConfidences['personal.github'] = 'high';
  }
  const urlRegex = /(?:https?:\/\/)?(?:www\.)?([a-zA-Z0-9-]+\.(?:com|fr|io|dev|net|org|me|co\.uk))(?:\/[^\s,;|)]*)?/gi;
  let um: RegExpExecArray | null;
  while ((um = urlRegex.exec(headerJoined)) !== null) {
    const rawUrl = um[0];
    const startIdx = um.index;
    if (startIdx > 0 && headerJoined[startIdx - 1] === '@') continue;
    if (/linkedin\.com|github\.com|gmail\.com|outlook\.|yahoo\.|hotmail\.|email\./i.test(rawUrl)) continue;
    cv.personal.portfolio = rawUrl.replace(/^https?:\/\/(www\.)?/i, '');
    cv.optionalEnabled.portfolio = true;
    fieldConfidences['personal.portfolio'] = 'medium';
    break;
  }

  // Driver's license & Mobility
  const permisMatch = /\b(Permis\s+[A-Z0-9]+(?:\s*\+\s*véhicule)?|Driving\s+licen[cs]e|Driver's\s+licen[cs]e)\b/i.exec(headerJoined);
  if (permisMatch) {
    cv.personal.permis = permisMatch[1].trim();
    cv.optionalEnabled.permis = true;
  }
  const mobMatch = /\b(Mobilit[eé]\s+[^•|,\n]+|Willing to relocate[^•|,\n]*)\b/i.exec(headerJoined);
  if (mobMatch) {
    cv.personal.mobilite = mobMatch[1].trim();
    cv.optionalEnabled.mobilite = true;
  }

  // Parse Name, Job Title, and City from header lines
  const remainingHeaderLines: string[] = [];
  for (const hLine of headerLines) {
    // Check if line contains mostly contact tokens
    const hasContact =
      (cv.personal.email && hLine.toLowerCase().includes(cv.personal.email)) ||
      (cv.personal.telephone && hLine.includes(cv.personal.telephone)) ||
      /linkedin\.com|github\.com/i.test(hLine);

    if (hasContact) {
      // Split by •, |, ·, — to find city or mobility
      const segments = hLine.split(/\s*[•·|]\s*|\s+—\s+/);
      for (const seg of segments) {
        const s = seg.trim();
        if (!s) continue;
        if (s.includes('@')) continue;
        if (cv.personal.telephone && s.includes(cv.personal.telephone)) continue;
        if (/linkedin\.com|github\.com/i.test(s)) continue;
        if (/permis|licen[cs]e/i.test(s)) continue;
        if (/mobilit[eé]|relocate/i.test(s)) continue;
        if (cv.personal.portfolio && s.includes(cv.personal.portfolio)) continue;
        if (!cv.personal.ville && s.length >= 2 && s.length <= 48 && /[A-Za-zÀ-ÖØ-öø-ÿ]/.test(s)) {
          cv.personal.ville = s;
          fieldConfidences['personal.ville'] = 'high';
        }
      }
    } else {
      remainingHeaderLines.push(hLine);
    }
  }

  // Extract name from first clean header line
  if (remainingHeaderLines.length > 0) {
    const firstLine = remainingHeaderLines[0]
      .replace(/^(curriculum\s+vitae|cv)\s*[:\-–—]?\s*/i, '')
      .trim();
    const nameTokens = firstLine.split(/\s+/).filter(Boolean);
    if (
      nameTokens.length >= 2 &&
      nameTokens.length <= 5 &&
      !/\d/.test(firstLine) &&
      firstLine.length <= 55
    ) {
      // Check if one part is uppercase (e.g. "MARTIN Camille" or "Camille MARTIN")
      const isAllUpper = (w: string) =>
        w.length > 1 && w === w.toUpperCase() && w !== w.toLowerCase();
      if (isAllUpper(nameTokens[0]) && !isAllUpper(nameTokens[nameTokens.length - 1])) {
        cv.personal.nom = nameTokens[0];
        cv.personal.prenom = nameTokens.slice(1).join(' ');
      } else {
        cv.personal.prenom = nameTokens[0];
        cv.personal.nom = nameTokens.slice(1).join(' ');
      }
      fieldConfidences['personal.name'] = 'high';
    } else if (nameTokens.length === 1 && !/\d/.test(firstLine)) {
      cv.personal.prenom = nameTokens[0];
      fieldConfidences['personal.name'] = 'medium';
      uncertainFields.push({
        field: 'personal.nom',
        label: uiLang === 'en' ? 'Full name' : 'Nom complet',
        confidence: 'medium',
        reason:
          uiLang === 'en'
            ? 'Only a single name token was detected; verify first and last name'
            : 'Un seul élément de nom a été détecté ; vérifiez le prénom et le nom',
      });
    }

    // Second line in header is typically Job Title (or City if short location)
    for (let idx = 1; idx < remainingHeaderLines.length; idx++) {
      const cand = remainingHeaderLines[idx].trim();
      if (!cand) continue;
      // Check if it looks like a city ("Lyon, France", "75001 Paris", "London, UK")
      if (
        !cv.personal.ville &&
        (/^\d{5}\s+[A-Za-zÀ-ÖØ-öø-ÿ -]+$/.test(cand) ||
          /^[A-Za-zÀ-ÖØ-öø-ÿ -]+,\s*(France|UK|Belgique|Suisse|Canada|USA|Germany| Maroc|Tunisie)$/i.test(
            cand
          ))
      ) {
        cv.personal.ville = cand;
        fieldConfidences['personal.ville'] = 'high';
        continue;
      }
      if (!cv.personal.jobTitle && cand.length <= 95) {
        cv.personal.jobTitle = cand;
        fieldConfidences['personal.jobTitle'] = 'high';
      } else if (! seenFirstSection && cand.length > 95 && !cv.summary) {
        cv.summary = cand;
      }
    }
  }

  if (!cv.personal.prenom && !cv.personal.nom) {
    fieldConfidences['personal.name'] = 'low';
    uncertainFields.push({
      field: 'personal.nom',
      label: uiLang === 'en' ? 'Full name' : 'Nom et prénom',
      confidence: 'low',
      reason:
        uiLang === 'en'
          ? 'Could not reliably identify the candidate name'
          : "Impossible d'identifier avec certitude le nom et le prénom",
    });
  }
  if (!cv.personal.jobTitle) {
    fieldConfidences['personal.jobTitle'] = 'low';
    uncertainFields.push({
      field: 'personal.jobTitle',
      label: uiLang === 'en' ? 'Target job title' : 'Intitulé du poste',
      confidence: 'low',
      reason:
        uiLang === 'en'
          ? 'Target job title was not detected'
          : "L'intitulé du poste recherché n'a pas été détecté",
    });
  }
  if (!cv.personal.ville) {
    fieldConfidences['personal.ville'] = 'low';
    uncertainFields.push({
      field: 'personal.ville',
      label: uiLang === 'en' ? 'City / Location' : 'Ville / Pays',
      confidence: 'low',
      reason:
        uiLang === 'en'
          ? 'Location / city was not detected'
          : "La ville ou localisation n'a pas été détectée",
    });
  }

  // 3. Process Each Section Block
  const detectedSectionOrder: string[] = [];
  const pushOrder = (k: string) => {
    if (!detectedSectionOrder.includes(k)) detectedSectionOrder.push(k);
  };

  for (let bIdx = 1; bIdx < blocks.length; bIdx++) {
    const blk = blocks[bIdx];
    const lines = blk.lines;
    if (!lines.length) continue;

    if (blk.type === 'summary') {
      cv.summary = (cv.summary ? cv.summary + '\n' : '') + lines.join(' ');
      fieldConfidences['summary'] = 'high';
    } else if (blk.type === 'experiences') {
      pushOrder('experiences');
      const parsedExps = parseExperiencesSection(lines);
      cv.experiences.push(...parsedExps);
      fieldConfidences['experiences'] = parsedExps.some((e) => e.poste && e.dateDebut)
        ? 'high'
        : 'medium';
    } else if (blk.type === 'education') {
      pushOrder('education');
      const parsedEdu = parseEducationSection(lines);
      cv.education.push(...parsedEdu);
      fieldConfidences['education'] = parsedEdu.some((e) => e.diplome) ? 'high' : 'medium';
    } else if (blk.type === 'skills' || blk.type === 'tools' || blk.type === 'qualities') {
      pushOrder('skills');
      parseSkillsSection(lines, blk.type, cv.skills);
      fieldConfidences['skills'] = 'high';
    } else if (blk.type === 'languages') {
      pushOrder('languages');
      const parsedLangs = parseLanguagesSection(lines);
      cv.languages.push(...parsedLangs);
      fieldConfidences['languages'] = parsedLangs.length ? 'high' : 'low';
    } else if (blk.type === 'certifications') {
      pushOrder('certifications');
      const parsedCerts = parseCertificationsSection(lines);
      cv.certifications.push(...parsedCerts);
      fieldConfidences['certifications'] = 'high';
    } else if (blk.type === 'projects') {
      pushOrder('projects');
      const parsedProjs = parseProjectsSection(lines);
      cv.projects.push(...parsedProjs);
      fieldConfidences['projects'] = 'high';
    } else if (blk.type === 'activities') {
      pushOrder('activities');
      const parsedActs = parseActivitiesSection(lines);
      cv.activities.push(...parsedActs);
      fieldConfidences['activities'] = 'high';
    } else if (blk.type === 'interests') {
      pushOrder('interests');
      for (const ln of lines) {
        const cleaned = ln.replace(/^[•\-\*–—]\s*/, '');
        const parts = cleaned.split(/\s*[•·,|;]\s*/).map((s) => s.trim()).filter(Boolean);
        for (const p of parts) {
          if (!cv.interests.includes(p)) cv.interests.push(p);
        }
      }
      fieldConfidences['interests'] = 'high';
    } else if (blk.type === 'custom') {
      const csId = 'cs_imp_' + (cv.customSections.length + 1);
      const isBulletList = lines.filter((l) => /^[•\-\*–—]/.test(l)).length >= Math.ceil(lines.length * 0.5);
      const content = lines
        .map((l) => l.replace(/^[•\*]\s*/, '').trim())
        .filter(Boolean)
        .join('\n');
      cv.customSections.push({
        id: csId,
        title: blk.title,
        titleEn: blk.title,
        type: isBulletList ? 'list' : 'paragraph',
        content,
        items: [],
        enabled: true,
      });
      pushOrder('custom:' + csId);
      fieldConfidences['custom:' + csId] = 'medium';
      uncertainFields.push({
        field: 'custom:' + csId,
        label: blk.title,
        confidence: 'medium',
        reason:
          uiLang === 'en'
            ? 'Imported as a custom section — verify section type and title'
            : 'Importée comme section personnalisée — vérifiez le titre et le type',
      });
    }
  }

  // Fallback if no explicit section headings were found in an unusual layout PDF
  if (blocks.length === 1 && remainingHeaderLines.length > 2) {
    cv.summary = remainingHeaderLines.slice(2).join('\n');
    fieldConfidences['summary'] = 'low';
    uncertainFields.push({
      field: 'summary',
      label: uiLang === 'en' ? 'Unstructured content' : 'Contenu non structuré',
      confidence: 'low',
      reason:
        uiLang === 'en'
          ? 'No standard section headings were found; content was placed in the summary for review.'
          : "Aucun titre de section standard n'a été détecté ; le texte a été placé dans le profil pour vérification.",
    });
  }

  if (cv.experiences.length === 0) {
    uncertainFields.push({
      field: 'experiences',
      label: uiLang === 'en' ? 'Professional experience' : 'Expériences professionnelles',
      confidence: 'low',
      reason:
        uiLang === 'en'
          ? 'No work experience entries detected'
          : 'Aucune expérience professionnelle détectée',
    });
  }
  if (cv.education.length === 0) {
    uncertainFields.push({
      field: 'education',
      label: uiLang === 'en' ? 'Education' : 'Formation',
      confidence: 'low',
      reason:
        uiLang === 'en'
          ? 'No education entries detected'
          : 'Aucune formation détectée',
    });
  }

  cv.sectionOrder = resolveSectionOrder(
    cv.meta.mode,
    detectedSectionOrder.length ? detectedSectionOrder : cv.sectionOrder,
    cv.customSections
  );

  const lowCount = uncertainFields.filter((u) => u.confidence === 'low').length;
  const overallConfidence: ConfidenceLevel =
    lowCount === 0 ? 'high' : lowCount <= 2 ? 'medium' : 'low';

  if (uncertainFields.length > 0) {
    warnings.push(
      uiLang === 'en'
        ? `${uncertainFields.length} field(s) require your verification before finalizing the import.`
        : `${uncertainFields.length} champ(s) nécessitent votre vérification avant de valider l'import.`
    );
  }

  return {
    cv,
    isScanned: false,
    requiresOcr: false,
    charCount: nonSpaceChars,
    pageCount,
    detectedLayout: options.detectedLayout || 'single-column',
    overallConfidence,
    fieldConfidences,
    uncertainFields,
    warnings,
    rawText: normalizedText,
  };
}

function splitTitleOrgCity(raw: string): { title: string; org: string; ville: string } {
  let title = String(raw || '').trim();
  let org = '';
  let ville = '';
  if (title.includes(' — ') || title.includes(' - ') || title.includes(' | ')) {
    const parts = title.split(/\s+(?:—|-|\|)\s+/);
    title = parts[0].trim();
    const restOrg = parts.slice(1).join(' — ').trim();
    if (restOrg.includes(',')) {
      const cp = restOrg.split(',');
      org = cp[0].trim();
      ville = cp.slice(1).join(',').trim();
    } else {
      org = restOrg;
    }
  }
  return { title, org, ville };
}

function parseExperiencesSection(lines: string[]): CvData['experiences'] {
  const results: CvData['experiences'] = [];
  let current: CvData['experiences'][0] | null = null;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];

    // Check table row format: Poste | Entreprise | Dates | Description
    if (line.includes('|') && line.split('|').length >= 3) {
      const cells = line.split('|').map((c) => c.trim()).filter(Boolean);
      // Skip table header row
      if (/^(poste|role|position|title|entreprise|company|dates?)$/i.test(cells[0])) {
        continue;
      }
      let poste = '';
      let entreprise = '';
      let dateDebut = '';
      let dateFin = '';
      let isCur = false;
      const descParts: string[] = [];

      for (const cell of cells) {
        const dr = extractDateRangeFromLine(cell);
        if (dr) {
          dateDebut = dr.dateDebut;
          dateFin = dr.dateFin;
          isCur = dr.current;
          if (dr.rest && !poste) poste = dr.rest;
        } else if (!poste) {
          poste = cell;
        } else if (!entreprise) {
          entreprise = cell;
        } else {
          descParts.push(cell);
        }
      }
      if (poste || entreprise) {
        results.push({
          poste,
          entreprise,
          ville: '',
          dateDebut,
          dateFin,
          current: isCur,
          description: descParts.join('\n'),
        });
        current = results[results.length - 1];
        continue;
      }
    }

    const isBullet = /^[•\-\*–—]\s+/.test(line);
    const dr = !isBullet ? extractDateRangeFromLine(line) : null;

    if (dr) {
      if (!dr.rest && current && !current.dateDebut) {
        current.dateDebut = dr.dateDebut;
        current.dateFin = dr.dateFin;
        current.current = dr.current;
        continue;
      }
      // Starting a new experience entry
      const sp = splitTitleOrgCity(dr.rest);
      current = {
        poste: sp.title,
        entreprise: sp.org,
        ville: sp.ville,
        dateDebut: dr.dateDebut,
        dateFin: dr.dateFin,
        current: dr.current,
        description: '',
      };
      results.push(current);
      continue;
    }

    const nextLine = i + 1 < lines.length ? lines[i + 1] : '';
    const nextDr =
      nextLine && !/^[•\-\*–—]\s+/.test(nextLine)
        ? extractDateRangeFromLine(nextLine)
        : null;
    const isNextStandaloneDate = !!(nextDr && !nextDr.rest);

    if (
      !current ||
      (!isBullet &&
        (isNextStandaloneDate ||
          ((current.entreprise || current.description) &&
            (line.includes(' — ') || line.includes(' | ')))))
    ) {
      const sp = splitTitleOrgCity(line.replace(/^[•\-\*–—]\s*/, ''));
      current = {
        poste: sp.title,
        entreprise: sp.org,
        ville: sp.ville,
        dateDebut: '',
        dateFin: '',
        current: false,
        description: '',
      };
      results.push(current);
      continue;
    }

    // Check if this line is the company/city subtitle right after the title+date line
    if (
      !isBullet &&
      !current.entreprise &&
      !current.description &&
      line.length <= 85 &&
      !line.endsWith('.')
    ) {
      if (line.includes(',')) {
        const parts = line.split(',');
        current.entreprise = parts[0].trim();
        current.ville = parts.slice(1).join(',').trim();
      } else if (line.includes(' — ') || line.includes(' - ')) {
        const parts = line.split(/\s+(?:—|-)\s+/);
        current.entreprise = parts[0].trim();
        current.ville = parts.slice(1).join(', ').trim();
      } else {
        current.entreprise = line;
      }
      continue;
    }

    const cleanBullet = line.replace(/^[•\*]\s*/, '').trim();
    current.description = current.description
      ? current.description + '\n' + cleanBullet
      : cleanBullet;
  }

  return results;
}

function parseEducationSection(lines: string[]): CvData['education'] {
  const results: CvData['education'] = [];
  let current: CvData['education'][0] | null = null;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    // Check table row format: Diplôme | Établissement | Dates | Mention
    if (line.includes('|') && line.split('|').length >= 3) {
      const cells = line.split('|').map((c) => c.trim()).filter(Boolean);
      if (/^(dipl[oô]me|degree|formation|[eé]tablissement|institution|dates?)$/i.test(cells[0])) {
        continue;
      }
      let diplome = '';
      let etablissement = '';
      let dateDebut = '';
      let dateFin = '';
      let mention = '';
      for (const cell of cells) {
        const dr = extractDateRangeFromLine(cell);
        if (dr) {
          dateDebut = dr.dateDebut;
          dateFin = dr.dateFin;
        } else if (SINGLE_DATE_REGEX.test(cell)) {
          dateFin = cell;
        } else if (!diplome) {
          diplome = cell;
        } else if (!etablissement) {
          etablissement = cell;
        } else {
          mention = mention ? mention + ' · ' + cell : cell;
        }
      }
      if (diplome || etablissement) {
        results.push({
          diplome,
          etablissement,
          ville: '',
          dateDebut,
          dateFin,
          specialisation: '',
          mention,
          description: '',
        });
        current = results[results.length - 1];
        continue;
      }
    }

    const isBullet = /^[•\-\*–—]\s+/.test(line);
    const dr = !isBullet ? extractDateRangeFromLine(line) : null;

    if (dr) {
      if (!dr.rest && current && !current.dateDebut) {
        current.dateDebut = dr.dateDebut;
        current.dateFin = dr.dateFin;
        continue;
      }
      const sp = splitTitleOrgCity(dr.rest);
      current = {
        diplome: sp.title,
        etablissement: sp.org,
        ville: sp.ville,
        dateDebut: dr.dateDebut,
        dateFin: dr.dateFin,
        specialisation: '',
        mention: '',
        description: '',
      };
      results.push(current);
      continue;
    }

    const nextLine = i + 1 < lines.length ? lines[i + 1] : '';
    const nextDr =
      nextLine && !/^[•\-\*–—]\s+/.test(nextLine)
        ? extractDateRangeFromLine(nextLine)
        : null;
    const isNextStandaloneDate = !!(nextDr && !nextDr.rest);

    if (
      !current ||
      (!isBullet &&
        (isNextStandaloneDate ||
          ((current.etablissement || current.description) &&
            (line.includes(' — ') || line.includes(' | ')))))
    ) {
      const sp = splitTitleOrgCity(line.replace(/^[•\-\*–—]\s*/, ''));
      current = {
        diplome: sp.title,
        etablissement: sp.org,
        ville: sp.ville,
        dateDebut: '',
        dateFin: '',
        specialisation: '',
        mention: '',
        description: '',
      };
      results.push(current);
      continue;
    }

    if (!current.etablissement && !current.description && line.length <= 110) {
      const parts = line.split(/\s+—\s+|\s*,\s*/);
      current.etablissement = parts[0].trim();
      if (parts.length === 2) {
        current.ville = parts[1].trim();
      } else if (parts.length >= 3) {
        current.specialisation = parts[1].trim();
        current.ville = parts.slice(2).join(', ').trim();
      }
      continue;
    }

    if (!current.mention && /\b(mention\s+\w+|honours|honors|merit|distinction|2:1|1st)\b/i.test(line) && line.length <= 45) {
      current.mention = line.trim();
      continue;
    }

    const cleanDesc = line.replace(/^[•\*]\s*/, '').trim();
    current.description = current.description
      ? current.description + '\n' + cleanDesc
      : cleanDesc;
  }

  return results;
}

function parseSkillsSection(
  lines: string[],
  defaultKind: 'skills' | 'tools' | 'qualities',
  target: CvData['skills']
): void {
  const addUnique = (arr: string[], item: string) => {
    const clean = item.replace(/^[•\-\*–—]\s*/, '').trim();
    if (!clean || clean.length > 85) return;
    if (!arr.some((x) => x.toLowerCase() === clean.toLowerCase())) {
      arr.push(clean);
    }
  };

  for (const line of lines) {
    let bucket: 'soft' | 'tools' | 'technical' | 'auto' =
      defaultKind === 'tools'
        ? 'tools'
        : defaultKind === 'qualities'
        ? 'technical'
        : 'auto';

    let content = line;
    const labelMatch = /^([^:]{2,42})\s*:\s*(.+)$/.exec(line);
    if (labelMatch) {
      const lbl = normHeading(labelMatch[1]);
      content = labelMatch[2];
      if (/outil|logiciel|tool|software|technolog|stack/.test(lbl)) {
        bucket = 'tools';
      } else if (/qualit|savoir etre|soft skill|strength|personnalit/.test(lbl)) {
        bucket = 'technical';
      } else if (/competence|skill|metier|pro|savoir faire|expertise/.test(lbl)) {
        bucket = 'soft';
      }
    }

    // Split tokens by comma, bullet, pipe, or semicolon (preserving parentheses like "Excel (TCD, RechercheX)")
    const tokens: string[] = [];
    let cur = '';
    let depth = 0;
    for (let i = 0; i < content.length; i++) {
      const ch = content[i];
      if (ch === '(') depth++;
      else if (ch === ')' && depth > 0) depth--;
      if (depth === 0 && (ch === ',' || ch === ';' || ch === '•' || ch === '·' || ch === '|')) {
        if (cur.trim()) tokens.push(cur.trim());
        cur = '';
      } else {
        cur += ch;
      }
    }
    if (cur.trim()) tokens.push(cur.trim());

    for (const tok of tokens) {
      const cleanTok = tok.replace(/^[•\-\*–—]\s*/, '').trim();
      if (!cleanTok) continue;
      if (bucket === 'tools') {
        addUnique(target.tools, cleanTok);
      } else if (bucket === 'technical') {
        addUnique(target.technical, cleanTok);
      } else if (bucket === 'soft') {
        addUnique(target.soft, cleanTok);
      } else {
        // Auto-classify token
        const lowTok = cleanTok.toLowerCase();
        const isKnownTool = KNOWN_TOOLS_LIST.some((t) =>
          lowTok === t.toLowerCase() || lowTok.startsWith(t.toLowerCase() + ' (')
        );
        const isKnownQuality = KNOWN_QUALITIES_LIST.some((q) => lowTok === q);
        if (isKnownTool) addUnique(target.tools, cleanTok);
        else if (isKnownQuality) addUnique(target.technical, cleanTok);
        else addUnique(target.soft, cleanTok);
      }
    }
  }
}

function parseLanguagesSection(lines: string[]): CvData['languages'] {
  const results: CvData['languages'] = [];
  const expanded: string[] = [];
  for (const line of lines) {
    if (/[|•·]/.test(line)) {
      const parts = line
        .split(/\s*[|•·]\s*/)
        .map((s) => s.trim())
        .filter(Boolean);
      if (parts.length >= 2 && parts.every((p) => /[:()—–-]/.test(p))) {
        expanded.push(...parts);
        continue;
      }
    }
    expanded.push(line);
  }

  for (const line of expanded) {
    const clean = line.replace(/^[•\-\*–—]\s*/, '').trim();
    if (!clean) continue;

    // Check if previous language entry description continuation
    if (
      results.length > 0 &&
      /^(TOEIC|TOEFL|IELTS|Cambridge|Score)/i.test(clean) &&
      !clean.includes(':')
    ) {
      const prev = results[results.length - 1];
      prev.description = prev.description ? prev.description + ' — ' + clean : clean;
      continue;
    }

    // Split by : or — or - or |
    const sepMatch = /^([A-Za-zÀ-ÖØ-öø-ÿ\s]{2,28}?)\s*(?::|—|–|-|\|)\s*(.+)$/.exec(clean);
    if (sepMatch) {
      const langue = sepMatch[1].trim();
      const rest = sepMatch[2].trim();
      const mapped = mapLanguageLevel(rest);
      results.push({
        langue,
        niveau: mapped.niveau,
        description: mapped.extra,
      });
    } else if (clean.length <= 45) {
      const paren = /^([A-Za-zÀ-ÖØ-öø-ÿ\s]{2,25})\s*\(([^)]+)\)/.exec(clean);
      if (paren) {
        const mapped = mapLanguageLevel(paren[2]);
        results.push({
          langue: paren[1].trim(),
          niveau: mapped.niveau,
          description: mapped.extra,
        });
      }
    }
  }

  return results;
}

function parseCertificationsSection(lines: string[]): CvData['certifications'] {
  const results: CvData['certifications'] = [];
  for (const line of lines) {
    const clean = line.replace(/^[•\-\*–—]\s*/, '').trim();
    if (!clean) continue;
    let nom = clean;
    let organisme = '';
    let date = '';
    let idCert = '';

    const idMatch = /\((?:ID\s*:\s*|Score\s*)([^)]+)\)/i.exec(nom);
    if (idMatch) {
      idCert = idMatch[1].trim();
      nom = (nom.slice(0, idMatch.index) + nom.slice(idMatch.index + idMatch[0].length)).trim();
    }

    const parts = nom.split(/\s+—\s+|\s+\|\s+/);
    if (parts.length >= 2) {
      nom = parts[0].trim();
      const meta = parts.slice(1).join(', ').trim();
      const dateMatch = new RegExp(`(${DATE_TOKEN})`, 'i').exec(meta);
      if (dateMatch) {
        date = dateMatch[1];
        organisme = meta
          .replace(dateMatch[0], '')
          .replace(/^[,\s—-]+|[,\s—-]+$/g, '')
          .trim();
      } else {
        organisme = meta;
      }
    }
    if (nom) {
      results.push({ nom, organisme, date, idCert, lien: '' });
    }
  }
  return results;
}

function parseProjectsSection(lines: string[]): CvData['projects'] {
  const results: CvData['projects'] = [];
  let current: CvData['projects'][0] | null = null;

  for (const line of lines) {
    const isBullet = /^[•\-\*–—]\s+/.test(line);

    if (current && /^(R[eé]sultats?|Results?)\s*:\s*(.+)$/i.test(line)) {
      const m = /^(?:R[eé]sultats?|Results?)\s*:\s*(.+)$/i.exec(line);
      if (m) current.resultats = m[1].trim();
      continue;
    }

    if (current && /^(Lien|Link|URL)\s*:\s*(.+)$/i.test(line)) {
      const m = /^(?:Lien|Link|URL)\s*:\s*(.+)$/i.exec(line);
      if (m) current.lien = m[1].trim();
      continue;
    }

    if (!current || (!isBullet && current.realisations && line.length <= 75)) {
      current = {
        nom: line.replace(/^[•\-\*–—]\s*/, ''),
        contexte: '',
        technologies: '',
        realisations: '',
        resultats: '',
        lien: '',
      };
      results.push(current);
      continue;
    }

    if (!isBullet && !current.technologies && (line.includes(',') || /figma|python|sql|react|excel|java|git|notion/i.test(line)) && line.length <= 70) {
      current.technologies = line;
      continue;
    }

    if (!isBullet && !current.contexte && !current.realisations) {
      current.contexte = line;
      continue;
    }

    const b = line.replace(/^[•\*]\s*/, '').trim();
    current.realisations = current.realisations
      ? current.realisations + '\n' + b
      : b;
  }

  return results;
}

function parseActivitiesSection(lines: string[]): CvData['activities'] {
  const results: CvData['activities'] = [];
  let current: CvData['activities'][0] | null = null;

  for (const line of lines) {
    const isBullet = /^[•\-\*–—]\s+/.test(line);
    const dr = !isBullet ? extractDateRangeFromLine(line) : null;
    if (dr) {
      let fonction = dr.rest;
      let organisation = '';
      if (fonction.includes(' — ') || fonction.includes(' - ')) {
        const parts = fonction.split(/\s+(?:—|-)\s+/);
        fonction = parts[0].trim();
        organisation = parts.slice(1).join(' ').trim();
      }
      current = {
        fonction,
        organisation,
        ville: '',
        dateDebut: dr.dateDebut,
        dateFin: dr.dateFin,
        description: '',
      };
      results.push(current);
      continue;
    }

    if (!current) {
      current = {
        fonction: line.replace(/^[•\-\*–—]\s*/, ''),
        organisation: '',
        ville: '',
        dateDebut: '',
        dateFin: '',
        description: '',
      };
      results.push(current);
      continue;
    }

    if (!isBullet && !current.organisation && !current.description && line.length <= 80) {
      const parts = line.split(',');
      current.organisation = parts[0].trim();
      current.ville = parts.slice(1).join(',').trim();
      continue;
    }

    const b = line.replace(/^[•\*]\s*/, '').trim();
    current.description = current.description ? current.description + '\n' + b : b;
  }

  return results;
}

/* =========================================================================
   NATIVE CLIENT-SIDE PDF BINARY STREAM PARSER (PDF.js Companion & Fallback)
   ========================================================================= */

const WIN_ANSI_REVERSE: Record<number, string> = {
  128: '€', 130: '‚', 131: 'ƒ', 132: '„', 133: '…', 134: '†', 135: '‡',
  136: 'ˆ', 137: '‰', 138: 'Š', 139: '‹', 140: 'Œ', 142: 'Ž', 145: '‘',
  146: '’', 147: '“', 148: '”', 149: '•', 150: '–', 151: '—', 152: '˜',
  153: '™', 154: 'š', 155: '›', 156: 'œ', 158: 'ž', 159: 'Ÿ',
};

function cleanPdfMojibake(str: string): string {
  return String(str || '')
    .replace(/â€”/g, '—').replace(/â€“/g, '–').replace(/â€™/g, '’').replace(/â€˜/g, '‘')
    .replace(/â€œ/g, '“').replace(/â€\x9d/g, '”').replace(/â€¢/g, '•').replace(/â€¦/g, '…')
    .replace(/Ã©/g, 'é').replace(/Ã¨/g, 'è').replace(/Ãª/g, 'ê').replace(/Ã«/g, 'ë')
    .replace(/Ã /g, 'à').replace(/Ã¢/g, 'â').replace(/Ã´/g, 'ô').replace(/Ã®/g, 'î')
    .replace(/Ã¯/g, 'ï').replace(/Ã¹/g, 'ù').replace(/Ã»/g, 'û').replace(/Ã§/g, 'ç')
    .replace(/Ã‰/g, 'É').replace(/Ãˆ/g, 'È').replace(/Ã€/g, 'À').replace(/Ã‡/g, 'Ç');
}

export function decodePdfWinAnsiLiteral(raw: string): string {
  let out = '';
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    if (ch !== '\\') {
      const code = raw.charCodeAt(i);
      out += WIN_ANSI_REVERSE[code] || ch;
      continue;
    }
    i++;
    if (i >= raw.length) break;
    const next = raw[i];
    if (next >= '0' && next <= '7') {
      let oct = next;
      if (i + 1 < raw.length && raw[i + 1] >= '0' && raw[i + 1] <= '7') {
        oct += raw[++i];
      }
      if (i + 1 < raw.length && raw[i + 1] >= '0' && raw[i + 1] <= '7') {
        oct += raw[++i];
      }
      const code = parseInt(oct, 8);
      out += WIN_ANSI_REVERSE[code] || String.fromCharCode(code);
    } else if (next === 'n') out += '\n';
    else if (next === 'r') out += '\r';
    else if (next === 't') out += '\t';
    else if (next === 'b') out += '\b';
    else if (next === 'f') out += '\f';
    else if (next === '\n' || next === '\r') {
      if (next === '\r' && raw[i + 1] === '\n') i++;
    } else {
      out += next;
    }
  }
  return cleanPdfMojibake(out);
}

function decodePdfHexLiteral(hex: string): string {
  const clean = hex.replace(/\s+/g, '');
  if (clean.length >= 4 && (clean.startsWith('FEFF') || clean.startsWith('feff'))) {
    let out = '';
    for (let i = 4; i + 3 < clean.length; i += 4) {
      const code = parseInt(clean.slice(i, i + 4), 16);
      if (code > 0) out += String.fromCharCode(code);
    }
    return out;
  }
  let out = '';
  for (let i = 0; i + 1 < clean.length; i += 2) {
    const code = parseInt(clean.slice(i, i + 2), 16);
    if (code > 0) out += WIN_ANSI_REVERSE[code] || String.fromCharCode(code);
  }
  return out;
}

export function parsePdfContentStreamToItems(
  streamText: string,
  pageNum: number,
  pageHeight = 841.89
): PdfPositionedTextItem[] {
  const items: PdfPositionedTextItem[] = [];
  const btBlocks = streamText.match(/\bBT\b[\s\S]*?\bET\b/g) || [];

  for (const block of btBlocks) {
    let curX = 0;
    let curYPdf = 0;
    let leading = 14;

    // Tokenize line by line or operator by operator inside BT..ET
    const tokenRegex =
      /(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)\s+Tm|(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)\s+(Td|TD)|(-?\d+(?:\.\d+)?)\s+TL|(T\*)|\[([\s\S]*?)\]\s*TJ|\((?:\\.|[^\\()]|\((?:\\.|[^\\()])*\))*\)\s*(Tj|')|<([0-9A-Fa-f\s]+)>\s*Tj/g;

    let m: RegExpExecArray | null;
    while ((m = tokenRegex.exec(block)) !== null) {
      if (m[5] !== undefined && m[6] !== undefined) {
        // Tm: a b c d e f Tm
        curX = parseFloat(m[5]);
        curYPdf = parseFloat(m[6]);
      } else if (m[7] !== undefined && m[8] !== undefined) {
        // Td / TD
        const tx = parseFloat(m[7]);
        const ty = parseFloat(m[8]);
        curX += tx;
        curYPdf += ty;
        if (m[9] === 'TD' && ty !== 0) leading = Math.abs(ty);
      } else if (m[10] !== undefined) {
        leading = Math.abs(parseFloat(m[10]));
      } else if (m[11] === 'T*') {
        curYPdf -= leading;
      } else if (m[12] !== undefined) {
        // [ ... ] TJ
        const arrContent = m[12];
        let joined = '';
        const subRe = /\(((?:\\.|[^\\()]|\((?:\\.|[^\\()])*\))*)\)|<([0-9A-Fa-f\s]+)>|(-?\d+(?:\.\d+)?)/g;
        let sm: RegExpExecArray | null;
        while ((sm = subRe.exec(arrContent)) !== null) {
          if (sm[1] !== undefined) {
            joined += decodePdfWinAnsiLiteral(sm[1]);
          } else if (sm[2] !== undefined) {
            joined += decodePdfHexLiteral(sm[2]);
          } else if (sm[3] !== undefined) {
            const kern = parseFloat(sm[3]);
            if (kern < -180 && !joined.endsWith(' ')) joined += ' ';
          }
        }
        if (joined.trim()) {
          items.push({
            str: joined,
            x: curX,
            y: Math.max(0, pageHeight - curYPdf),
            w: joined.length * 4.8,
            page: pageNum,
          });
        }
      } else if (m[13] !== undefined) {
        // (...) Tj or '
        if (m[13] === "'") curYPdf -= leading;
        const litMatch = /^\(((?:\\.|[^\\()]|\((?:\\.|[^\\()])*\))*)\)/.exec(m[0]);
        if (litMatch) {
          const decoded = decodePdfWinAnsiLiteral(litMatch[1]);
          if (decoded.trim()) {
            items.push({
              str: decoded,
              x: curX,
              y: Math.max(0, pageHeight - curYPdf),
              w: decoded.length * 4.8,
              page: pageNum,
            });
          }
        }
      } else if (m[14] !== undefined) {
        const decoded = decodePdfHexLiteral(m[14]);
        if (decoded.trim()) {
          items.push({
            str: decoded,
            x: curX,
            y: Math.max(0, pageHeight - curYPdf),
            w: decoded.length * 4.8,
            page: pageNum,
          });
        }
      }
    }
  }

  return items;
}

async function tryInflateBytes(compressed: Uint8Array): Promise<Uint8Array | null> {
  if (typeof DecompressionStream === 'undefined') return null;
  for (const fmt of ['deflate', 'deflate-raw'] as const) {
    try {
      const ds = new DecompressionStream(fmt);
      const writer = ds.writable.getWriter();
      writer.write(compressed as unknown as BufferSource).catch(() => {});
      writer.close().catch(() => {});
      const reader = ds.readable.getReader();
      const chunks: Uint8Array[] = [];
      let total = 0;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          chunks.push(value);
          total += value.length;
        }
      }
      const out = new Uint8Array(total);
      let pos = 0;
      for (const c of chunks) {
        out.set(c, pos);
        pos += c.length;
      }
      if (out.length > 0) return out;
    } catch (_) {
      // try next format
    }
  }
  return null;
}

export async function extractPdfTextNativeFromBytes(bytes: Uint8Array): Promise<{
  error?: 'corrupted' | 'encrypted';
  pageCount: number;
  hasImages: boolean;
  items: PdfPositionedTextItem[];
}> {
  if (!bytes || bytes.length < 16) {
    return { error: 'corrupted', pageCount: 0, hasImages: false, items: [] };
  }
  const latin1 = new TextDecoder('latin1').decode(bytes);
  if (!latin1.startsWith('%PDF-') && !latin1.slice(0, 1024).includes('%PDF-')) {
    return { error: 'corrupted', pageCount: 0, hasImages: false, items: [] };
  }

  // Detect password-protected / encrypted PDFs
  if (/\/Encrypt\s+\d+\s+\d+\s+R/.test(latin1) || /\/Encrypt\s*<</.test(latin1)) {
    return { error: 'encrypted', pageCount: 0, hasImages: false, items: [] };
  }

  const pageMatches = latin1.match(/\/Type\s*\/Page\b(?!s)/g);
  const pageCount = pageMatches ? Math.max(1, pageMatches.length) : 1;
  const hasImages = /\/Subtype\s*\/Image\b/.test(latin1);

  const items: PdfPositionedTextItem[] = [];
  let streamPageIdx = 1;

  // Locate all stream ... endstream blocks
  const streamRegex = /<<([\s\S]*?)>>\s*stream\r?\n/g;
  let sm: RegExpExecArray | null;
  while ((sm = streamRegex.exec(latin1)) !== null) {
    const dict = sm[1];
    const startOffset = sm.index + sm[0].length;
    const endIdx = latin1.indexOf('endstream', startOffset);
    if (endIdx < 0) break;

    // Trim trailing \r\n before endstream
    let sliceEnd = endIdx;
    if (bytes[sliceEnd - 1] === 0x0a) sliceEnd--;
    if (bytes[sliceEnd - 1] === 0x0d) sliceEnd--;

    if (/\/Subtype\s*\/Image\b/.test(dict)) continue;

    const rawSlice = bytes.subarray(startOffset, sliceEnd);
    let decodedStr = '';

    if (/\/FlateDecode\b/.test(dict)) {
      const inflated = await tryInflateBytes(rawSlice);
      if (inflated) {
        decodedStr = new TextDecoder('latin1').decode(inflated);
      }
    } else if (!/\/Filter\b/.test(dict)) {
      decodedStr = latin1.slice(startOffset, sliceEnd);
    }

    if (decodedStr && decodedStr.includes('BT') && decodedStr.includes('ET')) {
      const pageItems = parsePdfContentStreamToItems(
        decodedStr,
        Math.min(pageCount, streamPageIdx)
      );
      if (pageItems.length > 0) {
        items.push(...pageItems);
        streamPageIdx++;
      }
    }
  }

  return {
    pageCount,
    hasImages,
    items,
  };
}


