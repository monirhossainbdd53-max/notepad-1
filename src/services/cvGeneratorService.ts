import { Capacitor } from '@capacitor/core';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import { jsPDF } from 'jspdf';
import { ensureDriveAccessToken, uploadFileToGoogleDrive } from './googleAuthDrive';
import { emitPdfDownloadComplete, getDriveFallbackUrl } from './pdfDownloadService';
import { notifyPdfDownloadComplete } from '../utils/notificationHelper';
import {
  CvData,
  CvLanguageEntry,
  CvLanguageProficiency,
  CvTemplateId,
} from '../types/notes';

export const CV_DRAFT_STORAGE_KEY = 'notes_cv_generator_draft_v2';
const LEGACY_CV_DRAFT_STORAGE_KEY = 'notes_cv_generator_draft_v1';

export const DEFAULT_CAREER_OBJECTIVE =
  'A motivated, responsible, and hardworking individual seeking a challenging position in a reputed organization where I can utilize my academic knowledge, skills, and sincerity to contribute to organizational growth while developing my own career.';

export const CAREER_OBJECTIVE_PRESETS: ReadonlyArray<{ id: string; label: string; text: string }> = [
  {
    id: 'fresher',
    label: 'Fresher',
    text: 'Dedicated and fast-learning fresher seeking an entry-level opportunity in a reputed organization to apply my academic knowledge, strong work ethic, and teamwork skills while building a rewarding career.',
  },
  {
    id: 'office',
    label: 'Office / Admin',
    text: 'Organized and detail-oriented professional seeking an Office Executive / Administrative role where I can apply strong documentation, communication, and MS Office skills to ensure smooth day-to-day operations.',
  },
  {
    id: 'sales',
    label: 'Sales',
    text: 'Result-driven and energetic individual looking for a Sales & Marketing role to grow customer relationships, achieve targets, and contribute to business expansion through effective communication.',
  },
  {
    id: 'accounts',
    label: 'Accounts',
    text: 'Honest and analytical candidate seeking an Accounts / Finance position to maintain accurate financial records, assist with reporting, and support transparent budgeting and compliance.',
  },
  {
    id: 'it',
    label: 'IT / Tech',
    text: 'Passionate and problem-solving tech enthusiast seeking a Junior IT / Software role to build reliable digital solutions, learn modern technologies, and add measurable value to the team.',
  },
  {
    id: 'teacher',
    label: 'Teacher',
    text: 'Patient and committed educator eager to foster a supportive learning environment, simplify complex topics, and inspire students toward academic excellence and strong moral values.',
  },
];

export const DEFAULT_DECLARATION =
  'I hereby declare that all the information furnished above is true, complete, and correct to the best of my knowledge and belief.';

export const FRESHER_EXPERIENCE_TEXT =
  'Fresher — no formal work experience yet, eager to learn and contribute effectively.';

export const CV_TEMPLATE_OPTIONS: ReadonlyArray<{
  id: CvTemplateId;
  label: string;
  accent: string;
  tint: string;
  showsPhoto: boolean;
}> = [
  {
    id: 'classic',
    label: 'Classic BD',
    accent: '#1E3A5F',
    tint: '#F4F7FB',
    showsPhoto: true,
  },
  {
    id: 'modern',
    label: 'Modern',
    accent: '#0F4C5C',
    tint: '#F1F7F8',
    showsPhoto: true,
  },
  {
    id: 'minimal',
    label: 'Minimal ATS',
    accent: '#111827',
    tint: '#F9FAFB',
    showsPhoto: false,
  },
];

export const CV_EXAM_OPTIONS = [
  'S.S.C',
  'Dakhil',
  'H.S.C',
  'Alim',
  'Diploma',
  'Honours / B.A.',
  'B.S.S / B.B.A',
  'B.Sc',
  'Fazil',
  'Masters / M.A.',
  'M.S.S / M.B.A',
  'M.Sc',
  'Kamil',
] as const;

export const CV_SKILL_OPTIONS = [
  'Microsoft Word, Excel & PowerPoint',
  'Computer Literacy & Typing (Bangla/English)',
  'Internet, Email & Office Management',
  'Communication & Presentation',
  'Problem Solving',
  'Time Management',
  'Teamwork & Leadership',
  'Customer Service',
] as const;

export const CV_INTEREST_OPTIONS = [
  'Reading and Learning',
  'Technology',
  'Traveling',
  'Social Work / Volunteering',
  'Creative Activities',
] as const;

export const CV_ENGLISH_LEVELS = ['Basic', 'Intermediate', 'Fluent'] as const;
export const CV_LANGUAGE_LEVELS: CvLanguageProficiency[] = ['High', 'Medium', 'Low'];
export const CV_BLOOD_GROUPS = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'] as const;
export const CV_RELIGIONS = ['Islam', 'Hinduism', 'Christianity', 'Buddhism', 'Other'] as const;

export function getTemplateMeta(template: CvTemplateId) {
  return CV_TEMPLATE_OPTIONS.find((t) => t.id === template) || CV_TEMPLATE_OPTIONS[0];
}

export function getAllSkills(data: CvData): string[] {
  const merged = [...data.skills, ...(data.customSkills || [])]
    .map((s) => s.trim())
    .filter(Boolean);
  return Array.from(new Set(merged));
}

export function getEffectivePresentAddress(data: CvData): string {
  return (data.presentAddress || data.address || '').trim();
}

export function getEffectivePermanentAddress(data: CvData): string {
  if (data.sameAsPresentAddress) return getEffectivePresentAddress(data);
  return (data.permanentAddress || '').trim();
}

export function createDefaultCvData(): CvData {
  return {
    template: 'classic',
    fullName: '',
    targetPosition: '',
    photoDataUrl: '',
    phone: '',
    email: '',
    address: '',
    presentAddress: '',
    permanentAddress: '',
    sameAsPresentAddress: false,
    portfolioLink: '',
    careerObjective: DEFAULT_CAREER_OBJECTIVE,
    fathersName: '',
    mothersName: '',
    dateOfBirth: '',
    nationality: 'Bangladeshi',
    religion: '',
    bloodGroup: '',
    nidNumber: '',
    homeDistrict: '',
    gender: '',
    maritalStatus: '',
    educations: [
      {
        id: 'edu_1',
        qualification: 'H.S.C',
        groupOrMajor: '',
        institution: '',
        board: '',
        year: '',
        result: '',
      },
      {
        id: 'edu_2',
        qualification: 'S.S.C',
        groupOrMajor: '',
        institution: '',
        board: '',
        year: '',
        result: '',
      },
    ],
    skills: [],
    customSkills: [],
    isFresher: false,
    experiences: [
      {
        id: 'exp_1',
        jobTitle: '',
        company: '',
        duration: '',
        responsibility: '',
        achievements: '',
      },
    ],
    trainings: [
      {
        id: 'trn_1',
        courseName: '',
        institution: '',
        duration: '',
        year: '',
      },
    ],
    projects: [''],
    certificates: '',
    englishLevel: 'Intermediate',
    otherLanguage: '',
    languages: [
      { id: 'lang_bn', language: 'Bengali', reading: 'High', writing: 'High', speaking: 'High' },
      { id: 'lang_en', language: 'English', reading: 'High', writing: 'High', speaking: 'Medium' },
    ],
    interests: [],
    referencesAvailableOnRequest: false,
    references: [
      {
        id: 'ref_1',
        name: '',
        designation: '',
        organization: '',
        relation: '',
        phone: '',
        email: '',
      },
      {
        id: 'ref_2',
        name: '',
        designation: '',
        organization: '',
        relation: '',
        phone: '',
        email: '',
      },
    ],
    signatureText: '',
    signatureImageDataUrl: '',
    declarationText: DEFAULT_DECLARATION,
    declarationDate: '',
  };
}

