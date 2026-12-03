import assert from 'node:assert/strict';
import { once } from 'node:events';
import { test } from 'node:test';
import { createAcademy } from '@agentgo-tw/app-sdk';
import express from 'express';
import { requireAcademyMember } from './academy.ts';
import { createPropertyImportRouter, verifyImportedFields } from './propertyImportRoutes.ts';
import { isPublicPropertyUrl, pageText, readPropertyFile } from './propertySources.ts';

test('import accepts public HTTPS URLs and normalizes visible listing rows', () => {
  assert.equal(isPublicPropertyUrl(new URL('https://example.com/listing/1')), true);
  for (const url of ['http://example.com', 'https://name@example.com', 'https://127.0.0.1', 'https://[::1]', 'https://example.com:8443']) {
    assert.equal(isPublicPropertyUrl(new URL(url)), false);
  }
  const html = '<main><script>假資料</script><table><tr><th>開價</th><td>1,280 萬</td></tr></table><p>三房兩廳</p></main>';
  const text = pageText(Buffer.from(html), 'text/html; charset=utf-8');
  assert.match(text, /開價\s+1,280 萬/);
  assert.ok(!text.includes('假資料'));
});

test('file import pairs CSV and JSON header units with values', async () => {
  const csv = Buffer.from('案名,總價(萬),總坪數(坪),特色\n中央三房,"1,280",35.6,"近公園,邊間"').toString('base64');
  const read = await readPropertyFile('物件.csv', csv);
  assert.match(read.text, /總價\(萬\) 1,280萬/);
  assert.match(read.text, /總坪數\(坪\) 35.6坪/);
  assert.match(read.text, /近公園,邊間/);
  const json = Buffer.from(JSON.stringify({ 案名: '中央三房', '屋齡(年)': 18 })).toString('base64');
  assert.match((await readPropertyFile('物件.json', json)).text, /屋齡\(年\) 18年/);
  await assert.rejects(readPropertyFile('fake.pdf', csv), /有效的 PDF/);
});

test('field import requires source evidence, correct units and unambiguous values', () => {
  const src = '中央三房\n開價：1,280萬元\n每坪單價 37萬\n主建物 17.3坪\n總建坪 35.6坪\n另一版本的開價 1,400萬';
  const identify = verifyImportedFields(src, [
    { key: 'propertyName', value: '中央三房', evidence: '中央三房' },
    { key: 'priceWan', value: '1280', evidence: '開價：1,280萬元' },
    { key: 'priceWan', value: '37', evidence: '每坪單價 37萬' },
    { key: 'totalPing', value: '17.3', evidence: '主建物 17.3坪' },
    { key: 'totalPing', value: '35.6', evidence: '總建坪 35.6坪' },
    { key: 'transport', value: '近捷運', evidence: '近捷運' },
  ]);
  assert.deepEqual(identify.map(({ key, value }) => [key, value]), [['propertyName', '中央三房'], ['priceWan', '1280'], ['totalPing', '35.6']]);
  const conflicting = verifyImportedFields(src, [
    { key: 'priceWan', value: '1280', evidence: '開價：1,280萬元' },
    { key: 'priceWan', value: '1400', evidence: '另一版本的開價 1,400萬' },
  ]);
  assert.deepEqual(conflicting, []);
});

test('a text-layer PDF is readable on the server', async () => {
  const stream = 'BT /F1 18 Tf 40 100 Td (Listing 1280) Tj ET\n';
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 300] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    `<< /Length ${stream.length} >>\nstream\n${stream}endstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ];
  let pdf = '%PDF-1.4\n';
  const offsets = objects.map((part, i) => {
    const position = pdf.length;
    pdf += `${i + 1} 0 obj\n${part}\nendobj\n`;
    return position;
  });
  const start = pdf.length;
  pdf += `xref\n0 6\n0000000000 65535 f \n${offsets.map((value) => `${String(value).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${start}\n%%EOF\n`;
  const result = await readPropertyFile('listing.pdf', Buffer.from(pdf).toString('base64'));
  assert.match(result.text, /Listing 1280/);
});

test('member file import returns grounded fields through the SDK route', async (t) => {
  const sdk = createAcademy({
    devMode: true,
    devKey: 'test-only',
    fetch: async (_url, init) => {
      const input = JSON.parse(String(init?.body));
      assert.equal(input.model, 'smart');
      assert.match(input.messages[1].content, /開價 1,280 萬/);
      return Response.json({ choices: [{ message: { content: JSON.stringify({ fields: [
        { key: 'priceWan', value: '1280', evidence: '開價 1,280 萬' },
        { key: 'transport', value: '近捷運', evidence: '近捷運' },
      ] }) } }] });
    },
  });
  const app = express();
  app.use(sdk.express());
  app.use('/api/property-import', requireAcademyMember, express.json(), createPropertyImportRouter(sdk));
  const server = app.listen(0, '127.0.0.1');
  t.after(() => new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve())));
  await once(server, 'listening');
  const addr = server.address();
  assert.ok(addr && typeof addr === 'object');
  const response = await fetch(`http://127.0.0.1:${addr.port}/api/property-import`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ source: 'file', name: '樣本.txt', data: Buffer.from('中央三房，開價 1,280 萬').toString('base64') }),
  });
  assert.equal(response.status, 200);
  const result = await response.json();
  assert.deepEqual(result.fields, [{ key: 'priceWan', value: '1280', evidence: '開價 1,280 萬' }]);
});
