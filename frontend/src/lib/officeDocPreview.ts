// Reads Word (.docx) and Excel (.xlsx) files in the browser so the Files page
// can show them without a download. Both formats are zip archives of XML; the
// browser's own DecompressionStream unzips them, so no library is needed.
// The result is plain data (text, bold/italic, tables) that React renders as
// text, so nothing inside a document can run as code on the page.
// Layout is simplified: no images, page breaks, fonts or cell formulas.

export type Run = { text: string; bold?: boolean; italic?: boolean; underline?: boolean };
export type Block =
  | { kind: 'para'; style: 'title' | 'h1' | 'h2' | 'h3' | 'body'; list: boolean; runs: Run[] }
  | { kind: 'table'; rows: Block[][][] };
export type Sheet = { name: string; rows: string[][]; truncated: boolean };

// Big enough for real office files, small enough that a crafted "zip bomb" cannot
// fill the browser's memory.
const MAX_ENTRY_BYTES = 40 * 1024 * 1024;
const MAX_SHEET_ROWS = 1000;
const MAX_SHEET_COLS = 60;

type ZipEntry = { method: number; compressedSize: number; localOffset: number };

function zipEntries(buf: ArrayBuffer): Map<string, ZipEntry> {
  const view = new DataView(buf);
  // The end-of-central-directory record sits in the last 64 KB + 22 bytes.
  let eocd = -1;
  for (let i = buf.byteLength - 22; i >= Math.max(0, buf.byteLength - 65557); i--) {
    if (view.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error('not a zip');
  const count = view.getUint16(eocd + 10, true);
  let at = view.getUint32(eocd + 16, true);
  const names = new TextDecoder();
  const entries = new Map<string, ZipEntry>();
  for (let n = 0; n < count; n++) {
    if (view.getUint32(at, true) !== 0x02014b50) throw new Error('bad zip directory');
    const method = view.getUint16(at + 10, true);
    const compressedSize = view.getUint32(at + 20, true);
    const nameLen = view.getUint16(at + 28, true);
    const extraLen = view.getUint16(at + 30, true);
    const commentLen = view.getUint16(at + 32, true);
    const localOffset = view.getUint32(at + 42, true);
    const name = names.decode(new Uint8Array(buf, at + 46, nameLen));
    entries.set(name, { method, compressedSize, localOffset });
    at += 46 + nameLen + extraLen + commentLen;
  }
  return entries;
}

async function inflate(data: Uint8Array<ArrayBuffer>): Promise<Uint8Array> {
  const reader = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
  const parts: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.length;
    if (total > MAX_ENTRY_BYTES) { await reader.cancel(); throw new Error('file too large to show'); }
    parts.push(value);
  }
  const out = new Uint8Array(total);
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}

async function readXml(buf: ArrayBuffer, entries: Map<string, ZipEntry>, name: string): Promise<Document | null> {
  const e = entries.get(name);
  if (!e) return null;
  const view = new DataView(buf);
  const start = e.localOffset + 30 + view.getUint16(e.localOffset + 26, true) + view.getUint16(e.localOffset + 28, true);
  const raw = new Uint8Array(buf, start, e.compressedSize);
  const bytes = e.method === 0 ? raw : e.method === 8 ? await inflate(raw) : null;
  if (!bytes) throw new Error('unsupported zip compression');
  const doc = new DOMParser().parseFromString(new TextDecoder().decode(bytes), 'application/xml');
  if (doc.getElementsByTagName('parsererror').length) throw new Error('unreadable XML');
  return doc;
}

const kids = (el: Element) => Array.from(el.children);
const named = (el: Element, local: string) => kids(el).filter((c) => c.localName === local);
const first = (el: Element, local: string) => kids(el).find((c) => c.localName === local);
const attr = (el: Element | undefined, local: string) => el ? (Array.from(el.attributes).find((a) => a.localName === local)?.value ?? null) : null;
// <w:b/> and <w:b w:val="true"/> mean on; w:val="0"/"false" means off.
const flag = (props: Element | undefined, local: string) => {
  const el = props && first(props, local);
  if (!el) return false;
  const v = attr(el, 'val');
  return v === null || !['0', 'false', 'none'].includes(v);
};

// ---- Word ----------------------------------------------------------------

function runsOf(el: Element, out: Run[]) {
  for (const c of kids(el)) {
    if (c.localName === 'r') {
      const props = first(c, 'rPr');
      const style = { bold: flag(props, 'b'), italic: flag(props, 'i'), underline: flag(props, 'u') };
      let text = '';
      for (const t of kids(c)) {
        if (t.localName === 't') text += t.textContent ?? '';
        else if (t.localName === 'tab') text += '\t';
        else if (t.localName === 'br' || t.localName === 'cr') text += '\n';
      }
      if (text) out.push({ text, ...style });
    } else if (['hyperlink', 'smartTag', 'ins', 'fldSimple', 'sdt', 'sdtContent'].includes(c.localName)) {
      runsOf(c, out);
    }
  }
}

function paraStyle(p: Element): 'title' | 'h1' | 'h2' | 'h3' | 'body' {
  const id = (attr(first(first(p, 'pPr') ?? p, 'pStyle'), 'val') ?? '').toLowerCase();
  if (id === 'title') return 'title';
  const m = /^heading(\d)$/.exec(id);
  if (!m) return 'body';
  return m[1] === '1' ? 'h1' : m[1] === '2' ? 'h2' : 'h3';
}

function blocksOf(container: Element): Block[] {
  const out: Block[] = [];
  for (const c of kids(container)) {
    if (c.localName === 'p') {
      const runs: Run[] = [];
      runsOf(c, runs);
      const pPr = first(c, 'pPr');
      out.push({ kind: 'para', style: paraStyle(c), list: !!(pPr && first(pPr, 'numPr')), runs });
    } else if (c.localName === 'tbl') {
      out.push({ kind: 'table', rows: named(c, 'tr').map((tr) => named(tr, 'tc').map((tc) => blocksOf(tc))) });
    } else if (c.localName === 'sdt') {
      const content = first(c, 'sdtContent');
      if (content) out.push(...blocksOf(content));
    }
  }
  return out;
}

export async function readDocx(buf: ArrayBuffer): Promise<Block[]> {
  const entries = zipEntries(buf);
  const doc = await readXml(buf, entries, 'word/document.xml');
  const body = doc && Array.from(doc.getElementsByTagNameNS('*', 'body'))[0];
  if (!body) throw new Error('no document body');
  return blocksOf(body);
}

// ---- Excel ---------------------------------------------------------------

// "AB12" -> column index 27.
function columnOf(ref: string): number {
  let n = 0;
  for (const ch of ref) {
    const code = ch.charCodeAt(0);
    if (code < 65 || code > 90) break;
    n = n * 26 + (code - 64);
  }
  return n - 1;
}

export async function readXlsx(buf: ArrayBuffer): Promise<Sheet[]> {
  const entries = zipEntries(buf);
  const shared: string[] = [];
  const sst = await readXml(buf, entries, 'xl/sharedStrings.xml');
  if (sst) {
    for (const si of Array.from(sst.documentElement.children)) {
      shared.push(Array.from(si.getElementsByTagNameNS('*', 't')).map((t) => t.textContent ?? '').join(''));
    }
  }
  const workbook = await readXml(buf, entries, 'xl/workbook.xml');
  const rels = await readXml(buf, entries, 'xl/_rels/workbook.xml.rels');
  if (!workbook || !rels) throw new Error('no workbook');
  const targets = new Map(Array.from(rels.documentElement.children).map((r) => [r.getAttribute('Id'), r.getAttribute('Target') ?? '']));

  const sheets: Sheet[] = [];
  for (const s of Array.from(workbook.getElementsByTagNameNS('*', 'sheet'))) {
    const target = targets.get(attr(s, 'id'));
    if (!target) continue;
    const path = target.startsWith('/') ? target.slice(1) : `xl/${target}`;
    const xml = await readXml(buf, entries, path);
    if (!xml) continue;
    const rows: string[][] = [];
    let truncated = false;
    for (const row of Array.from(xml.getElementsByTagNameNS('*', 'row'))) {
      const r = Number(row.getAttribute('r') ?? rows.length + 1) - 1;
      if (r >= MAX_SHEET_ROWS) { truncated = true; break; }
      const cells: string[] = [];
      for (const c of named(row, 'c')) {
        const col = columnOf(c.getAttribute('r') ?? '');
        if (col < 0 || col >= MAX_SHEET_COLS) { if (col >= MAX_SHEET_COLS) truncated = true; continue; }
        const type = c.getAttribute('t');
        const v = first(c, 'v')?.textContent ?? '';
        cells[col] = type === 's' ? (shared[Number(v)] ?? '')
          : type === 'inlineStr' ? Array.from(c.getElementsByTagNameNS('*', 't')).map((t) => t.textContent ?? '').join('')
          : type === 'b' ? (v === '1' ? 'TRUE' : 'FALSE')
          : v;
      }
      rows[r] = Array.from(cells, (x) => x ?? '');
    }
    sheets.push({ name: s.getAttribute('name') ?? `Sheet ${sheets.length + 1}`, rows: Array.from(rows, (x) => x ?? []), truncated });
  }
  return sheets;
}
