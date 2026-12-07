/**
 * Pure logic engine for Générateur de CV ATS Professionnel
 * Covers data migration, sanitization, custom sections, section ordering,
 * version comparison diffing, photo optimization metrics, and ATS scoring.
 */

import {
  reconstructReadingOrderFromItems,
  buildOcrPositionedItemsFromTesseract,
  extractDateInfo,
  extractDateRangeFromLine,
  scoreLineSemantics,
  classifyPdfHeading,
  normPdfHeading,
  parseExtractedCvTextWithDeps,
  type PdfPositionedTextItem,
  type PdfVisualCell,
  type PdfVisualRow,
  type ConfidenceLevel,
  type ExtractionFieldConfidence,
  type RecordIssueCode,
  type IntermediateCvRecord,
  type EntryExtractionMeta,
  type ParsedCvExtractionResult,
} from './pdfCvParser';

export {
  reconstructReadingOrderFromItems,
  buildOcrPositionedItemsFromTesseract,
  extractDateInfo,
  extractDateRangeFromLine,
  scoreLineSemantics,
  classifyPdfHeading,
  normPdfHeading,
  type PdfPositionedTextItem,
  type PdfVisualCell,
  type PdfVisualRow,
  type ConfidenceLevel,
  type ExtractionFieldConfidence,
  type RecordIssueCode,
  type IntermediateCvRecord,
  type EntryExtractionMeta,
  type ParsedCvExtractionResult,
};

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
    hybridCompact?: boolean;
    hybridColumns?: Record<string, 'left' | 'right'>;
    hybridSectionPlacement?: Record<string, HybridPlacement>;
  };
}

export type HybridPlacement = 'auto' | 'full' | 'left' | 'right';

