import { AcademyError, type AcademyAI, type ChatMessage } from '@agentgo-tw/app-sdk';
import type { Response } from 'express';
import { z } from 'zod';
import { academy } from './academy.ts';

export const greetingSchema = z.object({
  slogans: z.array(z.object({
    headline: z.string().min(1),
    subcopy: z.string().min(1),
    tone: z.string().min(1),
  })).length(3),
});

export const highlightsSchema = z.object({
  headline: z.string().min(1),
  subheadline: z.string(),
  highlights: z.array(z.string().min(1)).max(4),
});

export const reportSchema = z.object({
  sellerReport: z.object({
    executiveSummary: z.string(),
    marketOverview: z.string(),
    compTableRows: z.array(z.object({
      label: z.string(),
      category: z.string(),
      totalPriceWan: z.string(),
      areaPing: z.string(),
      unitPriceWan: z.string(),
      note: z.string(),
    })),
    absorptionAndCreditAnalysis: z.string(),
    suggestedPricing: z.object({
      recommendedListRange: z.string(),
      targetDealRange: z.string(),
      rationale: z.string(),
    }),
    negotiationStrategies: z.array(z.object({
      title: z.string(),
      objective: z.string(),
      talkingPoint: z.string(),
    })),
  }),
  buyerReport: z.object({
    executiveSummary: z.string(),
    valueHighlights: z.object({
      transport: z.string(),
      school: z.string(),
      commercial: z.string(),
      futureDevelopment: z.string(),
    }),
    layoutAndConditionStrengths: z.array(z.string()),
    stagingValuePitch: z.string(),
    offerStrategyPoints: z.array(z.string()),
  }),
});

class AiOutputError extends Error {}

export async function generateJson<T>(
  ai: AcademyAI,
  content: ChatMessage['content'],
  schema: z.ZodType<T>,
  model: 'fast' | 'smart',
  maxTokens: number
): Promise<T> {
  const response = await ai.chat.completions.create({
    model,
    max_tokens: maxTokens,
    messages: [
      {
        role: 'system',
        content: `請只回傳符合下方 JSON Schema 的 JSON 物件。不要加上前言、註解或 Markdown。\n${JSON.stringify(z.toJSONSchema(schema))}`,
      },
      { role: 'user', content },
    ],
  });
  const choice = response.choices?.[0];
  const text = choice?.message?.content?.trim();
  if (!text || choice?.finish_reason === 'length') {
    throw new AiOutputError('AI 回傳的文字不完整，請稍後再試。');
  }
  let decoded: unknown;
  try {
    decoded = JSON.parse(/^\x60{3}(?:json)?\s*([\s\S]*?)\s*\x60{3}$/i.exec(text)?.[1] ?? text);
  } catch {
    throw new AiOutputError('AI 回傳的內容格式有誤，請稍後再試。');
  }
  const result = schema.safeParse(decoded);
  if (!result.success) throw new AiOutputError('AI 回傳的內容缺少必要欄位，請稍後再試。');
  return result.data;
}

