import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, Type } from '@google/genai';
import { dbRouter } from './server/dbRoutes.ts';
import { warmupDatabase } from './server/db.ts';
import { academy, requireAcademyMember } from './server/academy.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const TEXT_MODEL = 'gemini-4-hydrogen';
const IMAGE_MODEL = 'gemini-3.1-flash-lite-image';

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw Object.assign(
      new Error('尚未設定 GEMINI_API_KEY，請於 Settings > Secrets 面板確認金鑰設定。'),
      { status: 500 }
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function parseDataUrl(dataUrl: string): { mimeType: string; data: string } | null {
  const match = /^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/.exec(dataUrl);
  if (!match) return null;
  return { mimeType: match[1], data: match[2] };
}

function extractImageFromResponse(response: any): string | null {
  const parts = response?.candidates?.[0]?.content?.parts ?? [];
  for (const part of parts) {
    if (part.inlineData?.data) {
      const mime = part.inlineData.mimeType || 'image/png';
      return `data:${mime};base64,${part.inlineData.data}`;
    }
  }
  return null;
}

function formatApiError(err: any): { status: number; message: string; code?: string } {
  const rawMessage = String(err?.message || err || '發生未知錯誤');
  const status = Number(err?.status || err?.code || 500);

  if (
    status === 429 ||
    rawMessage.includes('RESOURCE_EXHAUSTED') ||
    rawMessage.includes('quota') ||
    rawMessage.includes('rate limit')
  ) {
    return {
      status: 429,
      code: 'QUOTA_OR_PAID_REQUIRED',
      message:
        '目前使用的 API 金鑰額度不足或未啟用圖像生成權限。請至 Settings > Secrets 選用已啟用計費的 API 金鑰後重試，或改用「直接套用上傳原照／內建質感背景」完成圖卡合成。',
    };
  }

  if (
    status === 403 ||
    status === 401 ||
    rawMessage.includes('PERMISSION_DENIED') ||
    rawMessage.includes('API_KEY_INVALID')
  ) {
    return {
      status: 403,
      code: 'API_KEY_INVALID',
      message: 'API 金鑰無效或無存取權限，請至 Settings > Secrets 面板檢查並更新 GEMINI_API_KEY。',
    };
  }

  return {
    status: status >= 400 && status < 600 ? status : 500,
    message: status === 503 ? 'AI 服務暫時無法使用，請稍後重試。' : 'AI 服務回應異常，請稍後重試。',
  };
}

const app = express();
app.use(academy.express());

app.get('/api/health', (_req, res) => {
  res.json({ ok: true });
});

app.use('/api', requireAcademyMember, express.json({ limit: '25mb' }));
app.get('/api/me', (req, res) => {
  const { user, entitlement, env } = req.academy!;
  res.json({ user, entitlement, env });
});

// MongoDB Persistence API Routes (all DB access strictly server-side)
app.use('/api/db', dbRouter);

// 1. Module 1 Step 1: Generate Personal Business Portrait or Chibi IP Figure
app.post('/api/ai/generate-ip', async (req, res) => {
  try {
    const { photos, style } = req.body as {
      photos?: string[];
      style?: 'business' | 'chibi_3d' | 'chibi_illust';
    };

    if (!Array.isArray(photos) || photos.length === 0) {
      res.status(400).json({ error: '請先於頂部個人檔案區上傳至少 1 張個人正面半身照。' });
      return;
    }

    const imageParts = photos
      .slice(0, 3)
      .map(parseDataUrl)
      .filter((p): p is { mimeType: string; data: string } => p !== null)
      .map((p) => ({ inlineData: p }));

    if (imageParts.length === 0) {
      res.status(400).json({ error: '上傳的照片格式不正確，請重新上傳 JPG 或 PNG 照片。' });
      return;
    }

    const noTextRule =
      'CRITICAL REQUIREMENT: Strictly NO text, NO letters, NO Chinese characters, NO numbers, NO watermarks, NO logos, NO name badges with text, NO captions anywhere in the image.';

    let stylePrompt = '';
    if (style === 'chibi_3d') {
      stylePrompt = `Create a high-craft, charming 3D collectible chibi figurine portrait of the exact person shown in the reference photos. Preserve their distinctive facial features, hairstyle, glasses (if any), warm approachable smile, and identity clearly. Dress them in a crisp tailored dark navy business blazer, white shirt, and subtle deep emerald green (#007A5E) tie or pocket accent representing a professional Taiwan real estate consultant. Clean soft warm-white studio background, soft diffused three-point studio lighting, smooth matte vinyl and fabric textures, waist-up centered composition with generous headroom. ${noTextRule}`;
    } else if (style === 'chibi_illust') {
      stylePrompt = `Create a refined, high-recognition hand-crafted chibi editorial illustration portrait of the exact person shown in the reference photos. Keep their exact facial likeness, hairstyle, expression, and glasses (if any) easily recognizable. Dress them in polished smart-business real estate attire (tailored charcoal/navy blazer with subtle emerald green #007A5E accent). Soft creamy neutral studio backdrop, warm editorial lighting, clean crisp linework and tasteful painterly shading, waist-up centered framing. ${noTextRule}`;
    } else {
      stylePrompt = `Create an editorial-grade professional Taiwan real estate consultant business headshot of the exact person shown in the reference photos. Preserve their exact facial structure, age, hairstyle, skin tone, and authentic warm trustworthy smile without over-airbrushing. Dress them in crisp tailored dark navy or charcoal formal business attire with a subtle emerald green (#007A5E) accent (tie, lapel pin without text, or blouse detail). Bright modern architectural office background softly out of focus (shallow depth of field), natural soft window daylight, sharp focus on eyes, waist-up composition with balanced headroom. ${noTextRule}`;
    }

    const ai = getAiClient();
    const response = await ai.models.generateContent({
      model: IMAGE_MODEL,
      contents: {
        parts: [...imageParts, { text: stylePrompt }],
      },
      config: {
        imageConfig: {
          aspectRatio: '1:1',
        },
      },
    });

    const imageDataUrl = extractImageFromResponse(response);
    if (!imageDataUrl) {
      res.status(502).json({ error: '模型未回傳圖像結果，請更換光線清晰之正面照後再試一次。' });
      return;
    }

    res.json({ imageDataUrl });
  } catch (err) {
    const formatted = formatApiError(err);
    res.status(formatted.status).json({ error: formatted.message, code: formatted.code });
  }
});

// 2. Module 1 Step 2: Generate 3 Warm Greeting Slogans (Traditional Chinese)
app.post('/api/ai/generate-greeting', async (req, res) => {
  try {
    const { purpose, festivalName, agentName, branchName } = req.body as {
      purpose?: 'festival' | 'morning' | 'cover';
      festivalName?: string;
      agentName?: string;
      branchName?: string;
    };

    const purposeMap: Record<string, string> = {
      festival: `節日賀圖（節日主題：${festivalName?.trim() || '佳節'}）`,
      morning: '早安／日常問候圖卡（適合傳送給屋主與買方長輩／客戶的溫馨關懷）',
      cover: '個人 LINE／Facebook 社群封面圖（展現專業親和力與在地深耕信任感）',
    };

    const prompt = `你是一位資深的台灣房地產經紀品牌文案總監，服務於「太平洋房屋」。
請針對用途「${purposeMap[purpose || 'morning']}」撰寫 3 組繁體中文（台灣慣用語）關懷標語。
參考人員資訊：${branchName ? `分店：${branchName}、` : ''}${agentName ? `顧問：${agentName}` : '太平洋房屋專業顧問'}。

撰寫原則：
1. 語氣溫暖真誠、親切不生硬，絕對避免生硬推銷或「買房找我」「急售便宜」等油膩銷售語氣。
2. 著重「家、陪伴、節氣生活、在地守護、用心傾聽」的台灣人情味與專業信任。
3. 每組包含：
   - headline：精簡主標（8～16 字，適合印在圖卡顯眼處）
   - subcopy：溫暖副標（16～34 字，自然順口）
   - tone：簡短風格說明（4～8 字，例如：暖心家常、節氣祝福、質感信任）
4. 不可包含任何 emoji 或過度浮誇驚嘆號。`;

    const ai = getAiClient();
    const response = await ai.models.generateContent({
      model: TEXT_MODEL,
      contents: prompt,
      config: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            slogans: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  headline: { type: Type.STRING },
                  subcopy: { type: Type.STRING },
                  tone: { type: Type.STRING },
                },
                required: ['headline', 'subcopy', 'tone'],
              },
            },
          },
          required: ['slogans'],
        },
      },
    });

    const parsed = JSON.parse((response.text ?? '{}').trim());
    const slogans = Array.isArray(parsed.slogans) ? parsed.slogans.slice(0, 3) : [];
    res.json({ slogans });
  } catch (err) {
    const formatted = formatApiError(err);
    res.status(formatted.status).json({ error: formatted.message, code: formatted.code });
  }
});

