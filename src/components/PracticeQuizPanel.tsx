import { useState } from 'react';
import { CheckCircle2, RotateCcw, XCircle } from 'lucide-react';
import type { PracticeQuestion } from '../types/notes.ts';

interface PracticeQuizPanelProps {
  questions: PracticeQuestion[];
}

export function PracticeQuizPanel({ questions }: PracticeQuizPanelProps) {
  const [selectedAnswers, setSelectedAnswers] = useState<Record<number, number>>({});

  if (questions.length === 0) return null;

  const answeredCount = Object.keys(selectedAnswers).length;
  const correctCount = questions.reduce((acc, q, idx) => {
    return acc + (selectedAnswers[idx] === q.correctIndex ? 1 : 0);
  }, 0);

  const handleSelect = (qIdx: number, optIdx: number) => {
    if (selectedAnswers[qIdx] !== undefined) return;
    setSelectedAnswers((prev) => ({ ...prev, [qIdx]: optIdx }));
  };

  const resetQuiz = () => {
    setSelectedAnswers({});
  };

  return (
    <section id="practice-quiz" className="bg-white border border-slate-200 rounded-xl p-5">
      <div className="flex items-center justify-between gap-3 pb-3 mb-4 border-b border-slate-200">
        <div>
          <h2 className="text-base font-semibold text-slate-900">Self-Check Quiz</h2>
          <p className="text-xs text-slate-500 tabular-nums mt-0.5">
            Score: {correctCount}/{questions.length} · Answered: {answeredCount}/{questions.length}
          </p>
        </div>

        {answeredCount > 0 && (
          <button
            type="button"
            onClick={resetQuiz}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 border border-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Reset</span>
          </button>
        )}
      </div>

      <div className="space-y-5">
        {questions.map((q, qIdx) => {
          const picked = selectedAnswers[qIdx];
          const isAnswered = picked !== undefined;
          const isRight = picked === q.correctIndex;

          return (
            <div key={qIdx} className="pb-4 border-b border-slate-100 last:border-b-0 last:pb-0">
              <p className="text-sm font-medium text-slate-900 leading-snug mb-2.5">
                <span className="font-study-mono text-xs text-slate-400 mr-1.5 tabular-nums">
                  {qIdx + 1}.
                </span>
                {q.question}
              </p>

              <div className="space-y-1.5">
                {q.options.map((opt, oIdx) => {
                  const isSelectedOption = picked === oIdx;
                  const isCorrectOption = q.correctIndex === oIdx;

                  let buttonClasses =
                    'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 hover:border-slate-300';

                  if (isAnswered) {
                    if (isCorrectOption) {
                      buttonClasses = 'border-emerald-300 bg-emerald-50 text-emerald-900 font-medium';
                    } else if (isSelectedOption) {
                      buttonClasses = 'border-red-300 bg-red-50 text-red-900';
                    } else {
                      buttonClasses = 'border-slate-200 bg-slate-50/50 text-slate-400';
                    }
                  }

                  return (
                    <button
                      key={oIdx}
                      type="button"
                      disabled={isAnswered}
                      onClick={() => handleSelect(qIdx, oIdx)}
                      className={`w-full text-left flex items-start gap-2.5 px-3 py-2 text-xs sm:text-sm rounded-lg border transition-colors ${buttonClasses}`}
                    >
                      <span className="font-study-mono text-xs mt-0.5 shrink-0">
                        {String.fromCharCode(65 + oIdx)}.
                      </span>
                      <span className="flex-1">{opt}</span>
                      {isAnswered && isCorrectOption && (
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" aria-hidden="true" />
                      )}
                      {isAnswered && isSelectedOption && !isCorrectOption && (
                        <XCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" aria-hidden="true" />
                      )}
                    </button>
                  );
                })}
              </div>

              {isAnswered && (
                <div
                  className={`mt-2.5 p-2.5 rounded-lg border text-xs leading-relaxed ${
                    isRight
                      ? 'bg-emerald-50/60 border-emerald-200 text-emerald-900'
                      : 'bg-amber-50/60 border-amber-200 text-amber-900'
                  }`}
                >
                  <span className="font-semibold">{isRight ? 'Correct: ' : 'Incorrect: '}</span>
                  {q.explanation}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