export const ALLOWED_HYBRID_PLACEMENTS = [
  'auto',
  'full',
  'left',
  'right',
] as const;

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
      hybridCompact: false,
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
    } else if (m.template === 'hybride-compact') {
      out.meta.template = 'classique';
      out.meta.hybridCompact = true;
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
    if (typeof m.hybridCompact === 'boolean') {
      out.meta.hybridCompact = m.hybridCompact;
    }
    if (m.hybridColumns && typeof m.hybridColumns === 'object' && !Array.isArray(m.hybridColumns)) {
      const hc = m.hybridColumns as Record<string, unknown>;
      const cleanHc: Record<string, 'left' | 'right'> = {};
      for (const [k, v] of Object.entries(hc)) {
        if (v === 'left' || v === 'right') {
          cleanHc[k.slice(0, 60)] = v;
        }
      }
      out.meta.hybridColumns = cleanHc;
    }
    if (
      m.hybridSectionPlacement &&
      typeof m.hybridSectionPlacement === 'object' &&
      !Array.isArray(m.hybridSectionPlacement)
    ) {
      const hp = m.hybridSectionPlacement as Record<string, unknown>;
      const cleanHp: Record<string, HybridPlacement> = {};
      for (const [k, v] of Object.entries(hp)) {
        if (v === 'auto' || v === 'full' || v === 'left' || v === 'right') {
          cleanHp[k.slice(0, 60)] = v;
        }
      }
      out.meta.hybridSectionPlacement = cleanHp;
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

export const HYBRID_TOP_SECTION_KEYS = ['experiences', 'education', 'projects', 'activities'] as const;

export function isHybridBottomSectionKey(key: string): boolean {
  return (
    key === 'skills' ||
    key === 'certifications' ||
    key === 'languages' ||
    key === 'interests' ||
    key.startsWith('custom:')
  );
}

export function isCvSectionNonEmpty(cv: CvData, key: string): boolean {
  if (key === 'experiences') {
    return cv.experiences.some(
      (e) =>
        Boolean(e.poste.trim() || e.entreprise.trim() || e.description.trim())
    );
  }
  if (key === 'education') {
    return cv.education.some(
      (e) =>
        Boolean(e.diplome.trim() || e.etablissement.trim() || e.description.trim())
    );
  }
  if (key === 'skills') {
    return (
      cv.skills.soft.length > 0 ||
      cv.skills.tools.length > 0 ||
      cv.skills.technical.length > 0
    );
  }
  if (key === 'languages') {
    return cv.languages.some((l) => Boolean(l.langue.trim()));
  }
  if (key === 'certifications') {
    return cv.certifications.some((c) => Boolean(c.nom.trim() || c.organisme.trim()));
  }
  if (key === 'projects') {
    return cv.projects.some(
      (p) => Boolean(p.nom.trim() || p.realisations.trim() || p.technologies.trim())
    );
  }
  if (key === 'activities') {
    return cv.activities.some(
      (a) => Boolean(a.fonction.trim() || a.organisation.trim() || a.description.trim())
    );
  }
  if (key === 'interests') {
    return cv.interests.length > 0;
  }
  if (key.startsWith('custom:')) {
    const id = key.slice(7);
    const cs = (cv.customSections || []).find((c) => c.id === id);
    if (!cs || cs.enabled === false || !cs.title.trim()) return false;
    if (cs.type === 'paragraph' || cs.type === 'list') {
      return Boolean(cs.content.trim());
    }
    return (cs.items || []).some((it) =>
      Boolean(it.title.trim() || it.subtitle.trim() || it.description.trim())
    );
  }
  return false;
}

export function estimateHybridSectionLines(cv: CvData, key: string): number {
  if (!isCvSectionNonEmpty(cv, key)) return 0;
  if (key === 'experiences') {
    const valid = cv.experiences.filter(
      (e) => e.poste.trim() || e.entreprise.trim() || e.description.trim()
    );
    return (
      1.5 +
      valid.reduce((acc, e) => {
        const descLines = e.description
          .split('\n')
          .filter((l) => l.trim()).length;
        return acc + 2 + Math.max(1, descLines * 1.2);
      }, 0)
    );
  }
  if (key === 'education') {
    const valid = cv.education.filter(
      (e) => e.diplome.trim() || e.etablissement.trim() || e.description.trim()
    );
    return 1.5 + valid.length * 2.5;
  }
  if (key === 'projects') {
    const valid = cv.projects.filter(
      (p) => p.nom.trim() || p.realisations.trim() || p.technologies.trim()
    );
    return 1.5 + valid.length * 2.5;
  }
  if (key === 'activities') {
    const valid = cv.activities.filter(
      (a) => a.fonction.trim() || a.organisation.trim() || a.description.trim()
    );
    return 1.5 + valid.length * 2.2;
  }
  if (key === 'skills') {
    let lines = 1.5; // header
    if (cv.skills.soft.length) lines += Math.max(1, Math.ceil(cv.skills.soft.join(', ').length / 42));
    if (cv.skills.tools.length) lines += Math.max(1, Math.ceil(cv.skills.tools.join(', ').length / 42));
    if (cv.skills.technical.length) lines += Math.max(1, Math.ceil(cv.skills.technical.join(', ').length / 42));
    return lines;
  }
  if (key === 'certifications') {
    const valid = cv.certifications.filter((c) => c.nom.trim() || c.organisme.trim());
    return 1.5 + valid.length * 1.3;
  }
  if (key === 'languages') {
    const valid = cv.languages.filter((l) => l.langue.trim());
    let lines = 1.5;
    for (const l of valid) {
      lines += 1 + (l.description.trim() ? 0.9 : 0);
    }
    return lines;
  }
  if (key === 'interests') {
    return 1.5 + Math.max(1, Math.ceil(cv.interests.join(' • ').length / 45));
  }
  if (key.startsWith('custom:')) {
    const id = key.slice(7);
    const cs = (cv.customSections || []).find((c) => c.id === id);
    if (!cs) return 0;
    if (cs.type === 'paragraph' || cs.type === 'list') {
      const nonEmptyLines = cs.content.split('\n').filter((l) => l.trim()).length;
      return 1.5 + Math.max(1, nonEmptyLines * 1.2);
    }
    return 1.5 + (cs.items || []).length * 2.2;
  }
  return 2;
}

/**
 * Resolves the user's requested placement preference ('auto' | 'full' | 'left' | 'right')
 * for a given CV section key, preserving legacy `hybridColumns` ('left' | 'right')
 * when no newer explicit `hybridSectionPlacement` entry exists.
 */
export function getRequestedHybridPlacement(
  cv: CvData,
  key: string
): HybridPlacement {
  const explicit = cv.meta?.hybridSectionPlacement?.[key];
  if (
    explicit === 'auto' ||
    explicit === 'full' ||
    explicit === 'left' ||
    explicit === 'right'
  ) {
    return explicit;
  }
  const legacy = cv.meta?.hybridColumns?.[key];
  if (legacy === 'left' || legacy === 'right') {
    return legacy;
  }
  return 'auto';
}

export function setHybridSectionPlacement(
  cv: CvData,
  key: string,
  placement: HybridPlacement
): void {
  if (!cv.meta.hybridSectionPlacement || typeof cv.meta.hybridSectionPlacement !== 'object') {
    cv.meta.hybridSectionPlacement = {};
  }
  if (
    placement === 'auto' ||
    placement === 'full' ||
    placement === 'left' ||
    placement === 'right'
  ) {
    cv.meta.hybridSectionPlacement[key] = placement;
  } else {
    cv.meta.hybridSectionPlacement[key] = 'auto';
  }
}

export function resetHybridSectionPlacements(cv: CvData): void {
  cv.meta.hybridSectionPlacement = {};
  cv.meta.hybridColumns = {};
}

/**
 * Partitions CV sections for Hybrid Compact Mode:
 * - Respects explicit `hybridSectionPlacement` ('auto' | 'full' | 'left' | 'right') per section.
 * - Falls back to legacy `hybridColumns` ('left' | 'right') if no explicit placement is set.
 * - For 'auto', applies the standard automatic rules:
 *   * Top Zone (100% full width): Experiences, Education, Projects, Activities
 *   * Bottom Zone (50% / 50% 2-column grid): Skills, Certifications, Languages, Interests, and Custom sections.
 */
export function partitionHybridSections(
  cv: CvData,
  includeEmpty = false
): {
  topKeys: string[];
  leftKeys: string[];
  rightKeys: string[];
  resolvedColumns: Record<string, 'left' | 'right'>;
  resolvedPlacements: Record<string, 'full' | 'left' | 'right'>;
  requestedPlacements: Record<string, HybridPlacement>;
} {
  const order = resolveSectionOrder(cv.meta.mode, cv.sectionOrder, cv.customSections || []);
  const activeKeys = includeEmpty
    ? order
    : order.filter((k) => isCvSectionNonEmpty(cv, k));

  const topKeys: string[] = [];
  const bottomCandidates: string[] = [];
  const requestedPlacements: Record<string, HybridPlacement> = {};
  const resolvedPlacements: Record<string, 'full' | 'left' | 'right'> = {};
  const resolvedColumns: Record<string, 'left' | 'right'> = {};

  for (const key of activeKeys) {
    const pref = getRequestedHybridPlacement(cv, key);
    requestedPlacements[key] = pref;
    if (pref === 'full') {
      topKeys.push(key);
      resolvedPlacements[key] = 'full';
    } else if (pref === 'left' || pref === 'right') {
      bottomCandidates.push(key);
    } else {
      // pref === 'auto'
      if (isHybridBottomSectionKey(key)) {
        bottomCandidates.push(key);
      } else {
        topKeys.push(key);
        resolvedPlacements[key] = 'full';
      }
    }
  }

  const bottomSet = new Set(bottomCandidates);
  const skillsLines = bottomSet.has('skills') ? estimateHybridSectionLines(cv, 'skills') : 0;
  const certLines = bottomSet.has('certifications') ? estimateHybridSectionLines(cv, 'certifications') : 0;
  const langLines = bottomSet.has('languages') ? estimateHybridSectionLines(cv, 'languages') : 0;
  const intLines = bottomSet.has('interests') ? estimateHybridSectionLines(cv, 'interests') : 0;

  // Default balanced split:
  // Left column: Compétences (or Certifications + Compétences when skills is short and languages+interests is longer)
  // Right column: Certifications, Langues, Centres d'intérêt
  const autoCertColumn: 'left' | 'right' =
    skillsLines > 0 &&
    certLines > 0 &&
    skillsLines + certLines <= langLines + intLines
      ? 'left'
      : 'right';

  let leftWeight = 0;
  let rightWeight = 0;

  // First pass: assign built-in sections in bottomCandidates and any custom sections with explicit left/right placement
  for (const key of bottomCandidates) {
    const pref = requestedPlacements[key];
    if (key.startsWith('custom:') && pref === 'auto') continue;
    const w = estimateHybridSectionLines(cv, key);
    let col: 'left' | 'right';
    if (pref === 'left' || pref === 'right') {
      col = pref;
    } else if (key === 'skills') {
      col = 'left';
    } else if (key === 'certifications') {
      col = autoCertColumn;
    } else {
      col = 'right';
    }
    resolvedColumns[key] = col;
    resolvedPlacements[key] = col;
    if (col === 'left') {
      leftWeight += w;
    } else {
      rightWeight += w;
    }
  }

  // Second pass: assign custom sections in 'auto' mode by balancing into shorter column
  for (const key of bottomCandidates) {
    const pref = requestedPlacements[key];
    if (!key.startsWith('custom:') || pref !== 'auto') continue;
    const w = estimateHybridSectionLines(cv, key);
    const col: 'left' | 'right' = leftWeight <= rightWeight ? 'left' : 'right';
    resolvedColumns[key] = col;
    resolvedPlacements[key] = col;
    if (col === 'left') {
      leftWeight += w;
    } else {
      rightWeight += w;
    }
  }

  // Preserve exact relative sectionOrder within leftKeys and rightKeys
  const leftKeys = bottomCandidates.filter((k) => resolvedColumns[k] === 'left');
  const rightKeys = bottomCandidates.filter((k) => resolvedColumns[k] === 'right');

  return {
    topKeys,
    leftKeys,
    rightKeys,
    resolvedColumns,
    resolvedPlacements,
    requestedPlacements,
  };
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
   (Implemented in ./pdfCvParser.ts)
   ========================================================================= */

export function parseExtractedCvText(
  rawText: string,
  options: {
    pageCount?: number;
    detectedLayout?: 'single-column' | 'two-column' | 'table-heavy' | 'scanned';
    theme?: 'dark' | 'light';
    uiLang?: 'fr' | 'en';
    rows?: PdfVisualRow[];
    items?: PdfPositionedTextItem[];
    pageWidth?: number;
  } = {}
): ParsedCvExtractionResult {
  return parseExtractedCvTextWithDeps(
    rawText,
    { createEmptyCv, resolveSectionOrder },
    options
  );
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

export interface PdfFontStyleInfo {
  isBold: boolean;
  isItalic: boolean;
  baseFont?: string;
}

function extractPdfFontMap(latin1: string): Record<string, PdfFontStyleInfo> {
  const map: Record<string, PdfFontStyleInfo> = {};
  const baseFontsByObj: Record<string, string> = {};
  const objFontRe = /(\d+)\s+0\s+obj\b[\s\S]*?\/BaseFont\s*\/([^\s/>\[\]()]+)/g;
  let om: RegExpExecArray | null;
  while ((om = objFontRe.exec(latin1)) !== null) {
    baseFontsByObj[om[1]] = om[2];
  }
  const resFontRe = /\/([A-Za-z0-9_]+)\s+(\d+)\s+0\s+R/g;
  let rm: RegExpExecArray | null;
  while ((rm = resFontRe.exec(latin1)) !== null) {
    const base = baseFontsByObj[rm[2]];
    if (base) {
      map[rm[1]] = {
        baseFont: base,
        isBold: /bold|black|heavy|semibold|demi/i.test(base),
        isItalic: /italic|oblique/i.test(base),
      };
    }
  }
  return map;
}

export function parsePdfContentStreamToItems(
  streamText: string,
  pageNum: number,
  pageHeight = 841.89,
  fontMap: Record<string, PdfFontStyleInfo> = {}
): PdfPositionedTextItem[] {
  const items: PdfPositionedTextItem[] = [];
  const btBlocks = streamText.match(/\bBT\b[\s\S]*?\bET\b/g) || [];

  for (const block of btBlocks) {
    let curX = 0;
    let curYPdf = 0;
    let leading = 14;
    let curFontName = '';
    let curFontSize = 10;

    // Tokenize Tf, Tm, Td, TD, TL, T*, TJ, Tj, '
    const tokenRegex =
      /\/([A-Za-z0-9_]+)\s+(-?\d+(?:\.\d+)?)\s+Tf|(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)\s+Tm|(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)\s+(Td|TD)|(-?\d+(?:\.\d+)?)\s+TL|(T\*)|\[([\s\S]*?)\]\s*TJ|\((?:\\.|[^\\()]|\((?:\\.|[^\\()])*\))*\)\s*(Tj|')|<([0-9A-Fa-f\s]+)>\s*Tj/g;

    const pushItem = (str: string) => {
      if (/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/.test(str)) return;
      const fInfo = fontMap[curFontName];
      const defaultBold = /^(F2|F5|F7|F8)$/i.test(curFontName);
      const defaultItalic = /^(F3|F6)$/i.test(curFontName);
      items.push({
        str,
        x: curX,
        y: Math.max(0, pageHeight - curYPdf),
        w: str.length * curFontSize * 0.48,
        h: curFontSize,
        fontSize: curFontSize,
        fontName: curFontName || undefined,
        isBold: fInfo ? fInfo.isBold : defaultBold,
        isItalic: fInfo ? fInfo.isItalic : defaultItalic,
        page: pageNum,
      });
    };

    let m: RegExpExecArray | null;
    while ((m = tokenRegex.exec(block)) !== null) {
      if (m[1] !== undefined && m[2] !== undefined) {
        curFontName = m[1];
        const fs = Math.abs(parseFloat(m[2]));
        if (fs > 0 && fs < 120) curFontSize = fs;
      } else if (m[7] !== undefined && m[8] !== undefined) {
        curX = parseFloat(m[7]);
        curYPdf = parseFloat(m[8]);
      } else if (m[9] !== undefined && m[10] !== undefined) {
        const tx = parseFloat(m[9]);
        const ty = parseFloat(m[10]);
        curX += tx;
        curYPdf += ty;
        if (m[11] === 'TD' && ty !== 0) leading = Math.abs(ty);
      } else if (m[12] !== undefined) {
        leading = Math.abs(parseFloat(m[12]));
      } else if (m[13] === 'T*') {
        curYPdf -= leading;
      } else if (m[14] !== undefined) {
        const arrContent = m[14];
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
        if (joined.trim()) pushItem(joined);
      } else if (m[15] !== undefined) {
        if (m[15] === "'") curYPdf -= leading;
        const litMatch = /^\(((?:\\.|[^\\()]|\((?:\\.|[^\\()])*\))*)\)/.exec(m[0]);
        if (litMatch) {
          const decoded = decodePdfWinAnsiLiteral(litMatch[1]);
          if (decoded.trim()) pushItem(decoded);
        }
      } else if (m[16] !== undefined) {
        const decoded = decodePdfHexLiteral(m[16]);
        if (decoded.trim()) pushItem(decoded);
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

  if (/\/Encrypt\s+\d+\s+\d+\s+R/.test(latin1) || /\/Encrypt\s*<</.test(latin1)) {
    return { error: 'encrypted', pageCount: 0, hasImages: false, items: [] };
  }

  const pageMatches = latin1.match(/\/Type\s*\/Page\b(?!s)/g);
  const pageCount = pageMatches ? Math.max(1, pageMatches.length) : 1;
  const hasImages = /\/Subtype\s*\/Image\b/.test(latin1);
  const fontMap = extractPdfFontMap(latin1);

  const items: PdfPositionedTextItem[] = [];
  let streamPageIdx = 1;

  const streamRegex = /<<([\s\S]*?)>>\s*stream\r?\n/g;
  let sm: RegExpExecArray | null;
  while ((sm = streamRegex.exec(latin1)) !== null) {
    const dict = sm[1];
    const startOffset = sm.index + sm[0].length;
    const endIdx = latin1.indexOf('endstream', startOffset);
    if (endIdx < 0) break;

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
        Math.min(pageCount, streamPageIdx),
        841.89,
        fontMap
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

export interface TemplatePdfTheme {
  isSerif: boolean;
  centerHdr: boolean;
  nameUpper: boolean;
  titleUpper: boolean;
  titleItalic: boolean;
  nameColor: string;
  titleColor: string;
  hdrRuleColor: string;
  hdrRuleWidth: number;
  hdrBg: string | null;
  secHeadColor: string;
  secRuleColor: string;
  secRuleWidth: number;
  secHeadBg: string | null;
}

export function getTemplatePdfTheme(tpl: string, hasPhoto = false): TemplatePdfTheme {
  const isSerif = tpl === 'executive' || tpl === 'academic' || tpl === 'classique';
  const centerHdr = (tpl === 'executive' || tpl === 'academic' || tpl === 'classique') && !hasPhoto;
  const titleUpper = !(tpl === 'executive' || tpl === 'academic' || tpl === 'classique');
  const titleItalic = tpl === 'executive' || tpl === 'classique';
  const SLATE_900 = '0.059 0.090 0.165'; // #0f172a
  const NAVY_800  = '0.118 0.227 0.541'; // #1e3a8a
  const BLUE_700  = '0.114 0.306 0.847'; // #1d4ed8
  const TEAL_700  = '0.059 0.463 0.431'; // #0f766e
  const SLATE_700 = '0.200 0.255 0.333'; // #334155
  const SLATE_600 = '0.278 0.333 0.412'; // #475569

  if (tpl === 'executive') {
    return {
      isSerif, centerHdr, nameUpper: true, titleUpper, titleItalic,
      nameColor: SLATE_900, titleColor: NAVY_800,
      hdrRuleColor: SLATE_900, hdrRuleWidth: 1.65, hdrBg: null,
      secHeadColor: SLATE_900, secRuleColor: SLATE_900, secRuleWidth: 0.9, secHeadBg: null,
    };
  }
  if (tpl === 'corporate') {
    return {
      isSerif, centerHdr, nameUpper: true, titleUpper, titleItalic,
      nameColor: SLATE_900, titleColor: NAVY_800,
      hdrRuleColor: NAVY_800, hdrRuleWidth: 1.65, hdrBg: '0.973 0.980 0.988',
      secHeadColor: NAVY_800, secRuleColor: NAVY_800, secRuleWidth: 1.05, secHeadBg: '0.945 0.961 0.976',
    };
  }
  if (tpl === 'moderne') {
    return {
      isSerif, centerHdr, nameUpper: true, titleUpper, titleItalic,
      nameColor: SLATE_900, titleColor: BLUE_700,
      hdrRuleColor: BLUE_700, hdrRuleWidth: 1.5, hdrBg: null,
      secHeadColor: BLUE_700, secRuleColor: BLUE_700, secRuleWidth: 1.05, secHeadBg: null,
    };
  }
  if (tpl === 'academic') {
    return {
      isSerif, centerHdr, nameUpper: true, titleUpper, titleItalic,
      nameColor: SLATE_900, titleColor: SLATE_700,
      hdrRuleColor: SLATE_700, hdrRuleWidth: 0.9, hdrBg: null,
      secHeadColor: SLATE_900, secRuleColor: SLATE_600, secRuleWidth: 0.75, secHeadBg: null,
    };
  }
  if (tpl === 'ats-minimal') {
    return {
      isSerif, centerHdr, nameUpper: true, titleUpper, titleItalic,
      nameColor: SLATE_900, titleColor: SLATE_900,
      hdrRuleColor: SLATE_900, hdrRuleWidth: 0.9, hdrBg: null,
      secHeadColor: SLATE_900, secRuleColor: SLATE_900, secRuleWidth: 0.75, secHeadBg: null,
    };
  }
  if (tpl === 'etudiant') {
    return {
      isSerif, centerHdr, nameUpper: true, titleUpper, titleItalic,
      nameColor: SLATE_900, titleColor: TEAL_700,
      hdrRuleColor: TEAL_700, hdrRuleWidth: 1.5, hdrBg: null,
      secHeadColor: TEAL_700, secRuleColor: TEAL_700, secRuleWidth: 1.05, secHeadBg: null,
    };
  }
  // Default: classique
  return {
    isSerif: true, centerHdr, nameUpper: true, titleUpper: false, titleItalic: true,
    nameColor: SLATE_900, titleColor: SLATE_900,
    hdrRuleColor: SLATE_900, hdrRuleWidth: 1.5, hdrBg: null,
    secHeadColor: SLATE_900, secRuleColor: SLATE_900, secRuleWidth: 1.05, secHeadBg: null,
  };
}

export function computeHybridColumnGeometry(padScale = 1): {
  pageWidthPt: number;
  pageHeightPt: number;
  mxPt: number;
  myPt: number;
  contentWidthPt: number;
  colGapPt: number;
  colWidthPt: number;
  leftXPt: number;
  rightXPt: number;
  dividerXPt: number;
} {
  const pageWidthPt = 595.28;
  const pageHeightPt = 841.89;
  const mxPt = +(45.35 * padScale).toFixed(2); // 16mm
  const myPt = +(39.69 * padScale).toFixed(2); // 14mm
  const contentWidthPt = +(pageWidthPt - 2 * mxPt).toFixed(2);
  const colGapPt = +(13.5 * padScale).toFixed(2); // 18px at 96dpi
  const colWidthPt = +((contentWidthPt - colGapPt) / 2).toFixed(2);
  const leftXPt = mxPt;
  const rightXPt = +(mxPt + colWidthPt + colGapPt).toFixed(2);
  const dividerXPt = +(mxPt + colWidthPt + colGapPt / 2).toFixed(2);
  return {
    pageWidthPt,
    pageHeightPt,
    mxPt,
    myPt,
    contentWidthPt,
    colGapPt,
    colWidthPt,
    leftXPt,
    rightXPt,
    dividerXPt,
  };
}

export interface PdfHeaderAlignmentInput {
  yTop: number;
  topPad: number;
  nameSize: number;
  nameStep: number;
  nameLineCount: number;
  titleSize: number;
  titleLineCount: number;
  metaSize: number;
  metaLineCount: number;
  photoSize: number;
  scaleF: number;
  scaleS: number;
  isCorporate: boolean;
}

export interface PdfHeaderAlignmentResult {
  nameStartTy: number;
  photoTop: number;
  photoMidY: number;
  photoBottom: number;
  textVisualTop: number;
  textVisualBottom: number;
  textVisualMid: number;
  hdrRuleY: number;
  nextY: number;
}

export function computePdfHeaderAlignment(
  opts: PdfHeaderAlignmentInput
): PdfHeaderAlignmentResult {
  const nLines = Math.max(1, opts.nameLineCount || 1);
  const visualTopRel = 0.72 * opts.nameSize;
  let lastBaseRel = -((nLines - 1) * opts.nameStep);
  let lastFontSize = opts.nameSize;
  if (opts.titleLineCount > 0) {
    lastBaseRel -=
      13.0 * opts.scaleF + (opts.titleLineCount - 1) * 12.2 * opts.scaleF;
    lastFontSize = opts.titleSize;
  }
  if (opts.metaLineCount > 0) {
    lastBaseRel -=
      11.5 * opts.scaleF + (opts.metaLineCount - 1) * 11.0 * opts.scaleF;
    lastFontSize = opts.metaSize;
  }
  const visualBotRel = lastBaseRel - 0.22 * lastFontSize;
  const textVisualH = visualTopRel - visualBotRel;
  const textMidRel = (visualTopRel + visualBotRel) / 2;

  let nameStartTy: number;
  let photoTop: number;
  let photoMidY: number;
  let photoBottom: number;
  if (opts.photoSize > 0) {
    if (textVisualH <= opts.photoSize) {
      photoTop = opts.yTop - opts.topPad;
      photoMidY = photoTop - opts.photoSize / 2;
      nameStartTy = photoMidY - textMidRel;
    } else {
      nameStartTy = opts.yTop - opts.nameSize * 0.88 - opts.topPad;
      photoMidY = nameStartTy + textMidRel;
      photoTop = photoMidY + opts.photoSize / 2;
    }
    photoBottom = photoTop - opts.photoSize;
  } else {
    nameStartTy = opts.yTop - opts.nameSize * 0.88 - opts.topPad;
    photoTop = opts.yTop - opts.topPad;
    photoMidY = 0;
    photoBottom = nameStartTy + visualBotRel;
  }
  const textVisualTop = nameStartTy + visualTopRel;
  const textVisualBottom = nameStartTy + visualBotRel;
  const textVisualMid = (textVisualTop + textVisualBottom) / 2;
  const hdrRuleGap = opts.isCorporate ? 6.5 * opts.scaleS : 5.25 * opts.scaleS;
  const hdrRuleY = Math.min(textVisualBottom, photoBottom) - hdrRuleGap;
  const nextY = hdrRuleY - 6.75 * opts.scaleS;
  return {
    nameStartTy,
    photoTop,
    photoMidY,
    photoBottom,
    textVisualTop,
    textVisualBottom,
    textVisualMid,
    hdrRuleY,
    nextY,
  };
}

export const FIT_SAFETY_PT = 4;
export const MIN_FIT_FONT_SCALE = 0.78;
export const MIN_FIT_SPACE_SCALE = 0.25;
export const MIN_FIT_PAD_SCALE = 0.55;

export interface FitScale {
  f: number;
  s: number;
  p: number;
}

/**
 * Progressive 1-page A4 optimization curve:
 * - Stage 1 (t: 0 -> 0.35): reduce vertical spacing s (1 -> 0.30) and begin margin trim p while keeping font size f = 1.0 (100%).
 * - Stage 2 (t: 0.35 -> 0.50): reach optimal compact margins p = 0.55 and spacing s = 0.288 while gently easing f.
 * - Stage 3 (t: 0.50 -> 1.00): scale font f smoothly down to MIN_FIT_FONT_SCALE (0.78 = ~6.8pt body), preserving readability.
 */
export function fitScaleAt(t: number): FitScale {
  const clamped = Math.max(0, Math.min(1, Number.isFinite(t) ? t : 0));
  const s =
    clamped <= 0.35
      ? 1 - 0.7 * (clamped / 0.35)
      : 0.3 - (0.3 - MIN_FIT_SPACE_SCALE) * Math.min(1, (clamped - 0.35) / 0.65);
  const p = 1 - (1 - MIN_FIT_PAD_SCALE) * Math.min(1, clamped / 0.5);
  const f =
    clamped <= 0.35
      ? 1
      : 1 - (1 - MIN_FIT_FONT_SCALE) * ((clamped - 0.35) / 0.65);
  return {
    f: +f.toFixed(3),
    s: +s.toFixed(3),
    p: +p.toFixed(3),
  };
}

export function findFitT(
  over: (sc: FitScale) => boolean
): { t: number; ok: boolean } {
  if (!over(fitScaleAt(0))) return { t: 0, ok: true };
  if (over(fitScaleAt(1))) return { t: 1, ok: false };
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 9; i++) {
    const mid = (lo + hi) / 2;
    if (over(fitScaleAt(mid))) lo = mid;
    else hi = mid;
  }
  return { t: hi, ok: true };
}

export function getPdfSectionHeadingHeight(
  sc: FitScale,
  theme: Pick<TemplatePdfTheme, 'secHeadBg'>
): number {
  return theme.secHeadBg
    ? 11.5 * sc.f + 4.5 * sc.s
    : 9.8 * sc.f + 2.5 * sc.s + 4.5 * sc.s;
}

export interface PdfBlockMetric {
  title: string;
  groupHeights: number[];
}

export function simulatePdfPageBreakCount(opts: {
  startY: number;
  pageHeight: number;
  my: number;
  sc: FitScale;
  theme: Pick<TemplatePdfTheme, 'secHeadBg'>;
  hybridCompact: boolean;
  topBlocks: PdfBlockMetric[];
  leftBlocks: PdfBlockMetric[];
  rightBlocks: PdfBlockMetric[];
}): {
  measureEndY: number;
  drawEndY: number;
  layoutOk: boolean;
  pageCount: number;
} {
  const { startY, pageHeight, my, sc, theme, hybridCompact } = opts;
  const s = sc.s;
  const minY = my + FIT_SAFETY_PT;
  const secHeadH = getPdfSectionHeadingHeight(sc, theme);

  function measureList(
    list: PdfBlockMetric[],
    initY: number,
    isColumnTop: boolean
  ): number {
    let cy = initY;
    list.forEach((b, bIdx) => {
      const topGap = isColumnTop && bIdx === 0 ? 0 : 6.75 * s;
      cy -= topGap + secHeadH;
      b.groupHeights.forEach((gh, gIdx) => {
        if (gIdx > 0) cy -= 5.25 * s;
        cy -= gh;
      });
    });
    return cy;
  }

  function measureColTotal(list: PdfBlockMetric[]): number {
    let total = 0;
    list.forEach((b, bIdx) => {
      if (bIdx > 0) total += 6.75 * s;
      total += secHeadH;
      b.groupHeights.forEach((gh, gIdx) => {
        if (gIdx > 0) total += 5.25 * s;
        total += gh;
      });
    });
    return total;
  }

  let mY = startY;
  if (hybridCompact) {
    mY = measureList(opts.topBlocks, mY, true);
    if (opts.leftBlocks.length || opts.rightBlocks.length) {
      if (opts.topBlocks.length > 0) mY -= 6.75 * s;
      const yL = opts.leftBlocks.length ? measureList(opts.leftBlocks, mY, true) : mY;
      const yR = opts.rightBlocks.length ? measureList(opts.rightBlocks, mY, true) : mY;
      mY = Math.min(yL, yR);
    }
  } else {
    mY = measureList(opts.topBlocks, mY, true);
  }

  let curPage = 0;
  let maxPage = 0;
  let dY = startY;
  let hasDrawnOnCurPage = true; // header already drawn on page 0

  function pushPage() {
    if (hasDrawnOnCurPage) {
      curPage += 1;
      if (curPage > maxPage) maxPage = curPage;
    }
    dY = pageHeight - my;
    hasDrawnOnCurPage = false;
  }

  function drawList(
    list: PdfBlockMetric[],
    initY: number,
    isColumnTop: boolean
  ): number {
    let cy = initY;
    list.forEach((b, bIdx) => {
      const firstGroupH = b.groupHeights.length ? b.groupHeights[0] : 0;
      const topGap = isColumnTop && bIdx === 0 ? 0 : 6.75 * s;
      if (cy - (topGap + secHeadH + firstGroupH) < my && cy < pageHeight - my - 20) {
        pushPage();
        cy = dY;
      } else {
        cy -= topGap;
      }
      cy -= secHeadH;
      hasDrawnOnCurPage = true;
      b.groupHeights.forEach((gh, gIdx) => {
        const gapPt = gIdx > 0 ? 5.25 * s : 0;
        if (gIdx > 0 && cy - (gapPt + gh) < my && gh < pageHeight - 2 * my - 20) {
          pushPage();
          cy = dY;
        } else {
          cy -= gapPt;
        }
        cy -= gh;
        hasDrawnOnCurPage = true;
      });
    });
    return cy;
  }

  if (hybridCompact) {
    dY = drawList(opts.topBlocks, dY, true);
    if (opts.leftBlocks.length || opts.rightBlocks.length) {
      const leftH = measureColTotal(opts.leftBlocks);
      const rightH = measureColTotal(opts.rightBlocks);
      const gapBeforeHybrid = opts.topBlocks.length > 0 ? 6.75 * s : 0;
      const reqH = gapBeforeHybrid + Math.max(leftH, rightH);
      if (dY - reqH < my && reqH < pageHeight - 2 * my - 20 && dY < pageHeight - my - 20) {
        pushPage();
      } else {
        dY -= gapBeforeHybrid;
      }
      const splitPage = curPage;
      const splitY = dY;

      curPage = splitPage;
      dY = splitY;
      const endYL = opts.leftBlocks.length ? drawList(opts.leftBlocks, splitY, true) : splitY;
      const endPageL = curPage;

      curPage = splitPage;
      dY = splitY;
      const endYR = opts.rightBlocks.length ? drawList(opts.rightBlocks, splitY, true) : splitY;
      const endPageR = curPage;

      curPage = Math.max(endPageL, endPageR);
      dY = endPageL === endPageR ? Math.min(endYL, endYR) : endPageL > endPageR ? endYL : endYR;
    }
  } else {
    dY = drawList(opts.topBlocks, dY, true);
  }

  return {
    measureEndY: mY,
    drawEndY: dY,
    layoutOk: mY >= minY,
    pageCount: maxPage + 1,
  };
}

export type PdfFontKey = 'F1' | 'F2' | 'F3' | 'F4' | 'F5' | 'F6' | 'F7' | 'F8';

const WIN_ANSI_EXT: Record<number, number> = {
  0x20AC: 128, 0x201A: 130, 0x0192: 131, 0x201E: 132, 0x2026: 133, 0x2020: 134, 0x2021: 135,
  0x02C6: 136, 0x2030: 137, 0x0160: 138, 0x2039: 139, 0x0152: 140, 0x017D: 142, 0x2018: 145,
  0x2019: 146, 0x201C: 147, 0x201D: 148, 0x2022: 149, 0x2013: 150, 0x2014: 151, 0x02DC: 152,
  0x2122: 153, 0x0161: 154, 0x203A: 155, 0x0153: 156, 0x017E: 158, 0x0178: 159,
};

const UNICODE_ASCII_FALLBACK: Record<number, string> = {
  0x00A0: ' ', 0x202F: ' ', 0x2009: ' ', 0x2010: '-', 0x2011: '-', 0x2012: '-', 0x2212: '-',
  0x2192: '->', 0x2190: '<-', 0x2023: '\u2022', 0x25AA: '\u2022', 0x25CF: '\u2022', 0x25E6: '-',
};

export function toWinAnsiBytes(str: string): number[] {
  const s = String(str || '');
  const out: number[] = [];
  for (let i = 0; i < s.length; i++) {
    const code = s.charCodeAt(i);
    if (UNICODE_ASCII_FALLBACK[code] !== undefined) {
      const fb = UNICODE_ASCII_FALLBACK[code];
      for (let j = 0; j < fb.length; j++) {
        const c2 = fb.charCodeAt(j);
        out.push(WIN_ANSI_EXT[c2] || c2);
      }
      continue;
    }
    if (code >= 32 && code <= 126) {
      out.push(code);
      continue;
    }
    if (code >= 160 && code <= 255) {
      out.push(code);
      continue;
    }
    if (WIN_ANSI_EXT[code] !== undefined) {
      out.push(WIN_ANSI_EXT[code]);
      continue;
    }
    const decomp = s[i].normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    if (decomp && decomp.charCodeAt(0) < 128) out.push(decomp.charCodeAt(0));
    else out.push(63);
  }
  return out;
}

export const PDF_FONT_WIDTHS: Record<PdfFontKey, number[]> = {
  F1: [278,278,355,556,556,889,667,191,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,278,278,584,584,584,556,1015,667,667,722,722,667,611,778,722,278,500,667,556,833,722,778,667,778,722,667,611,722,667,944,667,667,611,278,278,278,469,556,333,556,556,500,556,556,278,556,556,222,222,500,222,833,556,556,556,556,333,500,278,556,500,722,500,500,500,334,260,334,584,556,556,556,222,556,333,1000,556,556,333,1000,667,333,1000,556,611,556,556,222,222,333,333,350,556,1000,333,1000,500,333,944,556,500,667,278,333,556,556,556,556,260,556,333,737,370,556,584,333,737,552,400,549,333,333,333,576,537,278,333,333,365,556,834,834,834,611,667,667,667,667,667,667,1000,722,667,667,667,667,278,278,278,278,722,722,778,778,778,778,778,584,778,722,722,722,722,667,667,611,556,556,556,556,556,556,889,500,556,556,556,556,278,278,278,278,556,556,556,556,556,556,556,549,611,556,556,556,556,500,556,500],
  F2: [278,333,474,556,556,889,722,238,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,333,333,584,584,584,611,975,722,722,722,722,667,611,778,722,278,556,722,611,833,722,778,667,778,722,667,611,722,667,944,667,667,611,333,278,333,584,556,333,556,611,556,611,556,333,611,611,278,278,556,278,889,611,611,611,611,389,556,333,611,556,778,556,556,500,389,280,389,584,556,556,556,278,556,500,1000,556,556,333,1000,667,333,1000,556,611,556,556,278,278,500,500,350,556,1000,333,1000,556,333,944,556,500,667,278,333,556,556,556,556,280,556,333,737,370,556,584,333,737,552,400,549,333,333,333,576,556,278,333,333,365,556,834,834,834,611,722,722,722,722,722,722,1000,722,667,667,667,667,278,278,278,278,722,722,778,778,778,778,778,584,778,722,722,722,722,667,667,611,556,556,556,556,556,556,889,556,556,556,556,556,278,278,278,278,611,611,611,611,611,611,611,549,611,611,611,611,611,556,611,556],
  F3: [278,278,355,556,556,889,667,191,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,278,278,584,584,584,556,1015,667,667,722,722,667,611,778,722,278,500,667,556,833,722,778,667,778,722,667,611,722,667,944,667,667,611,278,278,278,469,556,333,556,556,500,556,556,278,556,556,222,222,500,222,833,556,556,556,556,333,500,278,556,500,722,500,500,500,334,260,334,584,556,556,556,222,556,333,1000,556,556,333,1000,667,333,1000,556,611,556,556,222,222,333,333,350,556,1000,333,1000,500,333,944,556,500,667,278,333,556,556,556,556,260,556,333,737,370,556,584,333,737,552,400,549,333,333,333,576,537,278,333,333,365,556,834,834,834,611,667,667,667,667,667,667,1000,722,667,667,667,667,278,278,278,278,722,722,778,778,778,778,778,584,778,722,722,722,722,667,667,611,556,556,556,556,556,556,889,500,556,556,556,556,278,278,278,278,556,556,556,556,556,556,556,549,611,556,556,556,556,500,556,500],
  F4: [250,333,408,500,500,833,778,180,333,333,500,564,250,333,250,278,500,500,500,500,500,500,500,500,500,500,278,278,564,564,564,444,921,722,667,667,722,611,556,722,722,333,389,722,611,889,722,722,556,722,667,556,611,722,722,944,722,722,611,333,278,333,469,500,333,444,500,444,500,444,333,500,500,278,278,500,278,778,500,500,500,500,333,389,278,500,500,722,500,500,444,480,200,480,541,500,500,500,333,500,444,1000,500,500,333,1000,556,333,889,500,611,500,500,333,333,444,444,350,500,1000,333,980,389,333,722,500,444,722,250,333,500,500,500,500,200,500,333,760,276,500,564,333,760,500,400,549,300,300,333,576,453,250,333,300,310,500,750,750,750,444,722,722,722,722,722,722,889,667,611,611,611,611,333,333,333,333,722,722,722,722,722,722,722,564,722,722,722,722,722,722,556,500,444,444,444,444,444,444,667,444,444,444,444,444,278,278,278,278,500,500,500,500,500,500,500,549,500,500,500,500,500,500,500,500],
  F5: [250,333,555,500,500,1000,833,278,333,333,500,570,250,333,250,278,500,500,500,500,500,500,500,500,500,500,333,333,570,570,570,500,930,722,667,722,722,667,611,778,778,389,500,778,667,944,722,778,611,778,722,556,667,722,722,1000,722,722,667,333,278,333,581,500,333,500,556,444,556,444,333,500,556,278,333,556,278,833,556,500,556,556,444,389,333,556,500,722,500,500,444,394,220,394,520,500,500,500,333,500,500,1000,500,500,333,1000,556,333,1000,500,667,500,500,333,333,500,500,350,500,1000,333,1000,389,333,722,500,444,722,250,333,500,500,500,500,220,500,333,747,300,500,570,333,747,500,400,549,300,300,333,576,540,250,333,300,330,500,750,750,750,500,722,722,722,722,722,722,1000,722,667,667,667,667,389,389,389,389,722,722,778,778,778,778,778,570,778,722,722,722,722,722,611,556,500,500,500,500,500,500,722,444,444,444,444,444,278,278,278,278,500,556,500,500,500,500,500,549,500,556,556,556,556,500,556,500],
  F6: [250,333,420,500,500,833,778,214,333,333,500,675,250,333,250,278,500,500,500,500,500,500,500,500,500,500,333,333,675,675,675,500,920,611,611,667,722,611,611,722,722,333,444,667,556,833,667,722,611,722,611,500,556,722,611,833,611,556,556,389,278,389,422,500,333,500,500,444,500,444,278,500,500,278,278,444,278,722,500,500,500,500,389,389,278,500,444,667,444,444,389,400,275,400,541,500,500,500,333,500,556,889,500,500,333,1000,500,333,944,500,556,500,500,333,333,556,556,350,500,889,333,980,389,333,667,500,389,556,250,389,500,500,500,500,275,500,333,760,276,500,675,333,760,500,400,549,300,300,333,576,523,250,333,300,310,500,750,750,750,500,611,611,611,611,611,611,889,667,611,611,611,611,333,333,333,333,722,667,722,722,722,722,722,675,722,722,722,722,722,556,611,500,500,500,500,500,500,500,667,444,444,444,444,444,278,278,278,278,500,500,500,500,500,500,500,549,500,500,500,500,500,444,500,444],
  F7: [278,333,474,556,556,889,722,238,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,333,333,584,584,584,611,975,722,722,722,722,667,611,778,722,278,556,722,611,833,722,778,667,778,722,667,611,722,667,944,667,667,611,333,278,333,584,556,333,556,611,556,611,556,333,611,611,278,278,556,278,889,611,611,611,611,389,556,333,611,556,778,556,556,500,389,280,389,584,556,556,556,278,556,500,1000,556,556,333,1000,667,333,1000,556,611,556,556,278,278,500,500,350,556,1000,333,1000,556,333,944,556,500,667,278,333,556,556,556,556,280,556,333,737,370,556,584,333,737,552,400,549,333,333,333,576,556,278,333,333,365,556,834,834,834,611,722,722,722,722,722,722,1000,722,667,667,667,667,278,278,278,278,722,722,778,778,778,778,778,584,778,722,722,722,722,667,667,611,556,556,556,556,556,556,889,556,556,556,556,556,278,278,278,278,611,611,611,611,611,611,611,549,611,611,611,611,611,556,611,556],
  F8: [250,389,555,500,500,833,778,278,333,333,500,570,250,333,250,278,500,500,500,500,500,500,500,500,500,500,333,333,570,570,570,500,832,667,667,667,722,667,667,722,778,389,500,667,611,889,722,722,611,722,667,556,611,722,667,889,667,611,611,333,278,333,570,500,333,500,500,444,500,444,333,500,556,278,278,500,278,778,556,500,500,500,389,389,278,556,444,667,500,444,389,348,220,348,570,500,500,500,333,500,500,1000,500,500,333,1000,556,333,944,500,611,500,500,333,333,500,500,350,500,1000,333,1000,389,333,722,500,389,611,250,389,500,500,500,500,220,500,333,747,266,500,606,333,747,500,400,549,300,300,333,576,500,250,333,300,300,500,750,750,750,500,667,667,667,667,667,667,944,667,667,667,667,667,389,389,389,389,722,722,722,722,722,722,722,570,722,722,722,722,722,611,611,500,500,500,500,500,500,500,722,444,444,444,444,444,278,278,278,278,500,556,500,500,500,500,500,549,500,556,556,556,556,444,500,444],
};

export function measurePdfTextWidth(
  text: string,
  fontKey: PdfFontKey,
  sizePt: number,
  letterSpacingPt = 0
): number {
  const table = PDF_FONT_WIDTHS[fontKey] || PDF_FONT_WIDTHS.F1;
  const fallback = fontKey === 'F4' || fontKey === 'F5' || fontKey === 'F6' || fontKey === 'F8' ? 500 : 556;
  const bytes = toWinAnsiBytes(text);
  if (!bytes.length) return 0;
  let units = 0;
  for (let i = 0; i < bytes.length; i++) {
    const b = bytes[i];
    const idx = b - 32;
    units += idx >= 0 && idx < table.length ? table[idx] : fallback;
  }
  const baseWidth = (units * sizePt) / 1000;
  return letterSpacingPt && bytes.length > 1
    ? baseWidth + (bytes.length - 1) * letterSpacingPt
    : baseWidth;
}

function splitLongTokenByWidth(
  token: string,
  fontKey: PdfFontKey,
  sizePt: number,
  maxWidthPt: number,
  letterSpacingPt = 0
): string[] {
  const parts: string[] = [];
  let cur = '';
  for (let i = 0; i < token.length; i++) {
    const ch = token[i];
    const cand = cur + ch;
    if (cur && measurePdfTextWidth(cand, fontKey, sizePt, letterSpacingPt) > maxWidthPt) {
      parts.push(cur);
      cur = ch;
    } else {
      cur = cand;
    }
  }
  if (cur) parts.push(cur);
  return parts;
}

export function wrapPdfTextLines(
  text: string,
  fontKey: PdfFontKey,
  sizePt: number,
  maxWidthPt: number,
  letterSpacingPt = 0
): string[] {
  const rawLines = String(text || '').split('\n');
  const out: string[] = [];
  rawLines.forEach((line) => {
    const words = line.trim().split(/\s+/).filter(Boolean);
    if (!words.length) return;
    let cur = '';
    for (let i = 0; i < words.length; i++) {
      const w = words[i];
      if (!cur) {
        if (measurePdfTextWidth(w, fontKey, sizePt, letterSpacingPt) <= maxWidthPt) {
          cur = w;
        } else {
          const chunks = splitLongTokenByWidth(w, fontKey, sizePt, maxWidthPt, letterSpacingPt);
          for (let c = 0; c < chunks.length - 1; c++) out.push(chunks[c]);
          cur = chunks[chunks.length - 1] || '';
        }
        continue;
      }
      const cand = cur + ' ' + w;
      if (measurePdfTextWidth(cand, fontKey, sizePt, letterSpacingPt) <= maxWidthPt) {
        cur = cand;
      } else {
        out.push(cur);
        if (measurePdfTextWidth(w, fontKey, sizePt, letterSpacingPt) <= maxWidthPt) {
          cur = w;
        } else {
          const chunks = splitLongTokenByWidth(w, fontKey, sizePt, maxWidthPt, letterSpacingPt);
          for (let c = 0; c < chunks.length - 1; c++) out.push(chunks[c]);
          cur = chunks[chunks.length - 1] || '';
        }
      }
    }
    if (cur) out.push(cur);
  });
  return out;
}

export function wrapPdfLabelValLines(
  label: string,
  val: string,
  boldFont: PdfFontKey,
  regFont: PdfFontKey,
  sizePt: number,
  colW: number
): { lw: number; lines: string[] } {
  const rawLabel = String(label || '');
  const rawVal = String(val || '');
  const needsLeadSpace =
    rawLabel.length > 0 && !/\s$/.test(rawLabel) && /^\s/.test(rawVal);
  const leadSpaceW = needsLeadSpace
    ? measurePdfTextWidth(' ', regFont, sizePt)
    : 0;
  const lw = measurePdfTextWidth(rawLabel, boldFont, sizePt) + leadSpaceW;
  const firstMax = Math.max(30, colW - lw);
  const words = rawVal.trim().split(/\s+/).filter(Boolean);
  if (!words.length) return { lw, lines: [''] };
  const lines: string[] = [];
  let cur = '';
  let maxW = firstMax;
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    if (!cur) {
      if (
        lines.length === 0 &&
        measurePdfTextWidth(w, regFont, sizePt) > firstMax &&
        (measurePdfTextWidth(w, regFont, sizePt) <= colW || firstMax < colW * 0.45)
      ) {
        lines.push('');
        cur = w;
        maxW = colW;
        if (measurePdfTextWidth(w, regFont, sizePt) > maxW) {
          const chunks = splitLongTokenByWidth(w, regFont, sizePt, maxW);
          for (let c = 0; c < chunks.length - 1; c++) lines.push(chunks[c]);
          cur = chunks[chunks.length - 1] || '';
        }
      } else if (measurePdfTextWidth(w, regFont, sizePt) <= maxW) {
        cur = w;
      } else {
        const chunks = splitLongTokenByWidth(w, regFont, sizePt, maxW);
        for (let c = 0; c < chunks.length - 1; c++) {
          lines.push(chunks[c]);
          maxW = colW;
        }
        cur = chunks[chunks.length - 1] || '';
      }
      continue;
    }
    const cand = cur + ' ' + w;
    if (measurePdfTextWidth(cand, regFont, sizePt) <= maxW) {
      cur = cand;
    } else {
      lines.push(cur);
      maxW = colW;
      if (measurePdfTextWidth(w, regFont, sizePt) <= maxW) {
        cur = w;
      } else {
        const chunks = splitLongTokenByWidth(w, regFont, sizePt, maxW);
        for (let c = 0; c < chunks.length - 1; c++) {
          lines.push(chunks[c]);
        }
        cur = chunks[chunks.length - 1] || '';
      }
    }
  }
  if (cur || !lines.length) lines.push(cur);
  return { lw, lines };
}