// 3. Module 1 Step 3: Generate Clean Text-Free Festive / Greeting / Cover Background
app.post('/api/ai/generate-bg', async (req, res) => {
  try {
    const { purpose, festivalName } = req.body as {
      purpose?: 'festival' | 'morning' | 'cover';
      festivalName?: string;
    };

    const isCover = purpose === 'cover';
    const aspectRatio = isCover ? '16:9' : '1:1';
    const noTextRule =
      'CRITICAL REQUIREMENT: Strictly NO text, NO Chinese characters, NO English letters, NO calligraphy, NO numbers, NO watermarks, NO logos, NO people or human faces anywhere in the image. Pure clean background artwork with calm negative space suitable for typography overlay.';

    let scenePrompt = '';
    if (purpose === 'festival') {
      const fest = festivalName?.trim() || '中秋節';
      scenePrompt = `Refined, tasteful modern Taiwanese festive atmospheric background inspired by "${fest}". Subtle warm architectural elegance, soft golden ambient glow, delicate tasteful festive botanical or lantern motifs positioned gently around the outer edges while keeping the center-left area calm and uncluttered for text readability. Harmonious palette of warm ivory, muted champagne gold, and deep emerald green (#007A5E) accents. Editorial high-end hospitality aesthetic. ${noTextRule}`;
    } else if (purpose === 'cover') {
      scenePrompt = `Wide cinematic architectural landscape backdrop of a sunlit modern Taipei residential avenue with lush tree-lined greenery, soft morning golden hour light streaming across clean contemporary glass and travertine facades, calm uncluttered sky and soft bokeh depth of field on the left side for typography overlay. Refined emerald green and warm neutral architectural tones. ${noTextRule}`;
    } else {
      scenePrompt = `Serene sunlit morning interior window corner of a warm modern Taiwanese home, soft golden morning sunbeams illuminating a ceramic tea cup and subtle green foliage beside sheer linen curtains, calm airy negative space for text overlay, uplifting peaceful warmth, editorial photography style. ${noTextRule}`;
    }

    const ai = getAiClient();
    const response = await ai.models.generateContent({
      model: IMAGE_MODEL,
      contents: { parts: [{ text: scenePrompt }] },
      config: {
        imageConfig: {
          aspectRatio,
        },
      },
    });

    const imageDataUrl = extractImageFromResponse(response);
    if (!imageDataUrl) {
      res.status(502).json({ error: '背景圖生成失敗，請稍後再試或改用內建質感商務背景。' });
      return;
    }

    res.json({ imageDataUrl });
  } catch (err) {
    const formatted = formatApiError(err);
    res.status(formatted.status).json({ error: formatted.message, code: formatted.code });
  }
});

