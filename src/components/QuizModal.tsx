import { useEffect, useRef, useState } from 'react';
import {
  X,
  Loader2,
  AlertCircle,
  Info,
  CheckCircle2,
  XCircle,
  RotateCcw,
  ExternalLink,
  Utensils,
  Palette,
  Landmark,
  MapPinned,
} from 'lucide-react';
import type { GeocodedLocation, QuizCategory, QuizPayload } from '../types';

interface QuizModalProps {
  isOpen: boolean;
  location: GeocodedLocation | null;
  onClose: () => void;
  onQuotaExceeded: () => void;
}

const CATEGORIES: {
  id: QuizCategory;
  description: string;
  Icon: typeof Utensils;
}[] = [
  {
    id: 'Local cuisine',
    description: 'Signature dishes, neighborhood eateries, and food traditions.',
    Icon: Utensils,
  },
  {
    id: 'Art and culture',
    description: 'Galleries, architecture, music scenes, and public art.',
    Icon: Palette,
  },
  {
    id: 'Local history',
    description: 'Turning points, heritage monuments, and neighborhood lore.',
    Icon: Landmark,
  },
];

const OPTION_LETTERS = ['A', 'B', 'C', 'D'] as const;

type ModalStage = 'setup' | 'loading' | 'error' | 'playing' | 'results';

