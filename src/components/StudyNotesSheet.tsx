import React, { useState } from 'react';
import { CheckSquare, ExternalLink, Play, Square } from 'lucide-react';
import type { StudyNoteDocument } from '../types/notes.ts';
import { LANGUAGE_LABELS } from '../types/notes.ts';
import { timestampToSeconds } from '../utils/youtube.ts';

interface StudyNotesSheetProps {
  note: StudyNoteDocument;
  sheetRef: React.RefObject<HTMLDivElement | null>;
}

const FORMAT_LABELS: Record<StudyNoteDocument['format'], string> = {
  comprehensive: 'Detailed Chapter Notes',
  revision: 'Quick Revision Sheet',
  exam_prep: 'Exam Prep Pack',
};

export function StudyNotesSheet({ note, sheetRef }: StudyNotesSheetProps) {
  const [checkedItems, setCheckedItems] = useState<Record<number, boolean>>({});
  const [imgFailed, setImgFailed] = useState(false);

  const toggleChecklist = (index: number) => {
    setCheckedItems((prev) => ({ ...prev, [index]: !prev[index] }));
  };

  const formattedDate = new Date(note.createdAt).toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });

  return (
    <article
      ref={sheetRef}
      id="study-sheet-printable"
      className="print-full-width bg-white border border-slate-200 rounded-xl p-6 sm:p-10 text-slate-900"
    >
      {/* Block 1: Paper Header & Video Source */}
      <header className="pdf-block pb-7 border-b border-slate-200">
        <div className="flex flex-col sm:flex-row gap-5 sm:items-start justify-between">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-slate-500 mb-3">
              <span className="text-blue-700 font-semibold">{note.subjectTag}</span>
              <span aria-hidden="true">·</span>
              <span>{FORMAT_LABELS[note.format]}</span>
              <span aria-hidden="true">·</span>
              <span>{LANGUAGE_LABELS[note.language]}</span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">{note.estimatedReadMinutes} min read</span>
              <span aria-hidden="true">·</span>
              <span>{formattedDate}</span>
            </div>

            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 leading-snug text-balance">
              {note.videoTitle}
            </h1>

            <div className="mt-3 flex flex-wrap items-center gap-4 text-sm text-slate-600">
              <span>Channel: {note.channelName}</span>
              <a
                href={note.youtubeUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="no-print inline-flex items-center gap-1.5 text-blue-700 hover:text-blue-800 font-medium underline underline-offset-4"
              >
                <span>Watch on YouTube</span>
                <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
              </a>
            </div>
          </div>

          <div className="w-full sm:w-44 shrink-0">
            {!imgFailed ? (
              <img
                src={note.thumbnailUrl}
                alt={note.videoTitle}
                referrerPolicy="no-referrer"
                onError={() => setImgFailed(true)}
                className="w-full aspect-video object-cover rounded-lg border border-slate-200"
              />
            ) : (
              <div className="w-full aspect-video rounded-lg border border-slate-200 bg-slate-100 flex flex-col items-center justify-center p-3 text-center">
                <Play className="w-5 h-5 text-slate-500 mb-1" aria-hidden="true" />
                <span className="text-xs font-medium text-slate-600 line-clamp-2">{note.subjectTag}</span>
              </div>
            )}
          </div>
        </div>

        {/* Overview */}
        <div className="mt-6 pt-6 border-t border-slate-100">
          <h2 className="text-sm font-semibold tracking-tight text-slate-900 mb-2">Lecture Overview</h2>
          <p className="font-study-serif text-[16px] leading-relaxed text-slate-700">{note.overview}</p>
        </div>

        {note.learningObjectives.length > 0 && (
          <div className="mt-5 bg-slate-50 border border-slate-200 rounded-lg p-4">
            <h3 className="text-xs font-semibold text-slate-800 mb-2.5">What You Will Learn</h3>
            <ul className="space-y-1.5 text-sm text-slate-700">
              {note.learningObjectives.map((obj, idx) => (
                <li key={idx} className="flex items-start gap-2.5">
                  <span className="font-study-mono text-xs text-blue-700 font-semibold mt-0.5 tabular-nums">
                    0{idx + 1}.
                  </span>
                  <span>{obj}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </header>

      {/* Block 2+: Chapter / Topic Sections */}
      <div className="divide-y divide-slate-200">
        {note.sections.map((section, idx) => {
          const seconds = timestampToSeconds(section.timestamp);
          const timestampHref =
            seconds !== null ? `${note.youtubeUrl}&t=${seconds}s` : note.youtubeUrl;

          return (
            <section
              key={idx}
              id={`note-section-${idx}`}
              className="pdf-block py-7 first:pt-7 last:pb-7"
            >
              <div className="flex flex-wrap items-baseline justify-between gap-3 mb-2.5">
                <h2 className="text-lg sm:text-xl font-semibold text-slate-900 tracking-tight">
                  <span className="font-study-mono text-sm text-slate-400 mr-2.5 tabular-nums">
                    {String(idx + 1).padStart(2, '0')}.
                  </span>
                  {section.heading}
                </h2>

                {section.timestamp && (
                  <a
                    href={timestampHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-study-mono text-xs text-blue-700 hover:text-blue-800 tabular-nums whitespace-nowrap shrink-0 underline underline-offset-4"
                  >
                    {section.timestamp}
                  </a>
                )}
              </div>

              <p className="text-sm font-medium text-slate-800 bg-blue-50/60 border border-blue-100 rounded-lg px-3.5 py-2.5 mb-4">
                Key Idea: {section.keyIdea}
              </p>

              <ul className="space-y-2.5 font-study-serif text-[15.5px] leading-relaxed text-slate-700">
                {section.bulletPoints.map((point, pIdx) => (
                  <li key={pIdx} className="flex items-start gap-3">
                    <span
                      aria-hidden="true"
                      className="w-1.5 h-1.5 rounded-full bg-slate-400 mt-2.5 shrink-0"
                    />
                    <span>{point}</span>
                  </li>
                ))}
              </ul>

              {section.formulaOrExample && (
                <div className="mt-4 bg-slate-50 border border-slate-200 rounded-lg p-4">
                  <div className="text-xs font-semibold text-slate-600 mb-1.5">
                    Formula & Worked Example
                  </div>
                  <div className="font-study-mono text-sm text-slate-900 whitespace-pre-wrap leading-relaxed">
                    {section.formulaOrExample}
                  </div>
                </div>
              )}
            </section>
          );
        })}
      </div>

      {/* Block: Key Terms & Definitions */}
      {note.keyTerms.length > 0 && (
        <section id="note-key-terms" className="pdf-block pt-7 pb-7 border-t border-slate-200">
          <h2 className="text-lg font-semibold text-slate-900 mb-4">Key Terms & Definitions</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            {note.keyTerms.map((item, idx) => (
              <div key={idx} className="border border-slate-200 rounded-lg p-3.5 bg-slate-50/50">
                <dt className="text-sm font-semibold text-slate-900 mb-1">{item.term}</dt>
                <dd className="text-sm text-slate-600 leading-relaxed">{item.definition}</dd>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Block: Quick Revision Checklist */}
      {note.quickRevisionChecklist.length > 0 && (
        <section id="note-revision-checklist" className="pdf-block pt-7 pb-7 border-t border-slate-200">
          <h2 className="text-lg font-semibold text-slate-900 mb-3">Quick Revision Checklist</h2>
          <div className="space-y-2">
            {note.quickRevisionChecklist.map((item, idx) => {
              const checked = Boolean(checkedItems[idx]);
              return (
                <button
                  key={idx}
                  type="button"
                  onClick={() => toggleChecklist(idx)}
                  className="w-full text-left flex items-start gap-3 p-2.5 rounded-lg hover:bg-slate-50 transition-colors"
                >
                  {checked ? (
                    <CheckSquare className="w-4 h-4 text-emerald-600 mt-0.5 shrink-0" aria-hidden="true" />
                  ) : (
                    <Square className="w-4 h-4 text-slate-400 mt-0.5 shrink-0" aria-hidden="true" />
                  )}
                  <span
                    className={`text-sm leading-relaxed ${
                      checked ? 'line-through text-slate-400' : 'text-slate-700'
                    }`}
                  >
                    {item}
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* Block: Printable Quiz Answer Summary (ensures PDF includes practice questions & answers) */}
      {note.practiceQuiz.length > 0 && (
        <section className="pdf-block pt-7 border-t border-slate-200">
          <h2 className="text-lg font-semibold text-slate-900 mb-4">Practice Questions & Answer Key</h2>
          <div className="space-y-4">
            {note.practiceQuiz.map((q, qIdx) => (
              <div key={qIdx} className="border border-slate-200 rounded-lg p-4">
                <p className="text-sm font-semibold text-slate-900 mb-2">
                  <span className="font-study-mono text-slate-500 mr-2 tabular-nums">Q{qIdx + 1}.</span>
                  {q.question}
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-sm text-slate-700 mb-2.5">
                  {q.options.map((opt, oIdx) => (
                    <div key={oIdx}>
                      <span className="font-study-mono text-xs text-slate-500 mr-1.5">
                        {String.fromCharCode(65 + oIdx)}.
                      </span>
                      {opt}
                    </div>
                  ))}
                </div>
                <p className="text-xs text-slate-600 pt-2 border-t border-slate-100">
                  <span className="font-semibold text-emerald-700">
                    Answer: {String.fromCharCode(65 + q.correctIndex)}
                  </span>{' '}
                  · {q.explanation}
                </p>
              </div>
            ))}
          </div>
        </section>
      )}
    </article>
  );
}
