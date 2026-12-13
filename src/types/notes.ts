export type NoteLanguage =
  | 'english'
  | 'hinglish'
  | 'hindi'
  | 'odia'
  | 'bengali'
  | 'marathi'
  | 'tamil'
  | 'telugu'
  | 'gujarati'
  | 'kannada'
  | 'malayalam'
  | 'punjabi'
  | 'spanish'
  | 'french';

export type NoteFormat = 'comprehensive' | 'revision' | 'exam_prep';

export const LANGUAGE_OPTIONS: Array<{ value: NoteLanguage; label: string }> = [
  { value: 'english', label: 'English' },
  { value: 'hinglish', label: 'Hinglish (Hindi + English)' },
  { value: 'hindi', label: 'हिन्दी (Hindi)' },
  { value: 'odia', label: 'ଓଡ଼ିଆ (Odia)' },
  { value: 'bengali', label: 'বাংলা (Bengali)' },
  { value: 'marathi', label: 'मराठी (Marathi)' },
  { value: 'tamil', label: 'தமிழ் (Tamil)' },
  { value: 'telugu', label: 'తెలుగు (Telugu)' },
  { value: 'gujarati', label: 'ગુજરાતી (Gujarati)' },
  { value: 'kannada', label: 'ಕನ್ನಡ (Kannada)' },
  { value: 'malayalam', label: 'മലയാളം (Malayalam)' },
  { value: 'punjabi', label: 'ਪੰਜਾਬੀ (Punjabi)' },
  { value: 'spanish', label: 'Español (Spanish)' },
  { value: 'french', label: 'Français (French)' },
];

export const LANGUAGE_LABELS: Record<NoteLanguage, string> = LANGUAGE_OPTIONS.reduce(
  (acc, item) => {
    acc[item.value] = item.label;
    return acc;
  },
  {} as Record<NoteLanguage, string>
);

export interface StudyNoteSection {
  heading: string;
  timestamp?: string;
  keyIdea: string;
  bulletPoints: string[];
  formulaOrExample?: string;
}

export interface KeyTerm {
  term: string;
  definition: string;
}

export interface PracticeQuestion {
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
}

export interface StudyNoteDocument {
  id: string;
  videoId: string;
  youtubeUrl: string;
  videoTitle: string;
  channelName: string;
  thumbnailUrl: string;
  language: NoteLanguage;
  format: NoteFormat;
  createdAt: string;
  subjectTag: string;
  estimatedReadMinutes: number;
  overview: string;
  learningObjectives: string[];
  sections: StudyNoteSection[];
  keyTerms: KeyTerm[];
  quickRevisionChecklist: string[];
  practiceQuiz: PracticeQuestion[];
}
