import { createHash } from 'node:crypto';
import { Router, Response } from 'express';
import { ObjectId } from 'mongodb';
import { DatabaseConfigError, deleteUserData, getDb } from './db.ts';

const VALID_MODULE_TYPES = new Set([
  'social_card',
  'listing_card',
  'space_staging',
  'dual_report',
]);

function safeString(val: unknown, maxLen = 400): string {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
}

function safeImageDataUrl(val: unknown): string | null {
  if (typeof val !== 'string') return null;
  const trimmed = val.trim();
  if (!trimmed.startsWith('data:image/')) return null;
  // Cap single image string to ~8MB base64
  if (trimmed.length > 8_500_000) return null;
  return trimmed;
}

/**
 * Recursively strip MongoDB operator keys (starting with '$' or containing '.')
 * so stored JSON payloads cannot carry NoSQL operator injection.
 */
function sanitizePayload(value: unknown, depth = 0): unknown {
  if (depth > 8) return null;
  if (value === null || value === undefined) return null;
  if (typeof value === 'string') return value.slice(0, 8_500_000);
  if (typeof value === 'number') return Number.isFinite(value) ? value : 0;
  if (typeof value === 'boolean') return value;
  if (Array.isArray(value)) {
    return value.slice(0, 50).map((item) => sanitizePayload(item, depth + 1));
  }
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (k.startsWith('$') || k.includes('.') || k === '__proto__' || k === 'constructor') {
        continue;
      }
      out[k] = sanitizePayload(v, depth + 1);
    }
    return out;
  }
  return null;
}

function handleDbError(res: Response, err: unknown, fallbackMessage: string): void {
  if (err instanceof DatabaseConfigError) {
    res.status(503).json({
      error: '尚未於 Settings → Secrets 設定 MONGODB_URI，請新增連線字串後重新整理。',
      code: 'DB_NOT_CONFIGURED',
    });
    return;
  }
  const errCode = (err as { code?: number })?.code;
  if (errCode === 11000) {
    res.status(409).json({ error: '資料已存在重複識別鍵，請確認後重試。' });
    return;
  }
  // Never leak raw connection strings, credentials, or stack traces to client
  res.status(500).json({ error: fallbackMessage });
}

export const dbRouter = Router();

// These routes are mounted after requireAcademyMember. A member can only delete their own data.
dbRouter.delete('/me', async (req, res) => {
  try {
    res.json({ deleted: await deleteUserData(req.academy!.user.uuid) });
  } catch (err) {
    handleDbError(res, err, '刪除會員資料失敗，請稍後再試。');
  }
});

// GET /api/db/profiles - List saved agent profiles
dbRouter.get('/profiles', async (req, res) => {
  try {
    const db = await getDb();
    const docs = await db
      .collection('profiles')
      .find({ userUuid: req.academy!.user.uuid })
      .sort({ updatedAt: -1 })
      .limit(30)
      .toArray();

    const profiles = docs.map((doc) => ({
      id: doc._id.toString(),
      profileKey: String(doc.profileKey || ''),
      brand: String(doc.brand || '太平洋房屋'),
      branchName: String(doc.branchName || ''),
      agentName: String(doc.agentName || ''),
      phone: String(doc.phone || ''),
      lineId: String(doc.lineId || ''),
      uploadedPortraits: Array.isArray(doc.uploadedPortraits) ? doc.uploadedPortraits : [],
      activeIpPhoto: typeof doc.activeIpPhoto === 'string' ? doc.activeIpPhoto : null,
      activeIpLabel: String(doc.activeIpLabel || ''),
      createdAt: doc.createdAt instanceof Date ? doc.createdAt.toISOString() : '',
      updatedAt: doc.updatedAt instanceof Date ? doc.updatedAt.toISOString() : '',
    }));

    res.json({ profiles });
  } catch (err) {
    handleDbError(res, err, '無法讀取個人檔案紀錄，請稍後再試。');
  }
});

