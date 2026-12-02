import { createAcademy, type AcademyContext, type AcademyServiceContext } from '@agentgo-tw/app-sdk';
import type { RequestHandler } from 'express';

declare global {
  namespace Express {
    interface Request {
      academy?: AcademyContext | null;
      academyService?: AcademyServiceContext | null;
    }
  }
}

export const academy = createAcademy();

export const requireAcademyMember: RequestHandler = (req, res, next) => {
  res.setHeader('Cache-Control', 'private, no-store');
  if (req.academy?.user.uuid && (!academy.env || req.academy.env === academy.env)) {
    next();
    return;
  }

  if (req.academyService) {
    res.status(403).json({ code: 'ACCESS_DENIED', error: '這個功能需要會員身分。' });
    return;
  }

  // There is no pre-existing login. The gateway normally supplies the app-specific login URL.
  res.status(401).json({
    code: 'LOGIN_REQUIRED',
    error: '請登入 AI 研究所後，從 App 市集開啟工作台。',
    login_url: new URL('/login', academy.baseUrl).href,
  });
};
