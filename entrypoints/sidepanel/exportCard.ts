import type { DocRecord } from '@/lib/storage';

const GRADE_COLOR: Record<string, string> = { A: '#1f9d55', B: '#5aa02c', C: '#c58a00', D: '#d9632b', F: '#c53030' };
const SEV_COLOR: Record<string, string> = { high: '#c53030', medium: '#c58a00', low: '#7a8794', good: '#1f9d55' };

function wrap(ctx: CanvasRenderingContext2D, text: string, maxWidth: number, maxLines: number): string[] {
  const words = text.split(' ');
  const lines: string[] = [];
  let line = '';
  for (const w of words) {
    const test = line ? `${line} ${w}` : w;
    if (ctx.measureText(test).width > maxWidth && line) {
      lines.push(line);
      line = w;
      if (lines.length === maxLines) break;
    } else line = test;
  }
  if (lines.length < maxLines && line) lines.push(line);
  if (lines.length === maxLines && words.join(' ') !== lines.join(' ')) lines[maxLines - 1] = lines[maxLines - 1].replace(/\s*\S*$/, '…');
  return lines;
}

/** Draw a 1200×630 share card (grade + top findings) and download it as a PNG. */
export function exportCard(rec: DocRecord) {
  const W = 1200;
  const H = 630;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d')!;
  const font = (w: number, s: number) => `${w} ${s}px ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif`;

  ctx.fillStyle = '#f6f4ef';
  ctx.fillRect(0, 0, W, H);

  // Grade disc
  ctx.fillStyle = GRADE_COLOR[rec.analysis.grade];
  ctx.beginPath();
  ctx.arc(170, 190, 100, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#fff';
  ctx.font = font(800, 120);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(rec.analysis.grade, 170, 196);

  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#1b2430';
  ctx.font = font(800, 54);
  ctx.fillText(rec.host, 320, 160);
  ctx.font = font(500, 26);
  ctx.fillStyle = '#4a5562';
  wrap(ctx, rec.analysis.summary, 820, 3).forEach((l, i) => ctx.fillText(l, 320, 210 + i * 36));

  const top = rec.analysis.findings.filter((f) => f.verified).slice(0, 4);
  top.forEach((f, i) => {
    const y = 380 + i * 52;
    ctx.fillStyle = SEV_COLOR[f.severity];
    ctx.beginPath();
    ctx.arc(88, y - 9, 9, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#1b2430';
    ctx.font = font(600, 30);
    ctx.fillText(wrap(ctx, f.title, 1020, 1)[0] ?? '', 112, y);
  });

  ctx.fillStyle = '#7a8794';
  ctx.font = font(500, 22);
  ctx.fillText(`Analyzed ${new Date(rec.analysis.analyzedAt).toLocaleDateString()} with ClearTerms`, 70, H - 40);

  const a = document.createElement('a');
  a.download = `clearterms-${rec.host}.png`;
  a.href = c.toDataURL('image/png');
  a.click();
}
