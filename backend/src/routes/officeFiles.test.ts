import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../app';
import { prisma } from '../lib/prisma';
import { loginAgent } from '../testUtils/loginAgent';

// An office's own files: upload, list, find, open, edit, archive, folders,
// and who may reach them.
const PDF = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n');
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
const DOCX = Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x14, 0, 0, 0]);

describe('office files', () => {
  const app = createApp();
  let cswdId = '';
  let agriId = '';

  beforeAll(async () => {
    cswdId = (await prisma.office.findUniqueOrThrow({ where: { slug: 'cswd' } })).id;
    agriId = (await prisma.office.findUniqueOrThrow({ where: { slug: 'agriculture' } })).id;
  });

  afterAll(async () => {
    await prisma.officeFile.deleteMany({ where: { officeId: { in: [cswdId, agriId] } } });
    await prisma.officeFolder.deleteMany({ where: { officeId: { in: [cswdId, agriId] } } });
    await prisma.$disconnect();
  });

  it('uploads several files into a folder, lists, finds and opens them, and logs each look', async () => {
    const staff = await loginAgent(app, 'cswd.demo');
    const folder = await staff.post(`/offices/${cswdId}/folders`).send({ name: 'Memos 2026' });
    expect(folder.status).toBe(201);
    expect((await staff.post(`/offices/${cswdId}/folders`).send({ name: 'memos 2026' })).status).toBe(409);

    const up = await staff
      .post(`/offices/${cswdId}/files`)
      .field('docType', 'Memo')
      .field('folderId', folder.body.id)
      .field('docDate', '2026-11-05')
      .field('referenceNo', 'MEMO-2026-041')
      .field('tags', 'Relief, typhoon')
      .field('titles', JSON.stringify(['Relief distribution schedule']))
      .attach('files', PDF, { filename: 'relief.pdf', contentType: 'application/pdf' })
      .attach('files', DOCX, { filename: 'Pañgasinan notes.docx', contentType: 'application/octet-stream' });
    expect(up.status).toBe(201);
    expect(up.body.created.map((c: { title: string }) => c.title)).toEqual(['Relief distribution schedule', 'Pañgasinan notes']);

    const list = await staff.get(`/offices/${cswdId}/files`).query({ folder: folder.body.id });
    expect(list.body.total).toBe(2);
    const pdf = list.body.items.find((f: { title: string }) => f.title === 'Relief distribution schedule');
    expect(pdf).toMatchObject({ docType: 'Memo', docDate: '2026-11-05', tags: ['relief', 'typhoon'], folderName: 'Memos 2026', opensInBrowser: true, addedBy: expect.any(String) });

    expect((await staff.get(`/offices/${cswdId}/files`).query({ q: 'memo-2026' })).body.total).toBe(2);
    expect((await staff.get(`/offices/${cswdId}/files`).query({ q: 'distribution' })).body.total).toBe(1);
    expect((await staff.get(`/offices/${cswdId}/files`).query({ q: 'typhoon' })).body.total).toBe(2);
    expect((await staff.get(`/offices/${cswdId}/files`).query({ year: 2026, type: 'Memo' })).body.total).toBe(2);
    expect((await staff.get(`/offices/${cswdId}/files`).query({ year: 2019 })).body.total).toBe(0);

    const overview = await staff.get(`/offices/${cswdId}/folders`);
    expect(overview.body.folders).toEqual([{ id: folder.body.id, name: 'Memos 2026', count: 2 }]);
    expect(overview.body.years).toContain(2026);

    const view = await staff.get(`/offices/${cswdId}/files/${pdf.id}/content`).buffer(true);
    expect(view.status).toBe(200);
    expect(view.headers['content-disposition']).toMatch(/^inline/);
    expect(Buffer.from(view.body).subarray(0, 4).toString()).toBe('%PDF');
    const word = list.body.items.find((f: { opensInBrowser: boolean }) => !f.opensInBrowser);
    expect((await staff.get(`/offices/${cswdId}/files/${word.id}/content`)).headers['content-disposition']).toMatch(/^attachment.*UTF-8''Pa%C3%B1gasinan/);
    // A .docx can be viewed on the page: listed as previewable, and ?preview=1 is logged as a view.
    expect(word).toMatchObject({ opensInBrowser: false, canPreview: true });
    expect((await staff.get(`/offices/${cswdId}/files/${word.id}/content`).query({ preview: '1' })).status).toBe(200);
    const wordLog = await prisma.auditLog.findMany({ where: { tableName: 'office_file', recordId: word.id, action: 'read' } });
    expect(wordLog.map((l) => (l.changedFields as { event: string }).event).sort()).toEqual(['file_download', 'file_view']);

    const logged = await prisma.auditLog.findMany({ where: { tableName: 'office_file', recordId: pdf.id } });
    expect(logged.map((l) => l.action).sort()).toEqual(['insert', 'read']);
  });

  it('refuses files that are not what their name says, and the wrong kinds', async () => {
    const staff = await loginAgent(app, 'cswd.demo');
    const fake = await staff.post(`/offices/${cswdId}/files`).field('docType', 'Report')
      .attach('files', Buffer.from('<script>alert(1)</script>'), { filename: 'report.pdf', contentType: 'application/pdf' });
    expect(fake.status).toBe(400);
    const exe = await staff.post(`/offices/${cswdId}/files`).field('docType', 'Report')
      .attach('files', Buffer.from('MZ'), { filename: 'setup.exe', contentType: 'application/octet-stream' });
    expect(exe.status).toBe(400);
    expect((await staff.post(`/offices/${cswdId}/files`).field('docType', 'Nonsense').attach('files', PNG, 'scan.png')).status).toBe(400);
  });

  it('edits, moves and archives a file; a folder with files cannot be archived', async () => {
    const staff = await loginAgent(app, 'cswd.demo');
    const folder = (await staff.post(`/offices/${cswdId}/folders`).send({ name: 'Contracts' })).body;
    const up = await staff.post(`/offices/${cswdId}/files`).field('docType', 'Contract').field('folderId', folder.id).attach('files', PNG, 'signed page.png');
    const id = up.body.created[0].id;

    expect((await staff.delete(`/offices/${cswdId}/folders/${folder.id}`)).status).toBe(409);
    const edit = await staff.patch(`/offices/${cswdId}/files/${id}`).send({ title: 'Water supply contract, page 3', folderId: null, tags: ['water'] });
    expect(edit.body.changed).toBe(3);
    expect((await staff.delete(`/offices/${cswdId}/folders/${folder.id}`)).status).toBe(204);

    expect((await staff.delete(`/offices/${cswdId}/files/${id}`)).status).toBe(204);
    expect((await staff.get(`/offices/${cswdId}/files/${id}/content`)).status).toBe(404);
    expect(await prisma.officeFile.findUniqueOrThrow({ where: { id } })).toMatchObject({ isArchived: true });
  });

  it('deletes a folder with files when asked to move them out first', async () => {
    const staff = await loginAgent(app, 'cswd.demo');
    const folder = (await staff.post(`/offices/${cswdId}/folders`).send({ name: 'Old memos' })).body;
    const up = await staff.post(`/offices/${cswdId}/files`).field('docType', 'Contract').field('folderId', folder.id).attach('files', PNG, 'memo.png');
    const id = up.body.created[0].id;

    expect((await staff.delete(`/offices/${cswdId}/folders/${folder.id}?moveFiles=true`)).status).toBe(204);
    expect(await prisma.officeFolder.findUniqueOrThrow({ where: { id: folder.id } })).toMatchObject({ isArchived: true });
    expect(await prisma.officeFile.findUniqueOrThrow({ where: { id } })).toMatchObject({ folderId: null, isArchived: false });
    // The name is free again for a new folder.
    expect((await staff.post(`/offices/${cswdId}/folders`).send({ name: 'Old memos' })).status).toBe(201);
  });

  it('keeps each office to its own files, the administrator out, and the DPO and mayor reading only', async () => {
    const cswd = await loginAgent(app, 'cswd.demo');
    const id = (await cswd.post(`/offices/${cswdId}/files`).field('docType', 'Letter').attach('files', PDF, 'letter.pdf')).body.created[0].id;

    const agri = await loginAgent(app, 'agri.demo');
    expect((await agri.get(`/offices/${cswdId}/files`)).status).toBe(403);
    // Another office's file id under one's own office is simply not there.
    expect((await agri.get(`/offices/${agriId}/files/${id}/content`)).status).toBe(404);

    const admin = await loginAgent(app, 'admin.demo');
    expect((await admin.get(`/offices/${cswdId}/files`)).status).toBe(403);
    expect((await admin.get(`/offices/${cswdId}/files/${id}/content`)).status).toBe(403);

    const dpo = await loginAgent(app, 'dpo.demo');
    expect((await dpo.get(`/offices/${cswdId}/files`)).body.total).toBeGreaterThan(0);
    expect((await dpo.get(`/offices/${cswdId}/files/${id}/content`).query({ download: '1' })).status).toBe(200);
    expect((await dpo.delete(`/offices/${cswdId}/files/${id}`)).status).toBe(403);

    const mayor = await loginAgent(app, 'mayor.demo');
    expect((await mayor.get(`/offices/${cswdId}/files/${id}/content`)).status).toBe(200);
    expect((await mayor.get(`/offices/${cswdId}/files/${id}/content`).query({ download: '1' })).status).toBe(403);
    // A Word file: the mayor may view it on the page but not download it.
    const docxId = (await cswd.post(`/offices/${cswdId}/files`).field('docType', 'Letter').attach('files', DOCX, 'letter.docx')).body.created[0].id;
    expect((await mayor.get(`/offices/${cswdId}/files/${docxId}/content`).query({ preview: '1' })).status).toBe(200);
    expect((await mayor.get(`/offices/${cswdId}/files/${docxId}/content`)).status).toBe(403);
    expect((await mayor.post(`/offices/${cswdId}/folders`).send({ name: 'Mayor' })).status).toBe(403);
  });
});
