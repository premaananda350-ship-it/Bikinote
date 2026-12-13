import 'dotenv/config';
import express from 'express';
import type { Request, Response } from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import type { NoteFormat, NoteLanguage, StudyNoteDocument } from './src/types/notes.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

const ALLOWED_YT_HOSTS = new Set([
  'youtube.com',
  'www.youtube.com',
  'm.youtube.com',
  'youtu.be',
  'www.youtu.be',
  'youtube-nocookie.com',
  'www.youtube-nocookie.com',
]);

function extractYouTubeVideoId(rawUrl: string): string | null {
  let parsed: URL;
  try {
    const trimmed = rawUrl.trim();
    const withProtocol = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    parsed = new URL(withProtocol);
  } catch {
    return null;
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return null;
  }

  const host = parsed.hostname.toLowerCase();
  if (!ALLOWED_YT_HOSTS.has(host)) {
    return null;
  }

  let candidate: string | null = null;

  if (host === 'youtu.be' || host === 'www.youtu.be') {
    candidate = parsed.pathname.split('/').filter(Boolean)[0] ?? null;
  } else {
    const vParam = parsed.searchParams.get('v');
    if (vParam) {
      candidate = vParam;
    } else {
      const segments = parsed.pathname.split('/').filter(Boolean);
      if (
        segments.length >= 2 &&
        (segments[0] === 'shorts' || segments[0] === 'live' || segments[0] === 'embed' || segments[0] === 'v')
      ) {
        candidate = segments[1];
      }
    }
  }

  if (!candidate || !/^[a-zA-Z0-9_-]{11}$/.test(candidate)) {
    return null;
  }

  return candidate;
}

interface YouTubeMetadata {
  videoTitle: string;
  channelName: string;
  thumbnailUrl: string;
}

async function fetchYouTubeMetadata(canonicalUrl: string, videoId: string): Promise<YouTubeMetadata> {
  const fallback: YouTubeMetadata = {
    videoTitle: `YouTube Lecture (${videoId})`,
    channelName: 'YouTube Creator',
    thumbnailUrl: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
  };

  try {
    const oembedUrl = `https://www.youtube.com/oembed?url=${encodeURIComponent(canonicalUrl)}&format=json`;
    const res = await fetch(oembedUrl, {
      signal: AbortSignal.timeout(5000),
      headers: { Accept: 'application/json' },
    });
    if (res.ok) {
      const data = (await res.json()) as {
        title?: string;
        author_name?: string;
        thumbnail_url?: string;
      };
      return {
        videoTitle: data.title?.trim() || fallback.videoTitle,
        channelName: data.author_name?.trim() || fallback.channelName,
        thumbnailUrl: data.thumbnail_url?.trim() || fallback.thumbnailUrl,
      };
    }
  } catch {
    // Fallback to watch page title scraping below
  }

  try {
    const pageRes = await fetch(canonicalUrl, {
      signal: AbortSignal.timeout(5000),
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; Bikinote/1.0)',
        'Accept-Language': 'en-US,en;q=0.9',
      },
    });
    if (pageRes.ok) {
      const html = await pageRes.text();
      const titleMatch = html.match(/<meta\s+name="title"\s+content="([^"]+)"/i) ||
        html.match(/<title>([^<]+)<\/title>/i);
      const authorMatch = html.match(/"ownerChannelName":"([^"]+)"/);
      if (titleMatch?.[1]) {
        fallback.videoTitle = decodeHtmlEntities(titleMatch[1].replace(/\s*-\s*YouTube$/i, '').trim());
      }
      if (authorMatch?.[1]) {
        fallback.channelName = decodeHtmlEntities(authorMatch[1].trim());
      }
    }
  } catch {
    // Ignore and return fallback
  }

  return fallback;
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#x27;/g, "'")
    .replace(/&#x2F;/g, '/');
}