// 4. Module 2: Extract Property Headline + 3-4 Core Selling Points
app.post('/api/ai/listing-highlights', async (req, res) => {
  try {
    const {
      communityName,
      priceWan,
      totalPing,
      layout,
      floor,
      keywords,
      photoDataUrl,
    } = req.body as {
      communityName?: string;
      priceWan?: string;
      totalPing?: string;
      layout?: string;
      floor?: string;
      keywords?: string;
      photoDataUrl?: string;
    };

    const prompt = `你是台灣太平洋房屋資深行銷企劃，專精撰寫高轉換率的行動端「銷售帶看圖卡」文案。
請根據以下物件條件${photoDataUrl ? '與附帶的物件實景照' : ''}，產出精準吸睛的繁體中文文案（台灣房仲實務用語）：
- 社區／案名：${communityName || '未填寫'}
- 總價（萬）：${priceWan || '未填寫'}
- 總坪數：${totalPing || '未填寫'}
- 格局：${layout || '未填寫'}
- 樓層：${floor || '未填寫'}
- 特色關鍵字：${keywords || '未填寫'}

輸出要求：
1. headline：1 句高吸引力主標題（12～20 字，善用「・」分隔地段或稀有亮點，例如「大安森林公園旁・邊間三房平車」），不可誇大不實或出現違規字眼（如「保證增值」）。
2. subheadline：1 句簡短精煉副標（12～24 字），補強生活質感或稀有條件。
3. highlights：剛好 4 項精簡核心賣點標籤（每項 5～10 字，如「步行捷運五分鐘」、「三面採光通風佳」、「平面大車位好停」、「一層兩戶單純美宅」）。`;

    const parts: any[] = [];
    if (photoDataUrl) {
      const parsedImg = parseDataUrl(photoDataUrl);
      if (parsedImg) {
        parts.push({ inlineData: parsedImg });
      }
    }
    parts.push({ text: prompt });

    const ai = getAiClient();
    const response = await ai.models.generateContent({
      model: TEXT_MODEL,
      contents: { parts },
      config: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            headline: { type: Type.STRING },
            subheadline: { type: Type.STRING },
            highlights: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
          },
          required: ['headline', 'subheadline', 'highlights'],
        },
      },
    });

    const parsed = JSON.parse((response.text ?? '{}').trim());
    res.json({
      headline: parsed.headline || '',
      subheadline: parsed.subheadline || '',
      highlights: Array.isArray(parsed.highlights) ? parsed.highlights.slice(0, 4) : [],
    });
  } catch (err) {
    const formatted = formatApiError(err);
    res.status(formatted.status).json({ error: formatted.message, code: formatted.code });
  }
});

