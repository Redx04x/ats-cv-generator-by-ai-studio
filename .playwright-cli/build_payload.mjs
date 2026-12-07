import fs from 'node:fs';
import { BENCHMARK_CVS } from './benchmark_data.mjs';

const evalCode = fs
  .readFileSync('.playwright-cli/benchmark_eval.mjs', 'utf8')
  .replace(/export (function|const) /g, '$1 ');

const nativeData = JSON.stringify(BENCHMARK_CVS.filter((c) => !c.isScanned));
const scannedData = JSON.stringify(BENCHMARK_CVS.filter((c) => c.isScanned));

const buildScript = (cvsJson) => `async (page) => {
${evalCode}
  const BENCHMARK_CVS = ${cvsJson};

  await page.evaluate(async () => {
    await ensurePdfJsLoaded();
    await ensureTesseractLoaded();
  });

  const perCv = [];
  for (const cvDef of BENCHMARK_CVS) {
    const gen = await page.context().newPage();
    let pdfBuf;
    if (cvDef.isScanned) {
      await gen.setViewportSize({ width: 794, height: 1123 });
      await gen.setContent(cvDef.html);
      const pngBuf = await gen.screenshot({ fullPage: true });
      await gen.setContent('<!DOCTYPE html><html><body style="margin:0;padding:0;"><img src="data:image/png;base64,' + pngBuf.toString('base64') + '" style="width:100%;display:block;"/></body></html>');
      pdfBuf = await gen.pdf({ format: 'A4', margin: { top: 0, right: 0, bottom: 0, left: 0 } });
    } else {
      await gen.setContent(cvDef.html);
      pdfBuf = await gen.pdf({ format: 'A4', printBackground: true });
    }
    await gen.close();

    const parsedOut = await page.evaluate(async ({ bytesArr, lang, isScannedTarget }) => {
      const bytes = new Uint8Array(bytesArr);
      const pdfEngine = window.__PDF_CV_ENGINE__;
      const nativeRes = await pdfEngine.extractPdfTextNativeFromBytes(bytes);
      const pdfJsRes = await extractWithPdfJs(bytes);
      const countReadableAlnum = (items) => (items || []).reduce((acc, it) => {
        const s = String((it && it.str) || '');
        if (/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/.test(s)) return acc;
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

      let ocrText = null;
      let triggeredOcr = false;
      if (parsed.isScanned && isScannedTarget && _pdfJsDoc) {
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
          ocrText = ocrOrdered.text;
          parsed = pdfEngine.parseExtractedCvText(ocrOrdered.text, {
            pageCount: numPages,
            detectedLayout: ocrOrdered.detectedLayout,
            rows: ocrOrdered.rows,
            items: ocrItems,
            pageWidth: ocrMaxW,
            uiLang: lang
          });
        } else {
          ocrText = pageTexts.join('\\n\\n');
          parsed = pdfEngine.parseExtractedCvText(ocrText, {
            pageCount: numPages,
            detectedLayout: 'single-column',
            uiLang: lang
          });
        }
      }

      return {
        detectedLayout: parsed.detectedLayout,
        isScannedInitial: triggeredOcr,
        pdfJsCount,
        nativeCount,
        orderedText: ocrText || ordered.text,
        cv: parsed.cv
      };
    }, { bytesArr: Array.from(pdfBuf), lang: cvDef.lang, isScannedTarget: !!cvDef.isScanned });

    const evalRes = evaluateCv(cvDef, parsedOut.cv);
    perCv.push({
      id: cvDef.id,
      label: cvDef.label,
      detectedLayout: parsedOut.detectedLayout,
      triggeredOcr: parsedOut.isScannedInitial,
      pdfJsCount: parsedOut.pdfJsCount,
      nativeCount: parsedOut.nativeCount,
      expCount: parsedOut.cv.experiences.length + '/' + cvDef.expected.experiences.length,
      eduCount: parsedOut.cv.education.length + '/' + cvDef.expected.education.length,
      failures: evalRes.failures,
      counts: evalRes.counts,
      orderedText: parsedOut.orderedText,
      extractedExperiences: parsedOut.cv.experiences,
      extractedEducation: parsedOut.cv.education
    });
  }

  return perCv;
}`;

fs.writeFileSync('.playwright-cli/payload_native.js', buildScript(nativeData));
fs.writeFileSync('.playwright-cli/payload_scanned.js', buildScript(scannedData));
console.log('Payloads generated.');