function formatSeconds(totalSeconds: number): string {
  const mins = Math.floor(totalSeconds / 60);
  const secs = Math.floor(totalSeconds % 60);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

async function fetchYouTubeTranscript(videoId: string): Promise<string | null> {
  try {
    const watchUrl = `https://www.youtube.com/watch?v=${videoId}`;
    const res = await fetch(watchUrl, {
      signal: AbortSignal.timeout(7000),
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36',
        'Accept-Language': 'en-US,en;q=0.9,hi;q=0.8',
      },
    });

    if (!res.ok) return null;
    const html = await res.text();
    const captionTracksMatch = html.match(/"captionTracks":(\[.*?\])/);
    if (!captionTracksMatch?.[1]) return null;

    const tracks = JSON.parse(captionTracksMatch[1]) as Array<{
      baseUrl?: string;
      languageCode?: string;
      kind?: string;
    }>;

    if (!Array.isArray(tracks) || tracks.length === 0) return null;

    const preferred =
      tracks.find((t) => t.languageCode === 'en' && t.kind !== 'asr') ??
      tracks.find((t) => t.languageCode?.startsWith('en')) ??
      tracks.find((t) => t.languageCode?.startsWith('hi')) ??
      tracks[0];

    if (!preferred?.baseUrl) return null;

    const captionUrl = new URL(preferred.baseUrl);
    captionUrl.searchParams.set('fmt', 'json3');

    const capRes = await fetch(captionUrl.toString(), {
      signal: AbortSignal.timeout(7000),
    });
    if (!capRes.ok) return null;

    const capJson = (await capRes.json()) as {
      events?: Array<{
        tStartMs?: number;
        segs?: Array<{ utf8?: string }>;
      }>;
    };

    const lines: string[] = [];
    for (const ev of capJson.events ?? []) {
      if (!ev.segs) continue;
      const text = ev.segs
        .map((s) => s.utf8 ?? '')
        .join('')
        .replace(/\s+/g, ' ')
        .trim();
      if (!text) continue;
      const stamp = typeof ev.tStartMs === 'number' ? `[${formatSeconds(ev.tStartMs / 1000)}] ` : '';
      lines.push(`${stamp}${text}`);
    }

    const joined = lines.join('\n').trim();
    return joined.length > 80 ? joined.slice(0, 60000) : null;
  } catch {
    return null;
  }
}

const studyNoteSchema = {
  type: Type.OBJECT,
  properties: {
    videoTitle: {
      type: Type.STRING,
      description: 'Clean, accurate title of the lecture or study topic covered in the video.',
    },
    subjectTag: {
      type: Type.STRING,
      description: 'Short subject or discipline label, e.g., Physics, Calculus, Python, Biology, History.',
    },
    estimatedReadMinutes: {
      type: Type.INTEGER,
      description: 'Estimated minutes a student needs to read and review these notes (integer between 2 and 30).',
    },
    overview: {
      type: Type.STRING,
      description: 'A clear 3-4 sentence executive overview explaining the core concepts taught in the video.',
    },
    learningObjectives: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
      description: '3 to 5 clear learning objectives students achieve after studying these notes.',
    },
    sections: {
      type: Type.ARRAY,
      description: 'Structured chapter-wise study note sections following the video flow.',
      items: {
        type: Type.OBJECT,
        properties: {
          heading: { type: Type.STRING, description: 'Clear section heading.' },
          timestamp: {
            type: Type.STRING,
            description: 'Approximate MM:SS timestamp in the video where this section starts, if identifiable.',
          },
          keyIdea: {
            type: Type.STRING,
            description: 'One-sentence core takeaway of this section.',
          },
          bulletPoints: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
            description: 'Detailed, clear study points, mechanisms, steps, or facts taught in this section.',
          },
          formulaOrExample: {
            type: Type.STRING,
            description: 'Any key mathematical formula, code snippet, law, or solved example from this section.',
          },
        },
        required: ['heading', 'keyIdea', 'bulletPoints'],
      },
    },
    keyTerms: {
      type: Type.ARRAY,
      description: 'Important definitions, vocabulary, or laws from the video.',
      items: {
        type: Type.OBJECT,
        properties: {
          term: { type: Type.STRING },
          definition: { type: Type.STRING },
        },
        required: ['term', 'definition'],
      },
    },
    quickRevisionChecklist: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
      description: '5 to 8 crisp revision points for last-minute exam preparation.',
    },
    practiceQuiz: {
      type: Type.ARRAY,
      description: '4 to 5 multiple choice practice questions based strictly on the video content.',
      items: {
        type: Type.OBJECT,
        properties: {
          question: { type: Type.STRING },
          options: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
            description: 'Exactly 4 answer choices.',
          },
          correctIndex: {
            type: Type.INTEGER,
            description: 'Zero-based index (0 to 3) of the correct option.',
          },
          explanation: {
            type: Type.STRING,
            description: 'Brief explanation of why the correct option is right.',
          },
        },
        required: ['question', 'options', 'correctIndex', 'explanation'],
      },
    },
  },
  required: [
    'videoTitle',
    'subjectTag',
    'estimatedReadMinutes',
    'overview',
    'learningObjectives',
    'sections',
    'keyTerms',
    'quickRevisionChecklist',
    'practiceQuiz',
  ],
};

