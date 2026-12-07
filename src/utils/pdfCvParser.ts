/**
 * Layout-Aware, Semantic PDF CV Extraction Engine
 *
 * Pipeline:
 * 1. Structure Recognition (rows, columns, vertical gaps, right-aligned cells, tables, typography cues)
 * 2. Multilingual Date Extraction (FR/EN, DD/MM/YYYY, MM/YYYY, Month YYYY, YYYY, ongoing/Depuis/Since, single & unnormalized dates)
 * 3. Semantic Entity Classification (position vs organization vs degree vs institution vs location vs description)
 * 4. Intermediate Representation + Relationship Validation + Field-Level Confidence Scoring
 * 5. Mapping to CvData + Entry/Field Metadata for the Review UI
 */

import type { CvData, CustomSection } from './cvEngine';

export interface PdfPositionedTextItem {
  str: string;
  x: number;
  y: number; // Top-down normalized coordinate (0 = top of page)
  w?: number;
  h?: number;
  page: number;
  fontName?: string;
  fontSize?: number;
  isBold?: boolean;
  isItalic?: boolean;
}

export interface PdfVisualCell {
  text: string;
  x: number;
  w: number;
  isBold: boolean;
  isItalic: boolean;
  fontSize: number;
  isRightAligned: boolean;
}

export interface PdfVisualRow {
  text: string;
  page: number;
  y: number;
  xMin: number;
  xMax: number;
  gapAbove: number;
  fontSize: number;
  isBold: boolean;
  isItalic: boolean;
  cells: PdfVisualCell[];
  columnZone?: 'header' | 'full' | 'left' | 'right';
}

export type ConfidenceLevel = 'high' | 'medium' | 'low';

export interface ExtractionFieldConfidence {
  field: string;
  label: string;
  confidence: ConfidenceLevel;
  reason?: string;
}

export type RecordIssueCode =
  | 'missing_dates'
  | 'single_date_only'
  | 'unnormalized_date'
  | 'ambiguous_entity_order'
  | 'possible_institution_in_experience'
  | 'possible_experience_in_education'
  | 'description_in_org'
  | 'isolated_institution'
  | 'missing_role'
  | 'missing_organization'
  | 'missing_degree'
  | 'missing_institution';

export interface IntermediateCvRecord {
  id: string;
  detectedSection: 'experiences' | 'education' | 'projects' | 'activities';
  targetSection: 'experiences' | 'education' | 'projects' | 'activities';
  suggestedSection?: 'experiences' | 'education' | 'projects' | 'activities';
  fields: {
    poste?: string;
    entreprise?: string;
    diplome?: string;
    etablissement?: string;
    specialisation?: string;
    mention?: string;
    ville: string;
    dateDebut: string;
    dateFin: string;
    current: boolean;
    description: string;
    rawDateText?: string;
  };
  fieldConfidence: Record<string, ConfidenceLevel>;
  issues: RecordIssueCode[];
  issueMessages: string[];
  canSwapPrimaryFields: boolean;
  sourceText: string;
  page?: number;
}

export interface EntryExtractionMeta {
  id: string;
  confidence: Record<string, ConfidenceLevel>;
  issues: RecordIssueCode[];
  issueMessages: string[];
  rawDateText?: string;
  sourceText: string;
  suggestedSection?: 'experiences' | 'education' | 'projects' | 'activities';
  canSwapPrimaryFields: boolean;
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
  records?: IntermediateCvRecord[];
  experienceMeta?: EntryExtractionMeta[];
  educationMeta?: EntryExtractionMeta[];
}

export interface ParseTextDependencies {
  createEmptyCv: (theme?: 'dark' | 'light', lang?: 'fr' | 'en') => CvData;
  resolveSectionOrder: (
    mode: 'professionnel' | 'etudiant',
    storedOrder: unknown,
    customSections: CustomSection[]
  ) => string[];
}

/* =========================================================================
   1. HEADING CLASSIFICATION & LANGUAGE HELPERS
   ========================================================================= */