// POST /api/db/profiles - Upsert agent profile using unique profileKey index
dbRouter.post('/profiles', async (req, res) => {
  try {
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const brand = safeString(body.brand, 60) || '太平洋房屋';
    const branchName = safeString(body.branchName, 80);
    const agentName = safeString(body.agentName, 60);
    const phone = safeString(body.phone, 40);
    const lineId = safeString(body.lineId, 60);

    if (!branchName || !agentName) {
      res.status(400).json({ error: '儲存個人檔案前，請先填寫「分店名稱」與「同仁姓名」。' });
      return;
    }

    const uploadedPortraits = Array.isArray(body.uploadedPortraits)
      ? body.uploadedPortraits
          .slice(0, 3)
          .map(safeImageDataUrl)
          .filter((x: string | null): x is string => x !== null)
      : [];

    const activeIpPhoto = safeImageDataUrl(body.activeIpPhoto);
    const activeIpLabel = safeString(body.activeIpLabel, 60);
    const userUuid = req.academy!.user.uuid;
    // Keep the existing unique index without colliding with another member or an unowned legacy profile.
    const profileKey = createHash('sha256')
      .update(JSON.stringify([userUuid, branchName.toLowerCase(), agentName.toLowerCase()]))
      .digest('hex');

    const db = await getDb();
    const now = new Date();
    const saved = await db.collection('profiles').findOneAndUpdate(
      { userUuid, profileKey },
      {
        $set: {
          brand,
          branchName,
          agentName,
          phone,
          lineId,
          uploadedPortraits,
          activeIpPhoto,
          activeIpLabel,
          updatedAt: now,
        },
        $setOnInsert: {
          userUuid,
          profileKey,
          createdAt: now,
        },
      },
      { upsert: true, returnDocument: 'after' }
    );

    if (!saved) {
      res.status(500).json({ error: '個人檔案儲存失敗，請稍後再試。' });
      return;
    }

    res.json({
      profile: {
        id: saved._id.toString(),
        profileKey: saved.profileKey,
        brand: saved.brand,
        branchName: saved.branchName,
        agentName: saved.agentName,
        phone: saved.phone,
        lineId: saved.lineId,
        uploadedPortraits: saved.uploadedPortraits || [],
        activeIpPhoto: saved.activeIpPhoto || null,
        activeIpLabel: saved.activeIpLabel || '',
        createdAt: saved.createdAt instanceof Date ? saved.createdAt.toISOString() : now.toISOString(),
        updatedAt: saved.updatedAt instanceof Date ? saved.updatedAt.toISOString() : now.toISOString(),
      },
    });
  } catch (err) {
    handleDbError(res, err, '儲存個人檔案失敗，請稍後再試。');
  }
});

// DELETE /api/db/profiles/:id
dbRouter.delete('/profiles/:id', async (req, res) => {
  try {
    const id = String(req.params.id || '');
    if (!ObjectId.isValid(id)) {
      res.status(400).json({ error: '無效的檔案編號格式。' });
      return;
    }

    const db = await getDb();
    const result = await db.collection('profiles').deleteOne({
      _id: new ObjectId(id),
      userUuid: req.academy!.user.uuid,
    });
    if (result.deletedCount === 0) {
      res.status(404).json({ error: '找不到指定的個人檔案紀錄。' });
      return;
    }
    res.json({ deleted: true });
  } catch (err) {
    handleDbError(res, err, '刪除個人檔案失敗，請稍後再試。');
  }
});

// GET /api/db/works - List saved works (optional whitelisted moduleType filter)
dbRouter.get('/works', async (req, res) => {
  try {
    const rawType = typeof req.query.moduleType === 'string' ? req.query.moduleType.trim() : '';
    const filter: Record<string, string> = { userUuid: req.academy!.user.uuid };
    if (rawType && rawType !== 'all') {
      if (!VALID_MODULE_TYPES.has(rawType)) {
        res.status(400).json({ error: '無效的模組篩選類別。' });
        return;
      }
      filter.moduleType = rawType;
    }

    const db = await getDb();
    const docs = await db
      .collection('works')
      .find(filter, {
        projection: {
          moduleType: 1,
          title: 1,
          summary: 1,
          branchName: 1,
          agentName: 1,
          previewImage: 1,
          createdAt: 1,
          updatedAt: 1,
        },
      })
      .sort({ createdAt: -1 })
      .limit(60)
      .toArray();

    const works = docs.map((doc) => ({
      id: doc._id.toString(),
      moduleType: String(doc.moduleType || ''),
      title: String(doc.title || '未命名作品'),
      summary: String(doc.summary || ''),
      branchName: String(doc.branchName || ''),
      agentName: String(doc.agentName || ''),
      previewImage: typeof doc.previewImage === 'string' ? doc.previewImage : null,
      payload: {},
      createdAt: doc.createdAt instanceof Date ? doc.createdAt.toISOString() : '',
      updatedAt: doc.updatedAt instanceof Date ? doc.updatedAt.toISOString() : '',
    }));

    res.json({ works });
  } catch (err) {
    handleDbError(res, err, '無法讀取雲端作品紀錄，請稍後再試。');
  }
});

