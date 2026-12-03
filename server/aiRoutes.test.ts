import assert from 'node:assert/strict';
import { once } from 'node:events';
import { test } from 'node:test';
import { createAcademy } from '@agentgo-tw/app-sdk';
import express from 'express';
import { requireAcademyMember } from './academy.ts';
import { createAiRouter } from './aiRoutes.ts';

const testPng = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jQ1sAAAAASUVORK5CYII=';
const slogans = Array.from({ length: 3 }, () => ({
  headline: '早安問候',
  subcopy: '願今日平安順心',
  tone: '溫暖',
}));
const highlights = { headline: '三房採光宅', subheadline: '', highlights: ['三房格局'] };
const report = {
  sellerReport: {
    executiveSummary: '測試物件',
    marketOverview: '待確認',
    compTableRows: [],
    absorptionAndCreditAnalysis: '待確認',
    suggestedPricing: { recommendedListRange: '待確認', targetDealRange: '待確認', rationale: '資料不足' },
    negotiationStrategies: [],
  },
  buyerReport: {
    executiveSummary: '測試物件',
    valueHighlights: { transport: '待確認', school: '待確認', commercial: '待確認', futureDevelopment: '待確認' },
    layoutAndConditionStrengths: [],
    stagingValuePitch: '',
    offerStrategyPoints: [],
  },
};

test('AI routes use the real SDK transport with a simulated platform', async (t) => {
  const requests: { path: string; body: Record<string, unknown> }[] = [];
  let upstream: Response;
  let replies: Response[] = [];
  const sdk = createAcademy({
    devMode: true,
    devKey: 'test-only',
    fetch: async (input, options) => {
      requests.push({ path: new URL(String(input)).pathname, body: JSON.parse(String(options?.body)) });
      return replies.shift() ?? upstream;
    },
  });
  const app = express();
  app.use(sdk.express());
  app.use('/api/ai', requireAcademyMember, express.json(), createAiRouter(sdk));
  const server = app.listen(0, '127.0.0.1');
  t.after(() => new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve())));
  await once(server, 'listening');
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  const call = (route: string, body: object) => fetch(`http://127.0.0.1:${address.port}/api/ai/${route}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  const completion = (content: string, finishReason = 'stop') => Response.json({
    choices: [{ message: { role: 'assistant', content }, finish_reason: finishReason }],
  });

  upstream = completion(['```json', JSON.stringify({ slogans }), '```'].join('\n'));
  assert.deepEqual(await (await call('generate-greeting', { purpose: 'morning' })).json(), { slogans });
  assert.ok(requests[0].path.endsWith('/ai/chat/completions'));
  assert.equal(requests[0].body.model, 'fast');
  assert.equal(Object.hasOwn(requests[0].body, 'response_format'), false);

  const photo = `data:image/png;base64,${testPng}`;
  upstream = completion(JSON.stringify(highlights));
  assert.deepEqual(await (await call('listing-highlights', { communityName: '測試', photoDataUrl: photo })).json(), highlights);
  assert.equal(requests[1].body.model, 'smart');
  assert.deepEqual((requests[1].body.messages as { content: unknown[] }[])[1].content[1], {
    type: 'image_url',
    image_url: { url: photo },
  });
  assert.equal((await call('listing-highlights', { photoDataUrl: 'https://example.test/photo.jpg' })).status, 400);
  assert.equal(requests.length, 2);

  upstream = completion(JSON.stringify(report));
  assert.deepEqual(await (await call('dual-report', { input: { propertyName: '測試物件' } })).json(), { report });
  assert.equal(requests[2].body.model, 'smart');
  upstream = completion(JSON.stringify(report), 'length');
  const truncated = await call('dual-report', { input: { propertyName: '測試物件' } });
  assert.equal(truncated.status, 502);
  assert.equal((await truncated.json()).code, 'INVALID_AI_OUTPUT');
  upstream = completion(JSON.stringify({ sellerReport: {}, buyerReport: {} }));
  assert.equal((await call('dual-report', { input: { propertyName: '測試物件' } })).status, 502);

  const imageReply = () => Response.json({ data: [{ b64_json: testPng }] });
  upstream = imageReply();
  assert.deepEqual(await (await call('generate-bg', { purpose: 'cover' })).json(), { imageDataUrl: photo });
  assert.ok(requests[5].path.endsWith('/ai/images/generations'));
  assert.equal(requests[5].body.model, 'image');
  assert.equal(requests[5].body.size, '1536x1024');
  assert.equal(Object.hasOwn(requests[5].body, 'image'), false);

  assert.equal((await call('generate-ip', { photos: [photo, null] })).status, 400);
  assert.equal((await call('stage-room', { photoDataUrl: 'https://example.test/room.png' })).status, 400);
  assert.equal(requests.length, 6);

  replies = [imageReply(), completion(JSON.stringify({ verdict: 'pass', reason: '五官比例可核對' }))];
  assert.deepEqual(await (await call('generate-ip', { photos: [photo, photo], style: 'chibi_3d' })).json(), { imageDataUrl: photo });
  assert.ok(requests[6].path.endsWith('/ai/images/generations'));
  assert.equal(requests[6].body.model, 'image');
  assert.deepEqual(requests[6].body.image, [photo, photo]);
  assert.equal(requests[6].body.size, '1024x1024');
  assert.ok(requests[7].path.endsWith('/ai/chat/completions'));
  assert.equal((requests[7].body.messages as { content: unknown[] }[])[1].content.length, 3);

  replies = [imageReply(), completion(JSON.stringify({ verdict: 'pass', reason: '門窗固定結構一致' }))];
  assert.deepEqual(await (await call('stage-room', { photoDataUrl: photo, roomType: '客廳' })).json(), { imageDataUrl: photo });
  assert.deepEqual(requests[8].body.image, [photo]);
  assert.equal(requests[8].body.size, '1536x1024');

  for (const [route, body, verdict] of [
    ['stage-room', { photoDataUrl: photo }, 'mismatch'],
    ['generate-ip', { photos: [photo] }, 'unclear'],
  ] as const) {
    replies = [imageReply(), completion(JSON.stringify({ verdict, reason: '關鍵特徵無法確認' }))];
    const refused = await call(route, body);
    assert.equal(refused.status, 422);
    const details = await refused.json();
    assert.equal(details.code, 'PHOTO_REVIEW_FAILED');
    assert.equal(details.imageDataUrl, undefined);
  }

  upstream = Response.json({ code: 'INVALID_REQUEST', message: 'image references not accepted' }, { status: 400 });
  const rejectedPhoto = await call('stage-room', { photoDataUrl: photo });
  assert.equal(rejectedPhoto.status, 400);
  assert.match((await rejectedPhoto.json()).error, /未接受.*原照編輯/);
  assert.equal(requests.length, 15, 'a rejected photo never triggers another generation');

  for (const [status, code, key, url] of [
    [401, 'LOGIN_REQUIRED', 'login_url', 'https://agentgo.tw/login'],
    [403, 'SUBSCRIPTION_REQUIRED', 'subscribe_url', 'https://agentgo.tw/my/subscriptions'],
    [402, 'INSUFFICIENT_POINTS', 'upgrade_url', 'https://agentgo.tw/pricing'],
  ] as const) {
    upstream = Response.json({ code, [key]: url, message: 'upstream details' }, { status });
    const response = await call('generate-greeting', {});
    assert.equal(response.status, status);
    const body = await response.json();
    assert.equal(body.code, code);
    assert.equal(body[key], url);
    assert.notEqual(body.error, 'upstream details');
  }
});
