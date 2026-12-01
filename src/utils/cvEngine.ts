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