const LANGUAGE_DIRECTIVES: Record<NoteLanguage, string> = {
  english:
    'Write ALL notes, headings, explanations, definitions, checklist items, and quiz questions in crisp, clear academic English suitable for school and university students.',
  hinglish:
    'Write ALL notes, headings, explanations, definitions, checklist items, and quiz questions in natural, easy-to-understand Hinglish (conversational Hindi written in Roman script mixed with standard English academic terms, the way Indian teachers explain concepts in class).',
  hindi:
    'Write ALL notes, headings, explanations, definitions, checklist items, and quiz questions in clear, student-friendly Hindi using Devanagari script (हिन्दी). Keep standard technical/scientific terms or formulas in English brackets where helpful for students.',
  odia:
    'Write ALL notes, headings, explanations, definitions, checklist items, and quiz questions in clear, student-friendly Odia using Odia script (ଓଡ଼ିଆ). Keep standard technical/scientific terms or formulas in English brackets where helpful for students.',
  bengali:
    'Write ALL notes, headings, explanations, definitions, checklist items, and quiz questions in clear, student-friendly Bengali using Bengali script (বাংলা). Keep standard technical/scientific terms or formulas in English brackets where helpful.',
  marathi:
    'Write ALL notes, headings, explanations, definitions, checklist items, and quiz questions in clear, student-friendly Marathi using Devanagari script (मराठी). Keep standard technical/scientific terms or formulas in English brackets where helpful.',
  tamil:
    'Write ALL notes, headings, explanations, definitions, checklist items, and quiz questions in clear, student-friendly Tamil using Tamil script (தமிழ்). Keep standard technical/scientific terms or formulas in English brackets where helpful.',
  telugu:
    'Write ALL notes, headings, explanations, definitions, checklist items, and quiz questions in clear, student-friendly Telugu using Telugu script (తెలుగు). Keep standard technical/scientific terms or formulas in English brackets where helpful.',
  gujarati:
    'Write ALL notes, headings, explanations, definitions, checklist items, and quiz questions in clear, student-friendly Gujarati using Gujarati script (ગુજરાતી). Keep standard technical/scientific terms or formulas in English brackets where helpful.',
  kannada:
    'Write ALL notes, headings, explanations, definitions, checklist items, and quiz questions in clear, student-friendly Kannada using Kannada script (ಕನ್ನಡ). Keep standard technical/scientific terms or formulas in English brackets where helpful.',
  malayalam:
    'Write ALL notes, headings, explanations, definitions, checklist items, and quiz questions in clear, student-friendly Malayalam using Malayalam script (മലയാളം). Keep standard technical/scientific terms or formulas in English brackets where helpful.',
  punjabi:
    'Write ALL notes, headings, explanations, definitions, checklist items, and quiz questions in clear, student-friendly Punjabi using Gurmukhi script (ਪੰਜਾਬੀ). Keep standard technical/scientific terms or formulas in English brackets where helpful.',
  spanish:
    'Write ALL notes, headings, explanations, definitions, checklist items, and quiz questions in clear, student-friendly Spanish (Español).',
  french:
    'Write ALL notes, headings, explanations, definitions, checklist items, and quiz questions in clear, student-friendly French (Français).',
};

