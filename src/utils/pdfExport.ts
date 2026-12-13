import { jsPDF } from 'jspdf';
import type { StudyNoteDocument } from '../types/notes.ts';
import { LANGUAGE_LABELS } from '../types/notes.ts';

const PAGE_W = 1240; // A4 @ 150 DPI
const PAGE_H = 1754;
const MARGIN_X = 90;
const MARGIN_TOP = 96;
const MARGIN_BOTTOM = 94;
const CONTENT_W = PAGE_W - MARGIN_X * 2;
const MAX_Y = PAGE_H - MARGIN_BOTTOM;

const REGIONAL_FALLBACKS =
  '"Noto Sans Devanagari", "Noto Sans Oriya", "Noto Sans Bengali", "Noto Sans Tamil", "Noto Sans Telugu", "Noto Sans Gujarati", "Noto Sans Kannada", "Noto Sans Malayalam", "Noto Sans Gurmukhi"';
const SANS_FONT = `"Plus Jakarta Sans", ${REGIONAL_FALLBACKS}, system-ui, sans-serif`;
const SERIF_FONT = `"Source Serif 4", ${REGIONAL_FALLBACKS}, Georgia, serif`;
const MONO_FONT = `"IBM Plex Mono", ${REGIONAL_FALLBACKS}, monospace`;

const FORMAT_LABELS: Record<StudyNoteDocument['format'], string> = {
  comprehensive: 'Detailed Chapter Notes',
  revision: 'Quick Revision Sheet',
  exam_prep: 'Exam Prep Pack',
};

function sanitizeFileName(title: string): string {
  const cleaned = title
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .slice(0, 56);
  return cleaned || 'youtube-study-notes';
}

function wrapText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const paragraphs = text.replace(/\r\n/g, '\n').split('\n');
  const lines: string[] = [];

  for (const para of paragraphs) {
    const trimmed = para.trimEnd();
    if (!trimmed) {
      lines.push('');
      continue;
    }

    const words = trimmed.split(/\s+/);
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
          // Break unusually long unbroken words/URLs
          let chunk = '';
          for (const ch of word) {
            if (ctx.measureText(chunk + ch).width > maxWidth && chunk) {
              lines.push(chunk);
              chunk = ch;
            } else {
              chunk += ch;
            }
          }
          current = chunk;
        }
      }
    }
    if (current) {
      lines.push(current);
    }
  }

  return lines;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  fill?: string,
  stroke?: string
) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  if (fill) {
    ctx.fillStyle = fill;
    ctx.fill();
  }
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }
}

class PdfPageBuilder {
  private pages: HTMLCanvasElement[] = [];
  private ctx!: CanvasRenderingContext2D;
  private y = MARGIN_TOP;
  private readonly note: StudyNoteDocument;

  constructor(note: StudyNoteDocument) {
    this.note = note;
    this.addPage();
  }