export function normPdfHeading(s: string): string {
  return String(s || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/^[\d]+[\.\)\-\s]+/, '')
    .replace(/[^a-z0-9\s&\/']/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export type HeadingType =
  | 'contact'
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

export function classifyPdfHeading(line: string): {
  type: HeadingType | null;
  rawTitle: string;
} {
  const trimmed = String(line || '').trim();
  if (!trimmed || trimmed.length > 68) return { type: null, rawTitle: '' };
  if (/^[•\-\*▪▸◦–—]/.test(trimmed)) return { type: null, rawTitle: '' };
  if (/@/.test(trimmed) || /\b(19|20)\d{2}\b/.test(trimmed)) {
    return { type: null, rawTitle: '' };
  }
  if (trimmed.includes('|')) {
    const nonEmptyCols = trimmed
      .split('|')
      .map((s) => s.trim())
      .filter(Boolean);
    if (nonEmptyCols.length >= 2) {
      return { type: null, rawTitle: '' };
    }
  }

  const clean = normPdfHeading(trimmed.replace(/:$/, ''));
  if (!clean || clean.length < 3) return { type: null, rawTitle: '' };

  const exactMap: Record<string, HeadingType> = {
    contact: 'contact',
    coordonnees: 'contact',
    'coordonnees & infos': 'contact',
    'informations personnelles': 'contact',
    'etat civil': 'contact',
    'contact details': 'contact',
    'personal details': 'contact',
    'personal information': 'contact',

    profil: 'summary',
    'profil professionnel': 'summary',
    resume: 'summary',
    'resume professionnel': 'summary',
    'a propos': 'summary',
    'a propos de moi': 'summary',
    objectif: 'summary',
    'objectif professionnel': 'summary',
    synthese: 'summary',
    profile: 'summary',
    'professional profile': 'summary',
    summary: 'summary',
    'professional summary': 'summary',
    'executive summary': 'summary',
    'about me': 'summary',
    objective: 'summary',
    'career objective': 'summary',

    experience: 'experiences',
    experiences: 'experiences',
    'experience professionnelle': 'experiences',
    'experiences professionnelles': 'experiences',
    'parcours professionnel': 'experiences',
    'emplois et stages': 'experiences',
    'experiences & stages': 'experiences',
    stages: 'experiences',
    'work experience': 'experiences',
    'professional experience': 'experiences',
    'employment history': 'experiences',
    'career history': 'experiences',
    'work history': 'experiences',
    'relevant experience': 'experiences',

    formation: 'education',
    formations: 'education',
    'formation academique': 'education',
    'formations academiques': 'education',
    education: 'education',
    'education & formation': 'education',
    'education and training': 'education',
    diplomes: 'education',
    'diplomes et formations': 'education',
    etudes: 'education',
    scolarite: 'education',
    'parcours academique': 'education',
    'academic background': 'education',
    qualifications: 'education',

    competences: 'skills',
    'competences cles': 'skills',
    'competences techniques': 'skills',
    'competences professionnelles': 'skills',
    'competences techniques et fonctionnelles': 'skills',
    'savoir faire': 'skills',
    skills: 'skills',
    'technical skills': 'skills',
    'hard skills': 'skills',
    'core competencies': 'skills',
    'key skills': 'skills',
    expertise: 'skills',

    outils: 'tools',
    logiciels: 'tools',
    'outils & logiciels': 'tools',
    'outils et logiciels': 'tools',
    'outils informatiques': 'tools',
    'stack technique': 'tools',
    technologies: 'tools',
    tools: 'tools',
    'tools & software': 'tools',
    software: 'tools',
    'tech stack': 'tools',

    qualites: 'qualities',
    'qualites personnelles': 'qualities',
    atouts: 'qualities',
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
    'formations & certifications': 'certifications',
    'licenses & certifications': 'certifications',
    'certifications and licenses': 'certifications',

    projets: 'projects',
    'projets academiques': 'projects',
    'projets personnels': 'projects',
    'projets & realisations': 'projects',
    realisations: 'projects',
    projects: 'projects',
    'key projects': 'projects',
    'academic projects': 'projects',
    'personal projects': 'projects',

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
    "centres d'interets": 'interests',
    'centres d interets': 'interests',
    interets: 'interests',
    loisirs: 'interests',
    hobbies: 'interests',
    interests: 'interests',
    'hobbies & interests': 'interests',
  };

  if (exactMap[clean]) {
    return { type: exactMap[clean], rawTitle: trimmed.replace(/:$/, '').trim() };
  }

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

  return { type: null, rawTitle: '' };
}

/* =========================================================================
   2. STRUCTURE-PRESERVING LAYOUT RECONSTRUCTION
   ========================================================================= */

function groupItemsIntoVisualRows(
  items: PdfPositionedTextItem[],
  pageWidth: number,
  zone?: 'header' | 'full' | 'left' | 'right'
): { rows: PdfVisualRow[]; lines: string[]; tableRows: number } {
  if (!items.length) return { rows: [], lines: [], tableRows: 0 };

  const sortedByY = [...items].sort((a, b) =>
    a.y !== b.y ? a.y - b.y : a.x - b.x
  );

  // Cluster items on the same horizontal baseline (±4.5px tolerance)
  const rowGroups: PdfPositionedTextItem[][] = [];
  for (const it of sortedByY) {
    const lastGroup = rowGroups[rowGroups.length - 1];
    if (lastGroup && Math.abs(lastGroup[0].y - it.y) <= 4.5) {
      lastGroup.push(it);
    } else {
      rowGroups.push([it]);
    }
  }

  let tableRows = 0;
  const rows: PdfVisualRow[] = [];
  const lines: string[] = [];
  let prevY = rowGroups[0][0].y;

  for (let gIdx = 0; gIdx < rowGroups.length; gIdx++) {
    const group = rowGroups[gIdx];
    group.sort((a, b) => a.x - b.x);

    // Build distinct cells separated by > 16pt horizontal gaps
    const cells: PdfVisualCell[] = [];
    let curCellItems: PdfPositionedTextItem[] = [group[0]];

    const flushCell = (chunk: PdfPositionedTextItem[]) => {
      const text = chunk
        .map((c) => c.str)
        .join(' ')
        .replace(/\s+/g, ' ')
        .trim();
      if (!text) return;
      const startX = chunk[0].x;
      const lastIt = chunk[chunk.length - 1];
      const endX = lastIt.x + (lastIt.w || lastIt.str.length * 4.5);
      const avgFontSize =
        chunk.reduce((acc, c) => acc + (c.fontSize || c.h || 10), 0) /
        chunk.length;
      const anyBold = chunk.some((c) => !!c.isBold);
      const allItalic = chunk.every((c) => !!c.isItalic);
      const isRightAligned =
        startX >= pageWidth * 0.56 ||
        (cells.length > 0 && startX - (cells[cells.length - 1].x + cells[cells.length - 1].w) > 40);
      cells.push({
        text,
        x: startX,
        w: Math.max(4, endX - startX),
        isBold: anyBold,
        isItalic: allItalic,
        fontSize: avgFontSize,
        isRightAligned,
      });
    };

    for (let i = 1; i < group.length; i++) {
      const prev = group[i - 1];
      const prevEnd = prev.x + (prev.w || prev.str.length * 4.5);
      const gap = group[i].x - prevEnd;
      const fontSz = prev.fontSize || prev.h || 10;
      const minColGap = Math.max(7.2, fontSz * 0.72);
      const largeColGap = Math.max(14, fontSz * 1.4);
      const isBareSep =
        /^[|•·—–-]$/.test(prev.str.trim()) ||
        /^[|•·—–-]$/.test(group[i].str.trim());
      const hasExistingSep =
        isBareSep ||
        (gap <= largeColGap &&
          (/[|•·—–-]$/.test(prev.str.trim()) ||
            /^[|•·—–-]/.test(group[i].str.trim())));
      if (gap > minColGap && !hasExistingSep) {
        flushCell(curCellItems);
        curCellItems = [group[i]];
      } else {
        curCellItems.push(group[i]);
      }
    }
    flushCell(curCellItems);

    if (!cells.length) continue;

    if (cells.length >= 3) {
      tableRows++;
    }

    const rowY = group[0].y;
    const gapAbove = gIdx === 0 ? 0 : Math.max(0, rowY - prevY);
    prevY = rowY;

    const lineStr = cells.map((c) => c.text).join(' | ').trim();
    const firstCell = cells[0];
    const lastCell = cells[cells.length - 1];
    const maxFont = Math.max(...cells.map((c) => c.fontSize));

    rows.push({
      text: lineStr,
      page: group[0].page || 1,
      y: rowY,
      xMin: firstCell.x,
      xMax: lastCell.x + lastCell.w,
      gapAbove,
      fontSize: maxFont,
      isBold: cells.some((c) => c.isBold),
      isItalic: cells.every((c) => c.isItalic),
      cells,
      columnZone: zone,
    });
    lines.push(lineStr);
  }

  return { rows, lines, tableRows };
}

export function reconstructReadingOrderFromItems(
  items: PdfPositionedTextItem[],
  pageWidth = 595.28
): {
  text: string;
  detectedLayout: 'single-column' | 'two-column' | 'table-heavy' | 'scanned';
  rows: PdfVisualRow[];
} {
  const cleanItems = (items || [])
    .map((it) => ({
      ...it,
      str: String(it.str || '').replace(/\s+/g, ' ').trim(),
      x: Number(it.x) || 0,
      y: Number(it.y) || 0,
      w: it.w !== undefined ? Number(it.w) : String(it.str || '').trim().length * ((it.fontSize || it.h || 10) * 0.48),
      h: Number(it.h) || Number(it.fontSize) || 10,
      fontSize: Number(it.fontSize) || Number(it.h) || 10,
      page: Number(it.page) || 1,
    }))
    .filter((it) => it.str.length > 0);

  if (cleanItems.length === 0) {
    return { text: '', detectedLayout: 'scanned', rows: [] };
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
  const allRows: PdfVisualRow[] = [];

  const sortedPages = Array.from(byPage.keys()).sort((a, b) => a - b);

  for (const p of sortedPages) {
    const pItems = byPage.get(p)!;
    // First find overall first non-custom, non-contact heading
    let firstMainHeadingY = Infinity;
    for (const it of pItems) {
      const h = classifyPdfHeading(it.str);
      if (h.type && h.type !== 'custom' && h.type !== 'contact') {
        if (it.y < firstMainHeadingY) firstMainHeadingY = it.y;
      }
    }
    const headerCutoffY =
      firstMainHeadingY !== Infinity && firstMainHeadingY > 25
        ? Math.max(90, firstMainHeadingY - 6)
        : 110;

    // Detect vertical gutter split dynamically from empty horizontal corridors plus fallback splits
    const bodyRangeItems = pItems.filter((it) => it.y > headerCutoffY);
    const intervalSrc = (bodyRangeItems.length >= 4 ? bodyRangeItems : pItems)
      .map((it) => ({ s: it.x, e: it.x + (it.w || it.str.length * 4.5) }))
      .filter((iv) => iv.e - iv.s < pageWidth * 0.55)
      .sort((a, b) => a.s - b.s);
    const mergedIntervals: Array<{ s: number; e: number }> = [];
    for (const iv of intervalSrc) {
      const last = mergedIntervals[mergedIntervals.length - 1];
      if (last && iv.s <= last.e + 2) {
        last.e = Math.max(last.e, iv.e);
      } else {
        mergedIntervals.push({ ...iv });
      }
    }
    const candidateMids: number[] = [];
    for (let mi = 1; mi < mergedIntervals.length; mi++) {
      const gapW = mergedIntervals[mi].s - mergedIntervals[mi - 1].e;
      const mid = (mergedIntervals[mi - 1].e + mergedIntervals[mi].s) / 2;
      if (gapW >= 10 && mid >= pageWidth * 0.28 && mid <= pageWidth * 0.65) {
        candidateMids.push(mid);
      }
    }
    candidateMids.push(pageWidth * 0.46, pageWidth * 0.38);

    let bestMidX = pageWidth * 0.46;
    let bestSplit: {
      isTwoCol: boolean;
      splitY: number;
      isFullHeightSidebar: boolean;
    } = { isTwoCol: false, splitY: 0, isFullHeightSidebar: false };

    for (const midX of candidateMids) {
      const gutterPad = 6;
      const gutterMin = midX - gutterPad;
      const gutterMax = midX + gutterPad;

      const analyzeBand = (bandItems: PdfPositionedTextItem[]) => {
        let leftCount = 0;
        let rightCount = 0;
        let crossing = 0;
        let leftHeadings = 0;
        let rightHeadings = 0;
        for (const it of bandItems) {
          const w = it.w || it.str.length * 4.5;
          const endX = it.x + w;
          const hType = classifyPdfHeading(it.str).type;
          const isHeading = hType !== null && hType !== 'contact';
          if (it.x < gutterMin && endX > gutterMax) {
            crossing++;
          } else if (it.x < midX) {
            leftCount++;
            if (isHeading) leftHeadings++;
          } else {
            rightCount++;
            if (isHeading) rightHeadings++;
          }
        }
        return { leftCount, rightCount, crossing, leftHeadings, rightHeadings };
      };

      // Check top-header + 2-column body
      const bodyItems = pItems.filter((it) => it.y > headerCutoffY);
      const bodyStats = analyzeBand(bodyItems);
      const topItems = pItems.filter((it) => it.y <= headerCutoffY);
      const topStats = analyzeBand(topItems);

      if (
        bodyItems.length >= 6 &&
        bodyStats.leftCount >= 3 &&
        bodyStats.rightCount >= 3 &&
        bodyStats.leftHeadings >= 1 &&
        bodyStats.rightHeadings >= 1 &&
        bodyStats.crossing <= Math.floor(bodyItems.length * 0.15)
      ) {
        bestMidX = midX;
        bestSplit = {
          isTwoCol: true,
          splitY: headerCutoffY,
          isFullHeightSidebar: topStats.crossing === 0 && topItems.length >= 2 && topStats.leftCount >= 1 && topStats.rightCount >= 1,
        };
        break;
      }

      // Check full-height 2-column (sidebar starts near top)
      const fullStats = analyzeBand(pItems);
      if (
        pItems.length >= 6 &&
        fullStats.leftCount >= 3 &&
        fullStats.rightCount >= 3 &&
        fullStats.leftHeadings >= 1 &&
        fullStats.rightHeadings >= 1 &&
        fullStats.crossing <= Math.floor(pItems.length * 0.12)
      ) {
        bestMidX = midX;
        bestSplit = {
          isTwoCol: true,
          splitY: 0,
          isFullHeightSidebar: true,
        };
        break;
      }

      // Check Hybrid Compact layout: full-width top + two-column bottom
      const headingYs = Array.from(
        new Set(
          pItems
            .filter((it) => {
              const t = classifyPdfHeading(it.str).type;
              return t !== null && t !== 'contact';
            })
            .map((it) => Math.round(it.y))
        )
      ).sort((a, b) => a - b);

      for (const hy of headingYs) {
        if (hy < 160) continue;
        const lowerBand = pItems.filter((it) => it.y >= hy - 4);
        const lowerStats = analyzeBand(lowerBand);
        if (
          lowerBand.length >= 6 &&
          lowerStats.leftCount >= 2 &&
          lowerStats.rightCount >= 2 &&
          lowerStats.leftHeadings >= 1 &&
          lowerStats.rightHeadings >= 1 &&
          lowerStats.crossing === 0
        ) {
          bestMidX = midX;
          bestSplit = {
            isTwoCol: true,
            splitY: hy - 4,
            isFullHeightSidebar: false,
          };
          break;
        }
      }
      if (bestSplit.isTwoCol) break;
    }

    if (bestSplit.isTwoCol) {
      twoColPages++;
      if (bestSplit.isFullHeightSidebar) {
        // Extract pre-section header items from each column separately so sidebar contact never swallows main-col Name
        const leftAll = pItems.filter((it) => it.x < bestMidX);
        const rightAll = pItems.filter((it) => it.x >= bestMidX);

        const findFirstSectionY = (colItems: PdfPositionedTextItem[]) => {
          let minY = Infinity;
          for (const it of colItems) {
            const ht = classifyPdfHeading(it.str).type;
            if (ht && ht !== 'contact') {
              if (it.y < minY) minY = it.y;
            }
          }
          return minY;
        };

        const leftSecY = findFirstSectionY(leftAll);
        const rightSecY = findFirstSectionY(rightAll);

        // Pre-section items (or items under a CONTACT heading at top) go into header
        const isPreSection = (it: PdfPositionedTextItem, secY: number) =>
          it.y < secY - 4 && it.y <= 210;

        const rHdr = rightAll.filter((it) => isPreSection(it, rightSecY));
        const lHdr = leftAll.filter((it) => isPreSection(it, leftSecY));
        const rBody = rightAll.filter((it) => !isPreSection(it, rightSecY));
        const lBody = leftAll.filter((it) => !isPreSection(it, leftSecY));

        // Emit right header first if it holds larger font (usually candidate Name/Title), else left first
        const rMaxF = rHdr.length ? Math.max(...rHdr.map((i) => i.fontSize || 10)) : 0;
        const lMaxF = lHdr.length ? Math.max(...lHdr.map((i) => i.fontSize || 10)) : 0;
        const hdrFirst = rMaxF >= lMaxF ? [...rHdr] : [...lHdr];
        const hdrSecond = rMaxF >= lMaxF ? [...lHdr] : [...rHdr];

        const h1 = groupItemsIntoVisualRows(hdrFirst, pageWidth, 'header');
        const h2 = groupItemsIntoVisualRows(hdrSecond, pageWidth, 'header');
        const lRes = groupItemsIntoVisualRows(lBody, pageWidth, 'left');
        const rRes = groupItemsIntoVisualRows(rBody, pageWidth, 'right');

        const pageRows = [...h1.rows, ...h2.rows, ...lRes.rows, ...rRes.rows];
        allRows.push(...pageRows);
        pageTexts.push(pageRows.map((r) => r.text).join('\n'));
        tableRowsCount += h1.tableRows + h2.tableRows + lRes.tableRows + rRes.tableRows;
      } else {
        const topItems = pItems.filter((it) => it.y <= bestSplit.splitY);
        const lowerItems = pItems.filter((it) => it.y > bestSplit.splitY);
        const leftCol = lowerItems.filter((it) => it.x < bestMidX);
        const rightCol = lowerItems.filter((it) => it.x >= bestMidX);

        const topZone = bestSplit.splitY > 150 ? 'full' : 'header';
        const tRes = groupItemsIntoVisualRows(topItems, pageWidth, topZone);
        const lRes = groupItemsIntoVisualRows(leftCol, pageWidth, 'left');
        const rRes = groupItemsIntoVisualRows(rightCol, pageWidth, 'right');

        const pageRows = [...tRes.rows, ...lRes.rows, ...rRes.rows];
        allRows.push(...pageRows);
        pageTexts.push(pageRows.map((r) => r.text).join('\n'));
        tableRowsCount += tRes.tableRows + lRes.tableRows + rRes.tableRows;
      }
    } else {
      const grouped = groupItemsIntoVisualRows(pItems, pageWidth, 'full');
      allRows.push(...grouped.rows);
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
    rows: allRows,
  };
}

/* =========================================================================
   3. COMPREHENSIVE MULTILINGUAL DATE EXTRACTION ENGINE
   ========================================================================= */

const MONTH_NAME_PATTERN =
  '(?:janvier|janv\\.?|f[eé]vrier|f[eé]vr?\\.?|mars|avril|avr\\.?|mai|juin|juillet|juil\\.?|ao[uû]t|septembre|sept\\.?|sep\\.?|octobre|oct\\.?|novembre|nov\\.?|d[eé]cembre|d[eé]c\\.?|january|jan\\.?|february|feb\\.?|march|mar\\.?|april|apr\\.?|may|june|jun\\.?|july|jul\\.?|august|aug\\.?|september|october|november|december)';

export const DATE_TOKEN_PATTERN = `(?:(?:0?[1-9]|[12]\\d|3[01])[\\/.\\-](?:0?[1-9]|1[0-2])[\\/.\\-](?:19|20)\\d{2}|(?:0?[1-9]|1[0-2])[\\/.\\-](?:19|20)\\d{2}|(?:19|20)\\d{2}-(?:0?[1-9]|1[0-2])|${MONTH_NAME_PATTERN}\\.?\\s*(?:19|20)\\d{2}|\\b(?:19|20)\\d{2}\\b)`;

export const CURRENT_DATE_TOKEN_PATTERN =
  "(?:pr[eé]sent|aujourd['’]?hui|actuel(?:lement)?|en\\s+cours|en\\s+poste|[aà]\\s+ce\\s+jour|maintenant|current(?:ly)?|present|today|now|ongoing|to\\s+date|till\\s+date|still)";

const ONGOING_PREFIX_RE = new RegExp(
  `(?:^|[^A-Za-zÀ-ÖØ-öø-ÿ0-9])((?:depuis|since|[aà]\\s+partir\\s+de|from)\\s+(${DATE_TOKEN_PATTERN}))(?=$|[^A-Za-zÀ-ÖØ-öø-ÿ0-9])`,
  'i'
);

const RANGE_SEP_PATTERN = "(?:[-–—~]|(?<=\\s)(?:au|[aà]|to|until|jusqu['’](?:[aà]|au))(?=\\s))";

const RANGE_RE = new RegExp(
  `(?:(?:^|(?<=\\s))(?:de|du|from)\\s+)?(${DATE_TOKEN_PATTERN})\\s*${RANGE_SEP_PATTERN}\\s*(${DATE_TOKEN_PATTERN}|${CURRENT_DATE_TOKEN_PATTERN})`,
  'i'
);

const SHARED_YEAR_MONTH_RANGE_RE = new RegExp(
  `(?:(?:^|(?<=\\s))(?:de|du|from)\\s+)?(${MONTH_NAME_PATTERN})\\s*${RANGE_SEP_PATTERN}\\s*(${MONTH_NAME_PATTERN})\\s+((?:19|20)\\d{2})\\b`,
  'i'
);

const SEASON_OR_QUARTER_RE = new RegExp(
  `(?:^|[^A-Za-zÀ-ÖØ-öø-ÿ0-9])((?:[eé]t[eé]|hiver|printemps|automne|summer|winter|spring|fall|autumn|Q[1-4]|T[1-4]|S[12])\\s+(?:19|20)\\d{2}(?:\\s*[-–—]\\s*(?:(?:[eé]t[eé]|hiver|printemps|automne|summer|winter|spring|fall|autumn|Q[1-4]|T[1-4]|S[12])\\s+)?(?:19|20)\\d{2})?)(?=$|[^A-Za-zÀ-ÖØ-öø-ÿ0-9])`,
  'i'
);

const FULL_DATE_EXACT_RE = new RegExp(`^(${DATE_TOKEN_PATTERN})$`, 'i');
const DATE_FIND_RE = new RegExp(`(${DATE_TOKEN_PATTERN})`, 'i');
const CURRENT_ONLY_RE = new RegExp(`^${CURRENT_DATE_TOKEN_PATTERN}$`, 'i');

export interface ExtractedDateInfo {
  dateDebut: string;
  dateFin: string;
  current: boolean;
  rawDateText: string;
  rest: string;
  confidence: ConfidenceLevel;
  isSingleDate: boolean;
  isUnnormalized: boolean;
}

function cleanRemainderAfterDate(before: string, after: string): string {
  return (before + ' ' + after)
    .replace(/\(\s*\)|\[\s*\]/g, '')
    .replace(/\s*\|\s*\|\s*/g, ' | ')
    .replace(/\s*[|—–·•,;:]\s*$/, '')
    .replace(/^\s*[|—–·•,;:]\s*/, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function extractDateInfo(
  rawLine: string,
  options: { allowLooseSingleDate?: boolean; defaultSingleAsEnd?: boolean } = {}
): ExtractedDateInfo | null {
  const line = String(rawLine || '').trim();
  if (!line) return null;

  // 1. Check shared-year month range first ("Septembre - Décembre 2024", "May - August 2023")
  const sm = SHARED_YEAR_MONTH_RANGE_RE.exec(line);
  if (sm) {
    const startMonth = sm[1].trim();
    const endMonth = sm[2].trim();
    const yr = sm[3].trim();
    return {
      dateDebut: `${startMonth} ${yr}`,
      dateFin: `${endMonth} ${yr}`,
      current: false,
      rawDateText: sm[0].trim(),
      rest: cleanRemainderAfterDate(
        line.slice(0, sm.index),
        line.slice(sm.index + sm[0].length)
      ),
      confidence: 'high',
      isSingleDate: false,
      isUnnormalized: false,
    };
  }

  // 2. Check standard/multilingual range ("09/2024 – 06/2026", "15/09/2024 - 30/06/2026", "Sept. 2024 - Juin 2026", "2024 - Present", "2023 - En cours")
  const rm = RANGE_RE.exec(line);
  if (rm) {
    const d1 = rm[1].trim();
    const d2 = rm[2].trim();
    const isCur = CURRENT_ONLY_RE.test(d2);
    return {
      dateDebut: d1,
      dateFin: isCur ? '' : d2,
      current: isCur,
      rawDateText: rm[0].trim(),
      rest: cleanRemainderAfterDate(
        line.slice(0, rm.index),
        line.slice(rm.index + rm[0].length)
      ),
      confidence: 'high',
      isSingleDate: false,
      isUnnormalized: false,
    };
  }

  // 2b. Standalone line/cell with two dates separated only by spaces (e.g., OCR dropped faint hyphen in "09/2018 02/2021")
  const spacedPairRe = new RegExp(
    `^(${DATE_TOKEN_PATTERN})\\s+(${DATE_TOKEN_PATTERN}|${CURRENT_DATE_TOKEN_PATTERN})$`,
    'i'
  );
  const spm = spacedPairRe.exec(line);
  if (spm) {
    const d1 = spm[1].trim();
    const d2 = spm[2].trim();
    const isCur = CURRENT_ONLY_RE.test(d2);
    return {
      dateDebut: d1,
      dateFin: isCur ? '' : d2,
      current: isCur,
      rawDateText: line,
      rest: '',
      confidence: 'medium',
      isSingleDate: false,
      isUnnormalized: false,
    };
  }

  // 3. Check open-ended ongoing prefix ("Depuis septembre 2024", "Since 09/2023", "From 2022")
  const om = ONGOING_PREFIX_RE.exec(line);
  if (om) {
    const omStart = om.index + (om[0].length - om[1].length);
    return {
      dateDebut: om[2].trim(),
      dateFin: '',
      current: true,
      rawDateText: om[1].trim(),
      rest: cleanRemainderAfterDate(
        line.slice(0, omStart),
        line.slice(omStart + om[1].length)
      ),
      confidence: 'high',
      isSingleDate: false,
      isUnnormalized: false,
    };
  }

  // 4. Check seasonal / quarter expression ("Été 2024", "Summer 2023", "Q1 2024 - Q3 2024")
  const qm = SEASON_OR_QUARTER_RE.exec(line);
  if (qm) {
    const rawExpr = qm[1].trim();
    const qmStart = qm.index + (qm[0].length - qm[1].length);
    return {
      dateDebut: rawExpr,
      dateFin: '',
      current: false,
      rawDateText: rawExpr,
      rest: cleanRemainderAfterDate(
        line.slice(0, qmStart),
        line.slice(qmStart + qm[1].length)
      ),
      confidence: 'medium',
      isSingleDate: true,
      isUnnormalized: true,
    };
  }

  // 5. Check standalone single date or bracketed/right-aligned single date
  const trimmedParen = line.replace(/^\((.*)\)$/, '$1').replace(/^\[(.*)\]$/, '$1').trim();
  const exactM = FULL_DATE_EXACT_RE.exec(trimmedParen);
  if (exactM) {
    const tok = exactM[1].trim();
    return {
      dateDebut: options.defaultSingleAsEnd ? '' : tok,
      dateFin: options.defaultSingleAsEnd ? tok : '',
      current: false,
      rawDateText: line,
      rest: '',
      confidence: 'medium',
      isSingleDate: true,
      isUnnormalized: false,
    };
  }

  // 5b. Single date in a dedicated pipe cell, paren, or trailing after separator when allowed
  if (options.allowLooseSingleDate) {
    // Parenthesized single date: "Master Finance (2024)" or "Stage (06/2024)"
    const parenDateRe = new RegExp(`[\\(\\[]\\s*(${DATE_TOKEN_PATTERN})\\s*[\\)\\]]`, 'i');
    const pm = parenDateRe.exec(line);
    if (pm) {
      const tok = pm[1].trim();
      return {
        dateDebut: options.defaultSingleAsEnd ? '' : tok,
        dateFin: options.defaultSingleAsEnd ? tok : '',
        current: false,
        rawDateText: tok,
        rest: cleanRemainderAfterDate(
          line.slice(0, pm.index),
          line.slice(pm.index + pm[0].length)
        ),
        confidence: 'medium',
        isSingleDate: true,
        isUnnormalized: false,
      };
    }

    // Trailing or leading single date separated by |, —, or - ("Master Finance | 2024" or "2024 — Licence")
    const edgeDateRe = new RegExp(
      `(?:^(${DATE_TOKEN_PATTERN})\\s*[|—–\\-]\\s*(.+)$|^(.+?)\\s*[|—–\\-]\\s*(${DATE_TOKEN_PATTERN})$)`,
      'i'
    );
    const em = edgeDateRe.exec(line);
    if (em) {
      const tok = (em[1] || em[4] || '').trim();
      const rest = (em[2] || em[3] || '').trim();
      if (tok && rest) {
        return {
          dateDebut: options.defaultSingleAsEnd ? '' : tok,
          dateFin: options.defaultSingleAsEnd ? tok : '',
          current: false,
          rawDateText: tok,
          rest,
          confidence: 'medium',
          isSingleDate: true,
          isUnnormalized: false,
        };
      }
    }
  }

  return null;
}

export function extractDateRangeFromLine(line: string): {
  dateDebut: string;
  dateFin: string;
  current: boolean;
  rest: string;
} | null {
  const info = extractDateInfo(line);
  if (!info || info.isSingleDate) return null;
  return {
    dateDebut: info.dateDebut,
    dateFin: info.dateFin,
    current: info.current,
    rest: info.rest,
  };
}

/* =========================================================================
   4. SEMANTIC ENTITY SCORER (ROLE / ORG / DEGREE / INSTITUTION / LOCATION / DESC)
   ========================================================================= */

export interface SemanticScores {
  role: number;
  organization: number;
  degree: number;
  institution: number;
  location: number;
  description: number;
}

const INSTITUTION_RE =
  /(?:^|[^A-Za-zÀ-ÖØ-öø-ÿ0-9])(universit[eé]|university|univ\.?|faculty|facult[eé]|[eé]cole(?:\s+(?:sup[eé]rieure|nationale|centrale|polytechnique|de\s+commerce|d['’]ing[eé]nieurs?))?|school\s+of|business\s+school|engineering\s+school|institut(?:e)?(?:\s+of|\s+de|\s+d['’]|\s+national|\s+sup[eé]rieur)?|académie|academy|college|coll[eè]ge|lyc[eé]e|polytechnique|polytechnic|sorbonne|centrale(?:sup[eé]lec)?|supelec|insa|iut|iae|ens|ensam|ensta|enseeiht|essec|hec|edhec|em\s*lyon|emlyon|skema|neoma|kedge|audencia|ieseg|sciences\s*po|cnam|afpa|epitech|epita|supinfo|estp|mines|ponts|t[eé]l[eé]com|le\s+wagon|openclassrooms|conservatoire|cambridge|oxford|mit|stanford|harvard|berkeley|eth\s+zurich|epfl)(?=$|[^A-Za-zÀ-ÖØ-öø-ÿ0-9])/i;

const DEGREE_RE =
  /(?:^|[^A-Za-zÀ-ÖØ-öø-ÿ0-9])(master(?:e|['’]s)?|msc|m\.sc\.?|mba|ma|m\.a\.?|ms|m\.s\.?|meng|licence|bachelor(?:['’]s)?|b\.?a\.?|b\.?s\.?|b\.?sc\.?|b\.?eng\.?|bba|doctorat(?:e)?|ph\.?d\.?|th[eè]se|thesis|dipl[oô]me|diploma|degree|bts|dut|but|deug|deust|baccalaur[eé]at|bac\s*\+?\s*\d?|a-levels|gcse|classe\s+pr[eé]paratoire|pr[eé]pa|cpge|programme\s+grande\s+[eé]cole|grande\s+[eé]cole|titre\s+rncp|rncp|m1|m2|l1|l2|l3|associate\s+degree|postgraduate|undergraduate|graduate\s+diploma|major\s+in|minor\s+in|sp[eé]cialisation|sp[eé]cialit[eé]|fili[eè]re)(?=$|[^A-Za-zÀ-ÖØ-öø-ÿ0-9])/i;

const ROLE_NOUN_RE =
  /\b(ing[eé]nieure?|engineer|d[eé]veloppeur|d[eé]veloppeuse|developer|programmer|programmeur|architecte|architect|chef(?:fe)?\s+de\s+projet|chef(?:fe)?\s+d['’][eé]quipe|project\s+manager|product\s+manager|product\s+owner|scrum\s+master|responsable|head\s+of|director|directeur|directrice|manager|team\s+lead|tech\s+lead|lead\b|supervisor|superviseur|coordinateur|coordinatrice|coordinator|consultant|consultante|advisor|conseiller|conseill[eè]re|analyste|analyst|scientist|researcher|chercheur|chercheuse|doctorant|stagiaire|intern|internship|trainee|alternant|alternante|apprenti|apprentie|apprentice|charg[eé]e?(?:\s+d['’]|de|\s+des)?|specialist|sp[eé]cialiste|expert|technicien|technicienne|technician|assistant|assistante|officer|executive|associate|representative|agent|contr[oô]leur|contr[oô]leuse|controller|auditeur|auditrice|auditor|comptable|accountant|designer|ux\b|ui\b|devops|sre\b|sysadmin|administrateur|administratrice|administrator|commercial|sales|business\s+developer|account\s+executive|recruteur|recruteuse|recruiter|r[eé]dacteur|r[eé]dactrice|writer|editor|professeure?|teacher|lecturer|formateur|formatrice|trainer|m[eé]decin|infirmier|infirmi[eè]re|juriste|avocat|b[eé]n[eé]vole|volunteer|fondateur|fondatrice|founder|co-founder|cofondateur|docteure?|entrepreneure?|ceo|cto|cfo|coo|cio|cmo|vp\b|vice\s+president|pr[eé]sident|operator|op[eé]rateur|op[eé]ratrice|logisticienne?|acheteur|acheteuse|buyer|planner|planificateur|planificatrice|tr[eé]sorier|treasurer|trader)\b/i;

const ROLE_MODIFIER_RE =
  /\b(senior|sr\.?|junior|jr\.?|confirm[eé]e?|principal|staff|stage|alternance|cdd|cdi|freelance|ind[eé]pendant|int[eé]rim|full[\s-]?stack|front[\s-]?end|back[\s-]?end|cloud|data|bi\b|qa\b|web|mobile|digital|marketing|rh\b|hr\b|supply\s+chain|logistique|financier|financ[iè]re)\b/i;

const ORG_LEGAL_RE =
  /\b(sasu?|sarl|eurl|sa\b|sci\b|sca\b|gmbh|ag\b|ltd|limited|inc\.?|corp\.?|corporation|llc|llp|plc|b\.?v\.?|n\.?v\.?|srl|spa\b|groupe|group|holding|partners|associ[eé]s|cabinet|agence|agency|studio|labs?|technologies|solutions|consulting|conseil|services|systems|syst[eè]mes|bank|banque|assurances?|mutuelle|h[oô]pital|hospital|clinique|mairie|minist[eè]re|ministry|association|fondation|foundation|ong\b|ngo\b|industries|retail|distribution|telecom|m[eé]dia|startup|enterprise|ventures|invent|partners)\b/i;

const STRICT_CORP_LEGAL_RE =
  /\b(sasu?|sarl|eurl|sa\b|gmbh|ltd|limited|inc\.?|corp\.?|corporation|llc|llp|plc|groupe|group|holding)\b/i;

const KNOWN_COUNTRIES_AND_CITIES_RE =
  /(?:^|[^A-Za-zÀ-ÖØ-öø-ÿ0-9])(france|uk|united\s+kingdom|england|usa|united\s+states|canada|belgique|belgium|suisse|switzerland|germany|allemagne|maroc|morocco|tunisie|tunisia|algerie|algeria|espagne|spain|italie|italy|luxembourg|netherlands|pays-bas|portugal|ireland|paris|lyon|marseille|toulouse|nice|nantes|strasbourg|montpellier|bordeaux|lille|rennes|grenoble|nanterre|cergy|villaroche|talence|orsay|saclay|jouy-en-josas|boulogne-billancourt|v[eé]lizy|la\s+d[eé]fense|nancy|reims|tours|rouen|dijon|angers|brest|london|manchester|dublin|edinburgh|birmingham|berlin|munich|geneva|gen[eè]ve|zurich|lausanne|brussels|bruxelles|montr[eé]al|toronto|new\s+york|san\s+francisco|casablanca|rabat|agadir|tanger|tunis|madrid|barcelona|amsterdam|remote|t[eé]l[eé]travail|hybride|hybrid|[iî]le-de-france)(?=$|[^A-Za-zÀ-ÖØ-öø-ÿ0-9])/i;

const ACTION_VERB_START_RE =
  /^(d[eé]velopp[eé]|pilot[eé]|g[eé]r[eé]|mis\s+en\s+place|con[çc]u|r[eé]alis[eé]|coordonn[eé]|optimis[eé]|automatis[eé]|analys[eé]|supervis[eé]|encadr[eé]|particip[eé]|contribu[eé]|assur[eé]|suivi|d[eé]ploy[eé]|administr[eé]|cr[eé][eé]|n[eé]goci[eé]|am[eé]lior[eé]|r[eé]duit|augment[eé]|accompagn[eé]|organis[eé]|anim[eé]|accueil(?:li)?|orient[eé]|pilotage|gestion|conception|r[eé]alisation|d[eé]veloppement|mise\s+en\s+(?:place|[oœ]uvre)|coordination|optimisation|automatisation|analyse|supervision|encadrement|participation|contribution|d[eé]ploiement|administration|cr[eé]ation|am[eé]lioration|r[eé]duction|augmentation|accompagnement|organisation|animation|structuration|collaboration|migration|refonte|refactorisation|managed|developed|built|designed|led|coordinated|implemented|automated|analyzed|analysed|created|reduced|increased|improved|delivered|deployed|administered|supervised|monitored|supported|established|spearheaded|architected|engineered|optimized|launched|scaled|migrated|integrated|maintained|restructured|overhauled|streamlined|accelerated|collaborated|mentored|trained|resolved|debugged|operated|orchestrated|provisioned|standardized|responsible\s+for|missions?\s*:)\b/i;

const GEO_CITY_REGION_RE =
  /^[A-Za-zÀ-ÖØ-öø-ÿ][A-Za-zÀ-ÖØ-öø-ÿ\s'’.-]{1,34},\s*(?:[A-Z]{2}|UK|USA|France|Canada|Suisse|Switzerland|Belgique|Belgium|Germany|Allemagne|Spain|Espagne|Italy|Italie|Ireland|Netherlands|Pays-Bas|Luxembourg|Portugal|Maroc|Morocco|Tunisie|Tunisia|United\s+Kingdom|United\s+States)$/;

const GEO_INST_EXCLUSION_RE =
  /\b(universit[eé]|university|univ\.?|college|coll[eè]ge|school|[eé]cole|institut(?:e)?|lyc[eé]e|polytechnique|polytechnic|académie|academy|sorbonne)\b/i;

function isGeoCityRegionPair(raw: string): boolean {
  const s = String(raw || '').trim();
  if (!s || !s.includes(',')) return false;
  if (ORG_LEGAL_RE.test(s) || GEO_INST_EXCLUSION_RE.test(s) || ROLE_NOUN_RE.test(s) || DEGREE_RE.test(s)) {
    return false;
  }
  return GEO_CITY_REGION_RE.test(s);
}

export function scoreLineSemantics(
  rawText: string,
  hints: { isBold?: boolean; isItalic?: boolean; hasTrailingCity?: boolean } = {}
): SemanticScores {
  const s = String(rawText || '').trim();
  const scores: SemanticScores = {
    role: 0,
    organization: 0,
    degree: 0,
    institution: 0,
    location: 0,
    description: 0,
  };
  if (!s) return scores;

  const isBullet = /^[•\-\*▪▸◦–—]\s+/.test(s);
  const wordCount = s.split(/\s+/).filter(Boolean).length;

  // Bullet or long sentence => description
  if (isBullet) {
    scores.description += 8;
  }
  const clean = s.replace(/^[•\-\*▪▸◦–—]\s*/, '').trim();

  if (ACTION_VERB_START_RE.test(clean)) {
    scores.description += 6;
  }
  if (/\d+\s*(%|€|\$|k€|m€|clients|utilisateurs|users|étudiants|projets|applications|serveurs)/i.test(clean)) {
    scores.description += 4;
  }
  if (clean.length > 95 || (/\.$/.test(clean) && wordCount >= 5)) {
    scores.description += /\.$/.test(clean) && wordCount >= 7 ? 6 : 5;
  }

  const isStrongProseSentence =
    !hints.isBold &&
    scores.description >= 6 &&
    (/\.$/.test(clean) || wordCount >= 8 || ACTION_VERB_START_RE.test(clean)) &&
    !/\s+(?:\||—|chez|at|@)\s+/i.test(clean);

  // Institution & Degree
  if (!isStrongProseSentence && INSTITUTION_RE.test(clean)) {
    scores.institution += 7;
    // University of X / Université de X strong bonus
    if (/^(universit[eé]|university|[eé]cole|school|institut|institute)\b/i.test(clean)) {
      scores.institution += 3;
    }
  }
  if (!isStrongProseSentence && DEGREE_RE.test(clean)) {
    scores.degree += 7;
    if (/^(master|msc|mba|licence|bachelor|doctorat|phd|dipl[oô]me|bts|dut|but|bac|classe\s+pr[eé]pa)/i.test(clean)) {
      scores.degree += 2;
    }
  }

  // Role
  if (!isStrongProseSentence && ROLE_NOUN_RE.test(clean)) {
    scores.role += 7;
    if (ROLE_MODIFIER_RE.test(clean)) scores.role += 2;
  } else if (
    !isStrongProseSentence &&
    ROLE_MODIFIER_RE.test(clean) &&
    wordCount <= 6 &&
    !ORG_LEGAL_RE.test(clean) &&
    scores.degree === 0 &&
    scores.institution === 0
  ) {
    scores.role += 3;
  }

  // Organization
  if (!isStrongProseSentence && ORG_LEGAL_RE.test(clean) && (scores.role === 0 || STRICT_CORP_LEGAL_RE.test(clean))) {
    scores.organization += 6;
  }
  if (!isStrongProseSentence && hints.hasTrailingCity) {
    scores.organization += 2;
  }
  // Short ALL-CAPS without role/degree/action words strongly suggests an organization/institution name
  const letters = clean.replace(/[^A-Za-zÀ-ÖØ-öø-ÿ]/g, '');
  if (
    !isStrongProseSentence &&
    letters.length >= 2 &&
    clean === clean.toUpperCase() &&
    scores.role === 0 &&
    scores.degree === 0 &&
    scores.description === 0 &&
    !KNOWN_COUNTRIES_AND_CITIES_RE.test(clean) &&
    wordCount <= 6
  ) {
    scores.organization += 4;
    scores.institution += 2;
  }
  // Proper noun phrase (1..4 words, mostly capitalized, no role/degree/description signals)
  if (
    !isStrongProseSentence &&
    wordCount >= 1 &&
    wordCount <= 4 &&
    scores.role === 0 &&
    scores.degree === 0 &&
    scores.description === 0 &&
    !KNOWN_COUNTRIES_AND_CITIES_RE.test(clean) &&
    !isGeoCityRegionPair(clean) &&
    !/\.$/.test(clean)
  ) {
    const words = clean.split(/\s+/);
    const capWords = words.filter((w) => /^[A-ZÀ-ÖØ-Þ0-9&']/.test(w)).length;
    if (capWords >= Math.ceil(words.length * 0.6)) {
      scores.organization += 2.5;
      scores.institution += 1.5;
    }
  }

  // Location
  if (
    isGeoCityRegionPair(clean) ||
    /^\d{5}\s+[A-Za-zÀ-ÖØ-öø-ÿ\s-]+$/.test(clean) ||
    /^[A-Za-zÀ-ÖØ-öø-ÿ\s-]+\(\d{2,5}\)$/.test(clean) ||
    (KNOWN_COUNTRIES_AND_CITIES_RE.test(clean) && wordCount <= 4 && scores.role === 0 && scores.organization === 0 && scores.institution === 0 && scores.degree === 0)
  ) {
    scores.location += 7;
  } else if (KNOWN_COUNTRIES_AND_CITIES_RE.test(clean) && wordCount <= 3 && !ROLE_NOUN_RE.test(clean) && !ORG_LEGAL_RE.test(clean) && !INSTITUTION_RE.test(clean)) {
    scores.location += 5;
  }

  // Typography hints (soft tie-breakers only)
  if (hints.isItalic && scores.description === 0) {
    scores.organization += 0.5;
    scores.institution += 0.5;
  }
  if (hints.isBold && scores.description === 0) {
    scores.role += 0.3;
    scores.degree += 0.3;
  }

  return scores;
}

function splitOrgAndCitySmart(rawOrg: string): { org: string; ville: string } {
  const s = String(rawOrg || '').trim();
  if (!s) return { org: '', ville: '' };

  if (isGeoCityRegionPair(s)) {
    return { org: '', ville: s };
  }

  if (s.includes(' | ')) {
    const p = s.split(/\s+\|\s+/).map((x) => x.trim()).filter(Boolean);
    if (p.length >= 2) {
      return { org: p[0], ville: p.slice(1).join(', ') };
    }
  }
  if (s.includes(',')) {
    const firstIdx = s.indexOf(',');
    const firstLeft = s.slice(0, firstIdx).trim();
    const firstRight = s.slice(firstIdx + 1).trim();
    if (firstLeft && isGeoCityRegionPair(firstRight)) {
      return { org: firstLeft, ville: firstRight };
    }
    const idx = s.lastIndexOf(',');
    const left = s.slice(0, idx).trim();
    const right = s.slice(idx + 1).trim();
    const rightScore = scoreLineSemantics(right);
    const rightWords = right.split(/\s+/).filter(Boolean).length;
    if (
      right &&
      (rightScore.location > 0 ||
        (rightWords <= 2 &&
          rightScore.role === 0 &&
          rightScore.degree === 0 &&
          !/^(sas|sarl|sa|ltd|inc|llc|gmbh)$/i.test(right)))
    ) {
      return { org: left, ville: right };
    }
  }
  if (/\s+(?:—|-)\s+/.test(s)) {
    const p = s.split(/\s+(?:—|-)\s+/).map((x) => x.trim()).filter(Boolean);
    if (p.length >= 2) {
      const rightPart = p[p.length - 1];
      const rightScore = scoreLineSemantics(rightPart);
      if (isGeoCityRegionPair(rightPart) || rightScore.location >= 4 || rightPart.split(/\s+/).length <= 2) {
        return { org: p.slice(0, -1).join(' — '), ville: rightPart };
      }
    }
  }
  return { org: s, ville: '' };
}

interface AtomicCandidate {
  text: string;
  forcedType?: 'role' | 'organization' | 'degree' | 'institution' | 'location';
  isBold: boolean;
  isItalic: boolean;
  hasTrailingCity: boolean;
}

function splitCompositeHeaderLine(
  rawText: string,
  meta: { isBold?: boolean; isItalic?: boolean } = {}
): AtomicCandidate[] {
  const s = String(rawText || '').trim();
  if (!s) return [];

  // 1. Check explicit preposition pattern: "Software Engineer at Stripe, Dublin" or "Chef de projet chez L'Oréal — Paris"
  const prepRe = /^(.+?)\s+(?:chez|at|au\s+sein\s+de|@)\s+(.+)$/i;
  const prepM = prepRe.exec(s);
  if (prepM) {
    const left = prepM[1].trim();
    const rightRaw = prepM[2].trim();
    const rightSplit = splitOrgAndCitySmart(rightRaw);
    const out: AtomicCandidate[] = [
      {
        text: left,
        forcedType: INSTITUTION_RE.test(rightSplit.org) && DEGREE_RE.test(left) ? 'degree' : 'role',
        isBold: !!meta.isBold,
        isItalic: !!meta.isItalic,
        hasTrailingCity: false,
      },
      {
        text: rightSplit.org,
        forcedType: INSTITUTION_RE.test(rightSplit.org) && DEGREE_RE.test(left) ? 'institution' : 'organization',
        isBold: !!meta.isBold,
        isItalic: !!meta.isItalic,
        hasTrailingCity: !!rightSplit.ville,
      },
    ];
    if (rightSplit.ville) {
      out.push({
        text: rightSplit.ville,
        forcedType: 'location',
        isBold: false,
        isItalic: false,
        hasTrailingCity: false,
      });
    }
    return out;
  }

  // 2. Spaced separators: " | ", " — ", " - "
  if (/\s+(?:\||—|-)\s+/.test(s)) {
    const parts = s
      .split(/\s+(?:\||—|-)\s+/)
      .map((p) => p.trim())
      .filter(Boolean);
    if (parts.length >= 2) {
      const out: AtomicCandidate[] = [];
      for (let pi = 0; pi < parts.length; pi++) {
        const p = parts[pi];
        const oc = splitOrgAndCitySmart(p);
        if (!oc.org && oc.ville) {
          out.push({
            text: oc.ville,
            forcedType: 'location',
            isBold: false,
            isItalic: false,
            hasTrailingCity: false,
          });
          continue;
        }
        const pSc = scoreLineSemantics(oc.org);
        const pWords = oc.org.split(/\s+/).filter(Boolean).length;
        const prevSc = pi > 0 ? scoreLineSemantics(parts[pi - 1]) : null;
        const isTrailingCityOnly =
          pi > 0 &&
          !oc.ville &&
          prevSc !== null &&
          (prevSc.organization >= 4 || prevSc.institution >= 5) &&
          pWords <= 2 &&
          !/\d/.test(oc.org) &&
          pSc.role === 0 &&
          pSc.degree === 0 &&
          pSc.institution === 0 &&
          pSc.organization < 4;
        out.push({
          text: oc.org,
          forcedType: isTrailingCityOnly ? 'location' : undefined,
          isBold: !!meta.isBold,
          isItalic: !!meta.isItalic,
          hasTrailingCity: !!oc.ville,
        });
        if (oc.ville) {
          out.push({
            text: oc.ville,
            forcedType: 'location',
            isBold: false,
            isItalic: false,
            hasTrailingCity: false,
          });
        }
      }
      return out;
    }
  }

  // 3. Comma-separated pair ("BSc Computer Science, University of Manchester" or "Capgemini, Paris")
  if (s.includes(',')) {
    const idx = s.indexOf(',');
    const left = s.slice(0, idx).trim();
    const right = s.slice(idx + 1).trim();
    if (left && right) {
      const lScore = scoreLineSemantics(left);
      const rScore = scoreLineSemantics(right);
      const rWords = right.split(/\s+/).filter(Boolean).length;
      const isCampusCityToken =
        lScore.institution >= 7 &&
        rWords === 1 &&
        /^(cambridge|oxford)$/i.test(right);
      const rightIsLikelyCity =
        isCampusCityToken ||
        rScore.location >= 4 ||
        ((lScore.organization >= 3 || lScore.institution >= 5) &&
          rWords <= 3 &&
          !/\d/.test(right) &&
          rScore.role === 0 &&
          rScore.degree === 0 &&
          rScore.institution < 3 &&
          rScore.organization < 3);

      // If right side looks like org, institution, role, degree, or location (not just part of a title list)
      if (
        rightIsLikelyCity ||
        rScore.institution >= 5 ||
        rScore.organization >= 3 ||
        rScore.role >= 5 ||
        rScore.degree >= 5
      ) {
        // Recurse right side in case it's "Company, City" after comma
        const rSplit = splitOrgAndCitySmart(right);
        const out: AtomicCandidate[] = [
          {
            text: left,
            isBold: !!meta.isBold,
            isItalic: !!meta.isItalic,
            hasTrailingCity: false,
          },
          {
            text: rSplit.org,
            forcedType:
              isCampusCityToken || (rightIsLikelyCity && !rSplit.ville && rScore.organization < 3 && rScore.institution < 3)
                ? 'location'
                : undefined,
            isBold: !!meta.isBold,
            isItalic: !!meta.isItalic,
            hasTrailingCity: !!rSplit.ville,
          },
        ];
        if (rSplit.ville) {
          out.push({
            text: rSplit.ville,
            forcedType: 'location',
            isBold: false,
            isItalic: false,
            hasTrailingCity: false,
          });
        }
        return out;
      }
    }
  }

  return [
    {
      text: s,
      isBold: !!meta.isBold,
      isItalic: !!meta.isItalic,
      hasTrailingCity: false,
    },
  ];
}

/* =========================================================================
   5. VISUAL BLOCK SEGMENTATION & HOLISTIC ENTRY PARSERS
   ========================================================================= */

interface SectionRow {
  rawText: string;
  textWithoutDate: string;
  isBullet: boolean;
  isBold: boolean;
  isItalic: boolean;
  fontSize: number;
  gapAbove: number;
  cells: PdfVisualCell[];
  dateInfo: ExtractedDateInfo | null;
  semantics: SemanticScores;
}

function buildSectionRows(
  linesOrRows: Array<string | PdfVisualRow>,
  defaultSingleAsEnd: boolean
): { rows: SectionRow[]; medianGap: number; isTableSection: boolean } {
  const normalizedRows: PdfVisualRow[] = linesOrRows.map((item) => {
    if (typeof item === 'string') {
      const cells: PdfVisualCell[] = item.includes('|')
        ? item
            .split('|')
            .map((c) => c.trim())
            .filter(Boolean)
            .map((c, idx, arr) => ({
              text: c,
              x: idx * 120,
              w: c.length * 5,
              isBold: false,
              isItalic: false,
              fontSize: 10,
              isRightAligned: idx === arr.length - 1 && arr.length >= 2,
            }))
        : [
            {
              text: item,
              x: 45,
              w: item.length * 5,
              isBold: false,
              isItalic: false,
              fontSize: 10,
              isRightAligned: false,
            },
          ];
      return {
        text: item,
        page: 1,
        y: 0,
        xMin: 45,
        xMax: 45 + item.length * 5,
        gapAbove: 0,
        fontSize: 10,
        isBold: false,
        isItalic: false,
        cells,
      };
    }
    return item;
  });

  // Compute median line gap within this section when coordinates are present
  const positiveGaps = normalizedRows
    .map((r) => r.gapAbove)
    .filter((g) => g > 2 && g < 60)
    .sort((a, b) => a - b);
  const medianGap = positiveGaps.length
    ? positiveGaps[Math.floor(positiveGaps.length / 2)]
    : 14;

  // Detect if section is table-formatted (>= 2 rows with >= 3 pipe/column cells)
  const multiColRows = normalizedRows.filter((r) => r.cells.length >= 3).length;
  const isTableSection = multiColRows >= 2;

  const sectionRows: SectionRow[] = normalizedRows.map((vr) => {
    const rawText = vr.text.trim();
    // Bullet check: note that "- 09/2022" or "— Present" isn't a bullet, only bullet marker + space + non-date text
    const isBulletPrefix = /^[•\-\*▪▸◦–—]\s+/.test(rawText);
    const hasRightDateCell =
      vr.cells.length >= 2 &&
      vr.cells[vr.cells.length - 1].isRightAligned &&
      extractDateInfo(vr.cells[vr.cells.length - 1].text, {
        allowLooseSingleDate: true,
        defaultSingleAsEnd,
      }) !== null;

    const wordCount = rawText.split(/\s+/).filter(Boolean).length;
    const looksLikeProseDescription =
      !hasRightDateCell &&
      (isBulletPrefix ||
        (ACTION_VERB_START_RE.test(rawText) && wordCount >= 5) ||
        (rawText.length > 75 &&
          /\.$/.test(rawText) &&
          !/\b(?:since|depuis|present|pr[eé]sent|aujourd['’]?hui|en cours)\b/i.test(rawText)));

    let dateInfo: ExtractedDateInfo | null = null;
    if (!looksLikeProseDescription || hasRightDateCell) {
      // Try right-aligned date cell first if present
      if (hasRightDateCell) {
        const lastCell = vr.cells[vr.cells.length - 1];
        const cellDate = extractDateInfo(lastCell.text, {
          allowLooseSingleDate: true,
          defaultSingleAsEnd,
        });
        if (cellDate && !cellDate.rest) {
          const leftJoined = vr.cells
            .slice(0, -1)
            .map((c) => c.text)
            .join(' | ')
            .trim();
          dateInfo = {
            ...cellDate,
            rest: leftJoined,
          };
        }
      }
      if (!dateInfo) {
        dateInfo = extractDateInfo(rawText, {
          allowLooseSingleDate: true,
          defaultSingleAsEnd,
        });
      }
    }

    const textWithoutDate = dateInfo ? dateInfo.rest : rawText;
    const isBullet = isBulletPrefix && !dateInfo;
    const semantics = scoreLineSemantics(textWithoutDate || rawText, {
      isBold: vr.isBold,
      isItalic: vr.isItalic,
    });

    return {
      rawText,
      textWithoutDate,
      isBullet,
      isBold: vr.isBold,
      isItalic: vr.isItalic,
      fontSize: vr.fontSize,
      gapAbove: vr.gapAbove,
      cells: vr.cells,
      dateInfo,
      semantics,
    };
  });

  return { rows: sectionRows, medianGap, isTableSection };
}

function isEducationDetailRow(text: string): boolean {
  const s = String(text || '').trim();
  if (!s) return false;
  if (
    /\b(mention\s+\w+|honours|honors|merit|distinction|cum\s+laude|magna\s+cum\s+laude|summa\s+cum\s+laude|gpa\s*[:=]?\s*\d|2:1|1st|first\s+class)\b/i.test(
      s
    ) &&
    s.length <= 55
  ) {
    return true;
  }
  if (
    /^(sp[eé]cialisation|sp[eé]cialit[eé]|parcours|option|majeure|major(?:\s+in)?|fili[eè]re)\s*[:\-–]/i.test(
      s
    )
  ) {
    return true;
  }
  return false;
}

function isHeaderLikeRow(row: SectionRow): boolean {
  if (row.isBullet) return false;
  if (row.dateInfo) return true;
  if (isEducationDetailRow(row.rawText)) return false;
  if (row.semantics.description >= 5 && !row.isBold && (/\.$/.test(row.rawText) || row.rawText.split(/\s+/).length >= 8)) {
    return false;
  }
  if (row.semantics.description >= 6 && row.semantics.role === 0 && row.semantics.degree === 0) {
    return false;
  }
  if (
    row.isBold ||
    row.semantics.role >= 5 ||
    row.semantics.organization >= 3 ||
    row.semantics.degree >= 5 ||
    row.semantics.institution >= 5 ||
    /\s+(?:\||—|-|at|chez|@)\s+/i.test(row.rawText)
  ) {
    return true;
  }
  return row.rawText.length <= 90 && !/\.$/.test(row.rawText);
}

function segmentRowsIntoBlocks(
  rows: SectionRow[],
  medianGap: number
): SectionRow[][] {
  const blocks: SectionRow[][] = [];
  let cur: SectionRow[] = [];
  let curHasDate = false;
  let curHasBody = false;
  let curHeaderLines = 0;

  const startNew = () => {
    if (cur.length) blocks.push(cur);
    cur = [];
    curHasDate = false;
    curHasBody = false;
    curHeaderLines = 0;
  };

  const hasCompositePair = (row: SectionRow) => {
    const txt = row.textWithoutDate || row.rawText;
    return /\s+(?:\||—|-|at|chez|@)\s+/i.test(txt);
  };

  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    const next = i + 1 < rows.length ? rows[i + 1] : null;
    const next2 = i + 2 < rows.length ? rows[i + 2] : null;

    if (!cur.length) {
      cur.push(r);
      if (r.dateInfo) curHasDate = true;
      if (r.isBullet || (r.semantics.description >= 6 && !r.dateInfo)) {
        curHasBody = true;
      } else if (r.textWithoutDate && !isEducationDetailRow(r.rawText)) {
        curHeaderLines++;
      }
      continue;
    }

    const largeGap =
      r.gapAbove > 0 &&
      medianGap > 0 &&
      r.gapAbove >= Math.max(18, medianGap * 1.48) &&
      !r.isBullet;

    const standaloneDate = !!r.dateInfo && !r.textWithoutDate;
    const curHasComposite = cur.some(hasCompositePair);
    const curHasPrimary = cur.some((x) => x.semantics.role >= 6 || x.semantics.degree >= 6);

    // Decision: does this row start a NEW visual entry block?
    let shouldSplit = false;

    if (r.isBullet) {
      shouldSplit = false;
    } else if (standaloneDate) {
      // Standalone date line ("09/2022 - 06/2024"):
      // Belongs to current block if current block has NO date yet AND NO body yet AND <= 2 header lines
      // AND isn't preceded by a larger gap than the gap after it
      if (!curHasDate && !curHasBody && curHeaderLines <= 2) {
        const gapAfter = next ? next.gapAbove : 0;
        if (largeGap && gapAfter > 0 && gapAfter < r.gapAbove * 0.75) {
          shouldSplit = true;
        } else {
          shouldSplit = false;
        }
      } else {
        shouldSplit = true;
      }
    } else if (r.dateInfo) {
      // Row has BOTH date and text ("Lead Dev — 09/2022 - 06/2024" or "Capgemini | 2021 - 2023")
      if (!curHasDate && !curHasBody && curHeaderLines === 1) {
        // Could be Line 1 (Org/Title) followed by Line 2 (Title/Org + Date) of the SAME entry!
        // Split ONLY if Line 1 AND Line 2 already look like complete separate entities of the same kind (e.g., two roles or composite lines)
        const prev = cur[0];
        const bothComposite =
          /\s+(?:\||—)\s+/.test(prev.rawText) &&
          /\s+(?:\||—)\s+/.test(r.textWithoutDate);
        const bothRoles =
          prev.semantics.role >= 6 && r.semantics.role >= 6;
        const bothDegrees =
          prev.semantics.degree >= 6 && r.semantics.degree >= 6;
        shouldSplit = bothComposite || bothRoles || bothDegrees || largeGap;
      } else if (curHasDate || curHasBody || curHeaderLines >= 2) {
        shouldSplit = true;
      }
    } else {
      // Non-bullet row WITHOUT a date
      const headerLike = isHeaderLikeRow(r);
      if (curHasBody && headerLike) {
        // Bullet/description section finished -> new header line starts next entry!
        // Guard against wrapped sentence fragments from the previous description line
        const startsLowercase = /^[a-zà-öø-ÿ]/.test(r.rawText);
        if (!startsLowercase || largeGap || r.isBold) {
          shouldSplit = true;
        }
      } else if (largeGap && headerLike && (curHasDate || curHeaderLines >= 2)) {
        shouldSplit = true;
      } else if (
        !curHasBody &&
        curHasDate &&
        (curHeaderLines >= 2 || (curHasComposite && curHasPrimary && (r.semantics.role >= 6 || r.semantics.degree >= 6))) &&
        headerLike &&
        (r.semantics.role >= 6 ||
          r.semantics.degree >= 6 ||
          r.semantics.institution >= 6 ||
          /\s+(?:\||—)\s+/.test(r.rawText) ||
          (next && next.dateInfo !== null && !next.textWithoutDate) ||
          (next && next2 && next2.dateInfo !== null && !next2.textWithoutDate))
      ) {
        // Previous block already had date + complete header (2 lines or composite pair) with 0 bullets,
        // and this looks like the start of the next entry (with or without dates)
        shouldSplit = true;
      } else if (
        !curHasBody &&
        !curHasDate &&
        curHeaderLines >= 2 &&
        headerLike &&
        (r.semantics.role >= 6 ||
          r.semantics.degree >= 6 ||
          r.semantics.institution >= 6 ||
          (next && (next.dateInfo !== null && !next.textWithoutDate || next.isBullet)))
      ) {
        // Previous block had NO dates and NO bullets, already has 2 header lines (Title + Org),
        // and a new Title/Role/Entry starts
        shouldSplit = true;
      }
    }

    if (shouldSplit) {
      startNew();
    }

    cur.push(r);
    if (r.dateInfo) curHasDate = true;
    if (r.isBullet || (r.semantics.description >= 6 && !r.dateInfo && curHeaderLines >= 1)) {
      curHasBody = true;
    } else if (r.textWithoutDate && !isEducationDetailRow(r.rawText)) {
      curHeaderLines++;
    }
  }

  if (cur.length) blocks.push(cur);
  return blocks;
}

/* =========================================================================
   6. TABLE PARSER & INTERMEDIATE RECORD BUILDER
   ========================================================================= */

function parseTableSection(
  rows: SectionRow[],
  kind: 'experiences' | 'education',
  lang: 'fr' | 'en',
  medianGap = 14
): IntermediateCvRecord[] {
  const records: IntermediateCvRecord[] = [];
  if (!rows.length) return records;

  // Check if first row is a column header row
  type ColRole =
    | 'role'
    | 'org'
    | 'degree'
    | 'institution'
    | 'dates'
    | 'location'
    | 'mention'
    | 'description'
    | 'unknown';
  let colMap: ColRole[] | null = null;
  let startIdx = 0;

  const firstCells = rows[0].cells.map((c) => c.text.trim());
  if (firstCells.length >= 2) {
    const mapped: ColRole[] = firstCells.map((h) => {
      const n = normPdfHeading(h);
      if (/^(poste|role|position|title|fonction|intitule)/.test(n)) return 'role';
      if (/^(entreprise|company|employeur|employer|organisation|organization|societe)/.test(n)) return 'org';
      if (/^(diplome|degree|formation|program)/.test(n)) return 'degree';
      if (/^(etablissement|institution|ecole|universite|school|university)/.test(n)) return 'institution';
      if (/^(dates?|periode|period|annee|year|duration)/.test(n)) return 'dates';
      if (/^(ville|lieu|location|city|pays|country)/.test(n)) return 'location';
      if (/^(mention|honors|honours|grade|distinction)/.test(n)) return 'mention';
      if (/^(missions?|description|details?|taches|tasks|responsibilities)/.test(n)) return 'description';
      return 'unknown';
    });
    const knownCount = mapped.filter((m) => m !== 'unknown').length;
    if (knownCount >= 2 && firstCells.every((c) => !extractDateInfo(c))) {
      colMap = mapped;
      startIdx = 1;
    }
  }

  // Merge wrapped multi-line continuation rows inside table cells by x-column alignment
  const logicalRows: SectionRow[] = [];
  for (let i = startIdx; i < rows.length; i++) {
    const row = rows[i];
    const clonedCells = row.cells.map((c) => ({ ...c }));
    const clonedRow: SectionRow = { ...row, cells: clonedCells };

    if (logicalRows.length > 0 && clonedCells.length >= 1) {
      const prev = logicalRows[logicalRows.length - 1];
      const tightGap = row.gapAbove > 0 && row.gapAbove <= Math.max(14, medianGap * 1.15);
      const hasFullDateRange = clonedCells.some((c) => {
        const di = extractDateInfo(c.text, { allowLooseSingleDate: false });
        return di !== null && !di.isSingleDate;
      });
      const prevHasPendingRange = prev.cells.some((c) => /[-–—]\s*$/.test(c.text.trim()));
      const prevAlreadyHasCompleteDate =
        !prevHasPendingRange &&
        prev.cells.some((c) => extractDateInfo(c.text, { allowLooseSingleDate: true }) !== null);
      const curHasAnyDate = clonedCells.some(
        (c) => extractDateInfo(c.text, { allowLooseSingleDate: true }) !== null
      );

      if (
        prev.cells.length >= 3 &&
        clonedCells.length < prev.cells.length &&
        (tightGap || prevHasPendingRange) &&
        !hasFullDateRange &&
        !(prevAlreadyHasCompleteDate && curHasAnyDate)
      ) {
        const matchedTargets: number[] = [];
        let allAligned = true;
        for (const c of clonedCells) {
          let bestIdx = -1;
          let bestDist = Infinity;
          for (let pIdx = 0; pIdx < prev.cells.length; pIdx++) {
            const dist = Math.abs(prev.cells[pIdx].x - c.x);
            if (dist < bestDist) {
              bestDist = dist;
              bestIdx = pIdx;
            }
          }
          if (bestIdx >= 0 && bestDist <= 16) {
            matchedTargets.push(bestIdx);
          } else {
            allAligned = false;
            break;
          }
        }
        if (allAligned && matchedTargets.length === clonedCells.length) {
          for (let ci = 0; ci < clonedCells.length; ci++) {
            const tIdx = matchedTargets[ci];
            prev.cells[tIdx].text = (prev.cells[tIdx].text + ' ' + clonedCells[ci].text)
              .replace(/\s+/g, ' ')
              .trim();
          }
          prev.rawText = prev.cells.map((c) => c.text).join(' | ');
          continue;
        }
      }
    }

    logicalRows.push(clonedRow);
  }

  for (let i = 0; i < logicalRows.length; i++) {
    const row = logicalRows[i];
    if (row.cells.length < 2) continue;

    let poste = '';
    let entreprise = '';
    let diplome = '';
    let etablissement = '';
    let ville = '';
    let dateDebut = '';
    let dateFin = '';
    let current = false;
    let rawDateText = '';
    let mention = '';
    const descParts: string[] = [];

    if (colMap) {
      row.cells.forEach((cell, cIdx) => {
        const val = cell.text.trim();
        if (!val) return;
        const colType = colMap![cIdx] || 'unknown';
        if (colType === 'dates') {
          const di = extractDateInfo(val, {
            allowLooseSingleDate: true,
            defaultSingleAsEnd: kind === 'education',
          });
          if (di) {
            dateDebut = di.dateDebut;
            dateFin = di.dateFin;
            current = di.current;
            rawDateText = di.rawDateText;
          } else {
            rawDateText = val;
            dateDebut = val;
          }
        } else if (colType === 'role') poste = val;
        else if (colType === 'org') {
          const oc = splitOrgAndCitySmart(val);
          entreprise = oc.org;
          if (oc.ville && !ville) ville = oc.ville;
        } else if (colType === 'degree') diplome = val;
        else if (colType === 'institution') {
          const oc = splitOrgAndCitySmart(val);
          etablissement = oc.org;
          if (oc.ville && !ville) ville = oc.ville;
        } else if (colType === 'location') ville = val;
        else if (colType === 'mention') mention = val;
        else if (colType === 'description') descParts.push(val);
        else {
          // Unknown trailing column
          if (kind === 'experiences') descParts.push(val);
          else if (!mention && val.length <= 45) mention = val;
          else descParts.push(val);
        }
      });
    } else {
      // Semantically classify cells when there is no header row
      const nonDateCells: string[] = [];
      for (const cell of row.cells) {
        const val = cell.text.trim();
        if (!val) continue;
        const di = extractDateInfo(val, {
          allowLooseSingleDate: true,
          defaultSingleAsEnd: kind === 'education',
        });
        if (di && !dateDebut && !dateFin) {
          dateDebut = di.dateDebut;
          dateFin = di.dateFin;
          current = di.current;
          rawDateText = di.rawDateText;
          if (di.rest) nonDateCells.push(di.rest);
        } else {
          nonDateCells.push(val);
        }
      }

      if (kind === 'experiences') {
        const roleCands: Array<{ text: string; score: number }> = [];
        for (const c of nonDateCells) {
          const sc = scoreLineSemantics(c);
          if (sc.description >= 6 && sc.role === 0 && sc.organization === 0) {
            descParts.push(c);
          } else if (sc.location >= 5 && sc.role === 0 && sc.organization === 0 && !ville) {
            ville = c;
          } else {
            roleCands.push({ text: c, score: sc.role - sc.organization });
          }
        }
        if (roleCands.length >= 2) {
          // Pick highest role candidate for poste, highest org candidate for entreprise
          const bestRoleIdx = roleCands.reduce(
            (bi, cur, idx, arr) => (cur.score > arr[bi].score ? idx : bi),
            0
          );
          poste = roleCands[bestRoleIdx].text;
          const remaining = nonDateCells.filter((x) => x !== poste && x !== ville && !descParts.includes(x));
          if (remaining.length) {
            const oc = splitOrgAndCitySmart(remaining[0]);
            entreprise = oc.org;
            if (oc.ville && !ville) ville = oc.ville;
            if (remaining.length > 1) descParts.push(...remaining.slice(1));
          }
        } else if (roleCands.length === 1) {
          poste = roleCands[0].text;
        }
      } else {
        const degCands: Array<{ text: string; score: number }> = [];
        for (const c of nonDateCells) {
          const sc = scoreLineSemantics(c);
          if (sc.location >= 5 && sc.degree === 0 && sc.institution === 0 && !ville) {
            ville = c;
          } else if (/\b(mention\s+\w+|honours|honors|merit|distinction|cum\s+laude|gpa|2:1|1st)\b/i.test(c) && !mention) {
            mention = c;
          } else {
            degCands.push({ text: c, score: sc.degree - sc.institution });
          }
        }
        if (degCands.length >= 2) {
          const bestDegIdx = degCands.reduce(
            (bi, cur, idx, arr) => (cur.score > arr[bi].score ? idx : bi),
            0
          );
          diplome = degCands[bestDegIdx].text;
          const remaining = nonDateCells.filter((x) => x !== diplome && x !== ville && x !== mention);
          if (remaining.length) {
            const oc = splitOrgAndCitySmart(remaining[0]);
            etablissement = oc.org;
            if (oc.ville && !ville) ville = oc.ville;
            if (remaining.length > 1) descParts.push(...remaining.slice(1));
          }
        } else if (nonDateCells.length === 1) {
          diplome = nonDateCells[0];
        }
      }
    }

    const rec = validateAndFinalizeRecord(
      {
        id: `${kind}_${records.length + 1}`,
        detectedSection: kind,
        fields:
          kind === 'experiences'
            ? {
                poste,
                entreprise,
                ville,
                dateDebut,
                dateFin,
                current,
                description: descParts.join('\n'),
                rawDateText,
              }
            : {
                diplome,
                etablissement,
                specialisation: '',
                mention,
                ville,
                dateDebut,
                dateFin,
                current: false,
                description: descParts.join('\n'),
                rawDateText,
              },
        sourceText: row.rawText,
        dateConfidence: rawDateText ? 'high' : 'low',
        ambiguousOrder: false,
      },
      lang
    );
    records.push(rec);
  }

  return records;
}

function validateAndFinalizeRecord(
  draft: {
    id: string;
    detectedSection: 'experiences' | 'education';
    fields: IntermediateCvRecord['fields'];
    sourceText: string;
    dateConfidence: ConfidenceLevel;
    ambiguousOrder: boolean;
  },
  lang: 'fr' | 'en'
): IntermediateCvRecord {
  const f = { ...draft.fields };
  const issues: RecordIssueCode[] = [];
  const issueMessages: string[] = [];
  const fieldConfidence: Record<string, ConfidenceLevel> = {};
  let suggestedSection: IntermediateCvRecord['suggestedSection'];

  const isEn = lang === 'en';
  const addIssue = (code: RecordIssueCode, frMsg: string, enMsg: string) => {
    if (!issues.includes(code)) {
      issues.push(code);
      issueMessages.push(isEn ? enMsg : frMsg);
    }
  };

  // Date checks
  if (!f.dateDebut && !f.dateFin && !f.current) {
    fieldConfidence.dates = 'low';
    addIssue('missing_dates', 'Dates manquantes', 'Missing dates');
  } else if (draft.dateConfidence === 'medium') {
    fieldConfidence.dates = 'medium';
    if (f.rawDateText && !/\d{4}/.test(f.dateDebut + f.dateFin)) {
      addIssue(
        'unnormalized_date',
        `Date conservée telle quelle : ${f.rawDateText}`,
        `Preserved raw date: ${f.rawDateText}`
      );
    } else if (!f.dateFin && !f.current) {
      addIssue(
        'single_date_only',
        'Une seule date détectée — vérifiez début/fin',
        'Single date detected — verify start/end'
      );
    }
  } else {
    fieldConfidence.dates = 'high';
  }

  if (draft.detectedSection === 'experiences') {
    let poste = (f.poste || '').trim();
    let entreprise = (f.entreprise || '').trim();
    let description = (f.description || '').trim();

    // Detect description accidentally leaked into entreprise
    if (entreprise) {
      const orgSc = scoreLineSemantics(entreprise);
      const looksLikeSentence =
        /\.$/.test(entreprise) &&
        entreprise.split(/\s+/).filter(Boolean).length >= 4 &&
        !STRICT_CORP_LEGAL_RE.test(entreprise);
      if (
        (orgSc.description >= 5 && orgSc.organization < 4 && orgSc.institution < 4) ||
        looksLikeSentence
      ) {
        description = description ? `${entreprise}\n${description}` : entreprise;
        entreprise = '';
        addIssue(
          'description_in_org',
          "Une description semblait placée dans Entreprise et a été déplacée",
          'A description-like line in Organization was moved to description'
        );
      }
    }

    // Check if this experience entry is actually an academic education entry (institution + degree, no clear work role)
    const pSc = scoreLineSemantics(poste);
    const eSc = scoreLineSemantics(entreprise);
    const combinedInstitution = pSc.institution + eSc.institution;
    const combinedDegree = pSc.degree + eSc.degree;
    const combinedRole = pSc.role + eSc.role;
    const hasAcademicRole =
      /\b(stagiaire|intern|enseignant|professeur|lecturer|chercheur|researcher|doctorant|assistant|charg[eé]\s+d['’]accueil|biblioth[eè]que|tutor|tuteur|moniteur)\b/i.test(
        `${poste} ${entreprise}`
      );

    if (
      combinedInstitution >= 6 &&
      combinedDegree >= 6 &&
      combinedRole === 0 &&
      !hasAcademicRole
    ) {
      suggestedSection = 'education';
      addIssue(
        'possible_institution_in_experience',
        'Semble être une formation placée dans Expériences — vérifiez ou déplacez vers Formation',
        'Looks like an education entry placed in Experiences — verify or move to Education'
      );
    } else if (
      combinedInstitution >= 6 &&
      !description &&
      !f.dateDebut &&
      !f.dateFin &&
      combinedRole === 0 &&
      !hasAcademicRole
    ) {
      suggestedSection = 'education';
      addIssue(
        'isolated_institution',
        'Établissement isolé sans poste, diplôme ni dates',
        'Isolated institution without role, degree, or dates'
      );
    }

    fieldConfidence.poste = !poste
      ? 'low'
      : draft.ambiguousOrder
      ? 'medium'
      : pSc.role >= 5
      ? 'high'
      : 'medium';
    fieldConfidence.entreprise = !entreprise
      ? 'low'
      : draft.ambiguousOrder
      ? 'medium'
      : eSc.organization >= 3 || eSc.institution >= 5
      ? 'high'
      : 'medium';

    if (!poste) {
      addIssue('missing_role', 'Intitulé du poste non détecté', 'Job position not detected');
    }
    if (!entreprise) {
      addIssue('missing_organization', 'Entreprise non détectée', 'Organization not detected');
    }
    if (draft.ambiguousOrder && poste && entreprise) {
      addIssue(
        'ambiguous_entity_order',
        'Ordre Poste / Entreprise incertain — inversez si besoin',
        'Uncertain Position / Organization order — swap if needed'
      );
    }

    f.poste = poste;
    f.entreprise = entreprise;
    f.description = description;
  } else {
    let diplome = (f.diplome || '').trim();
    let etablissement = (f.etablissement || '').trim();
    let description = (f.description || '').trim();

    if (etablissement) {
      const instSc = scoreLineSemantics(etablissement);
      if (
        instSc.description >= 6 &&
        instSc.institution < 4 &&
        instSc.organization < 4
      ) {
        description = description ? `${etablissement}\n${description}` : etablissement;
        etablissement = '';
        addIssue(
          'description_in_org',
          "Une description semblait placée dans Établissement et a été déplacée",
          'A description-like line in Institution was moved to description'
        );
      }
    }

    const dSc = scoreLineSemantics(diplome);
    const iSc = scoreLineSemantics(etablissement);

    if (
      dSc.role >= 6 &&
      iSc.organization >= 5 &&
      dSc.degree === 0 &&
      iSc.institution === 0
    ) {
      suggestedSection = 'experiences';
      addIssue(
        'possible_experience_in_education',
        'Semble être une expérience professionnelle placée dans Formation',
        'Looks like a work experience placed in Education'
      );
    }

    if (
      iSc.institution >= 6 &&
      !diplome &&
      !f.dateDebut &&
      !f.dateFin &&
      !description
    ) {
      addIssue(
        'isolated_institution',
        'Établissement isolé sans diplôme, dates ni description',
        'Isolated institution without degree, dates, or context'
      );
    }

    fieldConfidence.diplome = !diplome
      ? 'low'
      : draft.ambiguousOrder
      ? 'medium'
      : dSc.degree >= 5
      ? 'high'
      : 'medium';
    fieldConfidence.etablissement = !etablissement
      ? 'low'
      : draft.ambiguousOrder
      ? 'medium'
      : iSc.institution >= 5 || iSc.organization >= 3
      ? 'high'
      : 'medium';

    if (!diplome) {
      addIssue('missing_degree', 'Diplôme non détecté', 'Degree not detected');
    }
    if (!etablissement) {
      addIssue('missing_institution', 'Établissement non détecté', 'Institution not detected');
    }
    if (draft.ambiguousOrder && diplome && etablissement) {
      addIssue(
        'ambiguous_entity_order',
        'Ordre Diplôme / Établissement incertain — inversez si besoin',
        'Uncertain Degree / Institution order — swap if needed'
      );
    }

    f.diplome = diplome;
    f.etablissement = etablissement;
    f.description = description;
  }

  return {
    id: draft.id,
    detectedSection: draft.detectedSection,
    targetSection: draft.detectedSection,
    suggestedSection,
    fields: f,
    fieldConfidence,
    issues,
    issueMessages,
    canSwapPrimaryFields:
      draft.detectedSection === 'experiences'
        ? !!(f.poste || f.entreprise)
        : !!(f.diplome || f.etablissement),
    sourceText: draft.sourceText,
  };
}

function resolvePrimaryPair(
  candidates: AtomicCandidate[],
  mode: 'experiences' | 'education'
): {
  primary: string;
  secondary: string;
  ville: string;
  specialisation: string;
  mention: string;
  extraDescription: string[];
  ambiguousOrder: boolean;
} {
  let ville = '';
  let specialisation = '';
  let mention = '';
  const extraDescription: string[] = [];
  const remaining: AtomicCandidate[] = [];

  for (const c of candidates) {
    const txt = c.text.trim();
    if (!txt) continue;

    if (c.forcedType === 'location') {
      if (!ville) ville = txt;
      continue;
    }
    if (
      mode === 'education' &&
      !mention &&
      /\b(mention\s+\w+|honours|honors|merit|distinction|cum\s+laude|magna\s+cum\s+laude|summa\s+cum\s+laude|gpa\s*[:=]?\s*\d|2:1|1st|first\s+class)\b/i.test(
        txt
      ) &&
      txt.length <= 50
    ) {
      mention = txt;
      continue;
    }
    if (
      mode === 'education' &&
      !specialisation &&
      /^(sp[eé]cialisation|sp[eé]cialit[eé]|parcours|option|majeure|major(?:\s+in)?|fili[eè]re)\s*[:\-–]?\s*/i.test(
        txt
      ) &&
      txt.length <= 85
    ) {
      specialisation = txt.replace(
        /^(sp[eé]cialisation|sp[eé]cialit[eé]|parcours|option|majeure|major(?:\s+in)?|fili[eè]re)\s*[:\-–]?\s*/i,
        ''
      ).trim() || txt;
      continue;
    }

    const sc = scoreLineSemantics(txt, {
      isBold: c.isBold,
      isItalic: c.isItalic,
      hasTrailingCity: c.hasTrailingCity,
    });

    if (
      sc.location >= 6 &&
      sc.role === 0 &&
      sc.organization < 3 &&
      sc.degree === 0 &&
      sc.institution < 3 &&
      !ville
    ) {
      ville = txt;
      continue;
    }

    if (
      sc.description >= 6 &&
      sc.role === 0 &&
      sc.organization === 0 &&
      sc.degree === 0 &&
      sc.institution === 0
    ) {
      extraDescription.push(txt);
      continue;
    }

    remaining.push(c);
  }

  if (remaining.length === 0) {
    return {
      primary: '',
      secondary: '',
      ville,
      specialisation,
      mention,
      extraDescription,
      ambiguousOrder: false,
    };
  }

  if (remaining.length === 1) {
    const only = remaining[0];
    const sc = scoreLineSemantics(only.text, {
      isBold: only.isBold,
      isItalic: only.isItalic,
      hasTrailingCity: only.hasTrailingCity,
    });
    if (mode === 'experiences') {
      if (
        only.forcedType === 'organization' ||
        (sc.organization > sc.role + 2 && sc.role === 0)
      ) {
        return {
          primary: '',
          secondary: only.text,
          ville,
          specialisation,
          mention,
          extraDescription,
          ambiguousOrder: false,
        };
      }
      return {
        primary: only.text,
        secondary: '',
        ville,
        specialisation,
        mention,
        extraDescription,
        ambiguousOrder: false,
      };
    } else {
      if (
        only.forcedType === 'institution' ||
        (sc.institution > sc.degree + 2 && sc.degree === 0)
      ) {
        return {
          primary: '',
          secondary: only.text,
          ville,
          specialisation,
          mention,
          extraDescription,
          ambiguousOrder: false,
        };
      }
      return {
        primary: only.text,
        secondary: '',
        ville,
        specialisation,
        mention,
        extraDescription,
        ambiguousOrder: false,
      };
    }
  }

  const scoreForPrimary = (c: AtomicCandidate): number => {
    if (mode === 'experiences') {
      if (c.forcedType === 'role') return 50;
      if (c.forcedType === 'organization') return -50;
      const sc = scoreLineSemantics(c.text, {
        isBold: c.isBold,
        isItalic: c.isItalic,
        hasTrailingCity: c.hasTrailingCity,
      });
      return sc.role - sc.organization;
    } else {
      if (c.forcedType === 'degree') return 50;
      if (c.forcedType === 'institution') return -50;
      const sc = scoreLineSemantics(c.text, {
        isBold: c.isBold,
        isItalic: c.isItalic,
        hasTrailingCity: c.hasTrailingCity,
      });
      return sc.degree - sc.institution;
    }
  };

  const scoreForSecondary = (c: AtomicCandidate): number => {
    if (mode === 'experiences') {
      if (c.forcedType === 'organization') return 50;
      if (c.forcedType === 'role') return -50;
      const sc = scoreLineSemantics(c.text, {
        isBold: c.isBold,
        isItalic: c.isItalic,
        hasTrailingCity: c.hasTrailingCity,
      });
      return sc.organization - sc.role;
    } else {
      if (c.forcedType === 'institution') return 50;
      if (c.forcedType === 'degree') return -50;
      const sc = scoreLineSemantics(c.text, {
        isBold: c.isBold,
        isItalic: c.isItalic,
        hasTrailingCity: c.hasTrailingCity,
      });
      return sc.institution - sc.degree;
    }
  };

  // Find optimal (i = primary, j = secondary) pair across all remaining candidates
  let bestI = 0;
  let bestJ = 1;
  let bestPairScore = scoreForPrimary(remaining[0]) + scoreForSecondary(remaining[1]);
  let secondBestScore = -Infinity;

  for (let i = 0; i < remaining.length; i++) {
    for (let j = 0; j < remaining.length; j++) {
      if (i === j) continue;
      const sc = scoreForPrimary(remaining[i]) + scoreForSecondary(remaining[j]);
      if (sc > bestPairScore + 0.5) {
        secondBestScore = bestPairScore;
        bestPairScore = sc;
        bestI = i;
        bestJ = j;
      } else if (sc > secondBestScore) {
        secondBestScore = sc;
      }
    }
  }

  const primaryCand = remaining[bestI];
  const secondaryCand = remaining[bestJ];
  const restCands = remaining.filter((_, idx) => idx !== bestI && idx !== bestJ);

  for (const rc of restCands) {
    if (
      mode === 'education' &&
      !specialisation &&
      rc.text.length <= 75 &&
      scoreLineSemantics(rc.text).description < 5
    ) {
      specialisation = rc.text;
    } else if (!ville && scoreLineSemantics(rc.text).location >= 4) {
      ville = rc.text;
    } else {
      extraDescription.push(rc.text);
    }
  }

  const primary = primaryCand.text;
  const secondary = secondaryCand.text;
  let ambiguousOrder = false;

  const altSwapScore = scoreForPrimary(secondaryCand) + scoreForSecondary(primaryCand);
  if (Math.abs(bestPairScore - altSwapScore) <= 1.5) {
    const aSc = scoreLineSemantics(primary);
    const bSc = scoreLineSemantics(secondary);
    const hasClearWinner =
      mode === 'experiences'
        ? aSc.role >= 5 || bSc.role >= 5 || aSc.organization >= 5 || bSc.organization >= 5
        : aSc.degree >= 5 || bSc.degree >= 5 || aSc.institution >= 5 || bSc.institution >= 5;
    if (!hasClearWinner) {
      ambiguousOrder = true;
    }
  }

  return {
    primary,
    secondary,
    ville,
    specialisation,
    mention,
    extraDescription,
    ambiguousOrder,
  };
}

function parseExperiencesWithValidation(
  linesOrRows: Array<string | PdfVisualRow>,
  lang: 'fr' | 'en'
): IntermediateCvRecord[] {
  const { rows, medianGap, isTableSection } = buildSectionRows(linesOrRows, false);
  if (isTableSection) {
    return parseTableSection(rows, 'experiences', lang, medianGap);
  }

  const blocks = segmentRowsIntoBlocks(rows, medianGap);
  const records: IntermediateCvRecord[] = [];
  let sharedParentOrg: { entreprise: string; ville: string } | null = null;

  for (const block of blocks) {
    let dateDebut = '';
    let dateFin = '';
    let current = false;
    let rawDateText = '';
    let dateConfidence: ConfidenceLevel = 'low';

    const headerCandidates: AtomicCandidate[] = [];
    const descLines: string[] = [];
    let enteredBody = false;

    for (const r of block) {
      if (r.dateInfo && !enteredBody && !dateDebut && !dateFin) {
        dateDebut = r.dateInfo.dateDebut;
        dateFin = r.dateInfo.dateFin;
        current = r.dateInfo.current;
        rawDateText = r.dateInfo.rawDateText;
        dateConfidence = r.dateInfo.confidence;
      }

      const contentText = r.dateInfo ? r.textWithoutDate : r.rawText;
      if (!contentText) continue;

      const sentenceWithoutSep =
        /\.$/.test(contentText) &&
        contentText.split(/\s+/).filter(Boolean).length >= 5 &&
        !r.isBold &&
        !/\s+(?:\||—|chez|at|@)\s+/i.test(contentText);

      if (
        r.isBullet ||
        enteredBody ||
        (headerCandidates.length >= 1 && sentenceWithoutSep) ||
        (headerCandidates.length >= 2 && r.semantics.description >= 4) ||
        (headerCandidates.length >= 1 && r.semantics.description >= 5 && r.semantics.role === 0 && r.semantics.organization === 0)
      ) {
        enteredBody = true;
        descLines.push(contentText.replace(/^[•\*▪▸◦]\s*/, '').trim());
        continue;
      }

      const splitParts = splitCompositeHeaderLine(contentText, {
        isBold: r.isBold,
        isItalic: r.isItalic,
      });
      headerCandidates.push(...splitParts);
    }

    const resolved = resolvePrimaryPair(headerCandidates, 'experiences');
    const firstRowText = block[0]?.dateInfo ? block[0].textWithoutDate : (block[0]?.rawText || '');
    const firstRowSc = scoreLineSemantics(firstRowText);
    const blockHasOrgHeaderAboveDatedRole =
      block.length >= 2 &&
      !block[0].dateInfo &&
      firstRowSc.role === 0 &&
      firstRowSc.degree === 0 &&
      Boolean(resolved.secondary) &&
      Boolean(dateDebut || dateFin || current);

    let effectiveEntreprise = resolved.secondary;
    let effectiveVille = resolved.ville;
    if (!effectiveEntreprise && sharedParentOrg && resolved.primary && (dateDebut || dateFin || current)) {
      effectiveEntreprise = sharedParentOrg.entreprise;
      if (!effectiveVille && sharedParentOrg.ville) {
        effectiveVille = sharedParentOrg.ville;
      }
    }

    const allDesc = [...resolved.extraDescription, ...descLines]
      .filter(Boolean)
      .join('\n');

    const rec = validateAndFinalizeRecord(
      {
        id: `exp_${records.length + 1}`,
        detectedSection: 'experiences',
        fields: {
          poste: resolved.primary,
          entreprise: effectiveEntreprise,
          ville: effectiveVille,
          dateDebut,
          dateFin,
          current,
          description: allDesc,
          rawDateText,
        },
        sourceText: block.map((b) => b.rawText).join('\n'),
        dateConfidence,
        ambiguousOrder: resolved.ambiguousOrder,
      },
      lang
    );

    if (rec.suggestedSection) {
      sharedParentOrg = null;
    } else if (blockHasOrgHeaderAboveDatedRole && rec.fields.entreprise) {
      sharedParentOrg = {
        entreprise: rec.fields.entreprise,
        ville: rec.fields.ville || '',
      };
    } else if (resolved.secondary && rec.fields.entreprise) {
      sharedParentOrg = null;
    }

    records.push(rec);
  }

  return records;
}

function parseEducationWithValidation(
  linesOrRows: Array<string | PdfVisualRow>,
  lang: 'fr' | 'en'
): IntermediateCvRecord[] {
  const { rows, medianGap, isTableSection } = buildSectionRows(linesOrRows, true);
  if (isTableSection) {
    return parseTableSection(rows, 'education', lang, medianGap);
  }

  const blocks = segmentRowsIntoBlocks(rows, medianGap);
  const records: IntermediateCvRecord[] = [];

  for (const block of blocks) {
    let dateDebut = '';
    let dateFin = '';
    let current = false;
    let rawDateText = '';
    let dateConfidence: ConfidenceLevel = 'low';

    const headerCandidates: AtomicCandidate[] = [];
    const descLines: string[] = [];
    let enteredBody = false;

    for (const r of block) {
      if (r.dateInfo && !enteredBody && !dateDebut && !dateFin) {
        dateDebut = r.dateInfo.dateDebut;
        dateFin = r.dateInfo.dateFin;
        current = r.dateInfo.current;
        rawDateText = r.dateInfo.rawDateText;
        dateConfidence = r.dateInfo.confidence;
      }

      const contentText = r.dateInfo ? r.textWithoutDate : r.rawText;
      if (!contentText) continue;

      if (
        r.isBullet ||
        enteredBody ||
        (headerCandidates.length >= 2 &&
          r.semantics.description >= 4 &&
          r.semantics.degree === 0 &&
          r.semantics.institution === 0) ||
        (headerCandidates.length >= 1 &&
          r.semantics.description >= 6 &&
          r.semantics.degree === 0 &&
          r.semantics.institution === 0)
      ) {
        enteredBody = true;
        descLines.push(contentText.replace(/^[•\*▪▸◦]\s*/, '').trim());
        continue;
      }

      const splitParts = splitCompositeHeaderLine(contentText, {
        isBold: r.isBold,
        isItalic: r.isItalic,
      });
      headerCandidates.push(...splitParts);
    }

    const resolved = resolvePrimaryPair(headerCandidates, 'education');
    const allDesc = [...resolved.extraDescription, ...descLines]
      .filter(Boolean)
      .join('\n');

    const rec = validateAndFinalizeRecord(
      {
        id: `edu_${records.length + 1}`,
        detectedSection: 'education',
        fields: {
          diplome: resolved.primary,
          etablissement: resolved.secondary,
          specialisation: resolved.specialisation,
          mention: resolved.mention,
          ville: resolved.ville,
          dateDebut,
          dateFin,
          current,
          description: allDesc,
          rawDateText,
        },
        sourceText: block.map((b) => b.rawText).join('\n'),
        dateConfidence,
        ambiguousOrder: resolved.ambiguousOrder,
      },
      lang
    );

    records.push(rec);
  }

  return records;
}

/* =========================================================================
   7. SKILLS, LANGUAGES, CERTIFICATIONS, PROJECTS, ACTIVITIES
   ========================================================================= */

const KNOWN_TOOLS_LIST = [
  'Excel', 'Power BI', 'Tableau', 'Jira', 'Trello', 'Asana', 'Notion', 'Confluence',
  'Figma', 'Sketch', 'Adobe XD', 'Photoshop', 'Illustrator', 'InDesign', 'Canva',
  'Git', 'GitHub', 'GitLab', 'Docker', 'Kubernetes', 'AWS', 'Azure', 'GCP',
  'Python', 'JavaScript', 'TypeScript', 'React', 'Angular', 'Vue', 'Node.js',
  'Java', 'C#', 'C++', 'PHP', 'SQL', 'PostgreSQL', 'MySQL', 'MongoDB',
  'SAP', 'Salesforce', 'HubSpot', 'Google Analytics', 'Word', 'PowerPoint',
  'Outlook', 'Teams', 'Slack', 'Linux', 'AutoCAD', 'SolidWorks', 'MATLAB', 'SPSS', 'R',
];

const KNOWN_QUALITIES_LIST = [
  'rigueur', 'rigoureux', 'rigoureuse', 'autonomie', 'autonome',
  "esprit d'équipe", "travail d'équipe", 'travail en équipe', 'communication',
  'organisation', "sens de l'organisation", 'adaptabilité', 'curiosité',
  'créativité', 'leadership', 'proactivité', 'réactivité', 'écoute',
  'empathie', 'ponctualité', 'persévérance', 'esprit critique', "esprit d'analyse",
  'teamwork', 'team spirit', 'autonomy', 'attention to detail', 'adaptability',
  'problem solving', 'critical thinking', 'time management', 'analytical thinking',
  'creativity', 'proactivity', 'reliability',
];

function mapLanguageLevel(text: string): { niveau: string; extra: string } {
  const s = text.trim();
  const low = s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

  let niveau = 'B2';
  if (/\b(langue maternelle|maternelle|natif|native|mother tongue|bilingual native)\b/.test(low)) {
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
  } else if (/\bb1\b/.test(low) || /\b(intermediaire|intermediate|threshold|usuel)\b/.test(low)) {
    niveau = 'B1';
  } else if (/\ba2\b/.test(low) || /\b(elementaire|elementary|pre-intermediate|scolaire)\b/.test(low)) {
    niveau = 'A2';
  } else if (/\ba1\b/.test(low) || /\b(debutant|beginner|notions|basic)\b/.test(low)) {
    niveau = 'A1';
  }

  const extraParts: string[] = [];
  const examMatch = /\b(TOEIC|TOEFL|IELTS|Cambridge|CLES|DELE|Goethe)[^,;)]*/i.exec(s);
  if (examMatch) extraParts.push(examMatch[0].trim());

  const parenMatch = /\(([^)]+)\)/.exec(s);
  if (parenMatch) {
    const inside = parenMatch[1].trim();
    if (
      !/^(a1|a2|b1|b2|c1|c2|langue maternelle|native|fluent|courant|bilingue)$/i.test(inside) &&
      !extraParts.includes(inside)
    ) {
      extraParts.push(inside);
    }
  }

  return { niveau, extra: extraParts.join(' — ') };
}

function parseSkillsSection(
  lines: string[],
  defaultKind: 'skills' | 'tools' | 'qualities',
  target: CvData['skills']
): void {
  const addUnique = (arr: string[], item: string) => {
    const clean = item.replace(/^[•\-\*▪▸◦–—]\s*/, '').trim();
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
      const lbl = normPdfHeading(labelMatch[1]);
      content = labelMatch[2];
      if (/outil|logiciel|tool|software|technolog|stack/.test(lbl)) {
        bucket = 'tools';
      } else if (/qualit|savoir etre|soft skill|strength|personnalit/.test(lbl)) {
        bucket = 'technical';
      } else if (/competence|skill|metier|pro|savoir faire|expertise/.test(lbl)) {
        bucket = 'soft';
      }
    }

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
      const cleanTok = tok.replace(/^[•\-\*▪▸◦–—]\s*/, '').trim();
      if (!cleanTok) continue;
      if (bucket === 'tools') addUnique(target.tools, cleanTok);
      else if (bucket === 'technical') addUnique(target.technical, cleanTok);
      else if (bucket === 'soft') addUnique(target.soft, cleanTok);
      else {
        const lowTok = cleanTok.toLowerCase();
        const isKnownTool = KNOWN_TOOLS_LIST.some(
          (t) => lowTok === t.toLowerCase() || lowTok.startsWith(t.toLowerCase() + ' (')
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
      const parts = line.split(/\s*[|•·]\s*/).map((s) => s.trim()).filter(Boolean);
      if (parts.length >= 2 && parts.every((p) => /[:()—–-]/.test(p))) {
        expanded.push(...parts);
        continue;
      }
    }
    expanded.push(line);
  }

  for (const line of expanded) {
    const clean = line.replace(/^[•\-\*▪▸◦–—]\s*/, '').trim();
    if (!clean) continue;

    if (
      results.length > 0 &&
      /^(TOEIC|TOEFL|IELTS|Cambridge|Score)/i.test(clean) &&
      !clean.includes(':')
    ) {
      const prev = results[results.length - 1];
      prev.description = prev.description ? prev.description + ' — ' + clean : clean;
      continue;
    }

    const sepMatch = /^([A-Za-zÀ-ÖØ-öø-ÿ\s]{2,28}?)\s*(?::|—|–|-|\|)\s*(.+)$/.exec(clean);
    if (sepMatch) {
      const langue = sepMatch[1].trim();
      const rest = sepMatch[2].trim();
      const mapped = mapLanguageLevel(rest);
      results.push({ langue, niveau: mapped.niveau, description: mapped.extra });
    } else if (clean.length <= 45) {
      const paren = /^([A-Za-zÀ-ÖØ-öø-ÿ\s]{2,25})\s*\(([^)]+)\)/.exec(clean);
      if (paren) {
        const mapped = mapLanguageLevel(paren[2]);
        results.push({ langue: paren[1].trim(), niveau: mapped.niveau, description: mapped.extra });
      }
    }
  }

  return results;
}

function parseCertificationsSection(lines: string[]): CvData['certifications'] {
  const results: CvData['certifications'] = [];
  for (const line of lines) {
    const clean = line.replace(/^[•\-\*▪▸◦–—]\s*/, '').trim();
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
      const dm = DATE_FIND_RE.exec(meta);
      if (dm) {
        date = dm[1];
        organisme = meta
          .replace(dm[0], '')
          .replace(/^[,\s—-]+|[,\s—-]+$/g, '')
          .trim();
      } else {
        organisme = meta;
      }
    } else {
      const di = extractDateInfo(nom, { allowLooseSingleDate: true, defaultSingleAsEnd: true });
      if (di && di.rest) {
        nom = di.rest;
        date = di.dateFin || di.dateDebut;
      }
    }
    if (nom) results.push({ nom, organisme, date, idCert, lien: '' });
  }
  return results;
}

function parseProjectsSection(lines: string[]): CvData['projects'] {
  const results: CvData['projects'] = [];
  let current: CvData['projects'][0] | null = null;

  for (const line of lines) {
    const isBullet = /^[•\-\*▪▸◦–—]\s+/.test(line);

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
        nom: line.replace(/^[•\-\*▪▸◦–—]\s*/, ''),
        contexte: '',
        technologies: '',
        realisations: '',
        resultats: '',
        lien: '',
      };
      results.push(current);
      continue;
    }

    if (
      !isBullet &&
      !current.technologies &&
      (line.includes(',') || /figma|python|sql|react|excel|java|git|notion/i.test(line)) &&
      line.length <= 70
    ) {
      current.technologies = line;
      continue;
    }

    if (!isBullet && !current.contexte && !current.realisations) {
      current.contexte = line;
      continue;
    }

    const b = line.replace(/^[•\*▪▸◦]\s*/, '').trim();
    current.realisations = current.realisations ? current.realisations + '\n' + b : b;
  }

  return results;
}

function parseActivitiesSection(lines: string[]): CvData['activities'] {
  const results: CvData['activities'] = [];
  let current: CvData['activities'][0] | null = null;

  for (const line of lines) {
    const isBullet = /^[•\-\*▪▸◦–—]\s+/.test(line);
    const dr = !isBullet ? extractDateInfo(line, { allowLooseSingleDate: true }) : null;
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
        fonction: line.replace(/^[•\-\*▪▸◦–—]\s*/, ''),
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
      const oc = splitOrgAndCitySmart(line);
      current.organisation = oc.org;
      current.ville = oc.ville;
      continue;
    }

    const b = line.replace(/^[•\*▪▸◦]\s*/, '').trim();
    current.description = current.description ? current.description + '\n' + b : b;
  }

  return results;
}

/* =========================================================================
   8. TOP-LEVEL INTELLIGENT PARSER ORCHESTRATOR
   ========================================================================= */

export function parseExtractedCvTextWithDeps(
  rawText: string,
  deps: ParseTextDependencies,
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
  const pageCount = options.pageCount || 1;
  const theme = options.theme || 'dark';
  const uiLang = options.uiLang || 'fr';

  let visualRows = options.rows;
  let detectedLayout = options.detectedLayout;
  let effectiveRawText = rawText || '';

  if ((!visualRows || !visualRows.length) && options.items && options.items.length > 0) {
    const rec = reconstructReadingOrderFromItems(options.items, options.pageWidth || 595.28);
    visualRows = rec.rows;
    if (!detectedLayout) detectedLayout = rec.detectedLayout;
    if (!effectiveRawText.trim()) effectiveRawText = rec.text;
  }

  const normalizedText = effectiveRawText
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(/\u00A0/g, ' ');

  const nonSpaceChars = normalizedText.replace(/\s+/g, '').length;
  const cv = deps.createEmptyCv(theme, uiLang);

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
      records: [],
      experienceMeta: [],
      educationMeta: [],
    };
  }

  const lowerAll = normalizedText.toLowerCase();
  const enScore =
    (/\b(experience|education|skills|summary|projects|languages)\b/g.exec(lowerAll) ? 2 : 0) +
    (/\b(managed|developed|coordinated|designed|university|degree)\b/i.test(lowerAll) ? 2 : 0);
  const frScore =
    (/\b(exp[eé]riences?|formation|comp[eé]tences|profil|langues|projets)\b/i.test(lowerAll) ? 2 : 0) +
    (/\b(stage|alternance|universit[eé]|dipl[oô]me|responsable|gestion)\b/i.test(lowerAll) ? 2 : 0);
  cv.meta.cvLang = enScore > frScore ? 'en' : 'fr';

  // Build row stream preserving blank-line vertical spacing when plain text is provided
  let sourceRows: Array<string | PdfVisualRow>;
  if (visualRows && visualRows.length > 0) {
    sourceRows = visualRows;
  } else {
    const rawSplit = normalizedText.split('\n');
    const txtRows: PdfVisualRow[] = [];
    let pendingBlankGap = 0;
    for (const ln of rawSplit) {
      const cleaned = ln.replace(/\s+/g, ' ').trim();
      if (!cleaned) {
        pendingBlankGap += 12;
        continue;
      }
      const gapAbove = txtRows.length === 0 ? 0 : 12 + pendingBlankGap;
      pendingBlankGap = 0;
      const cells: PdfVisualCell[] = cleaned.includes('|')
        ? cleaned
            .split('|')
            .map((c) => c.trim())
            .filter(Boolean)
            .map((c, idx, arr) => ({
              text: c,
              x: idx * 120,
              w: c.length * 5,
              isBold: false,
              isItalic: false,
              fontSize: 10,
              isRightAligned: idx === arr.length - 1 && arr.length >= 2,
            }))
        : [
            {
              text: cleaned,
              x: 45,
              w: cleaned.length * 5,
              isBold: false,
              isItalic: false,
              fontSize: 10,
              isRightAligned: false,
            },
          ];
      txtRows.push({
        text: cleaned,
        page: 1,
        y: 0,
        xMin: 45,
        xMax: 45 + cleaned.length * 5,
        gapAbove,
        fontSize: 10,
        isBold: false,
        isItalic: false,
        cells,
      });
    }
    sourceRows = txtRows;
  }

  const fieldConfidences: Record<string, ConfidenceLevel> = {};
  const uncertainFields: ExtractionFieldConfidence[] = [];
  const warnings: string[] = [];

  // 1. Segment into Header + Sections (merging 'contact' headings into header lines)
  interface RawSectionBlock {
    type: Exclude<HeadingType, 'contact'> | 'header';
    title: string;
    rows: PdfVisualRow[];
  }

  const blocks: RawSectionBlock[] = [{ type: 'header', title: 'Header', rows: [] }];
  let seenFirstSection = false;
  let inContactSubsection = false;

  for (const row of sourceRows) {
    const line = typeof row === 'string' ? row : row.text;
    const h = classifyPdfHeading(line);

    if (h.type === 'contact') {
      inContactSubsection = true;
      continue;
    }

    if (h.type && (seenFirstSection || h.type !== 'custom')) {
      seenFirstSection = true;
      inContactSubsection = false;
      blocks.push({ type: h.type, title: h.rawTitle, rows: [] });
    } else if (inContactSubsection) {
      // Only keep lines under CONTACT inside header block (until another recognized heading appears)
      if (typeof row !== 'string') blocks[0].rows.push(row);
    } else {
      if (typeof row !== 'string') blocks[blocks.length - 1].rows.push(row);
    }
  }

  // 2. Extract Contact Info
  const headerLines = blocks[0].rows.map((r) => r.text);
  const headerJoined = headerLines.join('\n');
  const searchPool = headerJoined + '\n' + normalizedText;

  const emailMatch = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/.exec(searchPool);
  if (emailMatch) {
    cv.personal.email = emailMatch[0].toLowerCase();
    fieldConfidences['personal.email'] = 'high';
  } else {
    fieldConfidences['personal.email'] = 'low';
    uncertainFields.push({
      field: 'personal.email',
      label: 'Email',
      confidence: 'low',
      reason: uiLang === 'en' ? 'No email address detected' : 'Aucune adresse email détectée',
    });
  }

  const phoneRegex =
    /(?:(?:\+|00)\d{1,3}[\s.-]?)?(?:\(0\)|0)?[1-9](?:[\s.-]?\d{2}){4}|\+\d{1,3}[\s.-]?\d{2,4}[\s.-]?\d{3,4}[\s.-]?\d{3,4}|\(\d{3}\)\s*\d{3}[-\s]\d{4}/g;
  let phoneFound = '';
  let pm: RegExpExecArray | null;
  while ((pm = phoneRegex.exec(searchPool)) !== null) {
    const candidate = pm[0].trim();
    if (
      !/^(19|20)\d{2}\s*[-–]\s*(19|20)\d{2}$/.test(candidate) &&
      candidate.replace(/\D/g, '').length >= 9
    ) {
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

  const linkedinMatch =
    /(?:https?:\/\/)?(?:www\.)?linkedin\.com\/(?:in|pub)\/[A-Za-z0-9_.-]+\/?/i.exec(searchPool);
  if (linkedinMatch) {
    cv.personal.linkedin = linkedinMatch[0].replace(/^https?:\/\/(www\.)?/i, '');
    cv.optionalEnabled.linkedin = true;
    fieldConfidences['personal.linkedin'] = 'high';
  }
  const githubMatch =
    /(?:https?:\/\/)?(?:www\.)?github\.com\/[A-Za-z0-9_.-]+\/?/i.exec(searchPool);
  if (githubMatch) {
    cv.personal.github = githubMatch[0].replace(/^https?:\/\/(www\.)?/i, '');
    cv.optionalEnabled.github = true;
    fieldConfidences['personal.github'] = 'high';
  }
  const urlRegex =
    /(?:https?:\/\/)?(?:www\.)?([a-zA-Z0-9-]+\.(?:com|fr|io|dev|net|org|me|co\.uk))(?:\/[^\s,;|)]*)?/gi;
  let um: RegExpExecArray | null;
  while ((um = urlRegex.exec(headerJoined)) !== null) {
    const rawUrl = um[0];
    const startIdx = um.index;
    if (startIdx > 0 && headerJoined[startIdx - 1] === '@') continue;
    if (/linkedin\.com|github\.com|gmail\.com|outlook\.|yahoo\.|hotmail\.|email\./i.test(rawUrl))
      continue;
    cv.personal.portfolio = rawUrl.replace(/^https?:\/\/(www\.)?/i, '');
    cv.optionalEnabled.portfolio = true;
    fieldConfidences['personal.portfolio'] = 'medium';
    break;
  }

  const permisMatch =
    /\b(Permis\s+[A-Z0-9]+(?:\s*\+\s*véhicule)?|Driving\s+licen[cs]e|Driver's\s+licen[cs]e)\b/i.exec(
      headerJoined
    );
  if (permisMatch) {
    cv.personal.permis = permisMatch[1].trim();
    cv.optionalEnabled.permis = true;
  }
  const mobMatch = /\b(Mobilit[eé]\s+[^•|,\n]+|Willing to relocate[^•|,\n]*)\b/i.exec(
    headerJoined
  );
  if (mobMatch) {
    cv.personal.mobilite = mobMatch[1].trim();
    cv.optionalEnabled.mobilite = true;
  }

  const stripContactLabel = (s: string) =>
    s
      .replace(/^(?:email|e-mail|mail|t[eé]l[eé]phone|t[eé]l|phone|mobile|adresse|address|ville|location|localisation|linkedin|github|portfolio)\s*[:]\s*/i, '')
      .trim();

  const remainingHeaderLines: string[] = [];
  const pushCleanHeaderLine = (rawSeg: string) => {
    const cleaned = stripContactLabel(
      rawSeg.replace(/^(curriculum\s+vitae|cv)\s*[:\-–—]?\s*/i, '').trim()
    );
    if (cleaned) remainingHeaderLines.push(cleaned);
  };

  for (const hLine of headerLines) {
    const segments = hLine
      .split(/\s*[•·|]\s*|\s+—\s+/)
      .map((s) => s.trim())
      .filter(Boolean);
    const nonContactSegments: string[] = [];
    let hadContactToken = false;

    for (const seg of segments) {
      const s = stripContactLabel(seg);
      const isEmail =
        s.includes('@') || (cv.personal.email && s.toLowerCase().includes(cv.personal.email));
      const isPhone = !!(cv.personal.telephone && s.includes(cv.personal.telephone));
      const isLink =
        /linkedin\.com|github\.com/i.test(s) ||
        !!(cv.personal.portfolio && s.includes(cv.personal.portfolio));
      const isPermisOrMob = /permis|licen[cs]e|mobilit[eé]|relocate/i.test(s);

      if (isEmail || isPhone || isLink || isPermisOrMob) {
        hadContactToken = true;
        continue;
      }
      if (s) nonContactSegments.push(s);
    }

    if (hadContactToken) {
      for (const s of nonContactSegments) {
        if (
          !cv.personal.ville &&
          s.length >= 2 &&
          s.length <= 48 &&
          /[A-Za-zÀ-ÖØ-öø-ÿ]/.test(s)
        ) {
          cv.personal.ville = s;
          fieldConfidences['personal.ville'] = 'high';
        } else {
          pushCleanHeaderLine(s);
        }
      }
    } else if (segments.length >= 2 && hLine.includes(' | ')) {
      for (const s of segments) pushCleanHeaderLine(s);
    } else {
      pushCleanHeaderLine(hLine);
    }
  }

  if (remainingHeaderLines.length > 0) {
    const firstLine = remainingHeaderLines[0];
    const nameTokens = firstLine.split(/\s+/).filter(Boolean);
    let headerStartIdx = 1;

    if (
      nameTokens.length >= 2 &&
      nameTokens.length <= 5 &&
      !/\d/.test(firstLine) &&
      firstLine.length <= 55
    ) {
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
      fieldConfidences['personal.nom'] = 'high';
      fieldConfidences['personal.prenom'] = 'high';
    } else if (nameTokens.length === 1 && !/\d/.test(firstLine)) {
      const secondLine = remainingHeaderLines.length > 1 ? remainingHeaderLines[1].trim() : '';
      const secondTokens = secondLine.split(/\s+/).filter(Boolean);
      const secondScore = scoreLineSemantics(secondLine);
      if (
        secondLine &&
        secondTokens.length >= 1 &&
        secondTokens.length <= 2 &&
        !/\d|,/.test(secondLine) &&
        secondLine.length <= 35 &&
        secondScore.role === 0 &&
        secondScore.degree === 0
      ) {
        cv.personal.prenom = nameTokens[0];
        cv.personal.nom = secondLine;
        fieldConfidences['personal.name'] = 'high';
        fieldConfidences['personal.nom'] = 'high';
        fieldConfidences['personal.prenom'] = 'high';
        headerStartIdx = 2;
      } else {
        cv.personal.prenom = nameTokens[0];
        fieldConfidences['personal.name'] = 'medium';
        fieldConfidences['personal.prenom'] = 'medium';
        fieldConfidences['personal.nom'] = 'low';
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
    }

    for (let idx = headerStartIdx; idx < remainingHeaderLines.length; idx++) {
      const cand = remainingHeaderLines[idx].trim();
      if (!cand) continue;
      const candSc = scoreLineSemantics(cand);
      if (!cv.personal.ville && candSc.location >= 5) {
        cv.personal.ville = cand;
        fieldConfidences['personal.ville'] = 'high';
        continue;
      }
      if (!cv.personal.jobTitle && cand.length <= 95 && candSc.description < 5) {
        cv.personal.jobTitle = cand;
        fieldConfidences['personal.jobTitle'] = 'high';
      } else if (
        !cv.personal.ville &&
        cand.length <= 45 &&
        !/\d{2,}/.test(cand) &&
        (/,/.test(cand) || KNOWN_COUNTRIES_AND_CITIES_RE.test(cand))
      ) {
        cv.personal.ville = cand;
        fieldConfidences['personal.ville'] = 'medium';
      } else if (cand.length > 95 && !cv.summary) {
        cv.summary = cand;
      }
    }
  }

  if (!cv.personal.prenom && !cv.personal.nom) {
    fieldConfidences['personal.name'] = 'low';
    fieldConfidences['personal.nom'] = 'low';
    fieldConfidences['personal.prenom'] = 'low';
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

  // 3. Process Sections + Intermediate Records
  const detectedSectionOrder: string[] = [];
  const pushOrder = (k: string) => {
    if (!detectedSectionOrder.includes(k)) detectedSectionOrder.push(k);
  };

  const allRecords: IntermediateCvRecord[] = [];
  const experienceMeta: EntryExtractionMeta[] = [];
  const educationMeta: EntryExtractionMeta[] = [];

  for (let bIdx = 1; bIdx < blocks.length; bIdx++) {
    const blk = blocks[bIdx];
    const rows = blk.rows;
    const lines = rows.map((r) => r.text);
    if (!lines.length) continue;

    if (blk.type === 'summary') {
      cv.summary = (cv.summary ? cv.summary + '\n' : '') + lines.join(' ');
      fieldConfidences['summary'] = 'high';
    } else if (blk.type === 'experiences') {
      pushOrder('experiences');
      const expRecords = parseExperiencesWithValidation(rows, uiLang);
      for (const rec of expRecords) {
        allRecords.push(rec);
        const idx = cv.experiences.length;
        cv.experiences.push({
          poste: rec.fields.poste || '',
          entreprise: rec.fields.entreprise || '',
          ville: rec.fields.ville || '',
          dateDebut: rec.fields.dateDebut || '',
          dateFin: rec.fields.dateFin || '',
          current: !!rec.fields.current,
          description: rec.fields.description || '',
        });
        experienceMeta.push({
          id: rec.id,
          confidence: rec.fieldConfidence,
          issues: rec.issues,
          issueMessages: rec.issueMessages,
          rawDateText: rec.fields.rawDateText,
          sourceText: rec.sourceText,
          suggestedSection: rec.suggestedSection,
          canSwapPrimaryFields: rec.canSwapPrimaryFields,
        });
        if (rec.issues.length > 0) {
          const worst: ConfidenceLevel = rec.issues.some((iss) =>
            ['missing_dates', 'isolated_institution', 'missing_role'].includes(iss)
          )
            ? 'low'
            : 'medium';
          uncertainFields.push({
            field: `experiences.${idx}`,
            label:
              (uiLang === 'en' ? 'Experience' : 'Expérience') +
              ` ${idx + 1}` +
              (rec.fields.poste || rec.fields.entreprise
                ? ` (${rec.fields.poste || rec.fields.entreprise})`
                : ''),
            confidence: worst,
            reason: rec.issueMessages.join(' · '),
          });
        }
      }
      fieldConfidences['experiences'] =
        experienceMeta.length > 0 &&
        experienceMeta.every((m) => m.issues.length === 0)
          ? 'high'
          : 'medium';
    } else if (blk.type === 'education') {
      pushOrder('education');
      const eduRecords = parseEducationWithValidation(rows, uiLang);
      for (const rec of eduRecords) {
        allRecords.push(rec);
        const idx = cv.education.length;
        cv.education.push({
          diplome: rec.fields.diplome || '',
          etablissement: rec.fields.etablissement || '',
          ville: rec.fields.ville || '',
          dateDebut: rec.fields.dateDebut || '',
          dateFin: rec.fields.dateFin || '',
          specialisation: rec.fields.specialisation || '',
          mention: rec.fields.mention || '',
          description: rec.fields.description || '',
        });
        educationMeta.push({
          id: rec.id,
          confidence: rec.fieldConfidence,
          issues: rec.issues,
          issueMessages: rec.issueMessages,
          rawDateText: rec.fields.rawDateText,
          sourceText: rec.sourceText,
          suggestedSection: rec.suggestedSection,
          canSwapPrimaryFields: rec.canSwapPrimaryFields,
        });
        if (rec.issues.length > 0) {
          const worst: ConfidenceLevel = rec.issues.some((iss) =>
            ['isolated_institution', 'missing_degree'].includes(iss)
          )
            ? 'low'
            : 'medium';
          uncertainFields.push({
            field: `education.${idx}`,
            label:
              (uiLang === 'en' ? 'Education' : 'Formation') +
              ` ${idx + 1}` +
              (rec.fields.diplome || rec.fields.etablissement
                ? ` (${rec.fields.diplome || rec.fields.etablissement})`
                : ''),
            confidence: worst,
            reason: rec.issueMessages.join(' · '),
          });
        }
      }
      fieldConfidences['education'] =
        educationMeta.length > 0 &&
        educationMeta.every((m) => m.issues.length === 0)
          ? 'high'
          : 'medium';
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
      cv.certifications.push(...parseCertificationsSection(lines));
      fieldConfidences['certifications'] = 'high';
    } else if (blk.type === 'projects') {
      pushOrder('projects');
      cv.projects.push(...parseProjectsSection(lines));
      fieldConfidences['projects'] = 'high';
    } else if (blk.type === 'activities') {
      pushOrder('activities');
      cv.activities.push(...parseActivitiesSection(lines));
      fieldConfidences['activities'] = 'high';
    } else if (blk.type === 'interests') {
      pushOrder('interests');
      for (const ln of lines) {
        const cleaned = ln.replace(/^[•\-\*▪▸◦–—]\s*/, '');
        const parts = cleaned.split(/\s*[•·,|;]\s*/).map((s) => s.trim()).filter(Boolean);
        for (const p of parts) {
          if (!cv.interests.includes(p)) cv.interests.push(p);
        }
      }
      fieldConfidences['interests'] = 'high';
    } else if (blk.type === 'custom') {
      const csId = 'cs_imp_' + (cv.customSections.length + 1);
      const isBulletList =
        lines.filter((l) => /^[•\-\*▪▸◦–—]/.test(l)).length >= Math.ceil(lines.length * 0.5);
      const content = lines
        .map((l) => l.replace(/^[•\*▪▸◦]\s*/, '').trim())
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

  cv.sectionOrder = deps.resolveSectionOrder(
    cv.meta.mode,
    detectedSectionOrder.length ? detectedSectionOrder : cv.sectionOrder,
    cv.customSections
  );

  const lowCount = uncertainFields.filter((u) => u.confidence === 'low').length;
  const overallConfidence: ConfidenceLevel =
    lowCount === 0 && uncertainFields.length <= 1
      ? 'high'
      : lowCount <= 2
      ? 'medium'
      : 'low';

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
    detectedLayout: detectedLayout || 'single-column',
    overallConfidence,
    fieldConfidences,
    uncertainFields,
    warnings,
    rawText: normalizedText,
    records: allRecords,
    experienceMeta,
    educationMeta,
  };
}

export interface TesseractWordLike {
  text?: string;
  confidence?: number;
  bbox?: { x0?: number; y0?: number; x1?: number; y1?: number };
  is_bold?: boolean;
  is_italic?: boolean;
  font_attributes?: { bold?: boolean; italic?: boolean };
}

export interface TesseractDataLike {
  text?: string;
  words?: TesseractWordLike[];
  blocks?: Array<{
    paragraphs?: Array<{
      lines?: Array<{ words?: TesseractWordLike[] }>;
    }>;
  }>;
}

export function buildOcrPositionedItemsFromTesseract(
  data: TesseractDataLike | null | undefined,
  page = 1,
  scale = 2.0
): PdfPositionedTextItem[] {
  if (!data) return [];
  const safeScale = scale > 0 ? scale : 1;

  interface OcrWordBox extends PdfPositionedTextItem {
    yTop: number;
    yBot: number;
    yMid: number;
    lineGroupId?: number;
  }

  const normalized: OcrWordBox[] = [];
  let lineCounter = 0;
  const pushWord = (w: TesseractWordLike, lineGroupId?: number) => {
    const rawTxt = String(w?.text || '').replace(/\s+/g, ' ').trim();
    if (!rawTxt || /^[_─━═]{2,}$/.test(rawTxt)) return;
    const cleaned = rawTxt.replace(/[_]{2,}/g, ' ').replace(/\s+/g, ' ').trim();
    if (!cleaned) return;
    if (
      typeof w?.confidence === 'number' &&
      w.confidence < 25 &&
      cleaned.length <= 2 &&
      !/^[-–—•·|/,.:;]$/.test(cleaned)
    ) {
      return;
    }
    const bb = w?.bbox;
    if (!bb) return;
    const x0 = Number(bb.x0) || 0;
    const y0 = Number(bb.y0) || 0;
    const x1 = Number(bb.x1) || x0;
    const y1 = Number(bb.y1) || y0;
    const x = x0 / safeScale;
    const yTop = y0 / safeScale;
    const yBot = Math.max(yTop + 2, y1 / safeScale);
    const yMid = (yTop + yBot) / 2;
    const width = Math.max(2, (x1 - x0) / safeScale);
    const height = Math.max(6, yBot - yTop);
    normalized.push({
      str: cleaned,
      x,
      y: yMid,
      yTop,
      yBot,
      yMid,
      lineGroupId,
      w: width,
      h: height,
      fontSize: height,
      isBold: !!(w?.is_bold || w?.font_attributes?.bold),
      isItalic: !!(w?.is_italic || w?.font_attributes?.italic),
      page,
    });
  };

  if (Array.isArray(data.blocks) && data.blocks.length) {
    for (const b of data.blocks) {
      for (const par of b.paragraphs || []) {
        for (const ln of par.lines || []) {
          lineCounter++;
          for (const w of ln.words || []) {
            pushWord(w, lineCounter);
          }
        }
      }
    }
  }
  if (!normalized.length && Array.isArray(data.words) && data.words.length) {
    for (const w of data.words) {
      pushWord(w, undefined);
    }
  }

  if (!normalized.length) return [];

  normalized.sort((a, b) => (a.yMid !== b.yMid ? a.yMid - b.yMid : a.x - b.x));

  // Cluster words into visual lines using tight baseline midpoint distance (or Tesseract's line group when close vertically)
  const rowGroups: Array<{ items: OcrWordBox[]; avgMid: number; maxH: number; lineGroupId?: number }> = [];
  for (const it of normalized) {
    let targetGroup: (typeof rowGroups)[number] | null = null;
    let bestMidDist = Infinity;
    for (let gi = rowGroups.length - 1; gi >= 0; gi--) {
      const grp = rowGroups[gi];
      if (it.yMid - grp.avgMid > 12) break;
      const midDist = Math.abs(grp.avgMid - it.yMid);
      const minH = Math.min(grp.maxH, it.h || 10);
      const sameTesseractLine =
        it.lineGroupId !== undefined &&
        grp.lineGroupId === it.lineGroupId &&
        midDist <= Math.max(8, minH * 0.75);
      const tol = Math.max(3.5, minH * 0.42);
      if ((midDist <= tol || sameTesseractLine) && midDist < bestMidDist) {
        bestMidDist = midDist;
        targetGroup = grp;
      }
    }
    if (targetGroup) {
      targetGroup.items.push(it);
      targetGroup.avgMid =
        targetGroup.items.reduce((acc, r) => acc + r.yMid, 0) / targetGroup.items.length;
      targetGroup.maxH = Math.max(targetGroup.maxH, it.h || 10);
    } else {
      rowGroups.push({
        items: [it],
        avgMid: it.yMid,
        maxH: it.h || 10,
        lineGroupId: it.lineGroupId,
      });
    }
  }

  const spans: PdfPositionedTextItem[] = [];
  for (const groupObj of rowGroups) {
    const group = groupObj.items;
    group.sort((a, b) => a.x - b.x);
    let curRun: OcrWordBox[] = [group[0]];
    const flushRun = (run: OcrWordBox[]) => {
      const str = run.map((r) => r.str).join(' ').replace(/\s+/g, ' ').trim();
      if (!str) return;
      const startX = run[0].x;
      const last = run[run.length - 1];
      const endX = last.x + (last.w || 4);
      const maxH = Math.max(...run.map((r) => r.h || 10));
      spans.push({
        str,
        x: startX,
        y: groupObj.avgMid,
        w: Math.max(2, endX - startX),
        h: maxH,
        fontSize: maxH,
        isBold: run.some((r) => !!r.isBold),
        isItalic: run.every((r) => !!r.isItalic),
        page,
      });
    };

    for (let i = 1; i < group.length; i++) {
      const prev = group[i - 1];
      const cur = group[i];
      const prevEnd = prev.x + (prev.w || 4);
      const gap = cur.x - prevEnd;
      const fontSz = Math.max(prev.h || 10, cur.h || 10);
      const isConnector =
        /^[-–—•·|/]$/.test(prev.str.trim()) || /^[-–—•·|/]$/.test(cur.str.trim());
      const maxWordGap = isConnector ? Math.max(16, fontSz * 1.8) : Math.max(9, fontSz * 1.15);
      if (gap > maxWordGap) {
        flushRun(curRun);
        curRun = [cur];
      } else {
        curRun.push(cur);
      }
    }
    flushRun(curRun);
  }

  return spans;
}