function normalizeLanguageLevel(raw: unknown): CvLanguageProficiency {
  if (raw === 'High' || raw === 'Medium' || raw === 'Low') return raw;
  return 'Medium';
}

export function loadCvDraft(): CvData {
  const defaults = createDefaultCvData();
  if (typeof window === 'undefined') return defaults;
  try {
    const raw =
      localStorage.getItem(CV_DRAFT_STORAGE_KEY) ||
      localStorage.getItem(LEGACY_CV_DRAFT_STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<CvData>;

    const template: CvTemplateId =
      parsed.template === 'classic' || parsed.template === 'modern' || parsed.template === 'minimal'
        ? parsed.template
        : 'classic';

    const presentAddr =
      typeof parsed.presentAddress === 'string' && parsed.presentAddress.trim()
        ? parsed.presentAddress
        : typeof parsed.address === 'string'
        ? parsed.address
        : '';

    const normalizedLanguages: CvLanguageEntry[] =
      Array.isArray(parsed.languages) && parsed.languages.length > 0
        ? parsed.languages.map((l, idx) => ({
            id: typeof l?.id === 'string' && l.id ? l.id : `lang_${idx + 1}`,
            language: typeof l?.language === 'string' ? l.language : '',
            reading: normalizeLanguageLevel(l?.reading),
            writing: normalizeLanguageLevel(l?.writing),
            speaking: normalizeLanguageLevel(l?.speaking),
          }))
        : defaults.languages;

    return {
      ...defaults,
      ...parsed,
      template,
      presentAddress: presentAddr,
      address: presentAddr,
      permanentAddress:
        typeof parsed.permanentAddress === 'string' ? parsed.permanentAddress : '',
      sameAsPresentAddress: Boolean(parsed.sameAsPresentAddress),
      nationality:
        typeof parsed.nationality === 'string' && parsed.nationality.trim()
          ? parsed.nationality
          : 'Bangladeshi',
      educations:
        Array.isArray(parsed.educations) && parsed.educations.length > 0
          ? parsed.educations.map((e, idx) => ({
              id: typeof e?.id === 'string' && e.id ? e.id : `edu_${idx + 1}`,
              qualification: typeof e?.qualification === 'string' ? e.qualification : '',
              groupOrMajor: typeof e?.groupOrMajor === 'string' ? e.groupOrMajor : '',
              institution: typeof e?.institution === 'string' ? e.institution : '',
              board: typeof e?.board === 'string' ? e.board : '',
              year: typeof e?.year === 'string' ? e.year : '',
              result: typeof e?.result === 'string' ? e.result : '',
            }))
          : defaults.educations,
      skills: Array.isArray(parsed.skills) ? parsed.skills : defaults.skills,
      customSkills: Array.isArray(parsed.customSkills) ? parsed.customSkills : [],
      experiences:
        Array.isArray(parsed.experiences) && parsed.experiences.length > 0
          ? parsed.experiences
          : defaults.experiences,
      trainings:
        Array.isArray(parsed.trainings) && parsed.trainings.length > 0
          ? parsed.trainings
          : defaults.trainings,
      projects:
        Array.isArray(parsed.projects) && parsed.projects.length > 0
          ? parsed.projects
          : defaults.projects,
      languages: normalizedLanguages,
      interests: Array.isArray(parsed.interests) ? parsed.interests : defaults.interests,
      referencesAvailableOnRequest: Boolean(parsed.referencesAvailableOnRequest),
      references:
        Array.isArray(parsed.references) && parsed.references.length > 0
          ? parsed.references
          : defaults.references,
      englishLevel:
        parsed.englishLevel === 'Basic' ||
        parsed.englishLevel === 'Intermediate' ||
        parsed.englishLevel === 'Fluent'
          ? parsed.englishLevel
          : 'Intermediate',
      declarationText:
        typeof parsed.declarationText === 'string' && parsed.declarationText.trim()
          ? parsed.declarationText
          : DEFAULT_DECLARATION,
    };
  } catch {
    return defaults;
  }
}

export function saveCvDraft(data: CvData): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(
      CV_DRAFT_STORAGE_KEY,
      JSON.stringify({
        ...data,
        address: data.presentAddress || data.address || '',
      })
    );
  } catch {
    // Ignore storage quota errors
  }
}