  private addPage() {
    const canvas = document.createElement('canvas');
    canvas.width = PAGE_W;
    canvas.height = PAGE_H;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Could not initialize canvas for PDF rendering.');
    }
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, PAGE_W, PAGE_H);
    ctx.textBaseline = 'top';

    this.pages.push(canvas);
    this.ctx = ctx;
    this.y = MARGIN_TOP;
  }

  public ensureSpace(neededHeight: number) {
    if (this.y + neededHeight > MAX_Y && this.y > MARGIN_TOP + 10) {
      this.addPage();
    }
  }

  public getContext(): CanvasRenderingContext2D {
    return this.ctx;
  }

  public getY(): number {
    return this.y;
  }

  public advanceY(delta: number) {
    this.y += delta;
  }

  public drawDivider(gapTop = 18, gapBottom = 22) {
    this.ensureSpace(gapTop + gapBottom + 4);
    this.y += gapTop;
    this.ctx.strokeStyle = '#e2e8f0';
    this.ctx.lineWidth = 1.5;
    this.ctx.beginPath();
    this.ctx.moveTo(MARGIN_X, this.y);
    this.ctx.lineTo(MARGIN_X + CONTENT_W, this.y);
    this.ctx.stroke();
    this.y += gapBottom;
  }

  public drawLines(
    lines: string[],
    x: number,
    font: string,
    color: string,
    lineHeight: number
  ) {
    this.ctx.font = font;
    this.ctx.fillStyle = color;
    for (const line of lines) {
      this.ensureSpace(lineHeight);
      this.ctx.font = font;
      this.ctx.fillStyle = color;
      if (line) {
        this.ctx.fillText(line, x, this.y);
      }
      this.y += lineHeight;
    }
  }

  public finalizeToPdf(onProgress?: (percent: number) => void): jsPDF {
    const pdf = new jsPDF({
      orientation: 'portrait',
      unit: 'mm',
      format: 'a4',
      compress: true,
    });

    const total = this.pages.length;
    const pageWidthMm = pdf.internal.pageSize.getWidth();
    const pageHeightMm = pdf.internal.pageSize.getHeight();
    const shortTitle =
      this.note.videoTitle.length > 72
        ? `${this.note.videoTitle.slice(0, 69)}...`
        : this.note.videoTitle;

    for (let i = 0; i < total; i++) {
      if (i > 0) {
        pdf.addPage();
      }
      const canvas = this.pages[i];
      const ctx = canvas.getContext('2d')!;
      ctx.textBaseline = 'top';
      ctx.font = `500 18px ${SANS_FONT}`;
      ctx.fillStyle = '#64748b';

      if (i > 0) {
        ctx.fillText(shortTitle, MARGIN_X, 46);
      }

      ctx.fillText('Bikinote Study Sheet', MARGIN_X, PAGE_H - 54);
      const pageLabel = `Page ${i + 1} of ${total}`;
      const labelW = ctx.measureText(pageLabel).width;
      ctx.fillText(pageLabel, PAGE_W - MARGIN_X - labelW, PAGE_H - 54);

      const imgData = canvas.toDataURL('image/jpeg', 0.92);
      pdf.addImage(imgData, 'JPEG', 0, 0, pageWidthMm, pageHeightMm, undefined, 'FAST');

      if (onProgress) {
        onProgress(Math.round(((i + 1) / total) * 100));
      }
    }

    return pdf;
  }
}

