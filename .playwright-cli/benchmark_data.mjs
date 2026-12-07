// Benchmark corpus: 12 diverse real-world-style CV HTML templates + verified gold references
// Tested through real Chromium page.pdf() -> PDF.js / Tesseract.js OCR -> cvEngine.ts / pdfCvParser.ts

export const BENCHMARK_CVS = [
  {
    id: 'CV-01',
    label: 'FR | Single-Col | Company above Role | Right-aligned dates | Edu bottom (Inst > Degree)',
    lang: 'fr',
    isScanned: false,
    html: `<!DOCTYPE html><html><head><meta charset="utf-8"><style>
      @page { size: A4; margin: 16mm 18mm; }
      body { font-family: Arial, Helvetica, sans-serif; font-size: 10pt; color: #1e293b; line-height: 1.4; }
      h1 { font-size: 18pt; margin: 0 0 2px 0; }
      .sub { font-size: 11pt; color: #334155; margin-bottom: 4px; }
      .meta { font-size: 9pt; color: #475569; margin-bottom: 14px; border-bottom: 1.5px solid #2563eb; padding-bottom: 8px; }
      h2 { font-size: 10.5pt; text-transform: uppercase; color: #1d4ed8; border-bottom: 1px solid #cbd5e1; margin: 14px 0 8px 0; padding-bottom: 2px; }
      .entry { margin-bottom: 10px; }
      .row { display: flex; justify-content: space-between; align-items: baseline; }
      .bold { font-weight: 700; }
      .italic { font-style: italic; color: #334155; }
      .date { font-size: 9.5pt; color: #475569; white-space: nowrap; }
      ul { margin: 4px 0 0 16px; padding: 0; }
      li { margin-bottom: 2px; }
    </style></head><body>
      <h1>CAMILLE LAURENT</h1>
      <div class="sub">Ingénieure Systèmes Embarqués</div>
      <div class="meta">Lyon, France • 06 12 34 56 78 • camille.laurent@exemple.fr</div>

      <h2>EXPÉRIENCES PROFESSIONNELLES</h2>
      <div class="entry">
        <div class="row"><span class="bold">Capgemini Engineering, Lyon</span><span class="date">03/2022 - Présent</span></div>
        <div class="italic">Ingénieure Systèmes Embarqués</div>
        <ul>
          <li>Conception et validation de modules temps réel en C/C++ pour calculateurs automobiles critiques sous norme ISO 26262.</li>
          <li>Pilotage d'une équipe de 4 développeurs et automatisation des tests HIL.</li>
        </ul>
      </div>
      <div class="entry">
        <div class="row"><span class="bold">Atos, Grenoble</span><span class="date">09/2019 - 02/2022</span></div>
        <div class="italic">Développeuse C++ Junior</div>
        <ul>
          <li>Développement de drivers Linux embarqué et débogage matériel sur cible ARM.</li>
        </ul>
      </div>

      <h2>FORMATION</h2>
      <div class="entry">
        <div class="row"><span class="bold">Université Grenoble Alpes, Grenoble</span><span class="date">2017 - 2019</span></div>
        <div>Master 2 Génie des Systèmes Industriels — Mention Bien</div>
      </div>
      <div class="entry">
        <div class="row"><span class="bold">INSA Lyon, Lyon</span><span class="date">2015 - 2017</span></div>
        <div>DUT Mesures Physiques</div>
      </div>
    </body></html>`,
    expected: {
      experiences: [
        {
          jobTitle: 'Ingénieure Systèmes Embarqués',
          company: 'Capgemini Engineering',
          startDate: '03/2022',
          endDate: 'PRESENT',
          location: 'Lyon',
          description: 'Conception et validation de modules temps réel en C/C++ pour calculateurs automobiles critiques sous norme ISO 26262.\nPilotage d\'une équipe de 4 développeurs et automatisation des tests HIL.',
        },
        {
          jobTitle: 'Développeuse C++ Junior',
          company: 'Atos',
          startDate: '09/2019',
          endDate: '02/2022',
          location: 'Grenoble',
          description: 'Développement de drivers Linux embarqué et débogage matériel sur cible ARM.',
        },
      ],
      education: [
        {
          degree: 'Master 2 Génie des Systèmes Industriels',
          institution: 'Université Grenoble Alpes',
          startDate: '2017',
          endDate: '2019',
          location: 'Grenoble',
        },
        {
          degree: 'DUT Mesures Physiques',
          institution: 'INSA Lyon',
          startDate: '2015',
          endDate: '2017',
          location: 'Lyon',
        },
      ],
    },
  },

  {
    id: 'CV-02',
    label: 'EN | Single-Col | Role above Company | Edu BEFORE Exp | Month-Year EN dates',
    lang: 'en',
    isScanned: false,
    html: `<!DOCTYPE html><html><head><meta charset="utf-8"><style>
      @page { size: A4; margin: 16mm 18mm; }
      body { font-family: Georgia, serif; font-size: 10pt; color: #111827; line-height: 1.4; }
      h1 { font-size: 18pt; margin: 0; }
      .meta { font-size: 9pt; color: #4b5563; margin: 4px 0 12px 0; border-bottom: 1px solid #9ca3af; padding-bottom: 6px; }
      h2 { font-size: 10.5pt; text-transform: uppercase; letter-spacing: .5px; border-bottom: 1px solid #111827; margin: 14px 0 8px 0; }
      .entry { margin-bottom: 10px; }
      .row { display: flex; justify-content: space-between; }
      .bold { font-weight: 700; }
      .org { color: #374151; }
      ul { margin: 4px 0 0 16px; padding: 0; }
    </style></head><body>
      <h1>Daniel Thompson</h1>
      <div>Senior Backend Engineer</div>
      <div class="meta">London, UK | +44 7700 900123 | daniel.thompson@mail.org</div>

      <h2>EDUCATION</h2>
      <div class="entry">
        <div class="row"><span class="bold">MSc Computer Science</span><span>September 2018 - September 2019</span></div>
        <div class="org">University College London (UCL), London — Distinction</div>
      </div>
      <div class="entry">
        <div class="row"><span class="bold">BSc Software Engineering</span><span>2015 - 2018</span></div>
        <div class="org">University of Bristol, Bristol</div>
      </div>

      <h2>WORK EXPERIENCE</h2>
      <div class="entry">
        <div class="row"><span class="bold">Senior Backend Engineer</span><span>Jan 2022 - Present</span></div>
        <div class="org">Monzo Bank, London</div>
        <ul>
          <li>Architected high-throughput payment settlement microservices handling 4M daily transactions.</li>
          <li>Reduced p99 ledger latency by 38% across Go and Kafka clusters.</li>
        </ul>
      </div>
      <div class="entry">
        <div class="row"><span class="bold">Software Engineer</span><span>Oct 2019 - Dec 2021</span></div>
        <div class="org">Deliveroo, London</div>
        <ul>
          <li>Built real-time courier dispatch routing APIs in Python and PostgreSQL.</li>
        </ul>
      </div>
    </body></html>`,
    expected: {
      experiences: [
        {
          jobTitle: 'Senior Backend Engineer',
          company: 'Monzo Bank',
          startDate: 'Jan 2022',
          endDate: 'PRESENT',
          location: 'London',
          description: 'Architected high-throughput payment settlement microservices handling 4M daily transactions.\nReduced p99 ledger latency by 38% across Go and Kafka clusters.',
        },
        {
          jobTitle: 'Software Engineer',
          company: 'Deliveroo',
          startDate: 'Oct 2019',
          endDate: 'Dec 2021',
          location: 'London',
          description: 'Built real-time courier dispatch routing APIs in Python and PostgreSQL.',
        },
      ],
      education: [
        {
          degree: 'MSc Computer Science',
          institution: 'University College London (UCL)',
          startDate: 'September 2018',
          endDate: 'September 2019',
          location: 'London',
        },
        {
          degree: 'BSc Software Engineering',
          institution: 'University of Bristol',
          startDate: '2015',
          endDate: '2018',
          location: 'Bristol',
        },
      ],
    },
  },

  {
    id: 'CV-03',
    label: 'FR | Two-Col Full-Height Sidebar | Same-line chez/@ | Inst > Degree',
    lang: 'fr',
    isScanned: false,
    html: `<!DOCTYPE html><html><head><meta charset="utf-8"><style>
      @page { size: A4; margin: 0; }
      body { margin: 0; font-family: Arial, sans-serif; font-size: 9.5pt; color: #1e293b; display: flex; min-height: 297mm; }
      .sidebar { width: 34%; background: #0f172a; color: #f8fafc; padding: 18mm 12mm; box-sizing: border-box; }
      .main { width: 66%; padding: 18mm 14mm; box-sizing: border-box; }
      h1 { font-size: 17pt; margin: 0 0 4px 0; color: #0f172a; }
      .job { font-size: 11pt; color: #2563eb; font-weight: 700; margin-bottom: 14px; }
      .s-head { font-size: 9.5pt; text-transform: uppercase; letter-spacing: .6px; color: #93c5fd; margin: 16px 0 6px 0; border-bottom: 1px solid #334155; padding-bottom: 2px; }
      .m-head { font-size: 10.5pt; text-transform: uppercase; color: #0f172a; border-bottom: 1.5px solid #2563eb; margin: 16px 0 8px 0; padding-bottom: 2px; font-weight: 700; }
      .entry { margin-bottom: 11px; }
      .bold { font-weight: 700; }
      .date { font-size: 9pt; color: #64748b; }
      ul { margin: 4px 0 0 15px; padding: 0; }
    </style></head><body>
      <div class="sidebar">
        <div class="s-head" style="margin-top:0">CONTACT</div>
        <div>yasmine.benali@pro.fr</div>
        <div>06 45 78 90 12</div>
        <div>Paris, France</div>
        <div>linkedin.com/in/yasmine-benali</div>

        <div class="s-head">COMPÉTENCES</div>
        <div>Product Strategy, Discovery, SQL, Figma, Jira</div>

        <div class="s-head">LANGUES</div>
        <div>Français : Langue maternelle</div>
        <div>Anglais : C1 (TOEIC 945)</div>
      </div>
      <div class="main">
        <h1>Yasmine Benali</h1>
        <div class="job">Cheffe de Produit Digital</div>

        <div class="m-head">EXPÉRIENCES PROFESSIONNELLES</div>
        <div class="entry">
          <div class="bold">Product Manager chez BlaBlaCar — Paris</div>
          <div class="date">04/2021 - En cours</div>
          <ul>
            <li>Pilotage de la roadmap covoiturage quotidien sur 3 pays européens.</li>
            <li>Augmentation du taux de conversion mobile de 14 %.</li>
          </ul>
        </div>
        <div class="entry">
          <div class="bold">Product Owner @ Alan | Paris</div>
          <div class="date">09/2018 - 03/2021</div>
          <ul>
            <li>Déploiement de l'espace remboursement instantané pour 250 000 assurés.</li>
          </ul>
        </div>

        <div class="m-head">FORMATION</div>
        <div class="entry">
          <div class="bold">HEC Paris, Jouy-en-Josas</div>
          <div>Programme Grande École</div>
          <div class="date">2015 - 2018</div>
        </div>
      </div>
    </body></html>`,
    expected: {
      experiences: [
        {
          jobTitle: 'Product Manager',
          company: 'BlaBlaCar',
          startDate: '04/2021',
          endDate: 'PRESENT',
          location: 'Paris',
          description: 'Pilotage de la roadmap covoiturage quotidien sur 3 pays européens.\nAugmentation du taux de conversion mobile de 14 %.',
        },
        {
          jobTitle: 'Product Owner',
          company: 'Alan',
          startDate: '09/2018',
          endDate: '03/2021',
          location: 'Paris',
          description: 'Déploiement de l\'espace remboursement instantané pour 250 000 assurés.',
        },
      ],
      education: [
        {
          degree: 'Programme Grande École',
          institution: 'HEC Paris',
          startDate: '2015',
          endDate: '2018',
          location: 'Jouy-en-Josas',
        },
      ],
    },
  },

  {
    id: 'CV-04',
    label: 'EN | Two-Col Top Header + 35%/65% Split (Edu Left > Exp Right) | Since/at dates',
    lang: 'en',
    isScanned: false,
    html: `<!DOCTYPE html><html><head><meta charset="utf-8"><style>
      @page { size: A4; margin: 14mm; }
      body { font-family: Arial, sans-serif; font-size: 9.5pt; color: #111827; margin: 0; }
      .hdr { border-bottom: 2px solid #0284c7; padding-bottom: 8px; margin-bottom: 12px; }
      h1 { font-size: 18pt; margin: 0; }
      .cols { display: flex; gap: 18px; }
      .left { width: 34%; }
      .right { width: 66%; }
      h2 { font-size: 10pt; text-transform: uppercase; color: #0369a1; border-bottom: 1px solid #cbd5e1; margin: 10px 0 6px 0; padding-bottom: 2px; }
      .entry { margin-bottom: 10px; }
      .bold { font-weight: 700; }
      .date { font-size: 8.8pt; color: #475569; }
      ul { margin: 4px 0 0 14px; padding: 0; }
    </style></head><body>
      <div class="hdr">
        <h1>OLIVER GRANT</h1>
        <div>Cloud Infrastructure Architect</div>
        <div style="font-size:9pt;color:#475569;">oliver.grant@cloud.io | +44 7711 223344 | Manchester, UK</div>
      </div>
      <div class="cols">
        <div class="left">
          <h2>EDUCATION</h2>
          <div class="entry">
            <div class="bold">MEng Systems Engineering</div>
            <div>Imperial College London</div>
            <div class="date">2013 - 2017</div>
          </div>

          <h2>SKILLS</h2>
          <div>AWS, Terraform, Kubernetes, Go, Linux</div>

          <h2>CERTIFICATIONS</h2>
          <div>AWS Solutions Architect Professional — 2023</div>
        </div>
        <div class="right">
          <h2>WORK EXPERIENCE</h2>
          <div class="entry">
            <div class="bold">Principal Cloud Architect at CloudScale Ltd, Manchester</div>
            <div class="date">Since 06/2022</div>
            <ul>
              <li>Designed multi-region AWS landing zones with Terraform for 18 engineering squads.</li>
            </ul>
          </div>
          <div class="entry">
            <div class="bold">DevOps Engineer | NorthStar Systems</div>
            <div class="date">08/2017 - 05/2022</div>
            <ul>
              <li>Migrated legacy workloads to EKS Kubernetes clusters.</li>
            </ul>
          </div>
        </div>
      </div>
    </body></html>`,
    expected: {
      experiences: [
        {
          jobTitle: 'Principal Cloud Architect',
          company: 'CloudScale Ltd',
          startDate: '06/2022',
          endDate: 'PRESENT',
          location: 'Manchester',
          description: 'Designed multi-region AWS landing zones with Terraform for 18 engineering squads.',
        },
        {
          jobTitle: 'DevOps Engineer',
          company: 'NorthStar Systems',
          startDate: '08/2017',
          endDate: '05/2022',
          location: '',
          description: 'Migrated legacy workloads to EKS Kubernetes clusters.',
        },
      ],
      education: [
        {
          degree: 'MEng Systems Engineering',
          institution: 'Imperial College London',
          startDate: '2013',
          endDate: '2017',
          location: '',
        },
      ],
    },
  },

  {
    id: 'CV-05',
    label: 'FR | HTML Table-Based CV (Headered Exp Table + Headerless Edu Table)',
    lang: 'fr',
    isScanned: false,
    html: `<!DOCTYPE html><html><head><meta charset="utf-8"><style>
      @page { size: A4; margin: 15mm; }
      body { font-family: Arial, sans-serif; font-size: 9.2pt; color: #1e293b; }
      h1 { font-size: 17pt; margin: 0 0 2px 0; }
      .meta { font-size: 9pt; color: #475569; margin-bottom: 12px; }
      h2 { font-size: 10pt; text-transform: uppercase; color: #1e40af; border-bottom: 1px solid #94a3b8; margin: 14px 0 6px 0; }
      table { width: 100%; border-collapse: collapse; margin-bottom: 10px; }
      th, td { text-align: left; vertical-align: top; padding: 5px 6px; border-bottom: 1px solid #e2e8f0; }
      th { background: #f1f5f9; font-weight: 700; font-size: 8.5pt; }
    </style></head><body>
      <h1>JULIEN ROBERT</h1>
      <div>Responsable Supply Chain</div>
      <div class="meta">Cergy, France | 06 77 66 55 44 | julien.robert@supply.fr</div>

      <h2>EXPÉRIENCES PROFESSIONNELLES</h2>
      <table>
        <thead>
          <tr>
            <th>Période</th>
            <th>Poste</th>
            <th>Entreprise</th>
            <th>Lieu</th>
            <th>Missions</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>01/2021 - Présent</td>
            <td>Responsable Supply Chain</td>
            <td>Valeo</td>
            <td>Cergy</td>
            <td>Pilotage S&amp;OP sur 4 sites européens</td>
          </tr>
          <tr>
            <td>06/2018 - 12/2020</td>
            <td>Ingénieur Méthodes</td>
            <td>Safran</td>
            <td>Villaroche</td>
            <td>Lean manufacturing et réduction des rebuts</td>
          </tr>
        </tbody>
      </table>

      <h2>FORMATION</h2>
      <table>
        <tbody>
          <tr>
            <td>2015 - 2018</td>
            <td>Diplôme d'Ingénieur</td>
            <td>Arts et Métiers ParisTech</td>
            <td>Lille</td>
            <td>Mention Bien</td>
          </tr>
        </tbody>
      </table>
    </body></html>`,
    expected: {
      experiences: [
        {
          jobTitle: 'Responsable Supply Chain',
          company: 'Valeo',
          startDate: '01/2021',
          endDate: 'PRESENT',
          location: 'Cergy',
          description: 'Pilotage S&OP sur 4 sites européens',
        },
        {
          jobTitle: 'Ingénieur Méthodes',
          company: 'Safran',
          startDate: '06/2018',
          endDate: '12/2020',
          location: 'Villaroche',
          description: 'Lean manufacturing et réduction des rebuts',
        },
      ],
      education: [
        {
          degree: 'Diplôme d\'Ingénieur',
          institution: 'Arts et Métiers ParisTech',
          startDate: '2015',
          endDate: '2018',
          location: 'Lille',
        },
      ],
    },
  },

  {
    id: 'CV-06',
    label: 'EN | Two-Page Single-Col | Edu first | Seasonal + From + Multi-page Exp',
    lang: 'en',
    isScanned: false,
    html: `<!DOCTYPE html><html><head><meta charset="utf-8"><style>
      @page { size: A4; margin: 18mm; }
      body { font-family: Arial, sans-serif; font-size: 10pt; color: #111827; line-height: 1.45; }
      h1 { font-size: 18pt; margin: 0; }
      .meta { font-size: 9pt; color: #4b5563; margin-bottom: 14px; }
      h2 { font-size: 10.5pt; text-transform: uppercase; border-bottom: 1px solid #374151; margin: 14px 0 8px 0; }
      .entry { margin-bottom: 12px; }
      .bold { font-weight: 700; }
      .pagebreak { page-break-before: always; }
      ul { margin: 4px 0 0 16px; padding: 0; }
    </style></head><body>
      <h1>Elena Petrova</h1>
      <div>Machine Learning Research Scientist</div>
      <div class="meta">London, UK • elena.petrova@research.org • +44 7900 112233</div>

      <h2>EDUCATION</h2>
      <div class="entry">
        <div class="bold">PhD in Machine Learning — ETH Zurich, Zurich</div>
        <div>Oct 2019 - Mar 2023</div>
      </div>
      <div class="entry">
        <div class="bold">MSc Applied Mathematics</div>
        <div>EPFL, Lausanne | 2017 - 2019</div>
      </div>

      <h2>PROFESSIONAL EXPERIENCE</h2>
      <div class="entry">
        <div class="bold">Research Scientist at DeepMind, London</div>
        <div>From 04/2023</div>
        <ul>
          <li>Published 4 peer-reviewed papers on multimodal reasoning.</li>
        </ul>
      </div>
      <div class="entry">
        <div class="bold">ML Research Intern | Mistral AI | Paris</div>
        <div>Summer 2022</div>
        <ul>
          <li>Evaluated quantization strategies for inference throughput.</li>
        </ul>
      </div>

      <div class="pagebreak"></div>
      <div class="entry">
        <div class="bold">Teaching Assistant</div>
        <div>ETH Zurich, Zurich — 2020 - 2022</div>
        <ul>
          <li>Supervised graduate seminars in probabilistic graphical models.</li>
        </ul>
      </div>
    </body></html>`,
    expected: {
      experiences: [
        {
          jobTitle: 'Research Scientist',
          company: 'DeepMind',
          startDate: '04/2023',
          endDate: 'PRESENT',
          location: 'London',
          description: 'Published 4 peer-reviewed papers on multimodal reasoning.',
        },
        {
          jobTitle: 'ML Research Intern',
          company: 'Mistral AI',
          startDate: 'Summer 2022',
          endDate: '',
          location: 'Paris',
          description: 'Evaluated quantization strategies for inference throughput.',
        },
        {
          jobTitle: 'Teaching Assistant',
          company: 'ETH Zurich',
          startDate: '2020',
          endDate: '2022',
          location: 'Zurich',
          description: 'Supervised graduate seminars in probabilistic graphical models.',
        },
      ],
      education: [
        {
          degree: 'PhD in Machine Learning',
          institution: 'ETH Zurich',
          startDate: 'Oct 2019',
          endDate: 'Mar 2023',
          location: 'Zurich',
        },
        {
          degree: 'MSc Applied Mathematics',
          institution: 'EPFL',
          startDate: '2017',
          endDate: '2019',
          location: 'Lausanne',
        },
      ],
    },
  },

  {
    id: 'CV-07',
    label: 'FR | Messy Date-First Line | Parenthesized Postal City | Unbulleted Paragraphs',
    lang: 'fr',
    isScanned: false,
    html: `<!DOCTYPE html><html><head><meta charset="utf-8"><style>
      @page { size: A4; margin: 16mm; }
      body { font-family: Arial, sans-serif; font-size: 10pt; color: #1e293b; line-height: 1.4; }
      h1 { font-size: 17pt; margin: 0; }
      .meta { font-size: 9pt; color: #475569; margin-bottom: 12px; }
      h2 { font-size: 10.5pt; text-transform: uppercase; border-bottom: 1px solid #cbd5e1; margin: 14px 0 8px 0; }
      .entry { margin-bottom: 12px; }
      .bold { font-weight: 700; }
      .date { font-size: 9pt; color: #64748b; }
    </style></head><body>
      <h1>Sarah Cohen</h1>
      <div>Directrice Commerciale B2B</div>
      <div class="meta">Paris, France | 06 88 77 66 55 | sarah.cohen@sales.fr</div>

      <h2>EXPÉRIENCES PROFESSIONNELLES</h2>
      <div class="entry">
        <div class="date">2021 – Aujourd’hui</div>
        <div class="bold">Directrice Commerciale B2B</div>
        <div>Qonto — Paris (75)</div>
        <div>Développement du portefeuille PME sur la région Île-de-France (+35% CA).</div>
        <div>Encadrement d'une équipe de 8 Account Executives.</div>
      </div>
      <div class="entry">
        <div class="date">09/2017 – 06/2021</div>
        <div class="bold">Chargée d'Affaires Entreprises</div>
        <div>BNP Paribas, Bordeaux</div>
        <div>Gestion d'un portefeuille de 60 clients ETI et PME industrielles.</div>
      </div>

      <h2>FORMATION</h2>
      <div class="entry">
        <div class="bold">KEDGE Business School — Talence</div>
        <div>Master Programme Grande École</div>
        <div>Spécialisation : Finance d'Entreprise</div>
        <div class="date">2014 – 2017</div>
      </div>
    </body></html>`,
    expected: {
      experiences: [
        {
          jobTitle: 'Directrice Commerciale B2B',
          company: 'Qonto',
          startDate: '2021',
          endDate: 'PRESENT',
          location: 'Paris (75)',
          description: 'Développement du portefeuille PME sur la région Île-de-France (+35% CA).\nEncadrement d\'une équipe de 8 Account Executives.',
        },
        {
          jobTitle: 'Chargée d\'Affaires Entreprises',
          company: 'BNP Paribas',
          startDate: '09/2017',
          endDate: '06/2021',
          location: 'Bordeaux',
          description: 'Gestion d\'un portefeuille de 60 clients ETI et PME industrielles.',
        },
      ],
      education: [
        {
          degree: 'Master Programme Grande École',
          institution: 'KEDGE Business School',
          startDate: '2014',
          endDate: '2017',
          location: 'Talence',
        },
      ],
    },
  },

  {
    id: 'CV-08',
    label: 'EN | Hybrid Compact Layout (Full-Width Top + 2-Col Bottom)',
    lang: 'en',
    isScanned: false,
    html: `<!DOCTYPE html><html><head><meta charset="utf-8"><style>
      @page { size: A4; margin: 15mm; }
      body { font-family: Arial, sans-serif; font-size: 9.5pt; color: #0f172a; }
      h1 { font-size: 17pt; margin: 0; }
      .meta { font-size: 9pt; color: #475569; border-bottom: 1.5px solid #2563eb; padding-bottom: 6px; margin-bottom: 10px; }
      h2 { font-size: 10pt; text-transform: uppercase; color: #1d4ed8; border-bottom: 1px solid #cbd5e1; margin: 10px 0 6px 0; }
      .entry { margin-bottom: 8px; }
      .row { display: flex; justify-content: space-between; }
      .bold { font-weight: 700; }
      .bottom { display: flex; gap: 18px; margin-top: 8px; }
      .col { width: 50%; }
      ul { margin: 3px 0 0 14px; padding: 0; }
    </style></head><body>
      <h1>SOPHIE MARTIN</h1>
      <div>HR Business Partner</div>
      <div class="meta">Paris, France • 06 11 22 33 44 • sophie.martin@hr.fr</div>

      <h2>PROFESSIONAL EXPERIENCE</h2>
      <div class="entry">
        <div class="row"><span class="bold">HR Business Partner — Renault Group, Boulogne-Billancourt</span><span>03/2020 - Present</span></div>
        <ul>
          <li>Supported 350 engineering employees on talent retention and workforce planning.</li>
        </ul>
      </div>
      <div class="entry">
        <div class="row"><span class="bold">Talent Acquisition Specialist — Capgemini, Paris</span><span>09/2017 - 02/2020</span></div>
        <ul>
          <li>Led full-cycle technical recruiting (80+ hires per year).</li>
        </ul>
      </div>

      <h2>EDUCATION</h2>
      <div class="entry">
        <div class="row"><span class="bold">Master Human Resources — Université Paris-Dauphine, Paris</span><span>2015 - 2017</span></div>
      </div>

      <div class="bottom">
        <div class="col">
          <h2>SKILLS</h2>
          <div>Workday, LinkedIn Recruiter, Employment Law</div>
          <h2>CERTIFICATIONS</h2>
          <div>SHRM-CP — SHRM, 2021</div>
        </div>
        <div class="col">
          <h2>LANGUAGES</h2>
          <div>French : Native</div>
          <div>English : C1</div>
          <h2>INTERESTS</h2>
          <div>Mentoring • Marathon • Literature</div>
        </div>
      </div>
    </body></html>`,
    expected: {
      experiences: [
        {
          jobTitle: 'HR Business Partner',
          company: 'Renault Group',
          startDate: '03/2020',
          endDate: 'PRESENT',
          location: 'Boulogne-Billancourt',
          description: 'Supported 350 engineering employees on talent retention and workforce planning.',
        },
        {
          jobTitle: 'Talent Acquisition Specialist',
          company: 'Capgemini',
          startDate: '09/2017',
          endDate: '02/2020',
          location: 'Paris',
          description: 'Led full-cycle technical recruiting (80+ hires per year).',
        },
      ],
      education: [
        {
          degree: 'Master Human Resources',
          institution: 'Université Paris-Dauphine',
          startDate: '2015',
          endDate: '2017',
          location: 'Paris',
        },
      ],
    },
  },

  {
    id: 'CV-09',
    label: 'FR | DD/MM/YYYY + Depuis + Year-range inside Description + Startup without Legal Suffix',
    lang: 'fr',
    isScanned: false,
    html: `<!DOCTYPE html><html><head><meta charset="utf-8"><style>
      @page { size: A4; margin: 16mm; }
      body { font-family: Arial, sans-serif; font-size: 10pt; color: #1e293b; line-height: 1.4; }
      h1 { font-size: 17pt; margin: 0; }
      .meta { font-size: 9pt; color: #475569; margin-bottom: 12px; }
      h2 { font-size: 10.5pt; text-transform: uppercase; border-bottom: 1px solid #cbd5e1; margin: 14px 0 8px 0; }
      .entry { margin-bottom: 10px; }
      .bold { font-weight: 700; }
      ul { margin: 4px 0 0 16px; padding: 0; }
    </style></head><body>
      <h1>Thomas Girard</h1>
      <div>Tech Lead Full-Stack</div>
      <div class="meta">Montpellier, France | 06 33 44 55 66 | thomas.girard@dev.fr</div>

      <h2>EXPÉRIENCES PROFESSIONNELLES</h2>
      <div class="entry">
        <div class="bold">Tech Lead Full-Stack</div>
        <div>Swile, Montpellier — Depuis Janvier 2023</div>
        <ul>
          <li>Piloté la migration cloud 2022-2023 vers Kubernetes sans interruption de service.</li>
        </ul>
      </div>
      <div class="entry">
        <div class="bold">Développeur Web</div>
        <div>Octo Technology — Paris | 02/09/2019 – 31/08/2021</div>
        <ul>
          <li>Conception d'interfaces React accessibles pour 500k utilisateurs.</li>
        </ul>
      </div>

      <h2>FORMATION</h2>
      <div class="entry">
        <div class="bold">Université Paris Nanterre, Nanterre</div>
        <div>Licence Informatique — 2016 – 2019</div>
      </div>
    </body></html>`,
    expected: {
      experiences: [
        {
          jobTitle: 'Tech Lead Full-Stack',
          company: 'Swile',
          startDate: 'Janvier 2023',
          endDate: 'PRESENT',
          location: 'Montpellier',
          description: 'Piloté la migration cloud 2022-2023 vers Kubernetes sans interruption de service.',
        },
        {
          jobTitle: 'Développeur Web',
          company: 'Octo Technology',
          startDate: '02/09/2019',
          endDate: '31/08/2021',
          location: 'Paris',
          description: 'Conception d\'interfaces React accessibles pour 500k utilisateurs.',
        },
      ],
      education: [
        {
          degree: 'Licence Informatique',
          institution: 'Université Paris Nanterre',
          startDate: '2016',
          endDate: '2019',
          location: 'Nanterre',
        },
      ],
    },
  },

  {
    id: 'CV-10',
    label: 'EN | Headerless Experience Table (5 cols) + Institution Acronym MIT',
    lang: 'en',
    isScanned: false,
    html: `<!DOCTYPE html><html><head><meta charset="utf-8"><style>
      @page { size: A4; margin: 15mm; }
      body { font-family: Arial, sans-serif; font-size: 9.2pt; color: #1e293b; }
      h1 { font-size: 17pt; margin: 0; }
      .meta { font-size: 9pt; color: #475569; margin-bottom: 12px; }
      h2 { font-size: 10pt; text-transform: uppercase; border-bottom: 1px solid #94a3b8; margin: 14px 0 6px 0; }
      table { width: 100%; border-collapse: collapse; margin-bottom: 10px; }
      td { text-align: left; vertical-align: top; padding: 5px 6px; border-bottom: 1px solid #e2e8f0; }
    </style></head><body>
      <h1>Liam Carter</h1>
      <div>Senior Data Engineer</div>
      <div class="meta">Dublin, Ireland | liam.carter@data.io | +353 87 123 4567</div>

      <h2>WORK EXPERIENCE</h2>
      <table>
        <tbody>
          <tr>
            <td>Senior Data Engineer</td>
            <td>Snowflake</td>
            <td>Dublin</td>
            <td>03/2022 - Present</td>
            <td>Built real-time streaming ingestion pipelines in Kafka and Scala</td>
          </tr>
          <tr>
            <td>Data Engineer</td>
            <td>Datadog</td>
            <td>Paris</td>
            <td>05/2019 - 02/2022</td>
            <td>Automated observability ETL workflows across 40 clusters</td>
          </tr>
        </tbody>
      </table>

      <h2>EDUCATION</h2>
      <div><strong>MIT</strong>, Cambridge</div>
      <div>Bachelor of Science in Electrical Engineering — 2015 - 2019</div>
    </body></html>`,
    expected: {
      experiences: [
        {
          jobTitle: 'Senior Data Engineer',
          company: 'Snowflake',
          startDate: '03/2022',
          endDate: 'PRESENT',
          location: 'Dublin',
          description: 'Built real-time streaming ingestion pipelines in Kafka and Scala',
        },
        {
          jobTitle: 'Data Engineer',
          company: 'Datadog',
          startDate: '05/2019',
          endDate: '02/2022',
          location: 'Paris',
          description: 'Automated observability ETL workflows across 40 clusters',
        },
      ],
      education: [
        {
          degree: 'Bachelor of Science in Electrical Engineering',
          institution: 'MIT',
          startDate: '2015',
          endDate: '2019',
          location: 'Cambridge',
        },
      ],
    },
  },

  {
    id: 'CV-11',
    label: 'FR | Left-Margin Date Column (Date | Content layout) + Single Graduation Year',
    lang: 'fr',
    isScanned: false,
    html: `<!DOCTYPE html><html><head><meta charset="utf-8"><style>
      @page { size: A4; margin: 16mm; }
      body { font-family: Arial, sans-serif; font-size: 9.8pt; color: #1e293b; }
      h1 { font-size: 17pt; margin: 0; }
      .meta { font-size: 9pt; color: #475569; margin-bottom: 12px; }
      h2 { font-size: 10.5pt; text-transform: uppercase; color: #1e40af; border-bottom: 1px solid #cbd5e1; margin: 14px 0 8px 0; }
      .grid { display: flex; margin-bottom: 10px; }
      .dcol { width: 130px; flex-shrink: 0; font-size: 9pt; color: #475569; }
      .ccol { flex: 1; }
      .bold { font-weight: 700; }
    </style></head><body>
      <h1>Antoine Lefebvre</h1>
      <div>Consultant Data &amp; Analytics</div>
      <div class="meta">Paris, France • 06 55 44 33 22 • antoine.lefebvre@mail.fr</div>

      <h2>EXPÉRIENCES PROFESSIONNELLES</h2>
      <div class="grid">
        <div class="dcol">04/2022 - Présent</div>
        <div class="ccol">
          <div class="bold">Consultant Data &amp; Analytics</div>
          <div>Artefact, Paris</div>
          <div>• Déploiement de modèles de prévision des ventes pour la grande distribution.</div>
        </div>
      </div>
      <div class="grid">
        <div class="dcol">2019 - 03/2022</div>
        <div class="ccol">
          <div class="bold">Analyste BI</div>
          <div>Publicis Sapient, Lyon</div>
          <div>• Création de tableaux de bord Power BI et gouvernance des données.</div>
        </div>
      </div>

      <h2>FORMATION</h2>
      <div class="grid">
        <div class="dcol">2019</div>
        <div class="ccol">
          <div class="bold">Master Économétrie et Statistiques</div>
          <div>Université Lyon 2, Lyon</div>
        </div>
      </div>
    </body></html>`,
    expected: {
      experiences: [
        {
          jobTitle: 'Consultant Data & Analytics',
          company: 'Artefact',
          startDate: '04/2022',
          endDate: 'PRESENT',
          location: 'Paris',
          description: 'Déploiement de modèles de prévision des ventes pour la grande distribution.',
        },
        {
          jobTitle: 'Analyste BI',
          company: 'Publicis Sapient',
          startDate: '2019',
          endDate: '03/2022',
          location: 'Lyon',
          description: 'Création de tableaux de bord Power BI et gouvernance des données.',
        },
      ],
      education: [
        {
          degree: 'Master Économétrie et Statistiques',
          institution: 'Université Lyon 2',
          startDate: '',
          endDate: '2019',
          location: 'Lyon',
        },
      ],
    },
  },

  {
    id: 'CV-12',
    label: 'FR | Genuine Scanned Image-Only PDF (Tesseract.js OCR Pipeline)',
    lang: 'fr',
    isScanned: true,
    html: `<!DOCTYPE html><html><head><meta charset="utf-8"><style>
      @page { size: A4; margin: 18mm; }
      body { font-family: Arial, Helvetica, sans-serif; font-size: 13pt; color: #000000; background: #ffffff; line-height: 1.5; }
      h1 { font-size: 22pt; margin: 0 0 4px 0; }
      .meta { font-size: 11pt; margin-bottom: 16px; border-bottom: 2px solid #000; padding-bottom: 8px; }
      h2 { font-size: 13pt; text-transform: uppercase; border-bottom: 1.5px solid #000; margin: 18px 0 8px 0; padding-bottom: 3px; }
      .entry { margin-bottom: 14px; }
      .bold { font-weight: 700; }
    </style></head><body>
      <h1>MARC DUBOIS</h1>
      <div>Chef de Projet Logistique</div>
      <div class="meta">Nantes, France | 06 23 45 67 89 | marc.dubois@logistique.fr</div>

      <h2>EXPÉRIENCES PROFESSIONNELLES</h2>
      <div class="entry">
        <div class="bold">Chef de Projet Logistique — Schneider Electric, Nantes</div>
        <div>09/2021 - Présent</div>
        <div>Optimisation des flux d'approvisionnement et pilotage de 3 entrepôts.</div>
      </div>
      <div class="entry">
        <div class="bold">Coordinateur Supply Chain — Geodis, Rennes</div>
        <div>01/2018 - 08/2021</div>
        <div>Suivi des indicateurs de performance transport et gestion des transporteurs.</div>
      </div>

      <h2>FORMATION</h2>
      <div class="entry">
        <div class="bold">Master Management Logistique — Université de Nantes, Nantes</div>
        <div>2015 - 2017</div>
      </div>
    </body></html>`,
    expected: {
      experiences: [
        {
          jobTitle: 'Chef de Projet Logistique',
          company: 'Schneider Electric',
          startDate: '09/2021',
          endDate: 'PRESENT',
          location: 'Nantes',
          description: 'Optimisation des flux d\'approvisionnement et pilotage de 3 entrepôts.',
        },
        {
          jobTitle: 'Coordinateur Supply Chain',
          company: 'Geodis',
          startDate: '01/2018',
          endDate: '08/2021',
          location: 'Rennes',
          description: 'Suivi des indicateurs de performance transport et gestion des transporteurs.',
        },
      ],
      education: [
        {
          degree: 'Master Management Logistique',
          institution: 'Université de Nantes',
          startDate: '2015',
          endDate: '2017',
          location: 'Nantes',
        },
      ],
    },
  },
];
