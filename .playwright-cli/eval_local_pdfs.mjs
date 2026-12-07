import fs from 'node:fs';
import path from 'node:path';
import { aggregateBenchmark } from './benchmark_eval.mjs';

function usage() {
  console.log(`Usage:
  1) Build Playwright run-code payload from a folder of anonymized PDFs + .expected.json files:
     node .playwright-cli/eval_local_pdfs.mjs --build <folder> [--out .playwright-cli/payload_local.js]

  2) Score & summarize Playwright run-code output:
     node .playwright-cli/eval_local_pdfs.mjs --report <output_txt_or_json>
`);
}

function loadLocalCorpus(dirPath) {
  if (!fs.existsSync(dirPath)) {
    throw new Error(`Directory not found: ${dirPath}`);
  }
  const files = fs.readdirSync(dirPath).filter((f) => f.toLowerCase().endsWith('.pdf')).sort();
  const entries = [];
  for (const pdfFile of files) {
    const base = pdfFile.slice(0, -4);
    const goldPath = path.join(dirPath, `${base}.expected.json`);
    if (!fs.existsSync(goldPath)) {
      console.warn(`Skipping ${pdfFile}: missing companion ${base}.expected.json`);
      continue;
    }
    const gold = JSON.parse(fs.readFileSync(goldPath, 'utf8'));
    const bytes = fs.readFileSync(path.join(dirPath, pdfFile));
    entries.push({
      id: gold.id || base,
      label: gold.label || pdfFile,
      lang: gold.lang === 'en' ? 'en' : 'fr',
      isScanned: Boolean(gold.isScanned),
      forceOcrIfScanned: gold.forceOcrIfScanned !== false,
      expected: gold.expected || { experiences: [], education: [] },
      pdfBase64: bytes.toString('base64'),
    });
  }
  if (!entries.length) {
    throw new Error(`No paired <name>.pdf + <name>.expected.json fixtures found in ${dirPath}`);
  }
  return entries;
}

function buildLocalPlaywrightPayload(entries) {
  const evalCode = fs
    .readFileSync('.playwright-cli/benchmark_eval.mjs', 'utf8')
    .replace(/export (function|const) /g, '$1 ');

  const serializedEntries = JSON.stringify(entries);

  return `async (page) => {
${evalCode}
  const LOCAL_CVS = ${serializedEntries};

  await page.evaluate(async () => {
    await ensurePdfJsLoaded();
    await ensureTesseractLoaded();
  });

  const perCv = [];
  for (const cvDef of LOCAL_CVS) {
    const binStr = Buffer.from(cvDef.pdfBase64, 'base64');
    const bytesArr = Array.from(binStr);

    const parsedOut = await page.evaluate(async ({ bytesArr, lang, allowOcr }) => {
      const bytes = new Uint8Array(bytesArr);
      const pdfEngine = window.__PDF_CV_ENGINE__;
      const nativeRes = await pdfEngine.extractPdfTextNativeFromBytes(bytes);
      const pdfJsRes = await extractWithPdfJs(bytes);
      const countReadableAlnum = (items) => (items || []).reduce((acc, it) => {
        const s = String((it && it.str) || '');
        if (/[\\u0000-\\u0008\\u000B\\u000C\\u000E-\\u001F]/.test(s)) return acc;
        const m = s.match(/[A-Za-zÀ-ÖØ-öø-ÿ0-9]/g);
        return acc + (m ? m.length : 0);
      }, 0);
      const pdfJsCount = (pdfJsRes && pdfJsRes.items) ? pdfJsRes.items.length : 0;
      const nativeCount = (nativeRes && nativeRes.items) ? nativeRes.items.length : 0;
      const pdfJsAlnum = countReadableAlnum(pdfJsRes && pdfJsRes.items);
      const nativeAlnum = countReadableAlnum(nativeRes && nativeRes.items);
      const useItems = (pdfJsCount > 0 && (pdfJsAlnum >= 15 || pdfJsAlnum >= nativeAlnum)) ? pdfJsRes.items : (nativeRes.items || []);
      const pageCount = (pdfJsRes && pdfJsRes.pageCount) ? pdfJsRes.pageCount : (nativeRes.pageCount || 1);
      const pageWidth = (pdfJsRes && pdfJsRes.pageWidth) ? pdfJsRes.pageWidth : 595.28;

      const ordered = pdfEngine.reconstructReadingOrderFromItems(useItems, pageWidth);
      let parsed = pdfEngine.parseExtractedCvText(ordered.text, {
        pageCount,
        detectedLayout: ordered.detectedLayout,
        rows: ordered.rows,
        items: useItems,
        pageWidth,
        uiLang: lang
      });

      let triggeredOcr = false;
      let usedText = ordered.text;
      if (parsed.isScanned && allowOcr && _pdfJsDoc) {
        triggeredOcr = true;
        const numPages = _pdfJsDoc.numPages || 1;
        const ocrScale = 2.0;
        let ocrMaxW = 595.28;
        const ocrItems = [];
        const pageTexts = [];
        for (let p = 1; p <= numPages; p++) {
          const pObj = await _pdfJsDoc.getPage(p);
          const vp = pObj.getViewport({ scale: ocrScale });
          ocrMaxW = Math.max(ocrMaxW, vp.width / ocrScale);
          const canvas = document.createElement('canvas');
          canvas.width = vp.width; canvas.height = vp.height;
          const ctx = canvas.getContext('2d');
          await pObj.render({ canvasContext: ctx, viewport: vp }).promise;
          const res = await window.Tesseract.recognize(canvas, lang === 'en' ? 'eng' : 'fra+eng');
          if (res && res.data) {
            if (res.data.text) pageTexts.push(res.data.text);
            if (typeof pdfEngine.buildOcrPositionedItemsFromTesseract === 'function') {
              ocrItems.push(...pdfEngine.buildOcrPositionedItemsFromTesseract(res.data, p, ocrScale));
            }
          }
        }
        if (ocrItems.length >= 8) {
          const ocrOrdered = pdfEngine.reconstructReadingOrderFromItems(ocrItems, ocrMaxW);
          usedText = ocrOrdered.text;
          parsed = pdfEngine.parseExtractedCvText(ocrOrdered.text, {
            pageCount: numPages,
            detectedLayout: ocrOrdered.detectedLayout,
            rows: ocrOrdered.rows,
            items: ocrItems,
            pageWidth: ocrMaxW,
            uiLang: lang
          });
        } else {
          usedText = pageTexts.join('\\n\\n');
          parsed = pdfEngine.parseExtractedCvText(usedText, {
            pageCount: numPages,
            detectedLayout: 'single-column',
            uiLang: lang
          });
        }
      }

      return {
        detectedLayout: parsed.detectedLayout,
        triggeredOcr,
        pdfJsCount,
        nativeCount,
        orderedText: usedText,
        cv: parsed.cv
      };
    }, { bytesArr, lang: cvDef.lang, allowOcr: cvDef.forceOcrIfScanned });

    const evalRes = evaluateCv(cvDef, parsedOut.cv);
    perCv.push({
      id: cvDef.id,
      label: cvDef.label,
      detectedLayout: parsedOut.detectedLayout,
      triggeredOcr: parsedOut.triggeredOcr,
      pdfJsCount: parsedOut.pdfJsCount,
      nativeCount: parsedOut.nativeCount,
      expCount: parsedOut.cv.experiences.length + '/' + (cvDef.expected.experiences || []).length,
      eduCount: parsedOut.cv.education.length + '/' + (cvDef.expected.education || []).length,
      failures: evalRes.failures,
      counts: evalRes.counts,
      orderedText: parsedOut.orderedText,
      extractedExperiences: parsedOut.cv.experiences,
      extractedEducation: parsedOut.cv.education
    });
  }

  return perCv;
}`;
}

