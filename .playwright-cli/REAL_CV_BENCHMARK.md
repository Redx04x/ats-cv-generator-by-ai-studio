# Offline Evaluation Procedure for Anonymized Real-World CV PDFs

Synthetic HTML fixtures rendered by Chromium cannot capture every real-world PDF failure mode (Canva/Figma vector frames, InDesign custom font encodings without `/ToUnicode`, skewed/low-DPI mobile scans, arbitrary table borders, or mixed inline prose). Use this local-only workflow to measure true field accuracy on anonymized real CVs without uploading personal data externally.

## 1. Corpus Preparation & Anonymization
1. Create a local, gitignored folder such as `.playwright-cli/local_real_cvs/` (never commit personal CVs).
2. Collect **15–30 diverse PDFs** covering:
   - French and English CVs
   - Export sources: Word/Google Docs, Canva/Figma, InDesign/LaTeX, LinkedIn/Workday PDFs, smartphone/flatbed scans
   - Layouts: single-column, full-height sidebar 2-column, split top-header 2-column, table-heavy, multi-page
   - Entity orderings: company above/below role, same-line delimiters, right-aligned vs date-first blocks, promotions under one company, education before/after experience
   - Date styles: `MM/YYYY`, `DD/MM/YYYY`, `Month YYYY`, French `De ... à ...`, `YYYY`, ongoing (`Présent`, `En poste`, `Aujourd'hui`, `Present`), single graduation years
3. **Anonymize before pairing**: replace real candidate names, emails, phone numbers, street addresses, photos, and confidential client identifiers in PDFs (or work strictly offline on redaction copies).
4. For each `<name>.pdf`, create `<name>.expected.json` following `.playwright-cli/local_real_cv.expected.template.json`:
   - Leave fields as `""` only when genuinely absent from the PDF. The evaluator (`benchmark_eval.mjs`) records `("", "")` as True Negative and excludes it from TP, Precision, Recall, and F1.
   - Normalize current end dates to `"PRESENT"`.

## 2. Run Locally (100% Offline in Chromium)
Ensure the app dev server is running on port 3000 (`npm run dev`), then run:

```bash
node .playwright-cli/eval_local_pdfs.mjs --build .playwright-cli/local_real_cvs --out .playwright-cli/payload_local.js
playwright-cli open --browser=chromium http://localhost:3000
playwright-cli run-code "$(cat .playwright-cli/payload_local.js)" > .playwright-cli/local_eval_out.txt
playwright-cli close
node .playwright-cli/eval_local_pdfs.mjs --report .playwright-cli/local_eval_out.txt
```

## 3. Interpret Failure Reports
Each reported failure prints `(cvId, field, kind: MISSING | SPURIOUS | INCORRECT, expected, actual, ctx)` alongside the reconstructed `orderedText` in `local_eval_out.txt`:
- If `orderedText` interleaves columns or drops text -> bug is in PDF.js/OCR extraction or `reconstructReadingOrderFromItems()`.
- If `orderedText` is clean -> inspect `extractDateInfo()`, `segmentRowsIntoBlocks()`, `parseTableSection()`, or `resolvePrimaryPair()` in `src/utils/pdfCvParser.ts`.