// 5. Module 3: 4-in-1 AI Virtual Room Staging (Strict Structural Lock & Zero Text)
app.post('/api/ai/stage-room', async (req, res) => {
  try {
    const { photoDataUrl, roomType, interiorStyle } = req.body as {
      photoDataUrl?: string;
      roomType?: string;
      interiorStyle?: string;
    };

    if (!photoDataUrl) {
      res.status(400).json({ error: '請先上傳原始屋況照片。' });
      return;
    }
    const parsedImg = parseDataUrl(photoDataUrl);
    if (!parsedImg) {
      res.status(400).json({ error: '照片格式不正確，請重新上傳 JPG 或 PNG 圖片。' });
      return;
    }

    const styleDescriptions: Record<string, string> = {
      現代簡約:
        'Modern Minimalist Taiwan residential interior: clean architectural lines, warm light oak or matte gray-beige flooring, crisp off-white painted walls, tailored light neutral fabric sofa/bed, streamlined low-profile cabinetry, understated matte black metal accents, subtle indoor greenery.',
      溫馨北歐:
        'Warm Nordic Scandinavian residential interior: bright pale natural oak wood tones, cozy soft cream and sage-gray textiles, rounded solid-wood furniture, woven area rug, warm sunlit atmosphere, inviting lived-in family comfort with indoor plants.',
      質感輕奢:
        'Refined Affordable Luxury residential interior: elegant travertine or subtle veined stone accents, champagne-gold brushed metal trim, tailored oatmeal/taupe velvet or leather furniture, layered warm architectural cove lighting, sophisticated boutique hotel ambiance.',
      日式無印:
        'Japanese Muji Zen residential interior: natural warm oak wood furniture, breathable cotton and linen neutral tones, uncluttered serene layout, minimalist storage, calm organic textures, soft diffused natural daylight.',
    };

    const roomTypeMap: Record<string, string> = {
      客廳: 'Living Room (sofa, coffee table, media console, soft area rug, sheer curtains, warm lighting)',
      主臥: 'Master Bedroom (queen/king bed with crisp layered bedding, bedside tables with warm lamps, soft rug, sheer curtains, calm wardrobe area)',
      次臥: 'Secondary Bedroom (comfortable bed with tailored linens, compact desk or nightstand, tasteful curtains, bright airy feel)',
      兒童房: 'Kids Bedroom (safe rounded natural wood single bed, study desk, tidy toy/book shelving, cheerful yet calm muted pastel accents)',
      餐廳: 'Dining Room (solid wood or stone dining table with 4-6 stylish chairs, tasteful pendant lamp overhead, clean sideboard)',
    };

    const selectedStyleDesc = styleDescriptions[interiorStyle || '現代簡約'] || styleDescriptions['現代簡約'];
    const selectedRoomDesc = roomTypeMap[roomType || '客廳'] || roomTypeMap['客廳'];

    const prompt = `Perform high-precision professional real estate virtual staging and photo enhancement on this interior room photo. Execute ALL FOUR enhancements simultaneously:
1. PERSPECTIVE & LENS CORRECTION: Gently straighten tilted vertical wall lines and correct wide-angle distortion so walls and doorframes are upright and natural.
2. DAYLIGHT & LIGHTING ENHANCEMENT: Dramatically brighten dim shadows and balance natural window daylight with soft, realistic warm ambient interior illumination—clean architectural photography quality without overexposure.
3. COMPLETE DECLUTTERING: Thoroughly remove ALL existing owner personal belongings, clutter, cardboard boxes, exposed cables/wires, old mismatched furniture, laundry, plastic bags, wall stains, and dated debris.
4. VIRTUAL STAGING (${roomType || '客廳'} — ${interiorStyle || '現代簡約'}): Furnish the emptied room with photorealistic, properly scaled furniture and soft decor matching: ${selectedRoomDesc}. Design style: ${selectedStyleDesc}.

STRICT ARCHITECTURAL PRESERVATION CONSTRAINTS (NON-NEGOTIABLE):
- MUST strictly preserve the EXACT existing structural layout: all structural beams, columns, ceiling height, load-bearing walls, window positions/sizes, door openings, balcony doors, and room perspective proportions MUST remain identical to the original photo.
- Do NOT move, remove, or invent windows, doors, or structural pillars. Do NOT distort room scale or make the room appear artificially larger than reality.
- Realistic shadows and ground contact beneath every piece of furniture.

CRITICAL TEXT PROHIBITION: Strictly NO text, NO letters, NO Chinese characters, NO numbers, NO watermarks, NO labels, NO disclaimers, NO logos anywhere on the image. Output a clean photorealistic photograph only.`;

    const ai = getAiClient();
    const response = await ai.models.generateContent({
      model: IMAGE_MODEL,
      contents: {
        parts: [{ inlineData: parsedImg }, { text: prompt }],
      },
      config: {
        imageConfig: {
          aspectRatio: '4:3',
        },
      },
    });

    const imageDataUrl = extractImageFromResponse(response);
    if (!imageDataUrl) {
      res.status(502).json({ error: '空間變裝未產出圖片，請確認原圖清晰度後再試一次。' });
      return;
    }

    res.json({ imageDataUrl });
  } catch (err) {
    const formatted = formatApiError(err);
    res.status(formatted.status).json({ error: formatted.message, code: formatted.code });
  }
});

