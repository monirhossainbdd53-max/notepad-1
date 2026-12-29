export type ScreenName =
  | 'splash'
  | 'onboarding'
  | 'home'
  | 'create-note'
  | 'edit-note'
  | 'note-details'
  | 'favorites'
  | 'folders'
  | 'folder-details'
  | 'search'
  | 'archive'
  | 'trash'
  | 'settings'
  | 'appearance'
  | 'text-tools'
  | 'help'
  | 'about'
  | 'admin'
  | 'cv-generator';

export type EditorCursorTarget =
  | { type: 'title'; offset: number; preferredViewportY?: number }
  | { type: 'body-offset'; offset: number; preferredViewportY?: number }
  | { type: 'body-end' };

export type ThemePreference = 'light' | 'sage' | 'dark' | 'system';

export const NOTE_FONT_SIZE_MIN = 12;
export const NOTE_FONT_SIZE_MAX = 24;
export const NOTE_FONT_SIZE_DEFAULT = 16;

export type NoteFontSize = number;

export function normalizeNoteFontSize(value: unknown): NoteFontSize {
  if (value === 'small') return 14;
  if (value === 'medium') return 16;
  if (value === 'large') return 19;
  const parsed = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(parsed)) return NOTE_FONT_SIZE_DEFAULT;
  return Math.min(NOTE_FONT_SIZE_MAX, Math.max(NOTE_FONT_SIZE_MIN, Math.round(parsed)));
}

export type NoteSortOption = 'updated' | 'title' | 'pinned';

export type NoteLockMethod = 'pin' | 'fingerprint' | null;

export interface Note {
  id: string;
  title: string;
  content: string;
  images?: string[];
  folderId: string;
  isPinned: boolean;
  isFavorite: boolean;
  isLocked?: boolean;
  isArchived: boolean;
  isDeleted: boolean;
  createdAt: string;
  updatedAt: string;
  deletedAt?: string;
}

export interface Folder {
  id: string;
  name: string;
  isDefault?: boolean;
  isSystem?: boolean;
  createdAt: string;
}

export type CvTemplateId = 'classic' | 'modern' | 'minimal';

export interface CvEducationEntry {
  id: string;
  qualification: string;
  groupOrMajor?: string;
  institution: string;
  board: string;
  year: string;
  result: string;
}

export interface CvExperienceEntry {
  id: string;
  jobTitle: string;
  company: string;
  duration: string;
  responsibility: string;
  achievements: string;
}

export interface CvTrainingEntry {
  id: string;
  courseName: string;
  institution: string;
  duration: string;
  year: string;
}

export type CvLanguageProficiency = 'High' | 'Medium' | 'Low';

export interface CvLanguageEntry {
  id: string;
  language: string;
  reading: CvLanguageProficiency;
  writing: CvLanguageProficiency;
  speaking: CvLanguageProficiency;
}

export interface CvReferenceEntry {
  id: string;
  name: string;
  designation: string;
  organization: string;
  relation: string;
  phone: string;
  email: string;
}

export type CvEnglishLevel = 'Basic' | 'Intermediate' | 'Fluent';

export interface CvData {
  template: CvTemplateId;
  fullName: string;
  targetPosition: string;
  photoDataUrl: string;
  phone: string;
  email: string;
  address: string;
  presentAddress: string;
  permanentAddress: string;
  sameAsPresentAddress: boolean;
  portfolioLink: string;
  careerObjective: string;
  fathersName: string;
  mothersName: string;
  dateOfBirth: string;
  nationality: string;
  religion: string;
  bloodGroup: string;
  nidNumber: string;
  homeDistrict: string;
  gender: string;
  maritalStatus: string;
  educations: CvEducationEntry[];
  skills: string[];
  customSkills: string[];
  isFresher: boolean;
  experiences: CvExperienceEntry[];
  trainings: CvTrainingEntry[];
  projects: string[];
  certificates: string;
  englishLevel: CvEnglishLevel;
  otherLanguage: string;
  languages: CvLanguageEntry[];
  interests: string[];
  referencesAvailableOnRequest: boolean;
  references: CvReferenceEntry[];
  signatureText: string;
  signatureImageDataUrl: string;
  declarationText: string;
  declarationDate: string;
}

export interface UserAccount {
  uid?: string;
  name: string;
  email: string;
  photoUrl?: string;
  emailVerified?: boolean;
  isGuest?: boolean;
}

export interface ToastMessage {
  id: string;
  text: string;
  variant?: 'default' | 'danger';
  undoAction?: () => void;
}


export interface SupportMessage {
  id: string;
  userEmail: string;
  userName: string;
  userUid?: string;
  subject: string;
  message: string;
  status: 'open' | 'replied';
  adminReply?: string;
  repliedAt?: string;
  repliedBy?: string;
  emailDeliveryStatus?: 'sent' | 'mailto_fallback' | 'not_configured';
  createdAt: string;
  updatedAt: string;
}

export type SocialPlatformId =
  | 'facebook'
  | 'whatsapp'
  | 'instagram'
  | 'youtube'
  | 'x'
  | 'linkedin'
  | 'website';

export interface AboutSocialLink {
  id: SocialPlatformId;
  label: string;
  href: string;
  enabled: boolean;
}

export interface AboutTeamMember {
  id: string;
  name: string;
  role: string;
  image: string;
}

export interface AboutAppConfig {
  ceo: AboutTeamMember | null;
  team: AboutTeamMember[];
  socials: AboutSocialLink[];
  updatedAt: string;
  updatedBy?: string;
}

export type TextToolId =
  | 'bold'
  | 'italic'
  | 'underline'
  | 'strikethrough'
  | 'highlight'
  | 'text_color'
  | 'bullet_list'
  | 'text_size'
  | 'simple_table'
  | 'insert_link'
  | 'divider'
  | 'quick_sketch'
  | 'add_image'
  | 'take_photo'
  | 'voice_typing'
  | 'translate'
  | 'quote'
  | 'numbered_list'
  | 'checklist'
  | 'code_block'
  | 'ocr_scan'
  | 'ai_enhance';

export interface TextToolRule {
  enabled: boolean;
}

export interface TextToolsConfig {
  tools: Record<TextToolId, TextToolRule>;
  updatedAt: string;
  updatedBy?: string;
}

export type AnnouncementActionTarget = 'none' | 'about' | 'help';

export interface AnnouncementBannerConfig {
  enabled: boolean;
  title: string;
  message: string;
  actionLabel: string;
  actionTarget: AnnouncementActionTarget;
  updatedAt: string;
}

export type AdNetworkType = 'none' | 'adsterra' | 'monetag' | 'admob' | 'custom';

export interface HomeAdCard {
  id: string;
  network: AdNetworkType;
  embedCode: string;
  adUnitId: string;
  heightPx: number;
  updatedAt: string;
}

export interface HomeAdBannerConfig {
  enabled: boolean;
  network: AdNetworkType;
  embedCode: string;
  adUnitId: string;
  heightPx: number;
  updatedAt: string;
  cards?: HomeAdCard[];
}

export interface AppControlsConfig {
  announcement: AnnouncementBannerConfig;
  homeAdBanner: HomeAdBannerConfig;
  updatedAt: string;
  updatedBy?: string;
}