export async function exportNotesToPdf(
  note: StudyNoteDocument,
  onProgress?: (percent: number) => void
): Promise<void> {
  if (typeof document !== 'undefined' && document.fonts?.ready) {
    await document.fonts.ready;
  }

  if (onProgress) onProgress(10);

  const builder = new PdfPageBuilder(note);
  const ctx = builder.getContext();

  const formattedDate = new Date(note.createdAt).toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });

  // 1. Metadata line
  const metaText = `${note.subjectTag}  ·  ${FORMAT_LABELS[note.format]}  ·  ${LANGUAGE_LABELS[note.language]}  ·  ${note.estimatedReadMinutes} min read  ·  ${formattedDate}`;
  ctx.font = `600 20px ${SANS_FONT}`;
  const metaLines = wrapText(ctx, metaText, CONTENT_W);
  builder.drawLines(metaLines, MARGIN_X, `600 20px ${SANS_FONT}`, '#1d4ed8', 28);
  builder.advanceY(8);

  // 2. Title
  builder.getContext().font = `700 40px ${SANS_FONT}`;
  const titleLines = wrapText(builder.getContext(), note.videoTitle, CONTENT_W);
  builder.drawLines(titleLines, MARGIN_X, `700 40px ${SANS_FONT}`, '#0f172a', 50);
  builder.advanceY(8);

  // 3. Channel + URL
  builder.getContext().font = `400 20px ${SANS_FONT}`;
  builder.drawLines(
    [`Channel: ${note.channelName}  ·  ${note.youtubeUrl}`],
    MARGIN_X,
    `400 20px ${SANS_FONT}`,
    '#475569',
    28
  );

  builder.drawDivider(18, 22);

  // 4. Overview
  builder.ensureSpace(70);
  builder.drawLines(['Lecture Overview'], MARGIN_X, `700 24px ${SANS_FONT}`, '#0f172a', 34);
  builder.getContext().font = `400 23px ${SERIF_FONT}`;
  const overviewLines = wrapText(builder.getContext(), note.overview, CONTENT_W);
  builder.drawLines(overviewLines, MARGIN_X, `400 23px ${SERIF_FONT}`, '#334155', 34);

  // 5. Learning Objectives Box
  if (note.learningObjectives.length > 0) {
    builder.advanceY(16);
    const boxPad = 24;
    const objFont = `400 21px ${SANS_FONT}`;
    builder.getContext().font = objFont;
    const wrappedObjs = note.learningObjectives.map((obj, idx) =>
      wrapText(builder.getContext(), `${String(idx + 1).padStart(2, '0')}.  ${obj}`, CONTENT_W - boxPad * 2)
    );
    const totalLines = wrappedObjs.reduce((sum, l) => sum + l.length, 0);
    const boxHeight = boxPad * 2 + 32 + totalLines * 30;

    builder.ensureSpace(boxHeight);
    const boxY = builder.getY();
    drawRoundedRect(builder.getContext(), MARGIN_X, boxY, CONTENT_W, boxHeight, 12, '#f8fafc', '#e2e8f0');
    builder.advanceY(boxPad);
    builder.drawLines(['What You Will Learn'], MARGIN_X + boxPad, `700 20px ${SANS_FONT}`, '#0f172a', 32);
    for (const lines of wrappedObjs) {
      builder.drawLines(lines, MARGIN_X + boxPad, objFont, '#334155', 30);
    }
    builder.advanceY(boxPad);
  }

  // 6. Sections
  for (let i = 0; i < note.sections.length; i++) {
    const sec = note.sections[i];
    builder.drawDivider(22, 24);

    const headingText = `${String(i + 1).padStart(2, '0')}. ${sec.heading}`;
    const stampW = sec.timestamp ? 110 : 0;
    builder.getContext().font = `700 26px ${SANS_FONT}`;
    const headingLines = wrapText(builder.getContext(), headingText, CONTENT_W - stampW);

    builder.getContext().font = `500 21px ${SANS_FONT}`;
    const keyIdeaLines = wrapText(
      builder.getContext(),
      `Key Idea: ${sec.keyIdea}`,
      CONTENT_W - 40
    );
    const keyBoxH = 24 + keyIdeaLines.length * 30 + 16;

    // Keep section heading + key idea box together
    builder.ensureSpace(headingLines.length * 36 + keyBoxH + 40);

    const headingStartY = builder.getY();
    if (sec.timestamp) {
      const c = builder.getContext();
      c.font = `600 19px ${MONO_FONT}`;
      c.fillStyle = '#1d4ed8';
      const tw = c.measureText(sec.timestamp).width;
      c.fillText(sec.timestamp, MARGIN_X + CONTENT_W - tw, headingStartY + 4);
    }

    builder.drawLines(headingLines, MARGIN_X, `700 26px ${SANS_FONT}`, '#0f172a', 36);
    builder.advanceY(8);

    // Key Idea box
    const ky = builder.getY();
    drawRoundedRect(builder.getContext(), MARGIN_X, ky, CONTENT_W, keyBoxH, 10, '#eff6ff', '#dbeafe');
    builder.advanceY(14);
    builder.drawLines(keyIdeaLines, MARGIN_X + 20, `500 21px ${SANS_FONT}`, '#1e3a8a', 30);
    builder.advanceY(20);

    // Bullet points
    const bulletFont = `400 22px ${SERIF_FONT}`;
    for (const pt of sec.bulletPoints) {
      builder.getContext().font = bulletFont;
      const lines = wrapText(builder.getContext(), pt, CONTENT_W - 34);
      builder.ensureSpace(lines.length * 33);
      const dotY = builder.getY() + 13;
      const c = builder.getContext();
      c.fillStyle = '#64748b';
      c.beginPath();
      c.arc(MARGIN_X + 10, dotY, 4, 0, Math.PI * 2);
      c.fill();
      builder.drawLines(lines, MARGIN_X + 28, bulletFont, '#334155', 33);
      builder.advanceY(6);
    }

    // Formula / Worked Example box
    if (sec.formulaOrExample) {
      builder.advanceY(8);
      const fFont = `400 20px ${MONO_FONT}`;
      builder.getContext().font = fFont;
      const fLines = wrapText(builder.getContext(), sec.formulaOrExample, CONTENT_W - 44);
      const fBoxH = 22 + 28 + fLines.length * 29 + 18;
      builder.ensureSpace(fBoxH);
      const fy = builder.getY();
      drawRoundedRect(builder.getContext(), MARGIN_X, fy, CONTENT_W, fBoxH, 10, '#f8fafc', '#e2e8f0');
      builder.advanceY(16);
      builder.drawLines(
        ['Formula & Worked Example'],
        MARGIN_X + 22,
        `600 18px ${SANS_FONT}`,
        '#475569',
        28
      );
      builder.drawLines(fLines, MARGIN_X + 22, fFont, '#0f172a', 29);
      builder.advanceY(16);
    }
  }

  // 7. Key Terms & Definitions
  if (note.keyTerms.length > 0) {
    builder.drawDivider(24, 24);
    builder.ensureSpace(120);
    builder.drawLines(['Key Terms & Definitions'], MARGIN_X, `700 26px ${SANS_FONT}`, '#0f172a', 38);
    builder.advanceY(6);

    for (const kt of note.keyTerms) {
      builder.getContext().font = `400 20px ${SANS_FONT}`;
      const defLines = wrapText(builder.getContext(), kt.definition, CONTENT_W - 40);
      const cardH = 18 + 28 + defLines.length * 28 + 14;
      builder.ensureSpace(cardH + 10);
      const cy = builder.getY();
      drawRoundedRect(builder.getContext(), MARGIN_X, cy, CONTENT_W, cardH, 10, '#f8fafc', '#e2e8f0');
      builder.advanceY(14);
      builder.drawLines([kt.term], MARGIN_X + 20, `700 21px ${SANS_FONT}`, '#0f172a', 28);
      builder.drawLines(defLines, MARGIN_X + 20, `400 20px ${SANS_FONT}`, '#475569', 28);
      builder.advanceY(22);
    }
  }

  // 8. Quick Revision Checklist
  if (note.quickRevisionChecklist.length > 0) {
    builder.drawDivider(20, 24);
    builder.ensureSpace(100);
    builder.drawLines(['Quick Revision Checklist'], MARGIN_X, `700 26px ${SANS_FONT}`, '#0f172a', 38);
    builder.advanceY(6);

    const checkFont = `400 21px ${SANS_FONT}`;
    for (const item of note.quickRevisionChecklist) {
      builder.getContext().font = checkFont;
      const lines = wrapText(builder.getContext(), item, CONTENT_W - 40);
      builder.ensureSpace(lines.length * 30 + 6);
      const boxY = builder.getY() + 4;
      drawRoundedRect(builder.getContext(), MARGIN_X + 4, boxY, 18, 18, 4, '#ffffff', '#94a3b8');
      builder.drawLines(lines, MARGIN_X + 34, checkFont, '#334155', 30);
      builder.advanceY(6);
    }
  }

  // 9. Practice Quiz & Answer Key
  if (note.practiceQuiz.length > 0) {
    builder.drawDivider(22, 24);
    builder.ensureSpace(120);
    builder.drawLines(
      ['Practice Questions & Answer Key'],
      MARGIN_X,
      `700 26px ${SANS_FONT}`,
      '#0f172a',
      38
    );
    builder.advanceY(8);

    for (let qIdx = 0; qIdx < note.practiceQuiz.length; qIdx++) {
      const q = note.practiceQuiz[qIdx];
      builder.getContext().font = `600 21px ${SANS_FONT}`;
      const qLines = wrapText(builder.getContext(), `Q${qIdx + 1}. ${q.question}`, CONTENT_W - 36);

      builder.getContext().font = `400 20px ${SANS_FONT}`;
      const optBlocks = q.options.map((opt, oIdx) =>
        wrapText(
          builder.getContext(),
          `${String.fromCharCode(65 + oIdx)}. ${opt}`,
          CONTENT_W - 48
        )
      );
      const optLineCount = optBlocks.reduce((s, b) => s + b.length, 0);

      builder.getContext().font = `400 19px ${SANS_FONT}`;
      const ansLines = wrapText(
        builder.getContext(),
        `Answer: ${String.fromCharCode(65 + q.correctIndex)}  ·  ${q.explanation}`,
        CONTENT_W - 36
      );

      const qBoxH =
        18 + qLines.length * 30 + 8 + optLineCount * 28 + 12 + ansLines.length * 27 + 18;
      builder.ensureSpace(qBoxH + 12);

      const qy = builder.getY();
      drawRoundedRect(builder.getContext(), MARGIN_X, qy, CONTENT_W, qBoxH, 10, '#ffffff', '#e2e8f0');
      builder.advanceY(16);
      builder.drawLines(qLines, MARGIN_X + 18, `600 21px ${SANS_FONT}`, '#0f172a', 30);
      builder.advanceY(6);
      for (const b of optBlocks) {
        builder.drawLines(b, MARGIN_X + 30, `400 20px ${SANS_FONT}`, '#334155', 28);
      }
      builder.advanceY(8);
      builder.drawLines(ansLines, MARGIN_X + 18, `500 19px ${SANS_FONT}`, '#047857', 27);
      builder.advanceY(26);
    }
  }

  const pdf = builder.finalizeToPdf(onProgress);
  pdf.save(`${sanitizeFileName(note.videoTitle)}-notes.pdf`);
}