// GET /api/db/works/:id - Load full single work including payload
dbRouter.get('/works/:id', async (req, res) => {
  try {
    const id = String(req.params.id || '');
    if (!ObjectId.isValid(id)) {
      res.status(400).json({ error: '無效的作品編號格式。' });
      return;
    }

    const db = await getDb();
    const doc = await db.collection('works').findOne({
      _id: new ObjectId(id),
      userUuid: req.academy!.user.uuid,
    });
    if (!doc) {
      res.status(404).json({ error: '找不到指定的作品紀錄。' });
      return;
    }

    res.json({
      work: {
        id: doc._id.toString(),
        moduleType: String(doc.moduleType || ''),
        title: String(doc.title || '未命名作品'),
        summary: String(doc.summary || ''),
        branchName: String(doc.branchName || ''),
        agentName: String(doc.agentName || ''),
        previewImage: typeof doc.previewImage === 'string' ? doc.previewImage : null,
        payload: doc.payload && typeof doc.payload === 'object' ? doc.payload : {},
        createdAt: doc.createdAt instanceof Date ? doc.createdAt.toISOString() : '',
        updatedAt: doc.updatedAt instanceof Date ? doc.updatedAt.toISOString() : '',
      },
    });
  } catch (err) {
    handleDbError(res, err, '無法載入作品詳細內容，請稍後再試。');
  }
});

// POST /api/db/works - Save a module work into MongoDB
dbRouter.post('/works', async (req, res) => {
  try {
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const moduleType = safeString(body.moduleType, 40);
    if (!VALID_MODULE_TYPES.has(moduleType)) {
      res.status(400).json({ error: '無效的作品模組類別。' });
      return;
    }

    const title = safeString(body.title, 120) || '未命名作品';
    const summary = safeString(body.summary, 300);
    const branchName = safeString(body.branchName, 80);
    const agentName = safeString(body.agentName, 60);
    const previewImage = safeImageDataUrl(body.previewImage);
    const payload =
      body.payload && typeof body.payload === 'object'
        ? (sanitizePayload(body.payload) as Record<string, unknown>)
        : {};

    const db = await getDb();
    const now = new Date();
    const doc = {
      userUuid: req.academy!.user.uuid,
      moduleType,
      title,
      summary,
      branchName,
      agentName,
      previewImage,
      payload,
      createdAt: now,
      updatedAt: now,
    };

    const result = await db.collection('works').insertOne(doc);

    res.status(201).json({
      work: {
        id: result.insertedId.toString(),
        moduleType,
        title,
        summary,
        branchName,
        agentName,
        previewImage,
        payload: {},
        createdAt: now.toISOString(),
        updatedAt: now.toISOString(),
      },
    });
  } catch (err) {
    handleDbError(res, err, '作品儲存失敗，請稍後再試。');
  }
});

// DELETE /api/db/works/:id - Delete a saved work
dbRouter.delete('/works/:id', async (req, res) => {
  try {
    const id = String(req.params.id || '');
    if (!ObjectId.isValid(id)) {
      res.status(400).json({ error: '無效的作品編號格式。' });
      return;
    }

    const db = await getDb();
    const result = await db.collection('works').deleteOne({
      _id: new ObjectId(id),
      userUuid: req.academy!.user.uuid,
    });
    if (result.deletedCount === 0) {
      res.status(404).json({ error: '找不到指定的作品紀錄。' });
      return;
    }
    res.json({ deleted: true });
  } catch (err) {
    handleDbError(res, err, '刪除作品失敗，請稍後再試。');
  }
});