// 6. Module 4: Unified Seller Negotiation & Buyer Sales Dual Report
app.post('/api/ai/dual-report', async (req, res) => {
  try {
    const { input, agentProfile, hasStagedImage } = req.body as {
      input?: any;
      agentProfile?: any;
      hasStagedImage?: boolean;
    };

    if (!input || !input.propertyName) {
      res.status(400).json({ error: '請至少填寫物件案名／地址與基本資料後再生成報告書。' });
      return;
    }

    const prompt = `你是台灣太平洋房屋資深專案副總暨不動產估價與議價顧問。
請根據以下單一物件的完整資料，使用道地專業的「台灣繁體中文房仲實務用語」，一次同步產出「上篇｜屋主議價報告書」與「下篇｜買方銷售報告書」的結構化專業內容。

【承辦顧問資訊】
品牌：${agentProfile?.brand || '太平洋房屋'}｜分店：${agentProfile?.branchName || '加盟店'}｜顧問：${agentProfile?.agentName || '專業顧問'}

【一、物件基本資訊】
- 案名／地址：${input.propertyName}
- 目前開價：${input.askingPriceWan || '未填'} 萬
- 建物總坪數：${input.buildingPing || '未填'} 坪
- 格局：${input.layout || '未填'}
- 屋齡：${input.buildingAge || '未填'} 年
- 屋況與產品優勢：${input.propertyStrengths || '未填'}

【二、市場與議價數據（屋主篇依據）】
- 周邊近半年同類型實價登錄成交行情：
${input.recentComps || '（尚未貼入實價明細，請依開價與一般台灣實務市場邏輯提供分析架構與提醒）'}
- 目前周邊在售競品開價：
${input.activeCompetitors || '（未填寫，請提醒補充競品比較）'}
- 區域平均去化天數：${input.avgDaysOnMarket || '未填'} 天
- 央行限貸／近期市場買氣觀察：${input.marketObservation || '央行信用管制下，買方自備款壓力增加、核貸審查趨嚴，追價意願轉趨理性保守'}

【三、買方價值與生活機能（買方篇依據）】
- 交通機能：${input.transport || '未填'}
- 學區資源：${input.schoolDistrict || '未填'}
- 商圈與生活採買：${input.commercialArea || '未填'}
- 未來建設與區域利多：${input.futureDevelopment || '未填'}
- 是否已附帶 AI 空間變裝前後對比圖：${hasStagedImage ? '是，報告內會自動展示 AI 空間變裝前後對比圖' : '否'}

撰寫與專業規範：
1. **上篇｜屋主議價報告書（核心目標：客觀數據溝通底價、化解屋主價格執念、促成理性讓利）**：
   - 語氣須尊重屋主資產價值、以客觀實價數據與市場流動性說服，不可貶低物件。
   - 若使用者貼入了多筆實價登錄與競品資料，請完整拆解整理進 compTableRows（計算或保留單價萬／坪，標示「實價成交」或「在售競品」）。若未提供明細，請產出 2～3 筆「待補齊參考欄位」或依描述合理拆解，絕不捏造虛假地址。
   - 深度剖析去化天數拉長對持有成本與物件新鮮度（疲乏期）的風險，並結合台灣央行限貸令（成數緊縮、銀行鑑價保守）對買方出價能力的實質影響。
   - 給出客觀「建議定價區間（開價策略／合理成交帶）」與 3 個具體可落地執行的「屋主讓利溝通話術與策略」。
2. **下篇｜買方銷售報告書（核心目標：強化物件長期價值、降低老屋／裝潢抗性、促成安心出價）**：
   - 系統性提煉交通、學區、商圈、未來建設四大支柱亮點（每項 2～3 句精煉有說服力敘述）。
   - 提煉 3～4 項格局與屋況核心價值優勢。
   - 撰寫一段針對「空間改造潛力」的帶看解說重點（呼應 AI 空間變裝示意圖，協助買方想像入住後的質感生活，同時強調實際屋況以現場為準）。
   - 提供 3 項「促成出價行動建議」，請勿自己心算房貸月付金（月付金由前端系統精準公式呈現）。`;

    const ai = getAiClient();
    const response = await ai.models.generateContent({
      model: TEXT_MODEL,
      contents: prompt,
      config: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            sellerReport: {
              type: Type.OBJECT,
              properties: {
                executiveSummary: { type: Type.STRING },
                marketOverview: { type: Type.STRING },
                compTableRows: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      label: { type: Type.STRING },
                      category: { type: Type.STRING },
                      totalPriceWan: { type: Type.STRING },
                      areaPing: { type: Type.STRING },
                      unitPriceWan: { type: Type.STRING },
                      note: { type: Type.STRING },
                    },
                    required: ['label', 'category', 'totalPriceWan', 'areaPing', 'unitPriceWan', 'note'],
                  },
                },
                absorptionAndCreditAnalysis: { type: Type.STRING },
                suggestedPricing: {
                  type: Type.OBJECT,
                  properties: {
                    recommendedListRange: { type: Type.STRING },
                    targetDealRange: { type: Type.STRING },
                    rationale: { type: Type.STRING },
                  },
                  required: ['recommendedListRange', 'targetDealRange', 'rationale'],
                },
                negotiationStrategies: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      title: { type: Type.STRING },
                      objective: { type: Type.STRING },
                      talkingPoint: { type: Type.STRING },
                    },
                    required: ['title', 'objective', 'talkingPoint'],
                  },
                },
              },
              required: [
                'executiveSummary',
                'marketOverview',
                'compTableRows',
                'absorptionAndCreditAnalysis',
                'suggestedPricing',
                'negotiationStrategies',
              ],
            },
            buyerReport: {
              type: Type.OBJECT,
              properties: {
                executiveSummary: { type: Type.STRING },
                valueHighlights: {
                  type: Type.OBJECT,
                  properties: {
                    transport: { type: Type.STRING },
                    school: { type: Type.STRING },
                    commercial: { type: Type.STRING },
                    futureDevelopment: { type: Type.STRING },
                  },
                  required: ['transport', 'school', 'commercial', 'futureDevelopment'],
                },
                layoutAndConditionStrengths: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                },
                stagingValuePitch: { type: Type.STRING },
                offerStrategyPoints: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                },
              },
              required: [
                'executiveSummary',
                'valueHighlights',
                'layoutAndConditionStrengths',
                'stagingValuePitch',
                'offerStrategyPoints',
              ],
            },
          },
          required: ['sellerReport', 'buyerReport'],
        },
      },
    });

    const report = JSON.parse((response.text ?? '{}').trim());
    res.json({ report });
  } catch (err) {
    const formatted = formatApiError(err);
    res.status(formatted.status).json({ error: formatted.message, code: formatted.code });
  }
});

async function startServer() {
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: '找不到指定的 API。' });
  });
  app.get(['/', '/index.html'], requireAcademyMember);

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use('/assets', express.static(path.join(distDir, 'assets'), { index: false }));
    app.get(['/', '/index.html'], (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
    void warmupDatabase();
  });
}

startServer();