export function buildMarkdownNotes(note: StudyNoteDocument): string {
  const lines: string[] = [];
  lines.push(`# ${note.videoTitle}`);
  lines.push('');
  lines.push(`- **Channel:** ${note.channelName}`);
  lines.push(`- **Subject:** ${note.subjectTag}`);
  lines.push(`- **Source Video:** ${note.youtubeUrl}`);
  lines.push(`- **Study Format:** ${note.format.replace('_', ' ')} | **Language:** ${note.language}`);
  lines.push('');
  lines.push('## Overview');
  lines.push(note.overview);
  lines.push('');

  if (note.learningObjectives.length > 0) {
    lines.push('## Learning Objectives');
    note.learningObjectives.forEach((obj) => lines.push(`- ${obj}`));
    lines.push('');
  }

  note.sections.forEach((sec, idx) => {
    const stamp = sec.timestamp ? ` (${sec.timestamp})` : '';
    lines.push(`## ${idx + 1}. ${sec.heading}${stamp}`);
    lines.push(`**Key Idea:** ${sec.keyIdea}`);
    lines.push('');
    sec.bulletPoints.forEach((pt) => lines.push(`- ${pt}`));
    if (sec.formulaOrExample) {
      lines.push('');
      lines.push(`> **Formula / Example:** ${sec.formulaOrExample}`);
    }
    lines.push('');
  });

  if (note.keyTerms.length > 0) {
    lines.push('## Key Terms & Definitions');
    note.keyTerms.forEach((kt) => lines.push(`- **${kt.term}:** ${kt.definition}`));
    lines.push('');
  }

  if (note.quickRevisionChecklist.length > 0) {
    lines.push('## Quick Revision Checklist');
    note.quickRevisionChecklist.forEach((item) => lines.push(`- [ ] ${item}`));
    lines.push('');
  }

  if (note.practiceQuiz.length > 0) {
    lines.push('## Practice Questions');
    note.practiceQuiz.forEach((q, idx) => {
      lines.push(`**Q${idx + 1}. ${q.question}**`);
      q.options.forEach((opt, oIdx) => {
        const label = String.fromCharCode(65 + oIdx);
        lines.push(`  ${label}. ${opt}`);
      });
      const ansLabel = String.fromCharCode(65 + q.correctIndex);
      lines.push(`*Answer: ${ansLabel}* — ${q.explanation}`);
      lines.push('');
    });
  }

  return lines.join('\n');
}