function esc(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function buildCvNoteHtml(data: CvData): string {
  const name = data.fullName.trim() || 'YOUR FULL NAME';
  const presentAddr = getEffectivePresentAddress(data);
  const permanentAddr = getEffectivePermanentAddress(data);
  const contactParts: string[] = [];
  if (data.phone.trim()) contactParts.push(`Mobile: ${esc(data.phone.trim())}`);
  if (data.email.trim()) contactParts.push(`Email: ${esc(data.email.trim())}`);
  if (presentAddr) contactParts.push(`Present Address: ${esc(presentAddr)}`);
  if (data.portfolioLink.trim()) {
    contactParts.push(`LinkedIn / Portfolio: ${esc(data.portfolioLink.trim())}`);
  }

  const filledEducations = data.educations.filter(
    (e) =>
      e.qualification.trim() ||
      (e.groupOrMajor || '').trim() ||
      e.institution.trim() ||
      e.board.trim() ||
      e.year.trim() ||
      e.result.trim()
  );

  const eduRowsHtml = (filledEducations.length > 0 ? filledEducations : data.educations)
    .map(
      (e) =>
        `<tr><td>${esc(e.qualification || '—')}</td><td>${esc(
          e.groupOrMajor || '—'
        )}</td><td>${esc(e.institution || '—')}</td><td>${esc(e.board || '—')}</td><td>${esc(
          e.year || '—'
        )}</td><td>${esc(e.result || '—')}</td></tr>`
    )
    .join('');

  const allSkills = getAllSkills(data);
  const skillsHtml =
    allSkills.length > 0
      ? `<ul>${allSkills.map((s) => `<li>${esc(s)}</li>`).join('')}</ul>`
      : '<p>No skills listed yet.</p>';

  let expHtml = '';
  if (data.isFresher) {
    expHtml = `<p><strong>Fresher:</strong> ${esc(FRESHER_EXPERIENCE_TEXT)}</p>`;
  } else {
    const validExp = data.experiences.filter(
      (x) =>
        x.jobTitle.trim() ||
        x.company.trim() ||
        x.duration.trim() ||
        x.responsibility.trim() ||
        x.achievements.trim()
    );
    if (validExp.length === 0) {
      expHtml = `<p>${esc(FRESHER_EXPERIENCE_TEXT)}</p>`;
    } else {
      expHtml = validExp
        .map((x) => {
          const items: string[] = [];
          if (x.responsibility.trim()) items.push(`<li>${esc(x.responsibility.trim())}</li>`);
          if (x.achievements.trim()) items.push(`<li>${esc(x.achievements.trim())}</li>`);
          return [
            `<p><strong>${esc(x.jobTitle.trim() || 'Position')}</strong>${
              x.duration.trim() ? ` (${esc(x.duration.trim())})` : ''
            }</p>`,
            x.company.trim() ? `<p>${esc(x.company.trim())}</p>` : '',
            items.length > 0 ? `<ul>${items.join('')}</ul>` : '',
          ].join('');
        })
        .join('');
    }
  }

  const validTrainings = (data.trainings || []).filter(
    (t) =>
      t.courseName.trim() || t.institution.trim() || t.duration.trim() || t.year.trim()
  );

  const projectItems = [
    ...data.projects.map((p) => p.trim()).filter(Boolean),
    ...(data.certificates.trim() ? [`Awards / Certificates: ${data.certificates.trim()}`] : []),
  ];

  const validLanguages = (data.languages || []).filter((l) => l.language.trim());

  const personalLines = [
    data.fathersName.trim() ? `<li>Father's Name: ${esc(data.fathersName.trim())}</li>` : '',
    data.mothersName.trim() ? `<li>Mother's Name: ${esc(data.mothersName.trim())}</li>` : '',
    data.dateOfBirth.trim() ? `<li>Date of Birth: ${esc(data.dateOfBirth.trim())}</li>` : '',
    data.gender.trim() ? `<li>Gender: ${esc(data.gender.trim())}</li>` : '',
    data.maritalStatus.trim() ? `<li>Marital Status: ${esc(data.maritalStatus.trim())}</li>` : '',
    data.nationality.trim() ? `<li>Nationality: ${esc(data.nationality.trim())}</li>` : '',
    data.religion.trim() ? `<li>Religion: ${esc(data.religion.trim())}</li>` : '',
    data.bloodGroup.trim() ? `<li>Blood Group: ${esc(data.bloodGroup.trim())}</li>` : '',
    data.nidNumber.trim() ? `<li>NID / Birth Reg.: ${esc(data.nidNumber.trim())}</li>` : '',
    data.homeDistrict.trim() ? `<li>Home District: ${esc(data.homeDistrict.trim())}</li>` : '',
    presentAddr ? `<li>Present Address: ${esc(presentAddr)}</li>` : '',
    permanentAddr ? `<li>Permanent Address: ${esc(permanentAddr)}</li>` : '',
  ]
    .filter(Boolean)
    .join('');

  const validRefs = (data.references || []).filter(
    (r) =>
      r.name.trim() ||
      r.designation.trim() ||
      r.organization.trim() ||
      r.phone.trim() ||
      r.email.trim()
  );

  const refsHtml =
    !data.referencesAvailableOnRequest && validRefs.length > 0
      ? validRefs
          .map(
            (r) =>
              `<p><strong>${esc(r.name.trim() || 'Reference')}</strong>` +
              `${r.designation.trim() ? `<br />${esc(r.designation.trim())}` : ''}` +
              `${r.organization.trim() ? `, ${esc(r.organization.trim())}` : ''}` +
              `${r.relation.trim() ? `<br />Relation: ${esc(r.relation.trim())}` : ''}` +
              `${r.phone.trim() ? `<br />Mobile: ${esc(r.phone.trim())}` : ''}` +
              `${r.email.trim() ? `<br />Email: ${esc(r.email.trim())}` : ''}</p>`
          )
          .join('')
      : '<p>Available upon request.</p>';

  return [
    `<h2>${esc(name)}</h2>`,
    data.targetPosition.trim() ? `<p><strong>${esc(data.targetPosition.trim())}</strong></p>` : '',
    contactParts.length > 0 ? `<p>${contactParts.join(' · ')}</p>` : '',
    data.photoDataUrl
      ? `<div class="note-image-block" contenteditable="false" data-image-block="true"><img src="${data.photoDataUrl}" alt="${esc(name)} photo" referrerpolicy="no-referrer" /></div>`
      : '',
    '<hr />',
    '<h3>CAREER OBJECTIVE</h3>',
    `<p>${esc(data.careerObjective.trim() || DEFAULT_CAREER_OBJECTIVE)}</p>`,
    '<h3>EDUCATIONAL QUALIFICATIONS</h3>',
    `<table class="note-table"><thead><tr><th>Exam</th><th>Group / Major</th><th>Institution</th><th>Board / Univ.</th><th>Year</th><th>Result</th></tr></thead><tbody>${eduRowsHtml}</tbody></table>`,
    '<h3>WORK EXPERIENCE</h3>',
    expHtml,
    allSkills.length > 0 ? '<h3>SKILLS</h3>' + skillsHtml : '',
    validTrainings.length > 0
      ? `<h3>TRAINING &amp; CERTIFICATION</h3><table class="note-table"><thead><tr><th>Course</th><th>Institution</th><th>Duration</th><th>Year</th></tr></thead><tbody>${validTrainings
          .map(
            (t) =>
              `<tr><td>${esc(t.courseName || '—')}</td><td>${esc(t.institution || '—')}</td><td>${esc(
                t.duration || '—'
              )}</td><td>${esc(t.year || '—')}</td></tr>`
          )
          .join('')}</tbody></table>`
      : '',
    projectItems.length > 0
      ? `<h3>PROJECTS &amp; ACHIEVEMENTS</h3><ul>${projectItems
          .map((item) => `<li>${esc(item)}</li>`)
          .join('')}</ul>`
      : '',
    validLanguages.length > 0
      ? `<h3>LANGUAGE PROFICIENCY</h3><table class="note-table"><thead><tr><th>Language</th><th>Reading</th><th>Writing</th><th>Speaking</th></tr></thead><tbody>${validLanguages
          .map(
            (l) =>
              `<tr><td>${esc(l.language)}</td><td>${esc(l.reading)}</td><td>${esc(
                l.writing
              )}</td><td>${esc(l.speaking)}</td></tr>`
          )
          .join('')}</tbody></table>`
      : '',
    personalLines ? `<h3>PERSONAL INFORMATION</h3><ul>${personalLines}</ul>` : '',
    data.interests.length > 0
      ? `<h3>INTERESTS</h3><ul>${data.interests.map((i) => `<li>${esc(i)}</li>`).join('')}</ul>`
      : '',
    `<h3>REFERENCES</h3>${refsHtml}`,
    '<h3>DECLARATION</h3>',
    `<p>${esc(data.declarationText.trim() || DEFAULT_DECLARATION)}</p>`,
    `<p>Signature: ${esc(data.signatureText.trim() || '__________________')} &nbsp;&nbsp; Date: ${esc(
      data.declarationDate.trim() || '__________________'
    )}</p>`,
  ]
    .filter(Boolean)
    .join('');
}

function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const lines: string[] = [];
  const paragraphs = text.split(/\r?\n/);

  for (const para of paragraphs) {
    if (!para.trim()) {
      lines.push('');
      continue;
    }
    const words = para.split(/\s+/);
    let current = '';

    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      if (ctx.measureText(candidate).width <= maxWidth) {
        current = candidate;
      } else {
        if (current) {
          lines.push(current);
          current = '';
        }
        if (ctx.measureText(word).width <= maxWidth) {
          current = word;
        } else {
          const segmenter =
            typeof Intl !== 'undefined' && 'Segmenter' in Intl
              ? new Intl.Segmenter(undefined, { granularity: 'grapheme' })
              : null;
          const units = segmenter
            ? Array.from(segmenter.segment(word), (s) => s.segment)
            : Array.from(word);
          let chunk = '';
          for (const unit of units) {
            if (ctx.measureText(chunk + unit).width > maxWidth && chunk) {
              lines.push(chunk);
              chunk = unit;
            } else {
              chunk += unit;
            }
          }
          current = chunk;
        }
      }
    }
    if (current) lines.push(current);
  }

  return lines.length > 0 ? lines : [''];
}

