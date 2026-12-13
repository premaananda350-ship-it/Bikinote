import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  Check,
  Copy,
  Download,
  FileText,
  Link2,
  Loader2,
  Printer,
  Trash2,
} from 'lucide-react';
import { StudyNotesSheet } from './components/StudyNotesSheet.tsx';
import { PracticeQuizPanel } from './components/PracticeQuizPanel.tsx';
import type { NoteFormat, NoteLanguage, StudyNoteDocument } from './types/notes.ts';
import { LANGUAGE_LABELS, LANGUAGE_OPTIONS } from './types/notes.ts';
import { buildMarkdownNotes, exportNotesToPdf } from './utils/pdfExport.ts';
import { extractYouTubeId, getThumbnailUrl } from './utils/youtube.ts';

const STORAGE_KEY = 'vidyanote_saved_v1';

const SAMPLE_LECTURES = [
  {
    label: 'Essence of Calculus (3Blue1Brown)',
    url: 'https://www.youtube.com/watch?v=WUvTyaaNkzM',
  },
  {
    label: 'Neural Networks Intro (3Blue1Brown)',
    url: 'https://www.youtube.com/watch?v=aircAruvnKk',
  },
  {
    label: 'Motion in a Straight Line (CrashCourse)',
    url: 'https://www.youtube.com/watch?v=ZM8ECpBuQYE',
  },
];

const FORMAT_OPTIONS: Array<{ value: NoteFormat; label: string }> = [
  { value: 'comprehensive', label: 'Detailed Notes' },
  { value: 'revision', label: 'Quick Revision' },
  { value: 'exam_prep', label: 'Exam Prep' },
];