function parseReportFile(filePath) {
  const raw = fs.readFileSync(filePath, 'utf8');
  const m = raw.match(/### Result\s*([\s\S]*?)\s*### Ran Playwright code/);
  const jsonStr = m ? m[1] : raw;
  const results = JSON.parse(jsonStr);
  console.log(`Evaluated ${results.length} real CV(s):`);
  for (const r of results) {
    console.log(
      `  ${r.id} | ${r.label} | layout=${r.detectedLayout} | ocr=${r.triggeredOcr} | exp=${r.expCount} | edu=${r.eduCount} | failures=${r.failures.length}`
    );
    for (const f of r.failures) {
      console.log(
        `    - [${f.kind}] ${f.field} (${f.ctx}): expected=${JSON.stringify(f.expected)} actual=${JSON.stringify(f.actual)}`
      );
    }
  }
  const agg = aggregateBenchmark(results);
  console.log('\nAggregate Metrics (Precision / Recall / F1 %):');
  for (const [field, s] of Object.entries(agg)) {
    console.log(
      `  ${field.padEnd(12)} | TP=${String(s.tp).padStart(3)} FP=${String(s.fp).padStart(3)} FN=${String(s.fn).padStart(3)} TN=${String(s.tn).padStart(3)} Gold=${String(s.goldTotal).padStart(3)} | P=${s.precision ?? 'N/A'}% R=${s.recall ?? 'N/A'}% F1=${s.f1 ?? 'N/A'}%`
    );
  }
}

const args = process.argv.slice(2);
if (args[0] === '--build' && args[1]) {
  const outIdx = args.indexOf('--out');
  const outPath = outIdx !== -1 && args[outIdx + 1] ? args[outIdx + 1] : '.playwright-cli/payload_local.js';
  const entries = loadLocalCorpus(args[1]);
  fs.writeFileSync(outPath, buildLocalPlaywrightPayload(entries));
  console.log(`Generated ${outPath} for ${entries.length} anonymized PDF(s).`);
} else if (args[0] === '--report' && args[1]) {
  parseReportFile(args[1]);
} else {
  usage();
  process.exit(1);
}