function loadImageElement(src: string): Promise<HTMLImageElement | null> {
  if (!src) return Promise.resolve(null);
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function drawImageCover(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  x: number,
  y: number,
  w: number,
  h: number
): void {
  const imgRatio = img.naturalWidth / Math.max(1, img.naturalHeight);
  const boxRatio = w / Math.max(1, h);
  let sx = 0;
  let sy = 0;
  let sw = img.naturalWidth;
  let sh = img.naturalHeight;

  if (imgRatio > boxRatio) {
    sw = img.naturalHeight * boxRatio;
    sx = (img.naturalWidth - sw) / 2;
  } else {
    sh = img.naturalWidth / boxRatio;
    sy = (img.naturalHeight - sh) * 0.25; // Favor top/face framing for portraits
  }

  ctx.drawImage(img, sx, sy, sw, sh, x, y, w, h);
}

function drawImageContain(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  x: number,
  y: number,
  w: number,
  h: number
): void {
  const imgRatio = img.naturalWidth / Math.max(1, img.naturalHeight);
  const boxRatio = w / Math.max(1, h);
  let dw = w;
  let dh = h;
  let dx = x;
  let dy = y;
  if (imgRatio > boxRatio) {
    dh = w / imgRatio;
    dy = y + (h - dh);
  } else {
    dw = h * imgRatio;
    dx = x;
  }
  ctx.drawImage(img, dx, dy, dw, dh);
}

function uint8ArrayToBase64(bytes: Uint8Array): string {
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, Math.min(i + chunkSize, bytes.length));
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

function sanitizeFileName(raw: string, fallback: string): string {
  const cleaned = raw
    .replace(/[/\\:*?"<>|\r\n\t]+/g, ' ')
    .replace(/\s+/g, '_')
    .trim()
    .slice(0, 64);
  return cleaned || fallback;
}

function formatTodayDate(): string {
  const now = new Date();
  const dd = String(now.getDate()).padStart(2, '0');
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const yyyy = now.getFullYear();
  return `${dd}/${mm}/${yyyy}`;
}

export async function renderCvToPdfBytes(data: CvData): Promise<Uint8Array> {
  const templateMeta = getTemplateMeta(data.template);
  const isModern = data.template === 'modern';
  const isMinimal = data.template === 'minimal';

  const pageWidthPx = 1240;
  const pageHeightPx = 1754;
  const marginX = 72;
  const marginTop = 56;
  const marginBottom = 56;
  const contentWidth = pageWidthPx - marginX * 2;
  const fontFamily =
    '"Plus Jakarta Sans", "Noto Sans Bengali", system-ui, -apple-system, sans-serif';

  const brandColor = templateMeta.accent;
  const brandTint = templateMeta.tint;
  const inkDark = '#0F172A';
  const inkBody = '#1F2937';
  const inkMuted = '#475569';
  const ruleColor = '#CBD5E1';

  const [photoImg, sigImg] = await Promise.all([
    templateMeta.showsPhoto && data.photoDataUrl
      ? loadImageElement(data.photoDataUrl)
      : Promise.resolve(null),
    data.signatureImageDataUrl
      ? loadImageElement(data.signatureImageDataUrl)
      : Promise.resolve(null),
  ]);

  const presentAddr = getEffectivePresentAddress(data);
  const permanentAddr = getEffectivePermanentAddress(data);
  const allSkills = getAllSkills(data);

  const runDrawPass = (paginated: boolean) => {
    const canvases: HTMLCanvasElement[] = [];

    const createCanvasPage = (isFirstPage: boolean) => {
      const canvas = document.createElement('canvas');
      canvas.width = pageWidthPx;
      canvas.height = paginated ? pageHeightPx : 4200;
      const ctx = canvas.getContext('2d')!;
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      if (!isMinimal) {
        ctx.fillStyle = brandColor;
        ctx.fillRect(0, 0, pageWidthPx, isFirstPage ? 12 : 6);
      }

      canvases.push(canvas);
      return { canvas, ctx, y: marginTop };
    };

    let page = createCanvasPage(true);

    const ensureSpace = (needed: number) => {
      if (paginated && page.y + needed > pageHeightPx - marginBottom) {
        page = createCanvasPage(false);
      }
    };

    const drawTextLines = (
      text: string,
      opts: {
        font: string;
        color: string;
        lineHeight: number;
        x?: number;
        maxWidth?: number;
      }
    ) => {
      const x = opts.x ?? marginX;
      const maxW = opts.maxWidth ?? contentWidth;
      page.ctx.font = opts.font;
      const lines = wrapCanvasText(page.ctx, text, maxW);
      for (const line of lines) {
        ensureSpace(opts.lineHeight);
        page.ctx.font = opts.font;
        page.ctx.fillStyle = opts.color;
        page.ctx.fillText(line, x, page.y);
        page.y += opts.lineHeight;
      }
    };

    const drawTextLinesAt = (
      text: string,
      startY: number,
      opts: {
        font: string;
        color: string;
        lineHeight: number;
        x: number;
        maxWidth: number;
      }
    ): number => {
      let localY = startY;
      page.ctx.font = opts.font;
      const lines = wrapCanvasText(page.ctx, text, opts.maxWidth);
      for (const line of lines) {
        page.ctx.font = opts.font;
        page.ctx.fillStyle = opts.color;
        page.ctx.fillText(line, opts.x, localY);
        localY += opts.lineHeight;
      }
      return localY;
    };

    const drawSectionHeading = (title: string) => {
      ensureSpace(64);
      page.y += 14;

      if (isMinimal) {
        page.ctx.font = `700 17px ${fontFamily}`;
        page.ctx.fillStyle = inkDark;
        page.ctx.fillText(title, marginX, page.y);
        page.y += 8;
        page.ctx.fillStyle = inkDark;
        page.ctx.fillRect(marginX, page.y, contentWidth, 1.5);
        page.y += 22;
        return;
      }

      if (isModern) {
        page.ctx.fillStyle = brandTint;
        page.ctx.fillRect(marginX, page.y - 21, contentWidth, 30);
        page.ctx.fillStyle = brandColor;
        page.ctx.fillRect(marginX, page.y - 21, 5, 30);
        page.ctx.font = `700 17.5px ${fontFamily}`;
        page.ctx.fillStyle = brandColor;
        page.ctx.fillText(title, marginX + 16, page.y);
        page.y += 28;
        return;
      }

      page.ctx.fillStyle = brandColor;
      page.ctx.fillRect(marginX, page.y - 16, 4.5, 19);
      page.ctx.font = `700 17.5px ${fontFamily}`;
      page.ctx.fillStyle = brandColor;
      page.ctx.fillText(title, marginX + 14, page.y);
      page.y += 8;
      page.ctx.fillStyle = ruleColor;
      page.ctx.fillRect(marginX, page.y, contentWidth, 1.5);
      page.y += 22;
    };

    const drawStyledTable = (
      headers: string[],
      rows: string[][],
      ratios: number[],
      fontSize = 15.5
    ) => {
      const colWidths = ratios.map((r, i) =>
        i === ratios.length - 1
          ? contentWidth -
            ratios
              .slice(0, -1)
              .reduce((sum, prev) => sum + Math.round(contentWidth * prev), 0)
          : Math.round(contentWidth * r)
      );

      const allRows = [{ cells: headers, isHeader: true }, ...rows.map((cells) => ({ cells, isHeader: false }))];
      const cellPadX = 10;
      const cellPadY = 9;
      const rowLineH = fontSize + 7;

      for (let rIdx = 0; rIdx < allRows.length; rIdx += 1) {
        const row = allRows[rIdx];
        page.ctx.font = row.isHeader
          ? `700 ${fontSize}px ${fontFamily}`
          : `400 ${fontSize}px ${fontFamily}`;
        const wrappedCols = row.cells.map((cell, i) =>
          wrapCanvasText(page.ctx, cell, colWidths[i] - cellPadX * 2)
        );
        const maxLines = Math.max(1, ...wrappedCols.map((l) => l.length));
        const rowH = maxLines * rowLineH + cellPadY * 2;
        ensureSpace(rowH + 6);

        let curX = marginX;
        for (let i = 0; i < row.cells.length; i += 1) {
          const w = colWidths[i];
          if (row.isHeader) {
            page.ctx.fillStyle = isMinimal ? '#F3F4F6' : brandColor;
            page.ctx.fillRect(curX, page.y - 17, w, rowH);
          } else if (rIdx % 2 === 0) {
            page.ctx.fillStyle = brandTint;
            page.ctx.fillRect(curX, page.y - 17, w, rowH);
          }

          page.ctx.strokeStyle = row.isHeader && !isMinimal ? brandColor : '#CBD5E1';
          page.ctx.lineWidth = 1;
          page.ctx.strokeRect(curX, page.y - 17, w, rowH);

          page.ctx.font = row.isHeader
            ? `700 ${fontSize}px ${fontFamily}`
            : `400 ${fontSize}px ${fontFamily}`;
          page.ctx.fillStyle = row.isHeader && !isMinimal ? '#FFFFFF' : inkBody;
          wrappedCols[i].forEach((line, lineIdx) => {
            page.ctx.fillText(line, curX + cellPadX, page.y + cellPadY - 3 + lineIdx * rowLineH);
          });
          curX += w;
        }
        page.y += rowH;
      }
      page.y += 6;
    };

    // --- HEADER ---
    const photoW = 136;
    const photoH = 166;
    const showPhotoBox = templateMeta.showsPhoto && Boolean(photoImg);
    const headerTextMaxW = showPhotoBox ? contentWidth - photoW - 36 : contentWidth;
    const headerTopY = page.y;

    if (isModern) {
      page.ctx.fillStyle = brandTint;
      page.ctx.fillRect(0, 12, pageWidthPx, 198);
      page.y = headerTopY + 10;
    }

    if (data.template === 'classic') {
      page.ctx.font = `700 13.5px ${fontFamily}`;
      page.ctx.fillStyle = brandColor;
      page.ctx.fillText('CURRICULUM VITAE', marginX, page.y);
      page.y += 30;
    }

    const displayName = (data.fullName.trim() || 'YOUR FULL NAME').toUpperCase();
    page.ctx.font = `800 32px ${fontFamily}`;
    const nameLines = wrapCanvasText(page.ctx, displayName, headerTextMaxW);
    for (const line of nameLines) {
      page.ctx.fillStyle = inkDark;
      page.ctx.fillText(line, marginX, page.y);
      page.y += 38;
    }

    if (data.targetPosition.trim()) {
      page.y -= 2;
      drawTextLines(data.targetPosition.trim(), {
        font: `600 19px ${fontFamily}`,
        color: isMinimal ? inkMuted : brandColor,
        lineHeight: 27,
        maxWidth: headerTextMaxW,
      });
    }

    page.y += 4;
    if (presentAddr) {
      drawTextLines(`Address: ${presentAddr}`, {
        font: `400 16px ${fontFamily}`,
        color: inkMuted,
        lineHeight: 23,
        maxWidth: headerTextMaxW,
      });
    }
    if (data.phone.trim()) {
      drawTextLines(`Mobile: ${data.phone.trim()}`, {
        font: `500 16px ${fontFamily}`,
        color: inkBody,
        lineHeight: 23,
        maxWidth: headerTextMaxW,
      });
    }
    if (data.email.trim()) {
      drawTextLines(`Email: ${data.email.trim()}`, {
        font: `400 16px ${fontFamily}`,
        color: inkBody,
        lineHeight: 23,
        maxWidth: headerTextMaxW,
      });
    }
    if (data.portfolioLink.trim()) {
      drawTextLines(`Portfolio / LinkedIn: ${data.portfolioLink.trim()}`, {
        font: `500 15.5px ${fontFamily}`,
        color: isMinimal ? inkMuted : brandColor,
        lineHeight: 22,
        maxWidth: headerTextMaxW,
      });
    }

    if (showPhotoBox && photoImg) {
      const px = pageWidthPx - marginX - photoW;
      const py = headerTopY - 6;
      page.ctx.fillStyle = '#FFFFFF';
      page.ctx.fillRect(px - 4, py - 4, photoW + 8, photoH + 8);
      drawImageCover(page.ctx, photoImg, px, py, photoW, photoH);
      page.ctx.strokeStyle = isModern ? brandColor : '#94A3B8';
      page.ctx.lineWidth = 2;
      page.ctx.strokeRect(px - 2, py - 2, photoW + 4, photoH + 4);
      page.y = Math.max(page.y, py + photoH + 14);
    } else {
      page.y += 10;
    }

    if (isModern) {
      page.y = Math.max(page.y, 222);
    }
    page.ctx.fillStyle = isMinimal ? '#111827' : brandColor;
    page.ctx.fillRect(marginX, page.y, contentWidth, 2.5);
    page.y += 14;

    // --- CAREER OBJECTIVE ---
    drawSectionHeading('CAREER OBJECTIVE');
    drawTextLines(data.careerObjective.trim() || DEFAULT_CAREER_OBJECTIVE, {
      font: `400 16.5px ${fontFamily}`,
      color: inkBody,
      lineHeight: 25,
    });

    // --- EDUCATIONAL QUALIFICATIONS ---
    const validEducations = data.educations.filter(
      (e) =>
        e.qualification.trim() ||
        (e.groupOrMajor || '').trim() ||
        e.institution.trim() ||
        e.board.trim() ||
        e.year.trim() ||
        e.result.trim()
    );
    if (validEducations.length > 0) {
      drawSectionHeading('EDUCATIONAL QUALIFICATIONS');
      drawStyledTable(
        ['Exam', 'Group / Major', 'Institution', 'Board / Univ.', 'Year', 'Result'],
        validEducations.map((e) => [
          e.qualification.trim() || '—',
          (e.groupOrMajor || '').trim() || '—',
          e.institution.trim() || '—',
          e.board.trim() || '—',
          e.year.trim() || '—',
          e.result.trim() || '—',
        ]),
        [0.14, 0.17, 0.27, 0.17, 0.1, 0.15],
        15
      );
    }

    // --- WORK EXPERIENCE ---
    drawSectionHeading('WORK EXPERIENCE');
    const filledExps = data.experiences.filter(
      (x) =>
        x.jobTitle.trim() ||
        x.company.trim() ||
        x.duration.trim() ||
        x.responsibility.trim() ||
        x.achievements.trim()
    );
    if (data.isFresher || filledExps.length === 0) {
      drawTextLines(FRESHER_EXPERIENCE_TEXT, {
        font: `400 16.5px ${fontFamily}`,
        color: inkBody,
        lineHeight: 24,
      });
    } else {
      for (const exp of filledExps) {
        ensureSpace(64);
        const roleTitle = exp.jobTitle.trim() || 'Position';
        const duration = exp.duration.trim();
        page.ctx.font = `700 17.5px ${fontFamily}`;
        page.ctx.fillStyle = inkDark;
        page.ctx.fillText(roleTitle, marginX, page.y);
        if (duration) {
          page.ctx.font = `600 15.5px ${fontFamily}`;
          page.ctx.fillStyle = isMinimal ? inkMuted : brandColor;
          const durW = page.ctx.measureText(duration).width;
          page.ctx.fillText(duration, pageWidthPx - marginX - durW, page.y);
        }
        page.y += 23;
        if (exp.company.trim()) {
          drawTextLines(exp.company.trim(), {
            font: `600 16px ${fontFamily}`,
            color: inkMuted,
            lineHeight: 22,
          });
        }
        if (exp.responsibility.trim()) {
          drawTextLines(`•  ${exp.responsibility.trim()}`, {
            font: `400 16px ${fontFamily}`,
            color: inkBody,
            lineHeight: 23,
            x: marginX + 12,
            maxWidth: contentWidth - 12,
          });
        }
        if (exp.achievements.trim()) {
          drawTextLines(`•  ${exp.achievements.trim()}`, {
            font: `400 16px ${fontFamily}`,
            color: inkBody,
            lineHeight: 23,
            x: marginX + 12,
            maxWidth: contentWidth - 12,
          });
        }
        page.y += 6;
      }
    }

    // --- SKILLS ---
    if (allSkills.length > 0) {
      drawSectionHeading('KEY SKILLS & COMPUTER LITERACY');
      const colGap = 36;
      const colW = Math.floor((contentWidth - colGap) / 2);
      for (let i = 0; i < allSkills.length; i += 2) {
        const leftSkill = allSkills[i];
        const rightSkill = allSkills[i + 1] || '';
        page.ctx.font = `500 16px ${fontFamily}`;
        const leftLines = wrapCanvasText(page.ctx, leftSkill, colW - 18);
        const rightLines = rightSkill ? wrapCanvasText(page.ctx, rightSkill, colW - 18) : [];
        const rowLines = Math.max(leftLines.length, rightLines.length);
        ensureSpace(rowLines * 24 + 4);

        page.ctx.fillStyle = isMinimal ? inkDark : brandColor;
        page.ctx.beginPath();
        page.ctx.arc(marginX + 5, page.y - 5, 3, 0, Math.PI * 2);
        page.ctx.fill();
        page.ctx.fillStyle = inkBody;
        leftLines.forEach((l, idx) => page.ctx.fillText(l, marginX + 16, page.y + idx * 24));

        if (rightSkill) {
          page.ctx.fillStyle = isMinimal ? inkDark : brandColor;
          page.ctx.beginPath();
          page.ctx.arc(marginX + colW + colGap + 5, page.y - 5, 3, 0, Math.PI * 2);
          page.ctx.fill();
          page.ctx.fillStyle = inkBody;
          rightLines.forEach((l, idx) =>
            page.ctx.fillText(l, marginX + colW + colGap + 16, page.y + idx * 24)
          );
        }
        page.y += rowLines * 24;
      }
      page.y += 4;
    }

    // --- TRAINING & CERTIFICATION ---
    const validTrainings = (data.trainings || []).filter(
      (t) =>
        t.courseName.trim() || t.institution.trim() || t.duration.trim() || t.year.trim()
    );
    if (validTrainings.length > 0) {
      drawSectionHeading('TRAINING & CERTIFICATION');
      drawStyledTable(
        ['Training / Course Name', 'Institution', 'Duration', 'Year'],
        validTrainings.map((t) => [
          t.courseName.trim() || '—',
          t.institution.trim() || '—',
          t.duration.trim() || '—',
          t.year.trim() || '—',
        ]),
        [0.38, 0.34, 0.16, 0.12],
        15
      );
    }

    // --- PROJECTS & ACHIEVEMENTS ---
    const projectLines = data.projects.map((p) => p.trim()).filter(Boolean);
    if (projectLines.length > 0 || data.certificates.trim()) {
      drawSectionHeading('PROJECTS & ACHIEVEMENTS');
      for (const proj of projectLines) {
        drawTextLines(`•  ${proj}`, {
          font: `400 16px ${fontFamily}`,
          color: inkBody,
          lineHeight: 23,
          x: marginX + 10,
          maxWidth: contentWidth - 10,
        });
      }
      if (data.certificates.trim()) {
        drawTextLines(`•  Awards / Certificates: ${data.certificates.trim()}`, {
          font: `400 16px ${fontFamily}`,
          color: inkBody,
          lineHeight: 23,
          x: marginX + 10,
          maxWidth: contentWidth - 10,
        });
      }
    }

    // --- LANGUAGE PROFICIENCY MATRIX ---
    const validLanguages = (data.languages || []).filter((l) => l.language.trim());
    if (validLanguages.length > 0) {
      drawSectionHeading('LANGUAGE PROFICIENCY');
      drawStyledTable(
        ['Language', 'Reading', 'Writing', 'Speaking'],
        validLanguages.map((l) => [l.language.trim(), l.reading, l.writing, l.speaking]),
        [0.34, 0.22, 0.22, 0.22],
        15
      );
    }

    // --- PERSONAL INFORMATION ---
    const personalRows: [string, string][] = [
      ["Father's Name", data.fathersName.trim()],
      ["Mother's Name", data.mothersName.trim()],
      ['Date of Birth', data.dateOfBirth.trim()],
      ['Gender', data.gender.trim()],
      ['Marital Status', data.maritalStatus.trim()],
      ['Nationality', data.nationality.trim()],
      ['Religion', data.religion.trim()],
      ['Blood Group', data.bloodGroup.trim()],
      ['NID / Birth Reg.', data.nidNumber.trim()],
      ['Home District', data.homeDistrict.trim()],
      ['Present Address', presentAddr],
      ['Permanent Address', permanentAddr],
    ].filter(([, val]) => Boolean(val)) as [string, string][];

    if (personalRows.length > 0) {
      drawSectionHeading('PERSONAL INFORMATION');
      const labelColW = 220;
      const valX = marginX + labelColW + 18;
      const valMaxW = contentWidth - labelColW - 18;

      for (const [label, val] of personalRows) {
        page.ctx.font = `400 16px ${fontFamily}`;
        const valLines = wrapCanvasText(page.ctx, val, valMaxW);
        ensureSpace(valLines.length * 23 + 4);

        page.ctx.font = `600 16px ${fontFamily}`;
        page.ctx.fillStyle = inkDark;
        page.ctx.fillText(label, marginX, page.y);
        page.ctx.fillText(':', marginX + labelColW, page.y);

        const endY = drawTextLinesAt(val, page.y, {
          font: `400 16px ${fontFamily}`,
          color: inkBody,
          lineHeight: 23,
          x: valX,
          maxWidth: valMaxW,
        });
        page.y = endY + 2;
      }
      page.y += 4;
    }

    // --- INTERESTS ---
    if (data.interests.length > 0) {
      drawSectionHeading('INTERESTS');
      drawTextLines(data.interests.join('   •   '), {
        font: `400 16px ${fontFamily}`,
        color: inkBody,
        lineHeight: 23,
      });
    }

    // --- REFERENCES ---
    drawSectionHeading('REFERENCES');
    const validRefs = (data.references || []).filter(
      (r) =>
        r.name.trim() ||
        r.designation.trim() ||
        r.organization.trim() ||
        r.phone.trim() ||
        r.email.trim()
    );
    if (data.referencesAvailableOnRequest || validRefs.length === 0) {
      drawTextLines('Available upon request.', {
        font: `400 16px ${fontFamily}`,
        color: inkBody,
        lineHeight: 23,
      });
    } else {
      const colGap = 44;
      const colW = Math.floor((contentWidth - colGap) / 2);
      for (let i = 0; i < validRefs.length; i += 2) {
        ensureSpace(120);
        const startY = page.y;
        const drawRef = (r: (typeof validRefs)[number], x: number): number => {
          let y = startY;
          page.ctx.font = `700 16.5px ${fontFamily}`;
          page.ctx.fillStyle = inkDark;
          y = drawTextLinesAt(r.name.trim() || 'Reference', y, {
            font: `700 16.5px ${fontFamily}`,
            color: inkDark,
            lineHeight: 23,
            x,
            maxWidth: colW,
          });
          if (r.designation.trim()) {
            y = drawTextLinesAt(r.designation.trim(), y, {
              font: `500 15.5px ${fontFamily}`,
              color: inkBody,
              lineHeight: 22,
              x,
              maxWidth: colW,
            });
          }
          if (r.organization.trim()) {
            y = drawTextLinesAt(r.organization.trim(), y, {
              font: `400 15.5px ${fontFamily}`,
              color: inkMuted,
              lineHeight: 22,
              x,
              maxWidth: colW,
            });
          }
          if (r.relation.trim()) {
            y = drawTextLinesAt(`Relation: ${r.relation.trim()}`, y, {
              font: `400 15px ${fontFamily}`,
              color: inkMuted,
              lineHeight: 21,
              x,
              maxWidth: colW,
            });
          }
          if (r.phone.trim()) {
            y = drawTextLinesAt(`Mobile: ${r.phone.trim()}`, y, {
              font: `500 15px ${fontFamily}`,
              color: inkBody,
              lineHeight: 21,
              x,
              maxWidth: colW,
            });
          }
          if (r.email.trim()) {
            y = drawTextLinesAt(`Email: ${r.email.trim()}`, y, {
              font: `400 15px ${fontFamily}`,
              color: inkBody,
              lineHeight: 21,
              x,
              maxWidth: colW,
            });
          }
          return y;
        };

        const leftEnd = drawRef(validRefs[i], marginX);
        const rightEnd = validRefs[i + 1]
          ? drawRef(validRefs[i + 1], marginX + colW + colGap)
          : leftEnd;
        page.y = Math.max(leftEnd, rightEnd) + 8;
      }
    }

    // --- DECLARATION & SIGNATURE ---
    drawSectionHeading('DECLARATION');
    drawTextLines(data.declarationText.trim() || DEFAULT_DECLARATION, {
      font: `400 16px ${fontFamily}`,
      color: inkBody,
      lineHeight: 24,
    });

    ensureSpace(120);
    page.y += sigImg ? 18 : 42;
    const sigBaseY = page.y;

    if (sigImg) {
      drawImageContain(page.ctx, sigImg, marginX, sigBaseY, 190, 62);
      page.y = sigBaseY + 68;
    } else if (data.signatureText.trim()) {
      page.ctx.font = `italic 600 22px Georgia, serif`;
      page.ctx.fillStyle = inkDark;
      page.ctx.fillText(data.signatureText.trim(), marginX, sigBaseY + 12);
      page.y = sigBaseY + 22;
    }

    page.ctx.strokeStyle = '#64748B';
    page.ctx.lineWidth = 1.5;
    page.ctx.beginPath();
    page.ctx.moveTo(marginX, page.y);
    page.ctx.lineTo(marginX + 220, page.y);
    page.ctx.stroke();

    const dateStr = data.declarationDate.trim() || formatTodayDate();
    page.ctx.font = `600 16px ${fontFamily}`;
    page.ctx.fillStyle = inkDark;
    const dateLabel = `Date: ${dateStr}`;
    const dateW = page.ctx.measureText(dateLabel).width;
    page.ctx.fillText(dateLabel, pageWidthPx - marginX - dateW, page.y);

    page.y += 22;
    page.ctx.font = `600 15.5px ${fontFamily}`;
    page.ctx.fillStyle = inkMuted;
    page.ctx.fillText('Signature', marginX, page.y);
    if (data.fullName.trim()) {
      page.y += 20;
      page.ctx.font = `600 15.5px ${fontFamily}`;
      page.ctx.fillStyle = inkDark;
      page.ctx.fillText(data.fullName.trim(), marginX, page.y);
    }
    page.y += 16;

    return { canvases, finalY: page.y };
  };

  // First pass: fit cleanly on 1 page if reasonably close, otherwise paginate gracefully
  const singlePass = runDrawPass(false);
  const maxOnePageBottom = pageHeightPx - marginBottom;
  const maxGentleScaleBottom = 1930;

  let outputPages: HTMLCanvasElement[];

  if (singlePass.finalY <= maxGentleScaleBottom) {
    const finalCanvas = document.createElement('canvas');
    finalCanvas.width = pageWidthPx;
    finalCanvas.height = pageHeightPx;
    const fCtx = finalCanvas.getContext('2d')!;
    fCtx.fillStyle = '#FFFFFF';
    fCtx.fillRect(0, 0, pageWidthPx, pageHeightPx);
    fCtx.imageSmoothingEnabled = true;
    fCtx.imageSmoothingQuality = 'high';

    if (singlePass.finalY <= maxOnePageBottom) {
      fCtx.drawImage(
        singlePass.canvases[0],
        0,
        0,
        pageWidthPx,
        pageHeightPx,
        0,
        0,
        pageWidthPx,
        pageHeightPx
      );
    } else {
      const contentH = singlePass.finalY - marginTop;
      const availableH = pageHeightPx - marginTop - marginBottom;
      const scale = availableH / contentH;
      const scaledW = pageWidthPx * scale;
      const offsetX = (pageWidthPx - scaledW) / 2;

      if (!isMinimal) {
        fCtx.fillStyle = brandColor;
        fCtx.fillRect(0, 0, pageWidthPx, 12);
      }

      fCtx.drawImage(
        singlePass.canvases[0],
        0,
        marginTop,
        pageWidthPx,
        contentH,
        offsetX,
        marginTop,
        scaledW,
        availableH
      );
    }
    outputPages = [finalCanvas];
  } else {
    const multiPass = runDrawPass(true);
    outputPages = multiPass.canvases;
    if (outputPages.length > 1) {
      const total = outputPages.length;
      outputPages.forEach((canvas, idx) => {
        const ctx = canvas.getContext('2d')!;
        ctx.fillStyle = '#94A3B8';
        ctx.font = `500 15px ${fontFamily}`;
        const footer = `Page ${idx + 1} of ${total}`;
        const w = ctx.measureText(footer).width;
        ctx.fillText(footer, pageWidthPx - marginX - w, pageHeightPx - 26);
      });
    }
  }

  const pdf = new jsPDF({
    orientation: 'portrait',
    unit: 'pt',
    format: 'a4',
    compress: true,
  });

  outputPages.forEach((canvas, idx) => {
    if (idx > 0) pdf.addPage();
    const imgData = canvas.toDataURL('image/jpeg', 0.94);
    pdf.addImage(imgData, 'JPEG', 0, 0, 595.28, 841.89);
  });

  const buffer = pdf.output('arraybuffer');
  return new Uint8Array(buffer);
}

export async function generateAndDownloadCvPdf(
  data: CvData,
  options?: { destination?: 'device' | 'drive' }
): Promise<{
  fileName: string;
  mode: 'shared' | 'saved' | 'downloaded' | 'drive';
  savedToDocuments: boolean;
}> {
  if (options?.destination === 'drive') {
    await ensureDriveAccessToken();
  }

  const baseName = sanitizeFileName(data.fullName, 'Curriculum_Vitae');
  const fileName = `${baseName}_CV.pdf`;
  const pdfBytes = await renderCvToPdfBytes(data);

  if (options?.destination === 'drive') {
    const uploaded = await uploadFileToGoogleDrive({
      fileName,
      mimeType: 'application/pdf',
      data: pdfBytes,
      folderName: 'Note',
    });
    const driveUrl = getDriveFallbackUrl(uploaded.webViewLink, uploaded.fileId);
    emitPdfDownloadComplete({
      id: `cv-pdf-${Date.now()}`,
      fileName,
      mode: 'drive',
      mimeType: 'application/pdf',
      sourceLabel: 'CV PDF',
      bytes: pdfBytes,
      driveUrl,
      driveFileId: uploaded.fileId,
    });
    void notifyPdfDownloadComplete({
      fileName,
      mode: 'drive',
      mimeType: 'application/pdf',
      driveUrl,
    });
    return { fileName, mode: 'drive', savedToDocuments: false };
  }

  if (Capacitor.isNativePlatform()) {
    const base64Data = uint8ArrayToBase64(pdfBytes);

    let savedToDocuments = false;
    let savedUri: string | undefined;
    try {
      const written = await Filesystem.writeFile({
        path: `Note/${fileName}`,
        data: base64Data,
        directory: Directory.Documents,
        recursive: true,
      });
      savedToDocuments = true;
      savedUri = written.uri;
    } catch {
      // Cache + Share fallback across Android versions
    }

    if (savedToDocuments) {
      emitPdfDownloadComplete({
        id: `cv-pdf-${Date.now()}`,
        fileName,
        mode: 'saved',
        mimeType: 'application/pdf',
        sourceLabel: 'CV PDF',
        bytes: pdfBytes,
        fileUri: savedUri,
      });
      void notifyPdfDownloadComplete({
        fileName,
        mode: 'saved',
        mimeType: 'application/pdf',
        fileUri: savedUri,
      });
      return { fileName, mode: 'saved', savedToDocuments: true };
    }

    const cached = await Filesystem.writeFile({
      path: fileName,
      data: base64Data,
      directory: Directory.Cache,
      recursive: true,
    });

    await Share.share({
      title: `${data.fullName.trim() || 'Curriculum Vitae'} CV`,
      files: [cached.uri],
      dialogTitle: `Save ${fileName}`,
    });

    emitPdfDownloadComplete({
      id: `cv-pdf-${Date.now()}`,
      fileName,
      mode: 'shared',
      mimeType: 'application/pdf',
      sourceLabel: 'CV PDF',
      bytes: pdfBytes,
      fileUri: cached.uri,
    });
    void notifyPdfDownloadComplete({
      fileName,
      mode: 'shared',
      mimeType: 'application/pdf',
      fileUri: cached.uri,
    });

    return { fileName, mode: 'shared', savedToDocuments: false };
  }

  const copy = new Uint8Array(pdfBytes.byteLength);
  copy.set(pdfBytes);
  const blob = new Blob([copy.buffer], { type: 'application/pdf' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  emitPdfDownloadComplete({
    id: `cv-pdf-${Date.now()}`,
    fileName,
    mode: 'downloaded',
    mimeType: 'application/pdf',
    sourceLabel: 'CV PDF',
    bytes: pdfBytes,
  });
  return { fileName, mode: 'downloaded', savedToDocuments: false };
}