export function isReferencePhoto(value: unknown): value is string {
  return typeof value === 'string' &&
    /^data:image[/](?:jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(value);
}

export async function generateBackground(ai: AcademyAI, prompt: string, landscape: boolean) {
  const result = await ai.images.generate({
    model: 'image',
    prompt: `${prompt} ${landscape ? 'Keep the subject and negative space inside a central 16:9 crop.' : 'Square composition.'}`,
    n: 1,
    size: landscape ? '1536x1024' : '1024x1024',
  });
  return imageDataUrl(result.data?.[0]?.b64_json, '背景圖未回傳可用圖片，請稍後再試或改用內建背景。');
}

export async function generatePhotoEdit(
  ai: AcademyAI,
  prompt: string,
  references: string[],
  size: '1024x1024' | '1536x1024',
  subject: 'portrait' | 'room'
) {
  // SDK 2.7 forwards extra fields unchanged. The runtime's acceptance of image references is under trial.
  const result = await ai.images.generate({
    model: 'image',
    prompt: `Use the supplied image references as the original source. If no reference can be read, do not invent an image. ${prompt}`,
    n: 1,
    size,
    image: references,
  });
  const edited = imageDataUrl(result.data?.[0]?.b64_json, '平台未回傳可用的原照編輯圖片，請稍後再試。');
  const criteria = subject === 'portrait'
    ? '比較可見的五官比例，包括眼型與眼距、眉形、鼻形、嘴形及臉部輪廓。畫風、服裝和背景可不同。能否看出五官一致才是判準，請勿猜測身分。'
    : '比較原有門窗和開口的位置與數量、樑柱、固定牆面、天花板及房間比例與拍攝視角。活動家具、可移動雜物和燈光可變。固定結構被遮住而無法核對時，請判為無法確認。';
  const review = await generateJson(ai, [
    { type: 'text', text: `第一張是原照，第二張是生成結果。${criteria} 請實際檢查兩張圖。任一關鍵特徵不符回報 mismatch，未看見兩張圖或無法核對回報 unclear，僅在可逐項確認時回報 pass。reason 使用繁體中文簡述具體差異。` },
    { type: 'image_url', image_url: { url: references[0] } },
    { type: 'image_url', image_url: { url: edited } },
  ], z.object({
    verdict: z.enum(['pass', 'mismatch', 'unclear']),
    reason: z.string().trim().min(1).max(180),
  }), 'smart', 500);
  if (review.verdict !== 'pass') {
    throw new PhotoReviewError(review.reason);
  }
  return edited;
}

class PhotoReviewError extends Error {}

function imageDataUrl(encoded: unknown, errorMessage: string) {
  if (typeof encoded === 'string' && /^[A-Za-z0-9+/]+={0,2}$/.test(encoded)) {
    const header = Buffer.from(encoded.slice(0, 24), 'base64');
    const signature = header.toString('hex');
    const mime = signature.startsWith('89504e470d0a1a0a') ? 'png'
      : signature.startsWith('ffd8ff') ? 'jpeg'
      : header.toString('ascii', 0, 4) === 'RIFF' && header.toString('ascii', 8, 12) === 'WEBP' ? 'webp'
      : null;
    if (mime) return `data:image/${mime};base64,${encoded}`;
  }
  throw new AiOutputError(errorMessage);
}

const platformMessages: Record<string, string> = {
  LOGIN_REQUIRED: '請重新登入 AI 研究所。',
  SUBSCRIPTION_REQUIRED: '使用這項功能需要訂閱。',
  INSUFFICIENT_POINTS: '點數不足。',
  AI_UNAVAILABLE: '平台 AI 暫時無法使用，請稍後重試。',
  RATE_LIMITED: '目前請求較多，請稍後再試。',
  AI_LIMIT_EXCEEDED: '已達平台 AI 使用上限，請稍後再試。',
  CONTENT_FLAGGED: '這份內容未通過平台檢查，請調整後重試。',
  INVALID_REQUEST: '平台 AI 無法處理這次輸入，請調整資料後重試。',
};

export function sendAiError(res: Response, error: unknown, photoEdit = false) {
  if (error instanceof PhotoReviewError) {
    res.status(422).json({ code: 'PHOTO_REVIEW_FAILED', error: `照片未通過與原照的比對。${error.message}` });
    return;
  }
  if (error instanceof AcademyError) {
    const expired = error.code === 'IDENTITY_EXPIRED';
    const code = expired ? 'LOGIN_REQUIRED' : error.code;
    const status = expired ? 401 : error.status >= 400 && error.status <= 599 ? error.status : 502;
    res.status(status).json({
      code,
      error: photoEdit && code === 'INVALID_REQUEST'
        ? '平台 AI 未接受這次原照編輯請求。請確認照片格式，或改用原照。'
        : platformMessages[code] ?? '平台 AI 請求失敗，請稍後重試。',
      login_url: error.loginUrl ?? (code === 'LOGIN_REQUIRED' ? new URL('/login', academy.baseUrl).href : undefined),
      subscribe_url: error.subscribeUrl ?? (code === 'SUBSCRIPTION_REQUIRED' ? academy.urls.subscribe : undefined),
      upgrade_url: error.upgradeUrl ?? (code === 'INSUFFICIENT_POINTS' ? academy.urls.upgrade : undefined),
    });
    return;
  }
  if (error instanceof AiOutputError) {
    res.status(502).json({ code: 'INVALID_AI_OUTPUT', error: error.message });
    return;
  }
  res.status(502).json({ code: 'AI_UNAVAILABLE', error: platformMessages.AI_UNAVAILABLE });
}