function buildPrompt(language: NoteLanguage, format: NoteFormat, meta: YouTubeMetadata, transcript?: string | null): string {
  const languageDirective = LANGUAGE_DIRECTIVES[language] ?? LANGUAGE_DIRECTIVES.english;

  const formatDirective =
    format === 'revision'
      ? 'Focus on high-yield, crisp bullet points, essential formulas, and rapid-review takeaways (4-5 concise sections) so a student can revise the whole lecture in 5 minutes.'
      : format === 'exam_prep'
        ? 'Focus heavily on exam-oriented clarity: derivations/steps, common mistakes, definitions likely to be asked in exams, solved examples, and 5 challenging MCQs (5-7 structured sections).'
        : 'Create thorough, well-organized textbook-quality study notes covering every major concept in the video step-by-step (5-8 detailed sections), including worked examples, formulas, definitions, and practice MCQs.';

  const transcriptBlock = transcript
    ? `\n\nHere is the extracted transcript with timestamps for accuracy:\n"""\n${transcript}\n"""`
    : '';

  return `You are an expert educator creating high-clarity study notes for students from a YouTube educational video.
Video Metadata:
- Title: ${meta.videoTitle}
- Channel: ${meta.channelName}

Language Requirement:
${languageDirective}

Format & Depth Requirement:
${formatDirective}

Accuracy Guidelines:
- Base every section, formula, definition, and quiz question strictly on what is actually taught in this video.
- Preserve accurate MM:SS timestamps when available so students can jump back to the exact part of the video.
- Keep bullet points clear, well-structured, and easy to print as A4 study sheets.
- Ensure every practiceQuiz item has exactly 4 options and a valid correctIndex (0, 1, 2, or 3).${transcriptBlock}`;
}

async function callGeminiWithRetry<T>(fn: () => Promise<T>, maxRetries = 2): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (err: unknown) {
      lastError = err;
      const msg = err instanceof Error ? err.message : String(err);
      const isTransient = msg.includes('503') || msg.includes('UNAVAILABLE') || msg.includes('ETIMEDOUT');
      if (!isTransient || attempt === maxRetries) {
        throw err;
      }
      await new Promise((r) => setTimeout(r, 1000 * (attempt + 1)));
    }
  }
  throw lastError;
}