export default function App() {
  const [youtubeUrl, setYoutubeUrl] = useState('');
  const [language, setLanguage] = useState<NoteLanguage>('hinglish');
  const [format, setFormat] = useState<NoteFormat>('comprehensive');

  const [isGenerating, setIsGenerating] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [activeNote, setActiveNote] = useState<StudyNoteDocument | null>(null);
  const [savedNotes, setSavedNotes] = useState<StudyNoteDocument[]>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      return raw ? (JSON.parse(raw) as StudyNoteDocument[]) : [];
    } catch {
      return [];
    }
  });

  const [isExportingPdf, setIsExportingPdf] = useState(false);
  const [pdfProgress, setPdfProgress] = useState(0);
  const [copiedMd, setCopiedMd] = useState(false);
  const [heroImgFailed, setHeroImgFailed] = useState(false);
  const [previewThumbFailed, setPreviewThumbFailed] = useState(false);

  const sheetRef = useRef<HTMLDivElement | null>(null);
  const urlInputRef = useRef<HTMLInputElement | null>(null);
  const workspaceRef = useRef<HTMLElement | null>(null);

  const detectedVideoId = extractYouTubeId(youtubeUrl);

  useEffect(() => {
    setPreviewThumbFailed(false);
  }, [detectedVideoId]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(savedNotes.slice(0, 20)));
    } catch {
      // Ignore storage quota issues
    }
  }, [savedNotes]);

  useEffect(() => {
    const canonicalUrl = window.location.origin + window.location.pathname;
    let canonicalLink = document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    if (!canonicalLink) {
      canonicalLink = document.createElement('link');
      canonicalLink.rel = 'canonical';
      document.head.appendChild(canonicalLink);
    }
    canonicalLink.href = canonicalUrl;

    let ogUrlMeta = document.querySelector<HTMLMetaElement>('meta[property="og:url"]');
    if (!ogUrlMeta) {
      ogUrlMeta = document.createElement('meta');
      ogUrlMeta.setAttribute('property', 'og:url');
      document.head.appendChild(ogUrlMeta);
    }
    ogUrlMeta.content = canonicalUrl;
  }, []);

  const handleGenerate = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setErrorMsg(null);

    if (!youtubeUrl.trim()) {
      setErrorMsg('Please paste a YouTube video link first.');
      urlInputRef.current?.focus();
      return;
    }

    if (!detectedVideoId) {
      setErrorMsg('Please enter a valid YouTube link (for example, youtube.com/watch?v=... or youtu.be/...).');
      return;
    }

    setIsGenerating(true);
    try {
      const res = await fetch('/api/generate-notes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          url: youtubeUrl.trim(),
          language,
          format,
        }),
      });

      const data = (await res.json()) as StudyNoteDocument & { error?: string };
      if (!res.ok) {
        throw new Error(data.error || 'Could not generate study notes from this video.');
      }

      setActiveNote(data);
      setSavedNotes((prev) => {
        const filtered = prev.filter((item) => item.id !== data.id);
        return [data, ...filtered].slice(0, 20);
      });

      requestAnimationFrame(() => {
        workspaceRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Something went wrong while creating your notes.');
    } finally {
      setIsGenerating(false);
    }
  };

  const handleDownloadPdf = async () => {
    if (!activeNote || isExportingPdf) return;
    setIsExportingPdf(true);
    setPdfProgress(0);
    setErrorMsg(null);

    try {
      await exportNotesToPdf(activeNote, (pct) => setPdfProgress(pct));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not export PDF. Try Print A4 instead.');
    } finally {
      setIsExportingPdf(false);
      setPdfProgress(0);
    }
  };

  const handleCopyMarkdown = async () => {
    if (!activeNote) return;
    const md = buildMarkdownNotes(activeNote);
    await navigator.clipboard.writeText(md);
    setCopiedMd(true);
    setTimeout(() => setCopiedMd(false), 2000);
  };

  const handleDownloadMarkdown = () => {
    if (!activeNote) return;
    const md = buildMarkdownNotes(activeNote);
    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const safeTitle = activeNote.videoTitle
      .toLowerCase()
      .replace(/[^a-z0-9\s-]/g, '')
      .trim()
      .replace(/\s+/g, '-')
      .slice(0, 50);
    a.href = url;
    a.download = `${safeTitle || 'study-notes'}.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleDeleteSaved = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setSavedNotes((prev) => prev.filter((n) => n.id !== id));
    if (activeNote?.id === id) {
      setActiveNote(null);
    }
  };

  const handlePrimaryHeaderAction = () => {
    if (activeNote) {
      void handleDownloadPdf();
    } else {
      urlInputRef.current?.focus();
      document.getElementById('generator')?.scrollIntoView({ behavior: 'smooth' });
    }
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-slate-900 flex flex-col">
      {/* Top Bar Contract: 1 row, 3 zones separated by gap-8 */}
      <header className="no-print sticky top-0 z-30 bg-white/95 backdrop-blur-sm border-b border-slate-200">
        <div className="max-w-[1360px] mx-auto px-4 sm:px-8 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Single-element brand wordmark */}
          <a
            href="#generator"
            className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
          >
            Bikinote
          </a>

          {/* Zone 2: 4 concise single-line nav links */}
          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
            <a
              href="#generator"
              className="hover:text-slate-900 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              Generator
            </a>
            <a
              href="#study-workspace"
              className="hover:text-slate-900 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              Study Sheet
            </a>
            <a
              href="#practice-quiz"
              className="hover:text-slate-900 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              Practice Quiz
            </a>
            <a
              href="#saved-library"
              className="hover:text-slate-900 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              Saved Notes
            </a>
          </nav>

          {/* Zone 3: 1 primary action */}
          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={handlePrimaryHeaderAction}
              disabled={isExportingPdf}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
            >
              {activeNote ? (
                <>
                  {isExportingPdf ? (
                    <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <Download className="w-4 h-4" aria-hidden="true" />
                  )}
                  <span>{isExportingPdf ? `Exporting ${pdfProgress}%` : 'Download PDF'}</span>
                </>
              ) : (
                <>
                  <FileText className="w-4 h-4" aria-hidden="true" />
                  <span>Create Notes</span>
                </>
              )}
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1">
        {/* Hero & Generator Section */}
        <section id="generator" className="no-print max-w-[1360px] mx-auto px-4 sm:px-8 pt-8 sm:pt-12 pb-10">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
            {/* Left Zone: Title + Generator Form */}
            <div className="lg:col-span-7 flex flex-col justify-between">
              <div className="mb-6">
                <p className="text-xs font-medium text-slate-500 mb-2">
                  YouTube Lecture to Study Notes &amp; Printable A4 PDF
                </p>
                <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-slate-900 leading-[1.15] text-balance max-w-2xl">
                  Turn any YouTube lecture into clear study notes &amp; PDFs
                </h1>
                <p className="mt-3 text-base text-slate-600 leading-relaxed max-w-2xl">
                  Paste a lecture link below, pick English, Hinglish, or हिन्दी, and get chapter-wise notes, formulas, revision checklists, and practice questions ready to download.
                </p>
              </div>

              <form
                onSubmit={handleGenerate}
                className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-5"
              >
                <div>
                  <label htmlFor="youtube-url-input" className="block text-sm font-semibold text-slate-900 mb-2">
                    YouTube Video Link
                  </label>
                  <div className="relative flex items-center">
                    <Link2
                      className="w-4 h-4 text-slate-400 absolute left-3.5 pointer-events-none"
                      aria-hidden="true"
                    />
                    <input
                      ref={urlInputRef}
                      id="youtube-url-input"
                      type="url"
                      value={youtubeUrl}
                      onChange={(e) => {
                        setYoutubeUrl(e.target.value);
                        if (errorMsg) setErrorMsg(null);
                      }}
                      placeholder="https://www.youtube.com/watch?v=..."
                      className="w-full pl-10 pr-24 py-3 text-sm bg-slate-50 border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-blue-600 transition-colors"
                    />
                    {youtubeUrl && (
                      <button
                        type="button"
                        onClick={() => {
                          setYoutubeUrl('');
                          setErrorMsg(null);
                        }}
                        className="absolute right-2.5 px-2.5 py-1 text-xs font-medium text-slate-500 hover:text-slate-900 rounded-md"
                      >
                        Clear
                      </button>
                    )}
                  </div>

                  {/* Live Thumbnail Preview when valid YouTube URL is pasted */}
                  {detectedVideoId && (
                    <div className="mt-3 flex items-center gap-3 p-2.5 bg-slate-50 border border-slate-200 rounded-lg">
                      {!previewThumbFailed ? (
                        <img
                          src={getThumbnailUrl(detectedVideoId)}
                          alt="Selected YouTube video thumbnail"
                          referrerPolicy="no-referrer"
                          onError={() => setPreviewThumbFailed(true)}
                          className="w-20 h-12 object-cover rounded border border-slate-200 shrink-0"
                        />
                      ) : (
                        <div className="w-20 h-12 rounded border border-slate-200 bg-slate-100 flex items-center justify-center shrink-0">
                          <BookOpen className="w-4 h-4 text-slate-400" aria-hidden="true" />
                        </div>
                      )}
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-semibold text-slate-900">Video detected</p>
                        <p className="font-study-mono text-xs text-slate-500 truncate">
                          ID: {detectedVideoId} · Ready to convert
                        </p>
                      </div>
                    </div>
                  )}
                </div>

                {/* Controls Row: Language & Format */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label
                      htmlFor="notes-language-select"
                      className="block text-xs font-semibold text-slate-700 mb-1.5"
                    >
                      Notes Language
                    </label>
                    <select
                      id="notes-language-select"
                      value={language}
                      onChange={(e) => setLanguage(e.target.value as NoteLanguage)}
                      className="w-full px-3 py-2.5 text-xs sm:text-sm font-medium bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:bg-white focus:border-blue-600 transition-colors"
                    >
                      {LANGUAGE_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <span className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Study Format
                    </span>
                    <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-lg">
                      {FORMAT_OPTIONS.map((opt) => (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() => setFormat(opt.value)}
                          className={`px-2 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap truncate ${
                            format === opt.value
                              ? 'bg-white text-slate-900 shadow-xs'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {errorMsg && (
                  <div
                    role="alert"
                    className="flex items-start gap-2.5 p-3.5 rounded-lg border border-red-200 bg-red-50 text-red-900 text-sm"
                  >
                    <AlertCircle className="w-4 h-4 text-red-600 mt-0.5 shrink-0" aria-hidden="true" />
                    <div>
                      <span className="font-semibold">Error: </span>
                      <span>{errorMsg}</span>
                    </div>
                  </div>
                )}

                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-1">
                  <button
                    type="submit"
                    disabled={isGenerating}
                    className="inline-flex items-center justify-center gap-2 px-6 py-3 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-65 rounded-lg transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
                  >
                    {isGenerating ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                        <span>Preparing Study Notes...</span>
                      </>
                    ) : (
                      <>
                        <BookOpen className="w-4 h-4" aria-hidden="true" />
                        <span>Generate Study Notes</span>
                      </>
                    )}
                  </button>

                  <p className="text-xs text-slate-500">
                    Works best with public lectures, tutorials &amp; explainer videos
                  </p>
                </div>

                {/* Sample Lectures Row */}
                <div className="pt-4 border-t border-slate-100">
                  <span className="block text-xs font-medium text-slate-500 mb-2">
                    Try a sample lecture:
                  </span>
                  <div className="flex flex-wrap gap-2">
                    {SAMPLE_LECTURES.map((sample) => (
                      <button
                        key={sample.url}
                        type="button"
                        onClick={() => {
                          setYoutubeUrl(sample.url);
                          setErrorMsg(null);
                        }}
                        className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
                      >
                        {sample.label}
                      </button>
                    ))}
                  </div>
                </div>
              </form>
            </div>

            {/* Right Zone: Editorial Study Desk Visual */}
            <div className="lg:col-span-5 flex flex-col">
              <div className="flex-1 bg-white border border-slate-200 rounded-xl p-3 flex flex-col">
                <div className="relative flex-1 min-h-[260px] rounded-lg overflow-hidden bg-slate-100">
                  {!heroImgFailed ? (
                    <img
                      src="/src/assets/images/study_notebook_desk_1797164094357.jpg"
                      alt="Organized student study desk with handwritten notes and tablet"
                      referrerPolicy="no-referrer"
                      onError={() => setHeroImgFailed(true)}
                      className="w-full h-full lg:h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full min-h-[260px] flex flex-col items-center justify-center p-6 text-center bg-slate-100">
                      <BookOpen className="w-8 h-8 text-slate-400 mb-2" aria-hidden="true" />
                      <p className="text-sm font-semibold text-slate-700">Structured A4 Study Sheets</p>
                      <p className="text-xs text-slate-500 mt-1">
                        Chapter summaries, key terms, formulas, and quizzes
                      </p>
                    </div>
                  )}
                </div>

                <div className="pt-3 px-1 grid grid-cols-3 gap-3 text-left">
                  <div>
                    <div className="font-study-mono text-xs font-semibold text-slate-900">01. Notes</div>
                    <p className="text-xs text-slate-500 mt-0.5">Timestamped sections</p>
                  </div>
                  <div>
                    <div className="font-study-mono text-xs font-semibold text-slate-900">02. Quiz</div>
                    <p className="text-xs text-slate-500 mt-0.5">Instant MCQ check</p>
                  </div>
                  <div>
                    <div className="font-study-mono text-xs font-semibold text-slate-900">03. PDF</div>
                    <p className="text-xs text-slate-500 mt-0.5">Clean A4 export</p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Loading State Banner */}
        {isGenerating && (
          <section className="no-print max-w-[1360px] mx-auto px-4 sm:px-8 pb-10">
            <div className="bg-white border border-slate-200 rounded-xl p-8 text-center">
              <Loader2 className="w-7 h-7 text-blue-700 animate-spin mx-auto mb-3" aria-hidden="true" />
              <h2 className="text-lg font-semibold text-slate-900">
                Analyzing lecture &amp; preparing your study sheet
              </h2>
              <p className="text-sm text-slate-500 mt-1 max-w-md mx-auto">
                Extracting key concepts, formulas, definitions, and practice questions from the YouTube video. This usually takes 10–25 seconds.
              </p>
            </div>
          </section>
        )}

        {/* Active Study Workspace (Two-Zone Split: 68% Study Sheet / 32% Export & Quiz Deck) */}
        {activeNote && !isGenerating && (
          <section
            ref={workspaceRef}
            id="study-workspace"
            className="max-w-[1360px] mx-auto px-4 sm:px-8 pb-14"
          >
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
              {/* Left / Main Stage: Printable Study Sheet */}
              <div className="lg:col-span-8">
                <StudyNotesSheet note={activeNote} sheetRef={sheetRef} />
              </div>

              {/* Right Deck: Export Controls, TOC, & Practice Quiz */}
              <aside className="no-print lg:col-span-4 space-y-6 lg:sticky lg:top-22">
                {/* Export & Actions Card */}
                <div className="bg-white border border-slate-200 rounded-xl p-5">
                  <h2 className="text-base font-semibold text-slate-900 mb-1">Export Study Sheet</h2>
                  <p className="text-xs text-slate-500 mb-4">
                    Download clean A4 PDF pages or print directly for offline study.
                  </p>

                  <div className="space-y-2.5">
                    <button
                      type="button"
                      onClick={() => void handleDownloadPdf()}
                      disabled={isExportingPdf}
                      className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-65 rounded-lg transition-colors"
                    >
                      {isExportingPdf ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                          <span className="tabular-nums">Building PDF ({pdfProgress}%)</span>
                        </>
                      ) : (
                        <>
                          <Download className="w-4 h-4" aria-hidden="true" />
                          <span>Download A4 PDF</span>
                        </>
                      )}
                    </button>

                    <div className="grid grid-cols-3 gap-2">
                      <button
                        type="button"
                        onClick={() => window.print()}
                        className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg transition-colors whitespace-nowrap"
                      >
                        <Printer className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Print</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => void handleCopyMarkdown()}
                        className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg transition-colors whitespace-nowrap"
                      >
                        {copiedMd ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-emerald-600" aria-hidden="true" />
                            <span>Copied</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Copy</span>
                          </>
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={handleDownloadMarkdown}
                        className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg transition-colors whitespace-nowrap"
                      >
                        <FileText className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>.MD</span>
                      </button>
                    </div>
                  </div>

                  {/* Quick Section Outline */}
                  {activeNote.sections.length > 0 && (
                    <div className="mt-5 pt-4 border-t border-slate-200">
                      <h3 className="text-xs font-semibold text-slate-700 mb-2">Sections in This Note</h3>
                      <ul className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
                        {activeNote.sections.map((sec, idx) => (
                          <li key={idx}>
                            <a
                              href={`#note-section-${idx}`}
                              className="flex items-baseline justify-between gap-2 text-xs text-slate-600 hover:text-blue-700 py-0.5 transition-colors"
                            >
                              <span className="truncate">
                                <span className="font-study-mono text-slate-400 mr-1.5 tabular-nums">
                                  {String(idx + 1).padStart(2, '0')}.
                                </span>
                                {sec.heading}
                              </span>
                              {sec.timestamp && (
                                <span className="font-study-mono text-[11px] text-slate-400 tabular-nums shrink-0">
                                  {sec.timestamp}
                                </span>
                              )}
                            </a>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>

                {/* Practice Quiz Panel */}
                <PracticeQuizPanel key={activeNote.id} questions={activeNote.practiceQuiz} />
              </aside>
            </div>
          </section>
        )}

        {/* Saved Notes Library */}
        <section id="saved-library" className="no-print max-w-[1360px] mx-auto px-4 sm:px-8 pb-16">
          <div className="pt-8 border-t border-slate-200">
            <div className="flex items-baseline justify-between gap-4 mb-6">
              <div>
                <h2 className="text-xl font-bold tracking-tight text-slate-900">Saved Study Library</h2>
                <p className="text-sm text-slate-500 mt-0.5">
                  Reopen previously generated lecture notes or download their PDFs anytime.
                </p>
              </div>
              <span className="font-study-mono text-xs text-slate-500 tabular-nums">
                {savedNotes.length} {savedNotes.length === 1 ? 'note' : 'notes'} saved
              </span>
            </div>

            {savedNotes.length === 0 ? (
              <div className="bg-white border border-slate-200 rounded-xl p-8 text-center">
                <p className="text-sm font-medium text-slate-700">No saved study notes yet</p>
                <p className="text-xs text-slate-500 mt-1">
                  Paste any YouTube lecture link above to create your first downloadable study PDF.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                {savedNotes.map((item) => {
                  const isCurrent = activeNote?.id === item.id;
                  return (
                    <div
                      key={item.id}
                      onClick={() => {
                        setActiveNote(item);
                        requestAnimationFrame(() => {
                          workspaceRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                        });
                      }}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          setActiveNote(item);
                        }
                      }}
                      className={`group cursor-pointer bg-white border rounded-xl p-4 transition-colors flex flex-col justify-between ${
                        isCurrent
                          ? 'border-blue-600 ring-1 ring-blue-600'
                          : 'border-slate-200 hover:border-slate-300'
                      }`}
                    >
                      <div>
                        <div className="flex items-start gap-3 mb-3">
                          <img
                            src={item.thumbnailUrl}
                            alt={item.videoTitle}
                            referrerPolicy="no-referrer"
                            className="w-20 h-12 object-cover rounded border border-slate-200 shrink-0 bg-slate-100"
                          />
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5 text-xs text-slate-500 mb-1">
                              <span className="text-blue-700 font-medium truncate">{item.subjectTag}</span>
                              <span aria-hidden="true">·</span>
                              <span className="truncate">{LANGUAGE_LABELS[item.language] ?? item.language}</span>
                            </div>
                            <h3 className="text-sm font-semibold text-slate-900 line-clamp-2 leading-snug group-hover:text-blue-700 transition-colors">
                              {item.videoTitle}
                            </h3>
                          </div>
                        </div>
                        <p className="text-xs text-slate-600 line-clamp-2 leading-relaxed">
                          {item.overview}
                        </p>
                      </div>

                      <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between gap-2 text-xs text-slate-500">
                        <span className="truncate">
                          {item.sections.length} sections · {item.practiceQuiz.length} MCQs
                        </span>
                        <button
                          type="button"
                          onClick={(e) => handleDeleteSaved(item.id, e)}
                          aria-label={`Delete notes for ${item.videoTitle}`}
                          className="p-1.5 text-slate-400 hover:text-red-600 rounded-md transition-colors shrink-0"
                        >
                          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </section>
      </main>

      <footer className="no-print border-t border-slate-200 bg-white">
        <div className="max-w-[1360px] mx-auto px-4 sm:px-8 py-5 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-500">
          <span>Bikinote · Built for focused exam prep and lecture revision</span>
          <span>Supports English, Hinglish, and हिन्दी study sheets</span>
        </div>
      </footer>
    </div>
  );
}
