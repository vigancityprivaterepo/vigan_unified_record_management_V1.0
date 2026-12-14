import multer from 'multer';
import { UploadValidationError } from './documentUpload';

// Uploads to an office's Files page: scans, PDFs, Word and Excel documents.
// Owner decision 2026-12-10: 25 MB a file, up to 10 files at once.
export const MAX_OFFICE_FILE_BYTES = 25 * 1024 * 1024;
export const MAX_OFFICE_FILES_PER_UPLOAD = 10;

type Kind = { mime: string; magic: 'pdf' | 'png' | 'jpeg' | 'zip' | 'ole' };

// What a file is comes from its extension; its first bytes must agree, so a
// renamed program or web page is refused. Browsers on machines without
// Office installed often send Word/Excel files as application/octet-stream,
// so the declared type only has to be the right one or that.
const KINDS: Record<string, Kind> = {
  pdf: { mime: 'application/pdf', magic: 'pdf' },
  png: { mime: 'image/png', magic: 'png' },
  jpg: { mime: 'image/jpeg', magic: 'jpeg' },
  jpeg: { mime: 'image/jpeg', magic: 'jpeg' },
  docx: { mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', magic: 'zip' },
  xlsx: { mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', magic: 'zip' },
  doc: { mime: 'application/msword', magic: 'ole' },
  xls: { mime: 'application/vnd.ms-excel', magic: 'ole' },
};

export const OFFICE_FILE_EXTENSIONS = Object.keys(KINDS);

function extensionOf(name: string): string {
  const dot = name.lastIndexOf('.');
  return dot < 0 ? '' : name.slice(dot + 1).toLowerCase();
}

function kindOf(name: string): Kind | undefined {
  return KINDS[extensionOf(name)];
}

const startsWith = (buf: Buffer, bytes: number[]) => bytes.every((b, i) => buf[i] === b);

function magicMatches(buf: Buffer, magic: Kind['magic']): boolean {
  switch (magic) {
    case 'pdf': return startsWith(buf, [0x25, 0x50, 0x44, 0x46]); // %PDF
    case 'png': return startsWith(buf, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    case 'jpeg': return startsWith(buf, [0xff, 0xd8, 0xff]);
    case 'zip': return startsWith(buf, [0x50, 0x4b, 0x03, 0x04]);
    case 'ole': return startsWith(buf, [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
  }
}

// The content type stored and served for an accepted file, or null when the
// file's bytes do not match what its name says it is.
export function checkedMimeType(originalName: string, buffer: Buffer): string | null {
  const kind = kindOf(originalName);
  return kind && magicMatches(buffer, kind.magic) ? kind.mime : null;
}

// Only PDFs and images open in the browser; Word and Excel files download.
export const opensInBrowser = (mime: string) => mime === 'application/pdf' || mime.startsWith('image/');

// Word (.docx) and Excel (.xlsx) files are drawn on the Files page itself
// (frontend lib/officeDocPreview.ts), so they can be viewed without
// downloading. The older binary .doc and .xls formats cannot be.
const DRAWN_IN_APP = new Set([KINDS.docx!.mime, KINDS.xlsx!.mime]);
export const canPreview = (mime: string) => opensInBrowser(mime) || DRAWN_IN_APP.has(mime);

// defParamCharset is a multer 2 option its type definitions do not list yet.
const utf8Names = { defParamCharset: 'utf8' } as Record<string, unknown>;

export const officeFileUpload = multer({
  storage: multer.memoryStorage(),
  // File names with ñ and other non-English letters arrive as UTF-8.
  ...utf8Names,
  limits: { fileSize: MAX_OFFICE_FILE_BYTES, files: MAX_OFFICE_FILES_PER_UPLOAD },
  fileFilter: (_req, file, cb) => {
    const kind = kindOf(file.originalname);
    if (!kind || (file.mimetype !== kind.mime && file.mimetype !== 'application/octet-stream')) {
      cb(new UploadValidationError(`${file.originalname}: only PDF, JPG, PNG, Word and Excel files can be uploaded`));
      return;
    }
    cb(null, true);
  },
});
