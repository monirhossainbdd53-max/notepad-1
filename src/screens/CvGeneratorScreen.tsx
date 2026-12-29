import React, { useEffect, useRef, useState } from 'react';
import {
  Briefcase,
  Camera,
  Check,
  ChevronLeft,
  Download,
  Eye,
  FileText,
  Loader2,
  PenLine,
  PenTool,
  Plus,
  RotateCcw,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { NavigationShell } from '../components/NavigationShell';
import { SignaturePadModal } from '../components/SignaturePadModal';
import { useNotes } from '../context/NotesContext';
import { CV_GENERATION_FOLDER_ID } from '../data/initialData';
import {
  CAREER_OBJECTIVE_PRESETS,
  CV_BLOOD_GROUPS,
  CV_EXAM_OPTIONS,
  CV_INTEREST_OPTIONS,
  CV_LANGUAGE_LEVELS,
  CV_RELIGIONS,
  CV_SKILL_OPTIONS,
  CV_TEMPLATE_OPTIONS,
  DEFAULT_CAREER_OBJECTIVE,
  DEFAULT_DECLARATION,
  FRESHER_EXPERIENCE_TEXT,
  buildCvNoteHtml,
  createDefaultCvData,
  generateAndDownloadCvPdf,
  getAllSkills,
  getEffectivePermanentAddress,
  getEffectivePresentAddress,
  getTemplateMeta,
  loadCvDraft,
  saveCvDraft,
} from '../services/cvGeneratorService';
import {
  CvData,
  CvEducationEntry,
  CvExperienceEntry,
  CvLanguageEntry,
  CvLanguageProficiency,
  CvReferenceEntry,
  CvTrainingEntry,
} from '../types/notes';
import { readAndCompressImage } from '../utils/noteHelpers';

function makeRowId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

function getTodayFormatted(): string {
  const now = new Date();
  const dd = String(now.getDate()).padStart(2, '0');
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const yyyy = now.getFullYear();
  return `${dd}/${mm}/${yyyy}`;
}

export function CvGeneratorScreen() {
  const { account, goBack, showToast, activeNotes, createNote, updateNote } = useNotes();
  const isGuest = account.isGuest !== false;

  const [cv, setCv] = useState<CvData>(() => loadCvDraft());
  const [viewMode, setViewMode] = useState<'edit' | 'preview'>('edit');
  const [isGenerating, setIsGenerating] = useState(false);
  const [resetConfirmOpen, setResetConfirmOpen] = useState(false);
  const [signaturePadOpen, setSignaturePadOpen] = useState(false);
  const [customSkillInput, setCustomSkillInput] = useState('');

  const photoInputRef = useRef<HTMLInputElement>(null);
  const sigInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    saveCvDraft(cv);
  }, [cv]);

  const updateField = <K extends keyof CvData>(key: K, value: CvData[K]) => {
    setCv((prev) => ({ ...prev, [key]: value }));
  };

  const handlePhotoSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const dataUrl = await readAndCompressImage(file);
      updateField('photoDataUrl', dataUrl);
    } catch {
      showToast('Could not load photo', 'danger');
    }
  };

  const handleSigUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const dataUrl = await readAndCompressImage(file);
      updateField('signatureImageDataUrl', dataUrl);
    } catch {
      showToast('Could not load signature image', 'danger');
    }
  };

  const updateEducation = (
    id: string,
    field: keyof Omit<CvEducationEntry, 'id'>,
    value: string
  ) => {
    setCv((prev) => ({
      ...prev,
      educations: prev.educations.map((row) =>
        row.id === id ? { ...row, [field]: value } : row
      ),
    }));
  };

  const addEducationRow = () => {
    setCv((prev) => ({
      ...prev,
      educations: [
        ...prev.educations,
        {
          id: makeRowId('edu'),
          qualification: '',
          groupOrMajor: '',
          institution: '',
          board: '',
          year: '',
          result: '',
        },
      ],
    }));
  };

  const removeEducationRow = (id: string) => {
    setCv((prev) => {
      if (prev.educations.length <= 1) return prev;
      return { ...prev, educations: prev.educations.filter((row) => row.id !== id) };
    });
  };

  const toggleSkill = (skill: string) => {
    setCv((prev) => {
      const exists = prev.skills.includes(skill);
      return {
        ...prev,
        skills: exists ? prev.skills.filter((s) => s !== skill) : [...prev.skills, skill],
      };
    });
  };

  const addCustomSkill = () => {
    const cleaned = customSkillInput.trim();
    if (!cleaned) return;
    setCv((prev) => {
      if (
        prev.customSkills.some((s) => s.toLowerCase() === cleaned.toLowerCase()) ||
        prev.skills.some((s) => s.toLowerCase() === cleaned.toLowerCase())
      ) {
        return prev;
      }
      return { ...prev, customSkills: [...prev.customSkills, cleaned] };
    });
    setCustomSkillInput('');
  };

  const removeCustomSkill = (skill: string) => {
    setCv((prev) => ({
      ...prev,
      customSkills: prev.customSkills.filter((s) => s !== skill),
    }));
  };

  const updateExperience = (
    id: string,
    field: keyof Omit<CvExperienceEntry, 'id'>,
    value: string
  ) => {
    setCv((prev) => ({
      ...prev,
      experiences: prev.experiences.map((exp) =>
        exp.id === id ? { ...exp, [field]: value } : exp
      ),
    }));
  };

  const addExperience = () => {
    setCv((prev) => ({
      ...prev,
      isFresher: false,
      experiences: [
        ...prev.experiences,
        {
          id: makeRowId('exp'),
          jobTitle: '',
          company: '',
          duration: '',
          responsibility: '',
          achievements: '',
        },
      ],
    }));
  };

  const removeExperience = (id: string) => {
    setCv((prev) => {
      if (prev.experiences.length <= 1) return prev;
      return { ...prev, experiences: prev.experiences.filter((exp) => exp.id !== id) };
    });
  };

  const updateTraining = (
    id: string,
    field: keyof Omit<CvTrainingEntry, 'id'>,
    value: string
  ) => {
    setCv((prev) => ({
      ...prev,
      trainings: prev.trainings.map((t) => (t.id === id ? { ...t, [field]: value } : t)),
    }));
  };

  const addTraining = () => {
    setCv((prev) => ({
      ...prev,
      trainings: [
        ...prev.trainings,
        { id: makeRowId('trn'), courseName: '', institution: '', duration: '', year: '' },
      ],
    }));
  };

  const removeTraining = (id: string) => {
    setCv((prev) => {
      if (prev.trainings.length <= 1) return prev;
      return { ...prev, trainings: prev.trainings.filter((t) => t.id !== id) };
    });
  };

  const updateProject = (idx: number, value: string) => {
    setCv((prev) => ({
      ...prev,
      projects: prev.projects.map((p, i) => (i === idx ? value : p)),
    }));
  };

  const addProject = () => {
    setCv((prev) => ({ ...prev, projects: [...prev.projects, ''] }));
  };

  const removeProject = (idx: number) => {
    setCv((prev) => {
      if (prev.projects.length <= 1) return prev;
      return { ...prev, projects: prev.projects.filter((_, i) => i !== idx) };
    });
  };

  const updateLanguage = (
    id: string,
    field: keyof Omit<CvLanguageEntry, 'id'>,
    value: string
  ) => {
    setCv((prev) => ({
      ...prev,
      languages: prev.languages.map((l) =>
        l.id === id
          ? {
              ...l,
              [field]:
                field === 'language' ? value : (value as CvLanguageProficiency),
            }
          : l
      ),
    }));
  };

  const addLanguage = () => {
    setCv((prev) => ({
      ...prev,
      languages: [
        ...prev.languages,
        {
          id: makeRowId('lang'),
          language: '',
          reading: 'Medium',
          writing: 'Medium',
          speaking: 'Medium',
        },
      ],
    }));
  };

  const removeLanguage = (id: string) => {
    setCv((prev) => {
      if (prev.languages.length <= 1) return prev;
      return { ...prev, languages: prev.languages.filter((l) => l.id !== id) };
    });
  };

  const updateReference = (
    id: string,
    field: keyof Omit<CvReferenceEntry, 'id'>,
    value: string
  ) => {
    setCv((prev) => ({
      ...prev,
      references: prev.references.map((r) => (r.id === id ? { ...r, [field]: value } : r)),
    }));
  };

  const addReference = () => {
    setCv((prev) => ({
      ...prev,
      referencesAvailableOnRequest: false,
      references: [
        ...prev.references,
        {
          id: makeRowId('ref'),
          name: '',
          designation: '',
          organization: '',
          relation: '',
          phone: '',
          email: '',
        },
      ],
    }));
  };

  const removeReference = (id: string) => {
    setCv((prev) => {
      if (prev.references.length <= 1) return prev;
      return { ...prev, references: prev.references.filter((r) => r.id !== id) };
    });
  };

  const toggleInterest = (interest: string) => {
    setCv((prev) => {
      const exists = prev.interests.includes(interest);
      return {
        ...prev,
        interests: exists
          ? prev.interests.filter((item) => item !== interest)
          : [...prev.interests, interest],
      };
    });
  };

  const handleGeneratePdf = async () => {
    if (isGenerating) return;
    if (!cv.fullName.trim()) {
      showToast('Please enter your full name first', 'danger');
      setViewMode('edit');
      return;
    }

    setIsGenerating(true);
    try {
      const noteTitle = `${cv.fullName.trim()} — CV`;
      const noteContent = buildCvNoteHtml(cv);
      const existingCvNote = activeNotes.find(
        (n) => n.folderId === CV_GENERATION_FOLDER_ID && n.title === noteTitle
      );

      if (existingCvNote) {
        updateNote(existingCvNote.id, { title: noteTitle, content: noteContent });
      } else {
        createNote({
          title: noteTitle,
          content: noteContent,
          folderId: CV_GENERATION_FOLDER_ID,
        });
      }

      await generateAndDownloadCvPdf(cv, {
        destination: isGuest ? 'device' : 'drive',
      });
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Could not generate CV PDF. Please try again.',
        'danger'
      );
    } finally {
      setIsGenerating(false);
    }
  };

  const inputClass =
    'w-full min-h-[42px] rounded-xl border border-[var(--divider)] bg-[var(--bg-canvas)] px-3.5 py-2 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-secondary)]/75 focus:outline-none focus:border-[var(--accent-primary)] transition-colors';

  const selectClass =
    'w-full min-h-[42px] rounded-xl border border-[var(--divider)] bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-primary)] transition-colors';

  const cardClass =
    'rounded-2xl bg-[var(--bg-card)] border border-[var(--divider)] p-4 sm:p-5 space-y-3';

  const templateMeta = getTemplateMeta(cv.template);
  const isModern = cv.template === 'modern';
  const isMinimal = cv.template === 'minimal';
  const presentAddr = getEffectivePresentAddress(cv);
  const permanentAddr = getEffectivePermanentAddress(cv);
  const allSkills = getAllSkills(cv);

  const filledEducations = cv.educations.filter(
    (e) =>
      e.qualification.trim() ||
      (e.groupOrMajor || '').trim() ||
      e.institution.trim() ||
      e.board.trim() ||
      e.year.trim() ||
      e.result.trim()
  );

  const filledExperiences = cv.experiences.filter(
    (x) =>
      x.jobTitle.trim() ||
      x.company.trim() ||
      x.duration.trim() ||
      x.responsibility.trim() ||
      x.achievements.trim()
  );

  const filledTrainings = cv.trainings.filter(
    (t) =>
      t.courseName.trim() || t.institution.trim() || t.duration.trim() || t.year.trim()
  );

  const filledProjects = cv.projects.map((p) => p.trim()).filter(Boolean);
  const filledLanguages = cv.languages.filter((l) => l.language.trim());
  const filledReferences = cv.references.filter(
    (r) =>
      r.name.trim() ||
      r.designation.trim() ||
      r.organization.trim() ||
      r.phone.trim() ||
      r.email.trim()
  );

  const previewHeadingClass = isMinimal
    ? 'text-xs sm:text-[13px] font-bold uppercase tracking-wider text-[#0F172A] border-b-[1.5px] border-[#0F172A] pb-1'
    : isModern
    ? 'flex items-center gap-2 text-xs sm:text-[13px] font-bold uppercase tracking-wider px-2.5 py-1.5 border-l-4'
    : 'flex items-center gap-2 text-xs sm:text-[13px] font-bold uppercase tracking-wider border-b border-[#CBD5E1] pb-1.5';

  const renderPreviewHeading = (title: string) => (
    <h3
      className={previewHeadingClass}
      style={
        isMinimal
          ? undefined
          : isModern
          ? {
              color: templateMeta.accent,
              backgroundColor: templateMeta.tint,
              borderLeftColor: templateMeta.accent,
            }
          : { color: templateMeta.accent }
      }
    >
      {cv.template === 'classic' && (
        <span
          className="inline-block h-3.5 w-1 rounded-xs shrink-0"
          style={{ backgroundColor: templateMeta.accent }}
        />
      )}
      {title}
    </h3>
  );

  const personalPreviewRows: [string, string][] = [
    ["Father's Name", cv.fathersName.trim()],
    ["Mother's Name", cv.mothersName.trim()],
    ['Date of Birth', cv.dateOfBirth.trim()],
    ['Gender', cv.gender.trim()],
    ['Marital Status', cv.maritalStatus.trim()],
    ['Nationality', cv.nationality.trim()],
    ['Religion', cv.religion.trim()],
    ['Blood Group', cv.bloodGroup.trim()],
    ['NID / Birth Reg.', cv.nidNumber.trim()],
    ['Home District', cv.homeDistrict.trim()],
    ['Present Address', presentAddr],
    ['Permanent Address', permanentAddr],
  ].filter(([, val]) => Boolean(val)) as [string, string][];

  return (
    <NavigationShell showMobileTabs={false} noPaddingBottom>
      <header className="sticky top-0 z-20 ios-glass-header border-b border-[var(--divider)] px-4 sm:px-8 py-3.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={goBack}
              aria-label="Back"
              className="min-h-[42px] min-w-[42px] flex items-center justify-center rounded-full text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] cursor-pointer shrink-0"
            >
              <ChevronLeft className="h-5 w-5" strokeWidth={2} />
            </button>
            <h1 className="text-lg sm:text-xl font-bold tracking-tight text-[var(--text-primary)] truncate">
              CV Generator
            </h1>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <div className="inline-flex rounded-xl bg-[var(--bg-card)] border border-[var(--divider)] p-0.5">
              <button
                type="button"
                onClick={() => setViewMode('edit')}
                className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                  viewMode === 'edit'
                    ? 'bg-[var(--accent-primary)] text-[#171717]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <PenLine className="h-3.5 w-3.5" />
                Edit
              </button>
              <button
                type="button"
                onClick={() => setViewMode('preview')}
                className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                  viewMode === 'preview'
                    ? 'bg-[var(--accent-primary)] text-[#171717]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <Eye className="h-3.5 w-3.5" />
                Preview
              </button>
            </div>

            <button
              type="button"
              onClick={() => setResetConfirmOpen(true)}
              aria-label="Reset CV form"
              className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-full text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              <RotateCcw className="h-4 w-4" strokeWidth={1.9} />
            </button>
          </div>
        </div>
      </header>

      <datalist id="cv-exam-options">
        {CV_EXAM_OPTIONS.map((exam) => (
          <option key={exam} value={exam} />
        ))}
      </datalist>

      <div className="px-4 sm:px-8 pt-4 pb-28">
        {/* Template Selector (visible in both Edit and Preview) */}
        <div className="mx-auto max-w-3xl mb-4 flex items-center gap-2 overflow-x-auto no-scrollbar">
          {CV_TEMPLATE_OPTIONS.map((tpl) => {
            const active = cv.template === tpl.id;
            return (
              <button
                key={tpl.id}
                type="button"
                onClick={() => updateField('template', tpl.id)}
                className={`inline-flex min-h-[38px] shrink-0 items-center gap-2 rounded-xl border px-3.5 text-xs font-semibold transition-colors cursor-pointer ${
                  active
                    ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)] text-[var(--text-primary)]'
                    : 'border-[var(--divider)] bg-[var(--bg-card)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <span
                  className="h-2.5 w-2.5 rounded-full shrink-0"
                  style={{ backgroundColor: tpl.accent }}
                />
                {tpl.label}
              </button>
            );
          })}
        </div>

        {viewMode === 'edit' ? (
          <div className="mx-auto max-w-3xl space-y-4">
            {/* Header & Passport Photo */}
            <section className={cardClass}>
              <div className="flex items-center justify-between">
                <h2 className="text-xs font-bold uppercase tracking-wider text-[var(--text-secondary)]">
                  HEADER & PHOTO
                </h2>
                <FileText className="h-4 w-4 text-[var(--accent-primary)]" />
              </div>

              <div className="flex flex-col sm:flex-row gap-4">
                {/* Passport photo slot */}
                <div className="flex sm:flex-col items-center gap-2 shrink-0">
                  <input
                    ref={photoInputRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => void handlePhotoSelect(e)}
                  />
                  {cv.photoDataUrl ? (
                    <div className="relative h-[112px] w-[92px] overflow-hidden rounded-xl border-2 border-[var(--accent-primary)]/60 bg-[var(--bg-canvas)]">
                      <img
                        src={cv.photoDataUrl}
                        alt="Passport photo"
                        className="h-full w-full object-cover object-top"
                      />
                      <button
                        type="button"
                        onClick={() => updateField('photoDataUrl', '')}
                        aria-label="Remove photo"
                        className="absolute top-1 right-1 flex h-6 w-6 items-center justify-center rounded-full bg-black/70 text-white cursor-pointer"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => photoInputRef.current?.click()}
                      className="flex h-[112px] w-[92px] flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed border-[var(--divider)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:border-[var(--accent-primary)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
                    >
                      <Camera className="h-5 w-5" />
                      <span className="text-[11px] font-semibold">Add Photo</span>
                    </button>
                  )}
                  {cv.photoDataUrl && (
                    <button
                      type="button"
                      onClick={() => photoInputRef.current?.click()}
                      className="text-[11px] font-semibold text-[var(--accent-primary)] hover:underline cursor-pointer"
                    >
                      Change
                    </button>
                  )}
                </div>

                {/* Primary contact fields */}
                <div className="flex-1 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <input
                    type="text"
                    value={cv.fullName}
                    onChange={(e) => updateField('fullName', e.target.value)}
                    placeholder="Full Name"
                    aria-label="Full Name"
                    className={`${inputClass} sm:col-span-2 font-semibold`}
                  />
                  <input
                    type="text"
                    value={cv.targetPosition}
                    onChange={(e) => updateField('targetPosition', e.target.value)}
                    placeholder="Target Position (e.g. Office Executive)"
                    aria-label="Target Position"
                    className={`${inputClass} sm:col-span-2`}
                  />
                  <input
                    type="tel"
                    value={cv.phone}
                    onChange={(e) => updateField('phone', e.target.value)}
                    placeholder="Mobile Number"
                    aria-label="Mobile Number"
                    className={inputClass}
                  />
                  <input
                    type="email"
                    value={cv.email}
                    onChange={(e) => updateField('email', e.target.value)}
                    placeholder="Email Address"
                    aria-label="Email Address"
                    className={inputClass}
                  />
                  <input
                    type="text"
                    value={cv.presentAddress}
                    onChange={(e) => updateField('presentAddress', e.target.value)}
                    placeholder="Present Address (House, Road, Area, District)"
                    aria-label="Present Address"
                    className={`${inputClass} sm:col-span-2`}
                  />
                  <input
                    type="url"
                    value={cv.portfolioLink}
                    onChange={(e) => updateField('portfolioLink', e.target.value)}
                    placeholder="LinkedIn / Portfolio Link (Optional)"
                    aria-label="LinkedIn or Portfolio Link"
                    className={`${inputClass} sm:col-span-2`}
                  />
                </div>
              </div>
            </section>

            {/* Career Objective with Role Presets */}
            <section className={cardClass}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-xs font-bold uppercase tracking-wider text-[var(--text-secondary)]">
                  CAREER OBJECTIVE
                </h2>
                <button
                  type="button"
                  onClick={() => updateField('careerObjective', DEFAULT_CAREER_OBJECTIVE)}
                  className="text-xs font-semibold text-[var(--accent-primary)] hover:underline cursor-pointer"
                >
                  Use Default
                </button>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {CAREER_OBJECTIVE_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => updateField('careerObjective', preset.text)}
                    className="rounded-lg border border-[var(--divider)] bg-[var(--bg-canvas)] px-2.5 py-1 text-xs font-medium text-[var(--text-secondary)] hover:border-[var(--accent-primary)] hover:text-[var(--text-primary)] cursor-pointer transition-colors"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>

              <textarea
                rows={4}
                value={cv.careerObjective}
                onChange={(e) => updateField('careerObjective', e.target.value)}
                placeholder="Write your career objective..."
                aria-label="Career Objective"
                className={`${inputClass} resize-y min-h-[96px] leading-relaxed`}
              />
            </section>

            {/* Educational Qualifications (BD 6-Column Standard) */}
            <section className={cardClass}>
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-xs font-bold uppercase tracking-wider text-[var(--text-secondary)]">
                  EDUCATIONAL QUALIFICATIONS
                </h2>
                <button
                  type="button"
                  onClick={addEducationRow}
                  className="inline-flex items-center gap-1 rounded-xl bg-[var(--accent-soft)] px-2.5 py-1.5 text-xs font-semibold text-[var(--text-primary)] hover:opacity-90 cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5 text-[var(--accent-primary)]" />
                  Add Row
                </button>
              </div>

              <div className="space-y-3">
                {cv.educations.map((row, index) => (
                  <div
                    key={row.id}
                    className="rounded-xl border border-[var(--divider)] bg-[var(--bg-canvas)]/60 p-3 space-y-2"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-[var(--text-secondary)]">
                        #{index + 1}
                      </span>
                      {cv.educations.length > 1 && (
                        <button
                          type="button"
                          onClick={() => removeEducationRow(row.id)}
                          aria-label={`Remove qualification ${index + 1}`}
                          className="p-1 text-[#E45B5B] hover:bg-[var(--bg-subtle)] rounded-lg cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <input
                        type="text"
                        list="cv-exam-options"
                        value={row.qualification}
                        onChange={(e) => updateEducation(row.id, 'qualification', e.target.value)}
                        placeholder="Exam (SSC, HSC, Honours, Masters)"
                        aria-label="Exam"
                        className={inputClass}
                      />
                      <input
                        type="text"
                        value={row.groupOrMajor || ''}
                        onChange={(e) => updateEducation(row.id, 'groupOrMajor', e.target.value)}
                        placeholder="Group / Subject (e.g. Science, Accounting)"
                        aria-label="Group or Subject"
                        className={inputClass}
                      />
                      <input
                        type="text"
                        value={row.institution}
                        onChange={(e) => updateEducation(row.id, 'institution', e.target.value)}
                        placeholder="Institution / University Name"
                        aria-label="Institution"
                        className={`${inputClass} sm:col-span-2`}
                      />
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      <input
                        type="text"
                        value={row.board}
                        onChange={(e) => updateEducation(row.id, 'board', e.target.value)}
                        placeholder="Board / Univ."
                        aria-label="Board or University"
                        className={inputClass}
                      />
                      <input
                        type="text"
                        value={row.year}
                        onChange={(e) => updateEducation(row.id, 'year', e.target.value)}
                        placeholder="Year"
                        aria-label="Passing Year"
                        className={inputClass}
                      />
                      <input
                        type="text"
                        value={row.result}
                        onChange={(e) => updateEducation(row.id, 'result', e.target.value)}
                        placeholder="GPA / CGPA"
                        aria-label="Result"
                        className={inputClass}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </section>

            {/* Work Experience */}
            <section className={cardClass}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-xs font-bold uppercase tracking-wider text-[var(--text-secondary)]">
                  WORK EXPERIENCE
                </h2>

                <div className="inline-flex rounded-xl bg-[var(--bg-canvas)] border border-[var(--divider)] p-0.5">
                  <button
                    type="button"
                    onClick={() => updateField('isFresher', false)}
                    className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors cursor-pointer ${
                      !cv.isFresher
                        ? 'bg-[var(--accent-primary)] text-[#171717]'
                        : 'text-[var(--text-secondary)]'
                    }`}
                  >
                    Experienced
                  </button>
                  <button
                    type="button"
                    onClick={() => updateField('isFresher', true)}
                    className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors cursor-pointer ${
                      cv.isFresher
                        ? 'bg-[var(--accent-primary)] text-[#171717]'
                        : 'text-[var(--text-secondary)]'
                    }`}
                  >
                    Fresher
                  </button>
                </div>
              </div>

              {cv.isFresher ? (
                <div className="flex items-start gap-2.5 rounded-xl border border-[var(--accent-primary)]/40 bg-[var(--accent-soft)]/50 p-3.5 text-sm text-[var(--text-primary)]">
                  <Briefcase className="h-4 w-4 text-[var(--accent-primary)] shrink-0 mt-0.5" />
                  <span>{FRESHER_EXPERIENCE_TEXT}</span>
                </div>
              ) : (
                <div className="space-y-3">
                  {cv.experiences.map((exp, index) => (
                    <div
                      key={exp.id}
                      className="rounded-xl border border-[var(--divider)] bg-[var(--bg-canvas)]/60 p-3 space-y-2"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-[var(--text-secondary)]">
                          Experience #{index + 1}
                        </span>
                        {cv.experiences.length > 1 && (
                          <button
                            type="button"
                            onClick={() => removeExperience(exp.id)}
                            aria-label={`Remove experience ${index + 1}`}
                            className="p-1 text-[#E45B5B] hover:bg-[var(--bg-subtle)] rounded-lg cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <input
                          type="text"
                          value={exp.jobTitle}
                          onChange={(e) => updateExperience(exp.id, 'jobTitle', e.target.value)}
                          placeholder="Job Title / Designation"
                          aria-label="Job Title"
                          className={inputClass}
                        />
                        <input
                          type="text"
                          value={exp.company}
                          onChange={(e) => updateExperience(exp.id, 'company', e.target.value)}
                          placeholder="Company / Organization"
                          aria-label="Company"
                          className={inputClass}
                        />
                        <input
                          type="text"
                          value={exp.duration}
                          onChange={(e) => updateExperience(exp.id, 'duration', e.target.value)}
                          placeholder="Duration (e.g. Jan 2023 – Present)"
                          aria-label="Duration"
                          className={`${inputClass} sm:col-span-2`}
                        />
                        <input
                          type="text"
                          value={exp.responsibility}
                          onChange={(e) =>
                            updateExperience(exp.id, 'responsibility', e.target.value)
                          }
                          placeholder="Key Responsibility"
                          aria-label="Responsibility"
                          className={inputClass}
                        />
                        <input
                          type="text"
                          value={exp.achievements}
                          onChange={(e) =>
                            updateExperience(exp.id, 'achievements', e.target.value)
                          }
                          placeholder="Achievement (Optional)"
                          aria-label="Achievements"
                          className={inputClass}
                        />
                      </div>
                    </div>
                  ))}

                  <button
                    type="button"
                    onClick={addExperience}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent-soft)] px-3 py-2 text-xs font-semibold text-[var(--text-primary)] hover:opacity-90 cursor-pointer"
                  >
                    <Plus className="h-3.5 w-3.5 text-[var(--accent-primary)]" />
                    Add Experience
                  </button>
                </div>
              )}
            </section>

            {/* Skills (Presets + Custom) */}
            <section className={cardClass}>
              <h2 className="text-xs font-bold uppercase tracking-wider text-[var(--text-secondary)]">
                KEY SKILLS & COMPUTER LITERACY ({allSkills.length})
              </h2>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {CV_SKILL_OPTIONS.map((skill) => {
                  const selected = cv.skills.includes(skill);
                  return (
                    <button
                      key={skill}
                      type="button"
                      onClick={() => toggleSkill(skill)}
                      aria-pressed={selected}
                      className={`flex min-h-[42px] items-center justify-between gap-2.5 rounded-xl border px-3.5 py-2 text-left text-xs sm:text-sm font-medium transition-colors cursor-pointer ${
                        selected
                          ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)] text-[var(--text-primary)]'
                          : 'border-[var(--divider)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      <span className="leading-snug">{skill}</span>
                      <span
                        className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md border ${
                          selected
                            ? 'border-[var(--accent-primary)] bg-[var(--accent-primary)] text-[#171717]'
                            : 'border-[var(--divider)]'
                        }`}
                      >
                        {selected && <Check className="h-3.5 w-3.5" strokeWidth={2.5} />}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center gap-2 pt-1">
                <input
                  type="text"
                  value={customSkillInput}
                  onChange={(e) => setCustomSkillInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      addCustomSkill();
                    }
                  }}
                  placeholder="Add custom skill (e.g. Tally, Photoshop, Typing 40 WPM)"
                  aria-label="Add custom skill"
                  className={inputClass}
                />
                <button
                  type="button"
                  onClick={addCustomSkill}
                  className="inline-flex min-h-[42px] shrink-0 items-center gap-1 rounded-xl bg-[var(--text-primary)] dark:bg-[var(--accent-primary)] px-4 text-xs font-semibold text-[var(--bg-card)] dark:text-[#171717] cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add
                </button>
              </div>

              {cv.customSkills.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {cv.customSkills.map((skill) => (
                    <span
                      key={skill}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent-soft)] border border-[var(--accent-primary)]/40 px-2.5 py-1 text-xs font-medium text-[var(--text-primary)]"
                    >
                      {skill}
                      <button
                        type="button"
                        onClick={() => removeCustomSkill(skill)}
                        aria-label={`Remove ${skill}`}
                        className="text-[var(--text-secondary)] hover:text-[#E45B5B] cursor-pointer"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </section>

            {/* Training & Certification */}
            <section className={cardClass}>
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-xs font-bold uppercase tracking-wider text-[var(--text-secondary)]">
                  TRAINING & CERTIFICATION
                </h2>
                <button
                  type="button"
                  onClick={addTraining}
                  className="inline-flex items-center gap-1 rounded-xl bg-[var(--accent-soft)] px-2.5 py-1.5 text-xs font-semibold text-[var(--text-primary)] hover:opacity-90 cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5 text-[var(--accent-primary)]" />
                  Add
                </button>
              </div>

              <div className="space-y-2.5">
                {cv.trainings.map((trn, idx) => (
                  <div
                    key={trn.id}
                    className="rounded-xl border border-[var(--divider)] bg-[var(--bg-canvas)]/60 p-3 space-y-2"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-[var(--text-secondary)]">
                        #{idx + 1}
                      </span>
                      {cv.trainings.length > 1 && (
                        <button
                          type="button"
                          onClick={() => removeTraining(trn.id)}
                          aria-label={`Remove training ${idx + 1}`}
                          className="p-1 text-[#E45B5B] hover:bg-[var(--bg-subtle)] rounded-lg cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <input
                        type="text"
                        value={trn.courseName}
                        onChange={(e) => updateTraining(trn.id, 'courseName', e.target.value)}
                        placeholder="Course / Training Title"
                        aria-label="Course Name"
                        className={inputClass}
                      />
                      <input
                        type="text"
                        value={trn.institution}
                        onChange={(e) => updateTraining(trn.id, 'institution', e.target.value)}
                        placeholder="Institute Name"
                        aria-label="Training Institute"
                        className={inputClass}
                      />
                      <input
                        type="text"
                        value={trn.duration}
                        onChange={(e) => updateTraining(trn.id, 'duration', e.target.value)}
                        placeholder="Duration (e.g. 6 Months)"
                        aria-label="Training Duration"
                        className={inputClass}
                      />
                      <input
                        type="text"
                        value={trn.year}
                        onChange={(e) => updateTraining(trn.id, 'year', e.target.value)}
                        placeholder="Year (e.g. 2024)"
                        aria-label="Training Year"
                        className={inputClass}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </section>

            {/* Projects & Achievements */}
            <section className={cardClass}>
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-xs font-bold uppercase tracking-wider text-[var(--text-secondary)]">
                  PROJECTS & ACHIEVEMENTS
                </h2>
                <button
                  type="button"
                  onClick={addProject}
                  className="inline-flex items-center gap-1 rounded-xl bg-[var(--accent-soft)] px-2.5 py-1.5 text-xs font-semibold text-[var(--text-primary)] hover:opacity-90 cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5 text-[var(--accent-primary)]" />
                  Add
                </button>
              </div>

              <div className="space-y-2">
                {cv.projects.map((proj, idx) => (
                  <div key={idx} className="flex items-center gap-2">
                    <input
                      type="text"
                      value={proj}
                      onChange={(e) => updateProject(idx, e.target.value)}
                      placeholder={`Project or achievement ${idx + 1} (Optional)`}
                      aria-label={`Project or achievement ${idx + 1}`}
                      className={inputClass}
                    />
                    {cv.projects.length > 1 && (
                      <button
                        type="button"
                        onClick={() => removeProject(idx)}
                        aria-label={`Remove project ${idx + 1}`}
                        className="min-h-[42px] min-w-[40px] flex items-center justify-center rounded-xl text-[#E45B5B] hover:bg-[var(--bg-subtle)] cursor-pointer shrink-0"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                ))}
                <input
                  type="text"
                  value={cv.certificates}
                  onChange={(e) => updateField('certificates', e.target.value)}
                  placeholder="Awards / Scholarships / Extra-curricular (Optional)"
                  aria-label="Awards or certificates"
                  className={inputClass}
                />
              </div>
            </section>

            {/* Language Proficiency Matrix */}
            <section className={cardClass}>
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-xs font-bold uppercase tracking-wider text-[var(--text-secondary)]">
                  LANGUAGE PROFICIENCY
                </h2>
                <button
                  type="button"
                  onClick={addLanguage}
                  className="inline-flex items-center gap-1 rounded-xl bg-[var(--accent-soft)] px-2.5 py-1.5 text-xs font-semibold text-[var(--text-primary)] hover:opacity-90 cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5 text-[var(--accent-primary)]" />
                  Add
                </button>
              </div>

              <div className="space-y-2.5">
                {cv.languages.map((lang) => (
                  <div
                    key={lang.id}
                    className="grid grid-cols-1 sm:grid-cols-[1.4fr_1fr_1fr_1fr_auto] gap-2 items-center rounded-xl border border-[var(--divider)] bg-[var(--bg-canvas)]/60 p-2.5"
                  >
                    <input
                      type="text"
                      value={lang.language}
                      onChange={(e) => updateLanguage(lang.id, 'language', e.target.value)}
                      placeholder="Language"
                      aria-label="Language"
                      className={inputClass}
                    />
                    <select
                      value={lang.reading}
                      onChange={(e) => updateLanguage(lang.id, 'reading', e.target.value)}
                      aria-label="Reading"
                      className={selectClass}
                    >
                      {CV_LANGUAGE_LEVELS.map((lvl) => (
                        <option key={lvl} value={lvl}>
                          Read: {lvl}
                        </option>
                      ))}
                    </select>
                    <select
                      value={lang.writing}
                      onChange={(e) => updateLanguage(lang.id, 'writing', e.target.value)}
                      aria-label="Writing"
                      className={selectClass}
                    >
                      {CV_LANGUAGE_LEVELS.map((lvl) => (
                        <option key={lvl} value={lvl}>
                          Write: {lvl}
                        </option>
                      ))}
                    </select>
                    <select
                      value={lang.speaking}
                      onChange={(e) => updateLanguage(lang.id, 'speaking', e.target.value)}
                      aria-label="Speaking"
                      className={selectClass}
                    >
                      {CV_LANGUAGE_LEVELS.map((lvl) => (
                        <option key={lvl} value={lvl}>
                          Speak: {lvl}
                        </option>
                      ))}
                    </select>
                    {cv.languages.length > 1 && (
                      <button
                        type="button"
                        onClick={() => removeLanguage(lang.id)}
                        aria-label="Remove language"
                        className="p-2 text-[#E45B5B] hover:bg-[var(--bg-subtle)] rounded-lg cursor-pointer justify-self-end"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </section>

            {/* Personal Information (BD Standard) */}
            <section className={cardClass}>
              <h2 className="text-xs font-bold uppercase tracking-wider text-[var(--text-secondary)]">
                PERSONAL INFORMATION
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <input
                  type="text"
                  value={cv.fathersName}
                  onChange={(e) => updateField('fathersName', e.target.value)}
                  placeholder="Father's Name"
                  aria-label="Father's Name"
                  className={inputClass}
                />
                <input
                  type="text"
                  value={cv.mothersName}
                  onChange={(e) => updateField('mothersName', e.target.value)}
                  placeholder="Mother's Name"
                  aria-label="Mother's Name"
                  className={inputClass}
                />
                <input
                  type="text"
                  value={cv.dateOfBirth}
                  onChange={(e) => updateField('dateOfBirth', e.target.value)}
                  placeholder="Date of Birth (DD/MM/YYYY)"
                  aria-label="Date of Birth"
                  className={inputClass}
                />
                <input
                  type="text"
                  value={cv.nationality}
                  onChange={(e) => updateField('nationality', e.target.value)}
                  placeholder="Nationality (e.g. Bangladeshi)"
                  aria-label="Nationality"
                  className={inputClass}
                />
                <select
                  value={cv.religion}
                  onChange={(e) => updateField('religion', e.target.value)}
                  aria-label="Religion"
                  className={selectClass}
                >
                  <option value="">Religion (Optional)</option>
                  {CV_RELIGIONS.map((rel) => (
                    <option key={rel} value={rel}>
                      {rel}
                    </option>
                  ))}
                </select>
                <select
                  value={cv.bloodGroup}
                  onChange={(e) => updateField('bloodGroup', e.target.value)}
                  aria-label="Blood Group"
                  className={selectClass}
                >
                  <option value="">Blood Group (Optional)</option>
                  {CV_BLOOD_GROUPS.map((bg) => (
                    <option key={bg} value={bg}>
                      {bg}
                    </option>
                  ))}
                </select>
                <select
                  value={cv.gender}
                  onChange={(e) => updateField('gender', e.target.value)}
                  aria-label="Gender"
                  className={selectClass}
                >
                  <option value="">Gender (Optional)</option>
                  <option value="Male">Male</option>
                  <option value="Female">Female</option>
                  <option value="Other">Other</option>
                </select>
                <select
                  value={cv.maritalStatus}
                  onChange={(e) => updateField('maritalStatus', e.target.value)}
                  aria-label="Marital Status"
                  className={selectClass}
                >
                  <option value="">Marital Status (Optional)</option>
                  <option value="Unmarried">Unmarried</option>
                  <option value="Married">Married</option>
                  <option value="Other">Other</option>
                </select>
                <input
                  type="text"
                  value={cv.nidNumber}
                  onChange={(e) => updateField('nidNumber', e.target.value)}
                  placeholder="NID / Birth Reg. Number (Optional)"
                  aria-label="NID or Birth Registration Number"
                  className={inputClass}
                />
                <input
                  type="text"
                  value={cv.homeDistrict}
                  onChange={(e) => updateField('homeDistrict', e.target.value)}
                  placeholder="Home District (e.g. Dhaka, Cumilla)"
                  aria-label="Home District"
                  className={inputClass}
                />
                <div className="sm:col-span-2 space-y-2">
                  <div className="flex items-center justify-end">
                    <button
                      type="button"
                      onClick={() =>
                        updateField('sameAsPresentAddress', !cv.sameAsPresentAddress)
                      }
                      className={`inline-flex items-center gap-1.5 text-xs font-semibold cursor-pointer ${
                        cv.sameAsPresentAddress
                          ? 'text-[var(--accent-primary)]'
                          : 'text-[var(--text-secondary)]'
                      }`}
                    >
                      <span
                        className={`flex h-4 w-4 items-center justify-center rounded border ${
                          cv.sameAsPresentAddress
                            ? 'border-[var(--accent-primary)] bg-[var(--accent-primary)] text-[#171717]'
                            : 'border-[var(--divider)]'
                        }`}
                      >
                        {cv.sameAsPresentAddress && <Check className="h-3 w-3" strokeWidth={3} />}
                      </span>
                      Permanent address same as present
                    </button>
                  </div>
                  {!cv.sameAsPresentAddress && (
                    <input
                      type="text"
                      value={cv.permanentAddress}
                      onChange={(e) => updateField('permanentAddress', e.target.value)}
                      placeholder="Permanent Address (Village, Post Office, Upazila, District)"
                      aria-label="Permanent Address"
                      className={inputClass}
                    />
                  )}
                </div>
              </div>
            </section>

            {/* Interests */}
            <section className={cardClass}>
              <h2 className="text-xs font-bold uppercase tracking-wider text-[var(--text-secondary)]">
                INTERESTS
              </h2>
              <div className="flex flex-wrap gap-2">
                {CV_INTEREST_OPTIONS.map((item) => {
                  const selected = cv.interests.includes(item);
                  return (
                    <button
                      key={item}
                      type="button"
                      onClick={() => toggleInterest(item)}
                      aria-pressed={selected}
                      className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition-colors cursor-pointer ${
                        selected
                          ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)] text-[var(--text-primary)]'
                          : 'border-[var(--divider)] bg-[var(--bg-canvas)] text-[var(--text-secondary)]'
                      }`}
                    >
                      {selected && <Check className="h-3.5 w-3.5 text-[var(--accent-primary)]" />}
                      {item}
                    </button>
                  );
                })}
              </div>
            </section>

            {/* References (2 Standard BD Slots) */}
            <section className={cardClass}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-xs font-bold uppercase tracking-wider text-[var(--text-secondary)]">
                  REFERENCES
                </h2>
                <div className="inline-flex rounded-xl bg-[var(--bg-canvas)] border border-[var(--divider)] p-0.5">
                  <button
                    type="button"
                    onClick={() => updateField('referencesAvailableOnRequest', false)}
                    className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors cursor-pointer ${
                      !cv.referencesAvailableOnRequest
                        ? 'bg-[var(--accent-primary)] text-[#171717]'
                        : 'text-[var(--text-secondary)]'
                    }`}
                  >
                    Add Details
                  </button>
                  <button
                    type="button"
                    onClick={() => updateField('referencesAvailableOnRequest', true)}
                    className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors cursor-pointer ${
                      cv.referencesAvailableOnRequest
                        ? 'bg-[var(--accent-primary)] text-[#171717]'
                        : 'text-[var(--text-secondary)]'
                    }`}
                  >
                    On Request
                  </button>
                </div>
              </div>

              {!cv.referencesAvailableOnRequest && (
                <div className="space-y-3">
                  {cv.references.map((ref, idx) => (
                    <div
                      key={ref.id}
                      className="rounded-xl border border-[var(--divider)] bg-[var(--bg-canvas)]/60 p-3 space-y-2"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-[var(--text-secondary)]">
                          Reference #{idx + 1}
                        </span>
                        {cv.references.length > 1 && (
                          <button
                            type="button"
                            onClick={() => removeReference(ref.id)}
                            aria-label={`Remove reference ${idx + 1}`}
                            className="p-1 text-[#E45B5B] hover:bg-[var(--bg-subtle)] rounded-lg cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <input
                          type="text"
                          value={ref.name}
                          onChange={(e) => updateReference(ref.id, 'name', e.target.value)}
                          placeholder="Full Name"
                          aria-label="Reference Name"
                          className={inputClass}
                        />
                        <input
                          type="text"
                          value={ref.designation}
                          onChange={(e) => updateReference(ref.id, 'designation', e.target.value)}
                          placeholder="Designation / Position"
                          aria-label="Reference Designation"
                          className={inputClass}
                        />
                        <input
                          type="text"
                          value={ref.organization}
                          onChange={(e) => updateReference(ref.id, 'organization', e.target.value)}
                          placeholder="Organization / Institution"
                          aria-label="Reference Organization"
                          className={inputClass}
                        />
                        <input
                          type="text"
                          value={ref.relation}
                          onChange={(e) => updateReference(ref.id, 'relation', e.target.value)}
                          placeholder="Relation (e.g. Teacher, Manager)"
                          aria-label="Reference Relation"
                          className={inputClass}
                        />
                        <input
                          type="tel"
                          value={ref.phone}
                          onChange={(e) => updateReference(ref.id, 'phone', e.target.value)}
                          placeholder="Mobile Number"
                          aria-label="Reference Mobile"
                          className={inputClass}
                        />
                        <input
                          type="email"
                          value={ref.email}
                          onChange={(e) => updateReference(ref.id, 'email', e.target.value)}
                          placeholder="Email (Optional)"
                          aria-label="Reference Email"
                          className={inputClass}
                        />
                      </div>
                    </div>
                  ))}
                  {cv.references.length < 3 && (
                    <button
                      type="button"
                      onClick={addReference}
                      className="inline-flex items-center gap-1 rounded-xl bg-[var(--accent-soft)] px-3 py-2 text-xs font-semibold text-[var(--text-primary)] hover:opacity-90 cursor-pointer"
                    >
                      <Plus className="h-3.5 w-3.5 text-[var(--accent-primary)]" />
                      Add Reference
                    </button>
                  )}
                </div>
              )}
            </section>

            {/* Declaration & Signature (Draw / Upload / Typed) */}
            <section className={cardClass}>
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-xs font-bold uppercase tracking-wider text-[var(--text-secondary)]">
                  DECLARATION & SIGNATURE
                </h2>
                <button
                  type="button"
                  onClick={() => updateField('declarationDate', getTodayFormatted())}
                  className="text-xs font-semibold text-[var(--accent-primary)] hover:underline cursor-pointer"
                >
                  Today&apos;s Date
                </button>
              </div>

              <textarea
                rows={2}
                value={cv.declarationText}
                onChange={(e) => updateField('declarationText', e.target.value)}
                placeholder="Declaration statement..."
                aria-label="Declaration"
                className={`${inputClass} resize-y min-h-[72px] leading-relaxed`}
              />

              <div className="flex flex-wrap items-center gap-2">
                <input
                  ref={sigInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => void handleSigUpload(e)}
                />
                <button
                  type="button"
                  onClick={() => setSignaturePadOpen(true)}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[var(--accent-soft)] border border-[var(--accent-primary)]/40 px-3.5 text-xs font-semibold text-[var(--text-primary)] cursor-pointer"
                >
                  <PenTool className="h-3.5 w-3.5 text-[var(--accent-primary)]" />
                  Draw Signature
                </button>
                <button
                  type="button"
                  onClick={() => sigInputRef.current?.click()}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[var(--divider)] bg-[var(--bg-canvas)] px-3.5 text-xs font-semibold text-[var(--text-primary)] cursor-pointer"
                >
                  <Upload className="h-3.5 w-3.5" />
                  Upload Image
                </button>
                {cv.signatureImageDataUrl && (
                  <button
                    type="button"
                    onClick={() => updateField('signatureImageDataUrl', '')}
                    className="inline-flex min-h-[40px] items-center gap-1 rounded-xl px-2.5 text-xs font-semibold text-[#E45B5B] cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Remove
                  </button>
                )}
              </div>

              {cv.signatureImageDataUrl && (
                <div className="inline-flex rounded-xl border border-[var(--divider)] bg-white p-2.5">
                  <img
                    src={cv.signatureImageDataUrl}
                    alt="Signature preview"
                    className="h-12 max-w-[200px] object-contain"
                  />
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <input
                  type="text"
                  value={cv.signatureText}
                  onChange={(e) => updateField('signatureText', e.target.value)}
                  placeholder="Typed Signature Fallback (Optional)"
                  aria-label="Typed Signature"
                  className={inputClass}
                />
                <input
                  type="text"
                  value={cv.declarationDate}
                  onChange={(e) => updateField('declarationDate', e.target.value)}
                  placeholder="Date (DD/MM/YYYY)"
                  aria-label="Declaration Date"
                  className={inputClass}
                />
              </div>
            </section>
          </div>
        ) : (
          /* Live A4 Document Preview matching selected BD template */
          <article className="mx-auto max-w-3xl overflow-hidden rounded-2xl bg-white text-[#1F2937] border border-[var(--divider)] shadow-sm">
            {!isMinimal && (
              <div className="h-2.5 w-full" style={{ backgroundColor: templateMeta.accent }} />
            )}

            {/* Header */}
            <div
              className="px-5 sm:px-9 py-6"
              style={{
                backgroundColor: isModern ? templateMeta.tint : '#FFFFFF',
                borderBottom: `2px solid ${isMinimal ? '#111827' : templateMeta.accent}`,
              }}
            >
              <div className="flex items-start justify-between gap-4">
                <div className="min-w-0 flex-1 space-y-1">
                  {cv.template === 'classic' && (
                    <p
                      className="text-[11px] font-bold tracking-[0.2em] uppercase"
                      style={{ color: templateMeta.accent }}
                    >
                      CURRICULUM VITAE
                    </p>
                  )}
                  <h2 className="text-xl sm:text-3xl font-extrabold tracking-tight text-[#0F172A] uppercase leading-tight">
                    {cv.fullName.trim() || 'YOUR FULL NAME'}
                  </h2>
                  {cv.targetPosition.trim() && (
                    <p
                      className="text-sm sm:text-base font-semibold"
                      style={{ color: isMinimal ? '#475569' : templateMeta.accent }}
                    >
                      {cv.targetPosition.trim()}
                    </p>
                  )}
                  <div className="pt-1.5 space-y-0.5 text-xs sm:text-[13px] text-[#334155]">
                    {presentAddr && <p>Address: {presentAddr}</p>}
                    {cv.phone.trim() && <p className="font-medium">Mobile: {cv.phone.trim()}</p>}
                    {cv.email.trim() && <p>Email: {cv.email.trim()}</p>}
                    {cv.portfolioLink.trim() && (
                      <p
                        className="break-all font-medium"
                        style={{ color: isMinimal ? '#475569' : templateMeta.accent }}
                      >
                        {cv.portfolioLink.trim()}
                      </p>
                    )}
                  </div>
                </div>

                {templateMeta.showsPhoto && cv.photoDataUrl && (
                  <div
                    className="h-[118px] w-[96px] sm:h-[132px] sm:w-[108px] shrink-0 overflow-hidden bg-white p-0.5 border-2"
                    style={{ borderColor: isModern ? templateMeta.accent : '#94A3B8' }}
                  >
                    <img
                      src={cv.photoDataUrl}
                      alt="Passport photo"
                      className="h-full w-full object-cover object-top"
                    />
                  </div>
                )}
              </div>
            </div>

            <div className="p-5 sm:p-9 space-y-5">
              {/* Career Objective */}
              <section className="space-y-1.5">
                {renderPreviewHeading('CAREER OBJECTIVE')}
                <p className="text-xs sm:text-[13px] text-[#1F2937] leading-relaxed">
                  {cv.careerObjective.trim() || DEFAULT_CAREER_OBJECTIVE}
                </p>
              </section>

              {/* Educational Qualifications */}
              <section className="space-y-2">
                {renderPreviewHeading('EDUCATIONAL QUALIFICATIONS')}
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-[11px] sm:text-xs">
                    <thead>
                      <tr
                        className={isMinimal ? 'bg-[#F3F4F6] text-[#0F172A]' : 'text-white'}
                        style={isMinimal ? undefined : { backgroundColor: templateMeta.accent }}
                      >
                        <th className="border border-[#CBD5E1] px-2 py-1.5 text-left font-semibold">
                          Exam
                        </th>
                        <th className="border border-[#CBD5E1] px-2 py-1.5 text-left font-semibold">
                          Group / Major
                        </th>
                        <th className="border border-[#CBD5E1] px-2 py-1.5 text-left font-semibold">
                          Institution
                        </th>
                        <th className="border border-[#CBD5E1] px-2 py-1.5 text-left font-semibold">
                          Board / Univ.
                        </th>
                        <th className="border border-[#CBD5E1] px-2 py-1.5 text-left font-semibold">
                          Year
                        </th>
                        <th className="border border-[#CBD5E1] px-2 py-1.5 text-left font-semibold">
                          Result
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {(filledEducations.length > 0 ? filledEducations : cv.educations).map(
                        (row, idx) => (
                          <tr
                            key={row.id}
                            style={
                              idx % 2 === 1 ? { backgroundColor: templateMeta.tint } : undefined
                            }
                          >
                            <td className="border border-[#E2E8F0] px-2 py-1.5">
                              {row.qualification.trim() || '—'}
                            </td>
                            <td className="border border-[#E2E8F0] px-2 py-1.5">
                              {(row.groupOrMajor || '').trim() || '—'}
                            </td>
                            <td className="border border-[#E2E8F0] px-2 py-1.5">
                              {row.institution.trim() || '—'}
                            </td>
                            <td className="border border-[#E2E8F0] px-2 py-1.5">
                              {row.board.trim() || '—'}
                            </td>
                            <td className="border border-[#E2E8F0] px-2 py-1.5">
                              {row.year.trim() || '—'}
                            </td>
                            <td className="border border-[#E2E8F0] px-2 py-1.5">
                              {row.result.trim() || '—'}
                            </td>
                          </tr>
                        )
                      )}
                    </tbody>
                  </table>
                </div>
              </section>

              {/* Work Experience */}
              <section className="space-y-2">
                {renderPreviewHeading('WORK EXPERIENCE')}
                {cv.isFresher || filledExperiences.length === 0 ? (
                  <p className="text-xs sm:text-[13px] text-[#1F2937]">{FRESHER_EXPERIENCE_TEXT}</p>
                ) : (
                  <div className="space-y-3">
                    {filledExperiences.map((exp) => (
                      <div key={exp.id} className="text-xs sm:text-[13px] text-[#1F2937] space-y-0.5">
                        <div className="flex flex-wrap items-baseline justify-between gap-2">
                          <p className="font-bold text-[#0F172A]">
                            {exp.jobTitle.trim() || 'Position'}
                          </p>
                          {exp.duration.trim() && (
                            <span
                              className="text-xs font-semibold"
                              style={{ color: isMinimal ? '#475569' : templateMeta.accent }}
                            >
                              {exp.duration.trim()}
                            </span>
                          )}
                        </div>
                        {exp.company.trim() && (
                          <p className="font-medium text-[#475569]">{exp.company.trim()}</p>
                        )}
                        {(exp.responsibility.trim() || exp.achievements.trim()) && (
                          <ul className="list-disc pl-5 pt-0.5 space-y-0.5">
                            {exp.responsibility.trim() && <li>{exp.responsibility.trim()}</li>}
                            {exp.achievements.trim() && <li>{exp.achievements.trim()}</li>}
                          </ul>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </section>

              {/* Key Skills */}
              {allSkills.length > 0 && (
                <section className="space-y-2">
                  {renderPreviewHeading('KEY SKILLS & COMPUTER LITERACY')}
                  <ul className="grid grid-cols-1 sm:grid-cols-2 gap-y-1 gap-x-6 text-xs sm:text-[13px] text-[#1F2937]">
                    {allSkills.map((skill) => (
                      <li key={skill} className="flex items-center gap-2">
                        <span
                          className="h-1.5 w-1.5 rounded-full shrink-0"
                          style={{ backgroundColor: templateMeta.accent }}
                        />
                        <span>{skill}</span>
                      </li>
                    ))}
                  </ul>
                </section>
              )}

              {/* Training & Certification */}
              {filledTrainings.length > 0 && (
                <section className="space-y-2">
                  {renderPreviewHeading('TRAINING & CERTIFICATION')}
                  <div className="overflow-x-auto">
                    <table className="w-full border-collapse text-[11px] sm:text-xs">
                      <thead>
                        <tr
                          className={isMinimal ? 'bg-[#F3F4F6] text-[#0F172A]' : 'text-white'}
                          style={isMinimal ? undefined : { backgroundColor: templateMeta.accent }}
                        >
                          <th className="border border-[#CBD5E1] px-2 py-1.5 text-left font-semibold">
                            Course Name
                          </th>
                          <th className="border border-[#CBD5E1] px-2 py-1.5 text-left font-semibold">
                            Institution
                          </th>
                          <th className="border border-[#CBD5E1] px-2 py-1.5 text-left font-semibold">
                            Duration
                          </th>
                          <th className="border border-[#CBD5E1] px-2 py-1.5 text-left font-semibold">
                            Year
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {filledTrainings.map((trn, idx) => (
                          <tr
                            key={trn.id}
                            style={
                              idx % 2 === 1 ? { backgroundColor: templateMeta.tint } : undefined
                            }
                          >
                            <td className="border border-[#E2E8F0] px-2 py-1.5">
                              {trn.courseName.trim() || '—'}
                            </td>
                            <td className="border border-[#E2E8F0] px-2 py-1.5">
                              {trn.institution.trim() || '—'}
                            </td>
                            <td className="border border-[#E2E8F0] px-2 py-1.5">
                              {trn.duration.trim() || '—'}
                            </td>
                            <td className="border border-[#E2E8F0] px-2 py-1.5">
                              {trn.year.trim() || '—'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>
              )}

              {/* Projects & Achievements */}
              {(filledProjects.length > 0 || cv.certificates.trim()) && (
                <section className="space-y-1.5">
                  {renderPreviewHeading('PROJECTS & ACHIEVEMENTS')}
                  <ul className="list-disc pl-5 text-xs sm:text-[13px] text-[#1F2937] space-y-0.5">
                    {filledProjects.map((proj, idx) => (
                      <li key={idx}>{proj}</li>
                    ))}
                    {cv.certificates.trim() && (
                      <li>Awards / Certificates: {cv.certificates.trim()}</li>
                    )}
                  </ul>
                </section>
              )}

              {/* Language Proficiency Matrix */}
              {filledLanguages.length > 0 && (
                <section className="space-y-2">
                  {renderPreviewHeading('LANGUAGE PROFICIENCY')}
                  <table className="w-full border-collapse text-[11px] sm:text-xs">
                    <thead>
                      <tr
                        className={isMinimal ? 'bg-[#F3F4F6] text-[#0F172A]' : 'text-white'}
                        style={isMinimal ? undefined : { backgroundColor: templateMeta.accent }}
                      >
                        <th className="border border-[#CBD5E1] px-2 py-1.5 text-left font-semibold">
                          Language
                        </th>
                        <th className="border border-[#CBD5E1] px-2 py-1.5 text-left font-semibold">
                          Reading
                        </th>
                        <th className="border border-[#CBD5E1] px-2 py-1.5 text-left font-semibold">
                          Writing
                        </th>
                        <th className="border border-[#CBD5E1] px-2 py-1.5 text-left font-semibold">
                          Speaking
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {filledLanguages.map((lang, idx) => (
                        <tr
                          key={lang.id}
                          style={
                            idx % 2 === 1 ? { backgroundColor: templateMeta.tint } : undefined
                          }
                        >
                          <td className="border border-[#E2E8F0] px-2 py-1.5 font-medium">
                            {lang.language}
                          </td>
                          <td className="border border-[#E2E8F0] px-2 py-1.5">{lang.reading}</td>
                          <td className="border border-[#E2E8F0] px-2 py-1.5">{lang.writing}</td>
                          <td className="border border-[#E2E8F0] px-2 py-1.5">{lang.speaking}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </section>
              )}

              {/* Personal Information */}
              {personalPreviewRows.length > 0 && (
                <section className="space-y-2">
                  {renderPreviewHeading('PERSONAL INFORMATION')}
                  <div className="space-y-1 text-xs sm:text-[13px] text-[#1F2937]">
                    {personalPreviewRows.map(([label, val]) => (
                      <div key={label} className="grid grid-cols-[135px_12px_1fr] sm:grid-cols-[170px_14px_1fr]">
                        <span className="font-semibold text-[#0F172A]">{label}</span>
                        <span>:</span>
                        <span className="break-words">{val}</span>
                      </div>
                    ))}
                  </div>
                </section>
              )}

              {/* Interests */}
              {cv.interests.length > 0 && (
                <section className="space-y-1.5">
                  {renderPreviewHeading('INTERESTS')}
                  <p className="text-xs sm:text-[13px] text-[#1F2937]">
                    {cv.interests.join('   •   ')}
                  </p>
                </section>
              )}

              {/* References */}
              <section className="space-y-2">
                {renderPreviewHeading('REFERENCES')}
                {cv.referencesAvailableOnRequest || filledReferences.length === 0 ? (
                  <p className="text-xs sm:text-[13px] text-[#1F2937]">Available upon request.</p>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs sm:text-[13px] text-[#1F2937]">
                    {filledReferences.map((ref) => (
                      <div key={ref.id} className="space-y-0.5">
                        <p className="font-bold text-[#0F172A]">
                          {ref.name.trim() || 'Reference'}
                        </p>
                        {ref.designation.trim() && (
                          <p className="font-medium">{ref.designation.trim()}</p>
                        )}
                        {ref.organization.trim() && (
                          <p className="text-[#475569]">{ref.organization.trim()}</p>
                        )}
                        {ref.relation.trim() && (
                          <p className="text-[#475569]">Relation: {ref.relation.trim()}</p>
                        )}
                        {ref.phone.trim() && <p>Mobile: {ref.phone.trim()}</p>}
                        {ref.email.trim() && <p>Email: {ref.email.trim()}</p>}
                      </div>
                    ))}
                  </div>
                )}
              </section>

              {/* Declaration & Signature */}
              <section className="space-y-4">
                {renderPreviewHeading('DECLARATION')}
                <p className="text-xs sm:text-[13px] text-[#1F2937] leading-relaxed">
                  {cv.declarationText.trim() || DEFAULT_DECLARATION}
                </p>
                <div className="flex flex-wrap items-end justify-between gap-4 pt-2">
                  <div>
                    {cv.signatureImageDataUrl ? (
                      <img
                        src={cv.signatureImageDataUrl}
                        alt="Signature"
                        className="h-12 max-w-[180px] object-contain object-left mb-1"
                      />
                    ) : cv.signatureText.trim() ? (
                      <p className="font-serif italic font-semibold text-lg text-[#0F172A] mb-1">
                        {cv.signatureText.trim()}
                      </p>
                    ) : (
                      <div className="h-8" />
                    )}
                    <div className="w-44 border-t border-slate-400 pt-1 text-xs font-semibold text-[#475569]">
                      Signature
                    </div>
                    {cv.fullName.trim() && (
                      <p className="text-xs font-semibold text-[#0F172A] mt-0.5">
                        {cv.fullName.trim()}
                      </p>
                    )}
                  </div>
                  <p className="text-xs sm:text-[13px] font-semibold text-[#0F172A]">
                    Date: {cv.declarationDate.trim() || getTodayFormatted()}
                  </p>
                </div>
              </section>
            </div>
          </article>
        )}
      </div>

      {/* Bottom Sticky Generate Bar */}
      <div className="fixed bottom-0 left-0 right-0 lg:left-64 z-30 border-t border-[var(--divider)] bg-[var(--bg-card)]/95 backdrop-blur-md px-4 sm:px-8 py-3">
        <div className="mx-auto flex max-w-3xl items-center gap-2.5">
          <button
            type="button"
            onClick={() => setViewMode((m) => (m === 'edit' ? 'preview' : 'edit'))}
            className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-2xl border border-[var(--divider)] bg-[var(--bg-canvas)] px-4 text-sm font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] cursor-pointer shrink-0"
          >
            {viewMode === 'edit' ? (
              <>
                <Eye className="h-4 w-4 text-[var(--accent-primary)]" />
                <span>Preview CV</span>
              </>
            ) : (
              <>
                <PenLine className="h-4 w-4 text-[var(--accent-primary)]" />
                <span>Edit Info</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() => void handleGeneratePdf()}
            disabled={isGenerating}
            className="flex-1 inline-flex min-h-[46px] items-center justify-center gap-2 rounded-2xl bg-[var(--text-primary)] dark:bg-[var(--accent-primary)] px-5 text-sm font-semibold text-[var(--bg-card)] dark:text-[#171717] hover:opacity-90 disabled:opacity-60 cursor-pointer"
          >
            {isGenerating ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Download className="h-4 w-4" strokeWidth={2.2} />
            )}
            <span>
              {isGenerating
                ? isGuest
                  ? 'Downloading PDF...'
                  : 'Saving to Google Drive...'
                : isGuest
                ? 'Download CV PDF'
                : 'Save CV PDF to Google Drive'}
            </span>
          </button>
        </div>
      </div>

      <SignaturePadModal
        open={signaturePadOpen}
        onSave={(dataUrl) => updateField('signatureImageDataUrl', dataUrl)}
        onClose={() => setSignaturePadOpen(false)}
      />

      <ConfirmDialog
        open={resetConfirmOpen}
        title="Reset CV form?"
        description="This will clear all entered CV fields so you can start fresh."
        confirmLabel="Reset"
        onConfirm={() => {
          setCv(createDefaultCvData());
          showToast('CV form reset');
        }}
        onClose={() => setResetConfirmOpen(false)}
      />
    </NavigationShell>
  );
}
