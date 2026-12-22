// Draws a song's piano score: MusicXML with Verovio in whatever key is asked for, or a PDF with pdf.js.
// Both libraries are large, so they load the first time a score is shown.
import { h } from './ui.js';

const VEROVIO = '/vendor/verovio-6.5.0/';
const PDFJS = '/vendor/pdfjs-6.5.438/';
const LIBRARY_FILES = {
  MUSICXML: [`${VEROVIO}verovio.js`, `${VEROVIO}verovio-module.js`],
  PDF: [`${PDFJS}pdf.min.js`, `${PDFJS}pdf.worker.min.js`],
};
const MAX_FILES_IN_MEMORY = 4;

export const scoreUrl = (songId, scoreId) => `/api/songs/${songId}/scores/${scoreId}`;

/** Runs `load` once and shares the result; a failure (such as no network) is retried next time. */
function once(load) {
  let pending = null;
  return () => {
    pending ??= load().catch((e) => { pending = null; throw e; });
    return pending;
  };
}

const verovio = once(async () => {
  const [{ default: createModule }, { VerovioToolkit }] = await Promise.all(LIBRARY_FILES.MUSICXML.toReversed().map((f) => import(f)));
  return new VerovioToolkit(await createModule());
});
const pdfjs = once(async () => {
  const lib = await import(LIBRARY_FILES.PDF[0]);
  lib.GlobalWorkerOptions.workerSrc = LIBRARY_FILES.PDF[1];
  return lib;
});

const files = new Map();
/** A score's bytes. Scores never change once uploaded, so recent ones are kept in memory. */
async function scoreFile(url) {
  if (!files.has(url)) {
    const response = await fetch(url, { credentials: 'same-origin' });
    if (!response.ok) throw new Error(`Score request failed (${response.status})`);
    files.set(url, await response.arrayBuffer());
    if (files.size > MAX_FILES_IN_MEMORY) files.delete(files.keys().next().value);
  }
  return files.get(url);
}

/**
 * Asks the service worker to keep these songs' scores, and what draws them, for use with no network.
 * Resolves to false if any could not be fetched.
 */
export async function saveScoresOffline(songs) {
  if (!navigator.serviceWorker?.controller) return true; // plain http: nowhere to keep them
  const urls = new Set(songs.flatMap((song) => (song.scores ?? []).flatMap((s) => [scoreUrl(song.id, s.id), ...LIBRARY_FILES[s.kind]])));
  let ok = true;
  for (const url of urls) {
    try {
      if (!await caches.match(url)) ok = (await fetch(url, { credentials: 'same-origin' })).ok && ok;
    } catch {
      ok = false;
    }
  }
  return ok;
}

async function drawMusicXml(url, { interval, width, fontSize }) {
  const [toolkit, file] = await Promise.all([verovio(), scoreFile(url)]);
  const scale = fontSize * 2; // percent; the usual 20px text gives normal-sized notes
  toolkit.resetOptions();
  toolkit.setOptions({
    scale,
    pageWidth: Math.round((width * 100) / scale),
    pageHeight: Math.round((width * 150) / scale),
    pageMarginLeft: 30, // room for bar numbers, which overhang the stave
    pageMarginRight: 0,
    pageMarginTop: 20,
    pageMarginBottom: 20,
    adjustPageHeight: true,
    breaks: 'auto',
    header: 'none',
    footer: 'none',
    svgViewBox: true,
    ...(interval ? { transpose: interval } : {}),
  });
  if (!toolkit.loadData(new TextDecoder().decode(file))) throw new Error('Unreadable MusicXML');
  const pages = Array.from({ length: toolkit.getPageCount() }, (_, i) => toolkit.renderToSVG(i + 1));
  // Shown as images: nothing inside an uploaded score can run as part of the page.
  return Promise.all(pages.map(async (svg, i) => {
    const src = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
    const [, w, hgt] = /viewBox="0 0 ([\d.]+) ([\d.]+)"/.exec(svg) ?? [null, 1, 1];
    const img = h('img', { src, alt: `Piano score, page ${i + 1}`, style: `aspect-ratio: ${w} / ${hgt}` });
    await img.decode().catch(() => {});
    URL.revokeObjectURL(src);
    return img;
  }));
}

async function drawPdf(url, { width }) {
  const [lib, file] = await Promise.all([pdfjs(), scoreFile(url)]);
  const task = lib.getDocument({ data: file.slice(0), wasmUrl: `${PDFJS}wasm/`, isEvalSupported: false });
  try {
    const doc = await task.promise;
    const density = Math.min(window.devicePixelRatio || 1, 2); // more would exhaust an iPad's canvas memory
    const pages = [];
    for (let n = 1; n <= doc.numPages; n++) {
      const page = await doc.getPage(n);
      const viewport = page.getViewport({ scale: (width * density) / page.getViewport({ scale: 1 }).width });
      const canvas = h('canvas', { width: Math.round(viewport.width), height: Math.round(viewport.height), role: 'img',
        'aria-label': `Piano score, page ${n}` });
      await page.render({ canvas, viewport }).promise;
      pages.push(canvas);
    }
    return pages;
  } finally {
    task.destroy();
  }
}

/** Shows one score at a time in `element`, redrawing when the available width changes. */
export class ScoreView {
  constructor() {
    this.pages = h('div', { class: 'score-pages' });
    this.message = h('p', { class: 'score-message', role: 'status', hidden: true });
    this.element = h('div', { class: 'score-view' }, this.message, this.pages);
    this.drawn = null; // what is on screen or being drawn
    this.queue = Promise.resolve();
    new ResizeObserver(() => { if (this.request) this.show(this.request); }).observe(this.element);
  }

  /** @param request `{ url, kind, interval, fontSize }` */
  show(request) {
    this.request = request;
    const width = Math.floor(this.element.clientWidth);
    if (!width) return; // hidden or not on the page yet; the resize observer calls back
    const wanted = JSON.stringify([request, width]);
    if (wanted === this.drawn) return;
    this.drawn = wanted;
    if (!this.pages.childElementCount) this.say('Opening the piano score…');
    // One at a time, skipping any that a newer key or size has overtaken.
    this.queue = this.queue.then(async () => {
      if (wanted !== this.drawn) return;
      try {
        const draw = request.kind === 'PDF' ? drawPdf : drawMusicXml;
        const pages = await draw(request.url, { ...request, width });
        if (wanted !== this.drawn) return;
        this.pages.replaceChildren(...pages);
        this.say(null);
      } catch (e) {
        console.error('Could not draw the score', e);
        if (wanted !== this.drawn) return;
        this.drawn = null;
        this.pages.replaceChildren(); // never leave the old key on screen
        this.say(navigator.onLine ? "This piano score couldn't be opened." : "This piano score isn't saved on this device. Connect and open it once to keep it.");
      }
    });
  }

  say(text) {
    this.message.textContent = text ?? '';
    this.message.hidden = !text;
  }
}