export function QuizModal({
  isOpen,
  location,
  onClose,
  onQuotaExceeded,
}: QuizModalProps) {
  const [stage, setStage] = useState<ModalStage>('setup');
  const [selectedCategory, setSelectedCategory] = useState<QuizCategory>('Local cuisine');
  const [hyperlocal, setHyperlocal] = useState(false);
  const [showTooltip, setShowTooltip] = useState(false);
  const [quizData, setQuizData] = useState<QuizPayload | null>(null);
  const [answers, setAnswers] = useState<Record<number, number>>({});
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [canFallbackToStandard, setCanFallbackToStandard] = useState(false);

  const quizAbortRef = useRef<AbortController | null>(null);
  const quizRequestIdRef = useRef(0);

  useEffect(() => {
    if (!isOpen) {
      quizAbortRef.current?.abort();
      return;
    }
    quizAbortRef.current?.abort();
    setStage('setup');
    setQuizData(null);
    setAnswers({});
    setErrorMessage(null);
    setCanFallbackToStandard(false);
    setShowTooltip(false);
  }, [isOpen, location?.id]);

  useEffect(() => {
    return () => {
      quizAbortRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (showTooltip) {
          setShowTooltip(false);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, showTooltip, onClose]);

  if (!isOpen || !location) return null;

  const startQuiz = async (overrideHyperlocal?: boolean) => {
    const useHyperlocal =
      typeof overrideHyperlocal === 'boolean' ? overrideHyperlocal : hyperlocal;

    quizAbortRef.current?.abort();
    const controller = new AbortController();
    quizAbortRef.current = controller;
    const requestId = ++quizRequestIdRef.current;

    setStage('loading');
    setErrorMessage(null);
    setCanFallbackToStandard(false);
    setAnswers({});
    setQuizData(null);

    try {
      const res = await fetch('/api/quiz', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          placeName: location.displayName,
          cityRegion: location.cityRegion,
          lat: location.lat,
          lng: location.lng,
          category: selectedCategory,
          hyperlocal: useHyperlocal,
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (quizRequestIdRef.current !== requestId) return;

      if (res.status === 429 && data?.code === 'RESOURCE_EXHAUSTED') {
        onQuotaExceeded();
      }

      if (!res.ok) {
        setErrorMessage(
          data?.error || 'Could not generate trivia questions. Please try again.'
        );
        setCanFallbackToStandard(useHyperlocal);
        setStage('error');
        return;
      }

      if (!Array.isArray(data?.questions) || data.questions.length === 0) {
        setErrorMessage('No quiz questions were returned. Please try again.');
        setCanFallbackToStandard(useHyperlocal);
        setStage('error');
        return;
      }

      setQuizData({
        questions: data.questions,
        sources: Array.isArray(data.sources) ? data.sources : [],
        grounded: Boolean(data.grounded),
      });
      setStage('playing');
    } catch (err) {
      if ((err as { name?: string })?.name === 'AbortError') return;
      if (quizRequestIdRef.current !== requestId) return;
      setErrorMessage('Network error while generating the quiz. Please try again.');
      setCanFallbackToStandard(useHyperlocal);
      setStage('error');
    }
  };

  const handleSelectOption = (qIndex: number, optIndex: number) => {
    setAnswers((prev) => ({ ...prev, [qIndex]: optIndex }));
  };

  const totalQuestions = quizData?.questions.length ?? 0;
  const answeredCount = Object.keys(answers).length;
  const allAnswered = totalQuestions > 0 && answeredCount === totalQuestions;

  const score = quizData
    ? quizData.questions.reduce((acc, q, idx) => {
        return acc + (answers[idx] === q.correctIndex ? 1 : 0);
      }, 0)
    : 0;

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center p-3 sm:p-4 bg-zinc-950/60 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="quiz-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-2xl max-h-[90vh] bg-[#FBF9F5] border border-[#DCD6CA] rounded-2xl shadow-2xl flex flex-col overflow-hidden text-zinc-900">
        {/* Modal Header */}
        <div className="px-4 sm:px-6 py-4 border-b border-[#E6E1D8] flex items-center justify-between gap-4 bg-white">
          <div className="min-w-0">
            <div className="text-[11px] uppercase tracking-[0.14em] text-blue-800 font-semibold">
              Field Trivia
            </div>
            <h2
              id="quiz-modal-title"
              className="text-lg sm:text-xl font-semibold text-zinc-900 truncate mt-0.5"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              {location.cityRegion}
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close quiz modal"
            className="w-10 h-10 flex items-center justify-center rounded-lg text-zinc-500 hover:text-zinc-900 hover:bg-[#F2EFE8] transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-800"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="flex-1 overflow-y-auto editorial-scroll px-4 sm:px-6 py-5 sm:py-6">
          {stage === 'setup' && (
            <div className="space-y-6">
              <div>
                <h3 className="text-sm font-semibold text-zinc-900">
                  Choose a trivia category
                </h3>
                <p className="text-xs text-zinc-600 mt-1">
                  Test your knowledge with 3 custom questions about {location.displayName}.
                </p>

                <div className="mt-4 grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {CATEGORIES.map(({ id, description, Icon }) => {
                    const active = selectedCategory === id;
                    return (
                      <button
                        key={id}
                        type="button"
                        onClick={() => setSelectedCategory(id)}
                        className={`text-left p-4 rounded-xl border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-800 ${
                          active
                            ? 'bg-blue-950 text-[#FBF9F5] border-blue-950'
                            : 'bg-white text-zinc-900 border-[#DCD6CA] hover:border-zinc-400 hover:bg-[#FAF8F4]'
                        }`}
                      >
                        <Icon
                          className={`w-4 h-4 mb-2.5 ${
                            active ? 'text-amber-300' : 'text-blue-800'
                          }`}
                          aria-hidden="true"
                        />
                        <div className="text-sm font-semibold">{id}</div>
                        <p
                          className={`text-xs mt-1 leading-relaxed ${
                            active ? 'text-zinc-300' : 'text-zinc-600'
                          }`}
                        >
                          {description}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Hyperlocal Mode Toggle */}
              <div className="relative p-4 rounded-xl bg-white border border-[#E6E1D8] flex items-center justify-between gap-4">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <MapPinned className="w-4 h-4 text-blue-800 shrink-0" aria-hidden="true" />
                    <span className="text-sm font-semibold text-zinc-900">
                      Hyperlocal mode
                    </span>

                    <div className="inline-flex items-center">
                      <button
                        type="button"
                        aria-label="About Hyperlocal mode"
                        aria-expanded={showTooltip}
                        onClick={() => setShowTooltip((v) => !v)}
                        onMouseEnter={() => setShowTooltip(true)}
                        onMouseLeave={() => setShowTooltip(false)}
                        onBlur={() => setShowTooltip(false)}
                        className="p-1 text-zinc-400 hover:text-zinc-700 rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-800"
                      >
                        <Info className="w-4 h-4" />
                      </button>

                      {showTooltip && (
                        <div
                          role="tooltip"
                          className="absolute bottom-full left-3 right-3 sm:left-4 sm:right-auto sm:w-72 mb-2 p-3 rounded-lg bg-zinc-900 text-zinc-100 text-xs leading-relaxed shadow-lg z-30"
                        >
                          Hyperlocal mode is harder and uses live Google Maps data to craft questions around real nearby places and streets.
                        </div>
                      )}
                    </div>
                  </div>
                  <p className="text-xs text-zinc-600 mt-1">
                    Pulls real nearby venues and landmarks via Google Maps Grounding Lite for tougher, street-level questions.
                  </p>
                </div>

                <button
                  type="button"
                  role="switch"
                  aria-checked={hyperlocal}
                  aria-label="Toggle Hyperlocal mode"
                  onClick={() => setHyperlocal((v) => !v)}
                  className={`relative inline-flex h-7 w-12 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-800 focus-visible:ring-offset-2 ${
                    hyperlocal ? 'bg-blue-900' : 'bg-zinc-300'
                  }`}
                >
                  <span
                    className={`pointer-events-none inline-block h-6 w-6 rounded-full bg-white shadow transition-transform ${
                      hyperlocal ? 'translate-x-5' : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="min-h-[42px] px-4 py-2 text-sm font-medium text-zinc-700 hover:text-zinc-950 hover:bg-[#EFECE4] rounded-lg transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-800"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => void startQuiz()}
                  className="min-h-[42px] px-5 py-2 bg-zinc-900 text-[#FBF9F5] text-sm font-medium rounded-lg hover:bg-zinc-800 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-zinc-900"
                >
                  Generate Quiz
                </button>
              </div>
            </div>
          )}

          {stage === 'loading' && (
            <div className="py-12 flex flex-col items-center justify-center text-center">
              <Loader2
                className="w-8 h-8 text-blue-900 animate-spin mb-4"
                aria-hidden="true"
              />
              <p
                className="text-lg font-semibold text-zinc-900"
                style={{ fontFamily: 'var(--font-display)' }}
              >
                {hyperlocal
                  ? 'Surveying live Google Maps data…'
                  : 'Preparing your local trivia…'}
              </p>
              <p className="text-xs text-zinc-600 mt-1.5 max-w-sm">
                {hyperlocal
                  ? `Pulling nearby places around ${location.displayName} to build 3 hyperlocal ${selectedCategory.toLowerCase()} questions.`
                  : `Drafting 3 ${selectedCategory.toLowerCase()} questions for ${location.cityRegion}.`}
              </p>
            </div>
          )}

          {stage === 'error' && (
            <div className="py-8 flex flex-col items-center text-center">
              <div className="w-11 h-11 rounded-full bg-red-50 border border-red-200 flex items-center justify-center mb-3">
                <AlertCircle className="w-5 h-5 text-red-600" aria-hidden="true" />
              </div>
              <h3 className="text-base font-semibold text-zinc-900">
                Quiz generation failed
              </h3>
              <p className="text-sm text-zinc-600 mt-1.5 max-w-md leading-relaxed">
                {errorMessage}
              </p>
              <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={() => setStage('setup')}
                  className="min-h-[40px] px-4 py-2 border border-[#DCD6CA] bg-white text-zinc-800 text-sm font-medium rounded-lg hover:bg-[#F4F0E8] transition-colors whitespace-nowrap shrink-0"
                >
                  Change Options
                </button>
                {canFallbackToStandard && (
                  <button
                    type="button"
                    onClick={() => {
                      setHyperlocal(false);
                      void startQuiz(false);
                    }}
                    className="min-h-[40px] px-4 py-2 border border-blue-900/20 bg-blue-50 text-blue-950 text-sm font-medium rounded-lg hover:bg-blue-100 transition-colors whitespace-nowrap shrink-0"
                  >
                    Play Standard Mode
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => void startQuiz()}
                  className="min-h-[40px] px-4 py-2 bg-zinc-900 text-[#FBF9F5] text-sm font-medium rounded-lg hover:bg-zinc-800 transition-colors whitespace-nowrap shrink-0"
                >
                  Try Again
                </button>
              </div>
            </div>
          )}

          {stage === 'playing' && quizData && (
            <div className="space-y-6">
              <div className="flex items-center justify-between text-xs text-zinc-600 pb-3 border-b border-[#E6E1D8]">
                <div className="flex items-center gap-2">
                  <span className="font-medium text-zinc-900">{selectedCategory}</span>
                  {quizData.grounded && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="text-blue-800 font-medium">
                        Hyperlocal (Live Maps)
                      </span>
                    </>
                  )}
                </div>
                <span className="tabular-nums font-medium">
                  {answeredCount} of {totalQuestions} answered
                </span>
              </div>

              <div className="space-y-6">
                {quizData.questions.map((q, qIdx) => (
                  <fieldset key={qIdx} className="space-y-3">
                    <legend className="w-full text-sm sm:text-[15px] font-semibold text-zinc-900 leading-snug flex items-start gap-2.5">
                      <span
                        className="text-xs text-blue-800 font-medium tabular-nums mt-0.5 shrink-0"
                        style={{ fontFamily: 'var(--font-mono)' }}
                      >
                        0{qIdx + 1}
                      </span>
                      <span>{q.question}</span>
                    </legend>

                    <div className="grid grid-cols-1 gap-2 pl-0 sm:pl-6">
                      {q.options.map((opt, optIdx) => {
                        const selected = answers[qIdx] === optIdx;
                        return (
                          <button
                            key={optIdx}
                            type="button"
                            onClick={() => handleSelectOption(qIdx, optIdx)}
                            aria-pressed={selected}
                            className={`w-full text-left min-h-[42px] px-3.5 py-2.5 rounded-lg border text-xs sm:text-sm flex items-center gap-3 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-800 ${
                              selected
                                ? 'bg-blue-950 text-[#FBF9F5] border-blue-950'
                                : 'bg-white text-zinc-800 border-[#DCD6CA] hover:border-zinc-400 hover:bg-[#FAF8F4]'
                            }`}
                          >
                            <span
                              className={`text-[11px] font-semibold tabular-nums shrink-0 ${
                                selected ? 'text-amber-300' : 'text-zinc-400'
                              }`}
                              style={{ fontFamily: 'var(--font-mono)' }}
                            >
                              {OPTION_LETTERS[optIdx]}
                            </span>
                            <span className="leading-snug">{opt}</span>
                          </button>
                        );
                      })}
                    </div>
                  </fieldset>
                ))}
              </div>

              <div className="pt-4 border-t border-[#E6E1D8] flex flex-wrap items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => setStage('setup')}
                  className="min-h-[40px] px-3 py-2 text-xs font-medium text-zinc-600 hover:text-zinc-900 transition-colors"
                >
                  Change Category
                </button>
                <button
                  type="button"
                  disabled={!allAnswered}
                  onClick={() => setStage('results')}
                  className="min-h-[42px] px-5 py-2 bg-zinc-900 text-[#FBF9F5] text-sm font-medium rounded-lg hover:bg-zinc-800 disabled:opacity-40 disabled:pointer-events-none transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-zinc-900"
                >
                  Submit Answers
                </button>
              </div>
            </div>
          )}

          {stage === 'results' && quizData && (
            <div className="space-y-6">
              {/* Score Summary */}
              <div className="p-5 rounded-xl bg-white border border-[#E6E1D8] flex flex-wrap items-center justify-between gap-4">
                <div>
                  <div className="text-[11px] uppercase tracking-[0.14em] text-zinc-500 font-semibold">
                    Final Score
                  </div>
                  <div
                    className="text-3xl font-semibold text-zinc-900 tabular-nums mt-1"
                    style={{ fontFamily: 'var(--font-display)' }}
                  >
                    {score} / {totalQuestions}
                  </div>
                  <p className="text-xs text-zinc-600 mt-1">
                    {score === totalQuestions
                      ? `Flawless expedition through ${location.displayName}.`
                      : score >= 2
                        ? `Sharp local instincts for ${location.displayName}.`
                        : `Every expedition uncovers something new about ${location.displayName}.`}
                  </p>
                </div>

                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      setStage('setup');
                      setAnswers({});
                      setQuizData(null);
                      setErrorMessage(null);
                    }}
                    className="min-h-[40px] px-4 py-2 bg-zinc-900 text-[#FBF9F5] text-xs sm:text-sm font-medium rounded-lg hover:bg-zinc-800 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-zinc-900"
                  >
                    <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Play again</span>
                  </button>
                </div>
              </div>

              {/* Question-by-Question Review */}
              <div className="space-y-4">
                {quizData.questions.map((q, qIdx) => {
                  const chosen = answers[qIdx];
                  const isCorrect = chosen === q.correctIndex;
                  return (
                    <div
                      key={qIdx}
                      className="p-4 rounded-xl bg-white border border-[#E6E1D8] space-y-2.5"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <h4 className="text-sm font-semibold text-zinc-900 leading-snug">
                          0{qIdx + 1}. {q.question}
                        </h4>
                        <span
                          className={`inline-flex items-center gap-1 text-xs font-semibold shrink-0 ${
                            isCorrect ? 'text-emerald-700' : 'text-red-700'
                          }`}
                        >
                          {isCorrect ? (
                            <>
                              <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                              <span>Correct</span>
                            </>
                          ) : (
                            <>
                              <XCircle className="w-4 h-4" aria-hidden="true" />
                              <span>Incorrect</span>
                            </>
                          )}
                        </span>
                      </div>

                      <div className="text-xs space-y-1">
                        {!isCorrect && typeof chosen === 'number' && q.options[chosen] && (
                          <div className="text-red-700">
                            Your answer: <span className="font-medium">{q.options[chosen]}</span>
                          </div>
                        )}
                        <div className="text-emerald-800">
                          Correct answer:{' '}
                          <span className="font-semibold">
                            {q.options[q.correctIndex] ?? ''}
                          </span>
                        </div>
                      </div>

                      {q.explanation && (
                        <p className="text-xs text-zinc-600 leading-relaxed pt-1 border-t border-[#F0ECE4]">
                          {q.explanation}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Mandatory Google Maps Grounding Attribution */}
              {quizData.grounded && quizData.sources.length > 0 && (
                <div className="p-4 rounded-xl bg-[#F5F1E9] border border-[#E6E1D8]">
                  <div className="text-[11px] uppercase tracking-[0.14em] text-zinc-600 font-semibold">
                    Google Maps Sources
                  </div>
                  <p className="text-[11px] text-zinc-500 mt-0.5">
                    Hyperlocal questions grounded using live Google Maps place data:
                  </p>
                  <ul className="mt-2.5 flex flex-wrap gap-x-4 gap-y-2">
                    {quizData.sources.map((src, i) => (
                      <li key={i}>
                        <a
                          href={src.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-xs font-medium text-blue-900 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-800 rounded"
                        >
                          <span>{src.title}</span>
                          <ExternalLink className="w-3 h-3 shrink-0" aria-hidden="true" />
                        </a>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