function getFriendlyApiError(err: unknown): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err);
  if (raw.includes('API_KEY_INVALID') || raw.includes('PERMISSION_DENIED') || raw.includes('403')) {
    return {
      status: 403,
      message: 'API key error or permission denied. Please verify your GEMINI_API_KEY in Settings > Secrets.',
    };
  }
  if (raw.includes('RESOURCE_EXHAUSTED') || raw.includes('429')) {
    return {
      status: 429,
      message: 'Rate limit reached right now. Please wait a few seconds and try again.',
    };
  }
  if (raw.includes('NOT_FOUND') || raw.includes('404')) {
    return {
      status: 404,
      message: 'Could not access that YouTube video. Make sure the video is public and not age-restricted.',
    };
  }
  return {
    status: 500,
    message: 'Could not generate study notes from this video. Please verify the YouTube link is public and try again.',
  };
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true });
  });

  app.get('/robots.txt', (req: Request, res: Response) => {
    const baseUrl =
      process.env.APP_URL?.replace(/\/+$/, '') ||
      `${req.protocol}://${req.get('host') || 'localhost:3000'}`;
    res.type('text/plain').send(`User-agent: *\nAllow: /\n\nSitemap: ${baseUrl}/sitemap.xml\n`);
  });

  app.get('/sitemap.xml', (req: Request, res: Response) => {
    const baseUrl =
      process.env.APP_URL?.replace(/\/+$/, '') ||
      `${req.protocol}://${req.get('host') || 'localhost:3000'}`;
    const lastMod = new Date().toISOString().split('T')[0];
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url>
    <loc>${baseUrl}/</loc>
    <lastmod>${lastMod}</lastmod>
    <changefreq>weekly</changefreq>
    <priority>1.0</priority>
  </url>
</urlset>`;
    res.type('application/xml').send(xml);
  });

  app.post('/api/generate-notes', async (req: Request, res: Response) => {
    try {
      const { url, language = 'english', format = 'comprehensive' } = req.body as {
        url?: string;
        language?: NoteLanguage;
        format?: NoteFormat;
      };

      if (!url || typeof url !== 'string') {
        res.status(400).json({ error: 'Please paste a valid YouTube video URL.' });
        return;
      }

      const videoId = extractYouTubeVideoId(url);
      if (!videoId) {
        res.status(400).json({
          error: 'Invalid YouTube link. Use a standard link like youtube.com/watch?v=... or youtu.be/...',
        });
        return;
      }

      const validLanguage: NoteLanguage =
        typeof language === 'string' && language in LANGUAGE_DIRECTIVES
          ? (language as NoteLanguage)
          : 'english';
      const validFormat: NoteFormat =
        format === 'revision' || format === 'exam_prep' ? format : 'comprehensive';

      const canonicalUrl = `https://www.youtube.com/watch?v=${videoId}`;

      const [metadata, transcript] = await Promise.all([
        fetchYouTubeMetadata(canonicalUrl, videoId),
        fetchYouTubeTranscript(videoId),
      ]);

      let responseText: string | undefined;

      // Fast path when timestamped transcript is available (~3-5s);
      // otherwise fall back to native YouTube video multimodal processing.
      if (transcript) {
        const prompt = buildPrompt(validLanguage, validFormat, metadata, transcript);
        const fastRes = await callGeminiWithRetry(() =>
          ai.models.generateContent({
            model: 'gemini-4-hydrogen',
            contents: prompt,
            config: {
              thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
              responseMimeType: 'application/json',
              responseSchema: studyNoteSchema,
            },
          })
        );
        responseText = fastRes.text;
      } else {
        const prompt = buildPrompt(validLanguage, validFormat, metadata, null);
        const videoRes = await callGeminiWithRetry(() =>
          ai.models.generateContent({
            model: 'gemini-4-hydrogen',
            contents: [
              {
                role: 'user',
                parts: [
                  {
                    fileData: {
                      fileUri: canonicalUrl,
                    },
                  },
                  { text: prompt },
                ],
              },
            ],
            config: {
              thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
              responseMimeType: 'application/json',
              responseSchema: studyNoteSchema,
            },
          })
        );
        responseText = videoRes.text;
      }

      if (!responseText) {
        res.status(502).json({ error: 'Empty response received while generating notes. Please try again.' });
        return;
      }

      const parsed = JSON.parse(responseText) as Omit<
        StudyNoteDocument,
        'id' | 'videoId' | 'youtubeUrl' | 'channelName' | 'thumbnailUrl' | 'language' | 'format' | 'createdAt'
      >;

      const noteDoc: StudyNoteDocument = {
        id: `${videoId}-${validLanguage}-${validFormat}-${Date.now()}`,
        videoId,
        youtubeUrl: canonicalUrl,
        videoTitle: metadata.videoTitle.startsWith('YouTube Lecture (')
          ? parsed.videoTitle || metadata.videoTitle
          : metadata.videoTitle,
        channelName: metadata.channelName,
        thumbnailUrl: metadata.thumbnailUrl,
        language: validLanguage,
        format: validFormat,
        createdAt: new Date().toISOString(),
        subjectTag: parsed.subjectTag || 'Study Notes',
        estimatedReadMinutes: Math.max(2, Math.min(45, Number(parsed.estimatedReadMinutes) || 6)),
        overview: parsed.overview || '',
        learningObjectives: Array.isArray(parsed.learningObjectives) ? parsed.learningObjectives : [],
        sections: Array.isArray(parsed.sections) ? parsed.sections : [],
        keyTerms: Array.isArray(parsed.keyTerms) ? parsed.keyTerms : [],
        quickRevisionChecklist: Array.isArray(parsed.quickRevisionChecklist)
          ? parsed.quickRevisionChecklist
          : [],
        practiceQuiz: Array.isArray(parsed.practiceQuiz)
          ? parsed.practiceQuiz.map((q) => ({
              question: q.question,
              options: Array.isArray(q.options) ? q.options.slice(0, 4) : [],
              correctIndex:
                typeof q.correctIndex === 'number' && q.correctIndex >= 0 && q.correctIndex <= 3
                  ? q.correctIndex
                  : 0,
              explanation: q.explanation || '',
            }))
          : [],
      };

      res.json(noteDoc);
    } catch (err) {
      console.error('Error generating study notes:', err);
      const { status, message } = getFriendlyApiError(err);
      res.status(status).json({ error: message });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Bikinote server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
