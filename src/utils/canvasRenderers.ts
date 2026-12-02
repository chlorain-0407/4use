import {
  AgentProfile,
  COMPLIANCE_DISCLAIMER,
  ComparisonLayout,
  ListingCardState,
  SocialCardState,
} from '../types/workspace';
import { loadImage } from './imageHelper';

const FONT_SANS = '"Noto Sans TC", "Plus Jakarta Sans", -apple-system, sans-serif';
const FONT_MONO = '"IBM Plex Mono", "Noto Sans TC", monospace';

async function ensureFontsReady(): Promise<void> {
  if (typeof document !== 'undefined' && document.fonts?.ready) {
    try {
      await document.fonts.ready;
    } catch {
      // ignore font loading timeout
    }
  }
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

/**
 * Draw an image with object-fit: cover behavior (zero stretching/distortion).
 * alignY: 0 = top (good for portraits), 0.5 = center.
 */
function drawImageCover(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  x: number,
  y: number,
  w: number,
  h: number,
  alignY = 0.5
) {
  const imgRatio = img.width / img.height;
  const boxRatio = w / h;
  let sx = 0;
  let sy = 0;
  let sw = img.width;
  let sh = img.height;

  if (imgRatio > boxRatio) {
    sw = img.height * boxRatio;
    sx = (img.width - sw) / 2;
  } else {
    sh = img.width / boxRatio;
    sy = (img.height - sh) * alignY;
  }

  ctx.drawImage(img, sx, sy, sw, sh, x, y, w, h);
}

/**
 * CJK-aware multi-line text wrapper returning drawn lines.
 */
function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines = 4
): string[] {
  const clean = text.replace(/\r/g, '').trim();
  if (!clean) return [];
  const paragraphs = clean.split('\n');
  const lines: string[] = [];

  for (const para of paragraphs) {
    let current = '';
    for (const char of Array.from(para)) {
      const test = current + char;
      if (ctx.measureText(test).width > maxWidth && current.length > 0) {
        lines.push(current);
        current = char;
        if (lines.length >= maxLines) break;
      } else {
        current = test;
      }
    }
    if (current && lines.length < maxLines) {
      lines.push(current);
    }
    if (lines.length >= maxLines) break;
  }

  return lines.slice(0, maxLines);
}

function drawWrappedText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  lineHeight: number,
  maxLines = 4
): number {
  const lines = wrapText(ctx, text, maxWidth, maxLines);
  lines.forEach((line, idx) => {
    ctx.fillText(line, x, y + idx * lineHeight);
  });
  return y + lines.length * lineHeight;
}

function formatContactLine(profile: AgentProfile): string {
  const parts: string[] = [];
  if (profile.phone.trim()) parts.push(`TEL ${profile.phone.trim()}`);
  if (profile.lineId.trim()) parts.push(`LINE ${profile.lineId.trim()}`);
  return parts.join('   ｜   ') || '請於個人檔案填寫聯絡電話或 LINE ID';
}

function formatBrandLine(profile: AgentProfile): string {
  const brand = profile.brand.trim() || '太平洋房屋';
  const branch = profile.branchName.trim() || '加盟店';
  const name = profile.agentName.trim() || '專業房產顧問';
  return `${brand} ${branch} ｜ ${name}`;
}

/**
 * MODULE 1: Social Card Canvas Renderer
 * Supports 1:1 (1200x1200) for Festival/Morning & 16:9 (1600x900) for LINE/FB Cover,
 * with 3 selectable business templates ('classic' | 'editorial' | 'warm').
 */
export async function renderSocialCardCanvas(
  canvas: HTMLCanvasElement,
  profile: AgentProfile,
  social: SocialCardState
): Promise<void> {
  await ensureFontsReady();
  const isCover = social.purpose === 'cover';
  const W = isCover ? 1600 : 1200;
  const H = isCover ? 900 : 1200;
  canvas.width = W;
  canvas.height = H;

  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const portraitSrc = profile.activeIpPhoto || social.generatedIpPhoto;
  const [bgImg, portraitImg] = await Promise.all([
    social.aiBackgroundUrl ? loadImage(social.aiBackgroundUrl).catch(() => null) : Promise.resolve(null),
    portraitSrc ? loadImage(portraitSrc).catch(() => null) : Promise.resolve(null),
  ]);

  const festivalTitle =
    social.purpose === 'festival'
      ? social.festivalPreset === '自訂節日'
        ? social.customFestival.trim() || '佳節祝福'
        : social.festivalPreset
      : social.purpose === 'cover'
      ? '在地深耕・用心守護您的家'
      : '早安問候・美好的一天';

  const headline = social.headline.trim() || '願您今日順心安好，家是最溫暖的港灣';
  const subcopy = social.subcopy.trim() || '用心傾聽每一次託付，陪您安心築夢';
  const brand = profile.brand.trim() || '太平洋房屋';
  const branch = profile.branchName.trim() || '加盟店';
  const agentName = profile.agentName.trim() || '房產顧問';
  const contactText = formatContactLine(profile);

  // 1. Background Layer
  if (bgImg) {
    drawImageCover(ctx, bgImg, 0, 0, W, H, 0.5);
  } else {
    // Clean studio gradient fallback aligned to template
    const grad = ctx.createLinearGradient(0, 0, W, H);
    if (social.template === 'warm') {
      grad.addColorStop(0, '#FBF7F0');
      grad.addColorStop(0.55, '#F2EAE0');
      grad.addColorStop(1, '#E6EFEA');
    } else if (social.template === 'editorial') {
      grad.addColorStop(0, '#102A24');
      grad.addColorStop(0.6, '#1B3831');
      grad.addColorStop(1, '#1E293B');
    } else {
      grad.addColorStop(0, '#ECF5F2');
      grad.addColorStop(0.5, '#F8FAFC');
      grad.addColorStop(1, '#E2ECE8');
    }
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);

    // Subtle geometric architectural lines
    ctx.strokeStyle =
      social.template === 'editorial' ? 'rgba(255,255,255,0.06)' : 'rgba(0,122,94,0.08)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(W * 0.85, H * 0.18, W * 0.28, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(W * 0.12, H * 0.82, W * 0.22, 0, Math.PI * 2);
    ctx.stroke();
  }

  // 2. Template-specific Composition
  if (social.template === 'classic') {
    // Classic Pacific Business Card: Soft white scrim card + bottom brand bar
    if (bgImg) {
      const scrim = ctx.createLinearGradient(0, 0, W, H);
      scrim.addColorStop(0, 'rgba(255,255,255,0.88)');
      scrim.addColorStop(0.58, 'rgba(255,255,255,0.68)');
      scrim.addColorStop(1, 'rgba(15,23,42,0.28)');
      ctx.fillStyle = scrim;
      ctx.fillRect(0, 0, W, H);
    }

    // Outer frame border
    ctx.strokeStyle = 'rgba(0, 122, 94, 0.25)';
    ctx.lineWidth = 3;
    drawRoundedRect(ctx, 36, 36, W - 72, H - 72, 24);
    ctx.stroke();

    // Top brand ribbon
    ctx.fillStyle = '#007A5E';
    drawRoundedRect(ctx, 76, 76, 220, 48, 8);
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.font = `700 24px ${FONT_SANS}`;
    ctx.textBaseline = 'middle';
    ctx.fillText(brand, 102, 100);

    // Purpose kicker
    ctx.fillStyle = '#007A5E';
    ctx.font = `600 26px ${FONT_SANS}`;
    ctx.fillText(festivalTitle, 320, 100);

    // Portrait frame on right
    const pSize = isCover ? 430 : 420;
    const pX = W - pSize - 84;
    const pY = isCover ? 160 : 210;

    ctx.save();
    ctx.shadowColor = 'rgba(15, 23, 42, 0.16)';
    ctx.shadowBlur = 32;
    ctx.shadowOffsetY = 12;
    ctx.fillStyle = '#FFFFFF';
    drawRoundedRect(ctx, pX - 12, pY - 12, pSize + 24, pSize + 24, 28);
    ctx.fill();
    ctx.restore();

    if (portraitImg) {
      ctx.save();
      drawRoundedRect(ctx, pX, pY, pSize, pSize, 20);
      ctx.clip();
      drawImageCover(ctx, portraitImg, pX, pY, pSize, pSize, 0.18);
      ctx.restore();
    } else {
      ctx.fillStyle = '#E2E8F0';
      drawRoundedRect(ctx, pX, pY, pSize, pSize, 20);
      ctx.fill();
      ctx.fillStyle = '#64748B';
      ctx.font = `600 26px ${FONT_SANS}`;
      ctx.textAlign = 'center';
      ctx.fillText('待設定個人形象／Q版照', pX + pSize / 2, pY + pSize / 2);
      ctx.textAlign = 'left';
    }

    // Left typography block
    const textMaxW = pX - 130;
    ctx.fillStyle = '#1E293B';
    ctx.font = `900 ${isCover ? 64 : 62}px ${FONT_SANS}`;
    ctx.textBaseline = 'top';
    const nextY = drawWrappedText(ctx, headline, 76, isCover ? 210 : 250, textMaxW, isCover ? 86 : 84, 3);

    // Subtle divider
    ctx.fillStyle = '#007A5E';
    ctx.fillRect(76, nextY + 26, 72, 5);

    ctx.fillStyle = '#334155';
    ctx.font = `500 ${isCover ? 32 : 30}px ${FONT_SANS}`;
    drawWrappedText(ctx, subcopy, 76, nextY + 56, textMaxW, 48, 3);

    // Mandatory Bottom Brand + Agent Footer Bar
    const barH = isCover ? 140 : 172;
    const barY = H - barH - 36;
    ctx.fillStyle = '#1E293B';
    drawRoundedRect(ctx, 36, barY, W - 72, barH, 20);
    ctx.fill();

    // Accent strip inside bar
    ctx.fillStyle = '#007A5E';
    drawRoundedRect(ctx, 36, barY, 18, barH, 8);
    ctx.fill();

    ctx.fillStyle = '#FFFFFF';
    ctx.font = `700 ${isCover ? 34 : 36}px ${FONT_SANS}`;
    ctx.textBaseline = 'top';
    ctx.fillText(`${brand} ${branch}`, 84, barY + (isCover ? 28 : 34));

    ctx.fillStyle = '#A7F3D0';
    ctx.font = `700 ${isCover ? 36 : 38}px ${FONT_SANS}`;
    ctx.textAlign = 'right';
    ctx.fillText(agentName, W - 84, barY + (isCover ? 26 : 32));

    ctx.textAlign = 'left';
    ctx.fillStyle = '#E2E8F0';
    ctx.font = `500 ${isCover ? 26 : 27}px ${FONT_MONO}`;
    ctx.fillText(contactText, 84, barY + (isCover ? 82 : 98));
  } else if (social.template === 'editorial') {
    // Editorial Dark-Emerald Split: Deep luxury contrast with portrait medallion
    const overlay = ctx.createLinearGradient(0, 0, W, 0);
    overlay.addColorStop(0, 'rgba(15, 23, 42, 0.90)');
    overlay.addColorStop(0.62, 'rgba(15, 23, 42, 0.72)');
    overlay.addColorStop(1, 'rgba(0, 122, 94, 0.55)');
    ctx.fillStyle = overlay;
    ctx.fillRect(0, 0, W, H);

    // Top thin gold/emerald hairline
    ctx.fillStyle = '#007A5E';
    ctx.fillRect(0, 0, W, 14);

    // Brand kicker
    ctx.fillStyle = '#A7F3D0';
    ctx.font = `600 26px ${FONT_SANS}`;
    ctx.textBaseline = 'top';
    ctx.fillText(`${brand}  ·  ${festivalTitle}`, 84, 78);

    // Portrait Circular Showcase on right
    const circleR = isCover ? 210 : 210;
    const cx = W - circleR - 92;
    const cy = isCover ? H / 2 - 20 : 410;

    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, circleR + 12, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,255,255,0.16)';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(cx, cy, circleR + 4, 0, Math.PI * 2);
    ctx.strokeStyle = '#34D399';
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.restore();

    if (portraitImg) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, circleR, 0, Math.PI * 2);
      ctx.clip();
      drawImageCover(ctx, portraitImg, cx - circleR, cy - circleR, circleR * 2, circleR * 2, 0.16);
      ctx.restore();
    } else {
      ctx.fillStyle = '#334155';
      ctx.beginPath();
      ctx.arc(cx, cy, circleR, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#CBD5E1';
      ctx.font = `600 24px ${FONT_SANS}`;
      ctx.textAlign = 'center';
      ctx.fillText('待設定個人 IP 照', cx, cy);
      ctx.textAlign = 'left';
    }

    // Headline & Subcopy left
    const textW = cx - circleR - 130;
    ctx.fillStyle = '#FFFFFF';
    ctx.font = `900 ${isCover ? 66 : 62}px ${FONT_SANS}`;
    const afterH = drawWrappedText(ctx, headline, 84, isCover ? 190 : 220, textW, isCover ? 88 : 84, 3);

    ctx.fillStyle = '#E2E8F0';
    ctx.font = `400 ${isCover ? 30 : 30}px ${FONT_SANS}`;
    drawWrappedText(ctx, subcopy, 84, afterH + 34, textW, 48, 3);

    // Bottom crisp white contact bar
    const fH = isCover ? 132 : 168;
    const fY = H - fH;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, fY, W, fH);

    ctx.fillStyle = '#007A5E';
    ctx.fillRect(0, fY, W, 6);

    ctx.fillStyle = '#1E293B';
    ctx.font = `800 34px ${FONT_SANS}`;
    ctx.fillText(formatBrandLine(profile), 84, fY + (isCover ? 28 : 38));

    ctx.fillStyle = '#007A5E';
    ctx.font = `600 26px ${FONT_MONO}`;
    ctx.fillText(contactText, 84, fY + (isCover ? 80 : 98));
  } else {
    // Warm Floating Card ('warm'): Full-bleed background + crisp bottom-anchored translucent glass card
    if (bgImg) {
      const scrim = ctx.createLinearGradient(0, 0, 0, H);
      scrim.addColorStop(0, 'rgba(15,23,42,0.12)');
      scrim.addColorStop(0.5, 'rgba(15,23,42,0.22)');
      scrim.addColorStop(1, 'rgba(15,23,42,0.72)');
      ctx.fillStyle = scrim;
      ctx.fillRect(0, 0, W, H);
    }

    // Top-left floating festival caption
    ctx.fillStyle = 'rgba(255,255,255,0.92)';
    drawRoundedRect(ctx, 64, 58, 360, 56, 12);
    ctx.fill();
    ctx.fillStyle = '#007A5E';
    ctx.font = `700 26px ${FONT_SANS}`;
    ctx.textBaseline = 'middle';
    ctx.fillText(`${brand} · ${festivalTitle}`, 88, 86);

    // Main floating card panel at bottom
    const panelH = isCover ? 430 : 540;
    const panelY = H - panelH - 54;
    const panelX = 64;
    const panelW = W - 128;

    ctx.save();
    ctx.shadowColor = 'rgba(15,23,42,0.24)';
    ctx.shadowBlur = 40;
    ctx.shadowOffsetY = 16;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.95)';
    drawRoundedRect(ctx, panelX, panelY, panelW, panelH, 28);
    ctx.fill();
    ctx.restore();

    // Portrait anchored on left of floating card
    const avatarSize = isCover ? 320 : 340;
    const ax = panelX + 44;
    const ay = panelY + (panelH - avatarSize) / 2;

    if (portraitImg) {
      ctx.save();
      drawRoundedRect(ctx, ax, ay, avatarSize, avatarSize, 22);
      ctx.clip();
      drawImageCover(ctx, portraitImg, ax, ay, avatarSize, avatarSize, 0.18);
      ctx.restore();
    } else {
      ctx.fillStyle = '#E2E8F0';
      drawRoundedRect(ctx, ax, ay, avatarSize, avatarSize, 22);
      ctx.fill();
      ctx.fillStyle = '#64748B';
      ctx.font = `600 22px ${FONT_SANS}`;
      ctx.textAlign = 'center';
      ctx.fillText('待設定個人照', ax + avatarSize / 2, ay + avatarSize / 2);
      ctx.textAlign = 'left';
    }

    // Right copy & brand info inside floating card
    const rx = ax + avatarSize + 48;
    const rw = panelX + panelW - rx - 44;
    ctx.textBaseline = 'top';
    ctx.fillStyle = '#1E293B';
    ctx.font = `900 ${isCover ? 54 : 50}px ${FONT_SANS}`;
    const afterH = drawWrappedText(ctx, headline, rx, panelY + 52, rw, isCover ? 74 : 68, 3);

    ctx.fillStyle = '#475569';
    ctx.font = `500 ${isCover ? 28 : 26}px ${FONT_SANS}`;
    drawWrappedText(ctx, subcopy, rx, afterH + 18, rw, 42, 2);

    // Hairline divider
    const footY = panelY + panelH - 120;
    ctx.fillStyle = '#E2E8F0';
    ctx.fillRect(rx, footY - 18, rw, 2);

    ctx.fillStyle = '#007A5E';
    ctx.font = `800 30px ${FONT_SANS}`;
    ctx.fillText(formatBrandLine(profile), rx, footY);

    ctx.fillStyle = '#334155';
    ctx.font = `600 24px ${FONT_MONO}`;
    ctx.fillText(contactText, rx, footY + 46);
  }
}

/**
 * MODULE 2: Vertical Property Listing Card with Mandatory Personal IP Embed
 * Supports 9:16 (1080x1920) & 4:5 (1080x1350), and 3 business templates ('pacific' | 'slate' | 'minimal').
 */
export async function renderListingCardCanvas(
  canvas: HTMLCanvasElement,
  profile: AgentProfile,
  listing: ListingCardState
): Promise<void> {
  await ensureFontsReady();
  const isTall = listing.aspect === '9:16';
  const W = 1080;
  const H = isTall ? 1920 : 1350;
  canvas.width = W;
  canvas.height = H;

  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const primarySrc = listing.photos[listing.primaryPhotoIndex] || listing.photos[0] || null;
  const secondarySrcs = listing.photos.filter((_, i) => i !== listing.primaryPhotoIndex).slice(0, 2);

  const [heroImg, secImg1, secImg2, ipImg] = await Promise.all([
    primarySrc ? loadImage(primarySrc).catch(() => null) : Promise.resolve(null),
    secondarySrcs[0] ? loadImage(secondarySrcs[0]).catch(() => null) : Promise.resolve(null),
    secondarySrcs[1] ? loadImage(secondarySrcs[1]).catch(() => null) : Promise.resolve(null),
    profile.activeIpPhoto ? loadImage(profile.activeIpPhoto).catch(() => null) : Promise.resolve(null),
  ]);

  const theme = {
    pacific: {
      bg: '#F8FAFC',
      headerBg: '#007A5E',
      headerText: '#FFFFFF',
      cardBg: '#FFFFFF',
      cardBorder: '#E2E8F0',
      priceBg: '#007A5E',
      priceText: '#FFFFFF',
      specBg: '#F1F5F9',
      specLabel: '#64748B',
      specValue: '#1E293B',
      tagBg: '#ECFDF5',
      tagBorder: '#A7F3D0',
      tagText: '#00624B',
      footerBg: '#1E293B',
      footerText: '#FFFFFF',
      ctaBg: '#007A5E',
      ctaText: '#FFFFFF',
    },
    slate: {
      bg: '#0F172A',
      headerBg: '#1E293B',
      headerText: '#FFFFFF',
      cardBg: '#1E293B',
      cardBorder: '#334155',
      priceBg: '#007A5E',
      priceText: '#FFFFFF',
      specBg: '#0F172A',
      specLabel: '#94A3B8',
      specValue: '#F8FAFC',
      tagBg: 'rgba(0, 122, 94, 0.22)',
      tagBorder: '#007A5E',
      tagText: '#A7F3D0',
      footerBg: '#007A5E',
      footerText: '#FFFFFF',
      ctaBg: '#FFFFFF',
      ctaText: '#007A5E',
    },
    minimal: {
      bg: '#FFFFFF',
      headerBg: '#FFFFFF',
      headerText: '#007A5E',
      cardBg: '#F8FAFC',
      cardBorder: '#E2E8F0',
      priceBg: '#1E293B',
      priceText: '#FFFFFF',
      specBg: '#FFFFFF',
      specLabel: '#64748B',
      specValue: '#1E293B',
      tagBg: '#FFFFFF',
      tagBorder: '#CBD5E1',
      tagText: '#1E293B',
      footerBg: '#F1F5F9',
      footerText: '#1E293B',
      ctaBg: '#007A5E',
      ctaText: '#FFFFFF',
    },
  }[listing.template];

  // Fill background
  ctx.fillStyle = theme.bg;
  ctx.fillRect(0, 0, W, H);

  // Top Brand Header Strip
  const topH = 88;
  ctx.fillStyle = theme.headerBg;
  ctx.fillRect(0, 0, W, topH);
  if (listing.template === 'minimal') {
    ctx.fillStyle = '#007A5E';
    ctx.fillRect(0, 0, W, 10);
  }
  ctx.fillStyle = theme.headerText;
  ctx.font = `800 32px ${FONT_SANS}`;
  ctx.textBaseline = 'middle';
  ctx.fillText(profile.brand.trim() || '太平洋房屋', 52, topH / 2 + 2);

  ctx.textAlign = 'right';
  ctx.font = `600 24px ${FONT_SANS}`;
  ctx.fillStyle = listing.template === 'minimal' ? '#475569' : 'rgba(255,255,255,0.88)';
  ctx.fillText(listing.communityName.trim() || '精選推薦好宅', W - 52, topH / 2 + 2);
  ctx.textAlign = 'left';

  // Hero Property Image Section
  const heroY = topH;
  const heroH = isTall ? 740 : 490;
  if (heroImg) {
    drawImageCover(ctx, heroImg, 0, heroY, W, heroH, 0.5);
  } else {
    ctx.fillStyle = '#CBD5E1';
    ctx.fillRect(0, heroY, W, heroH);
    ctx.fillStyle = '#475569';
    ctx.font = `700 34px ${FONT_SANS}`;
    ctx.textAlign = 'center';
    ctx.fillText('請上傳物件實景主視覺照片', W / 2, heroY + heroH / 2);
    ctx.textAlign = 'left';
  }

  // Measured Contrast Scrim over bottom of hero photo for Headline
  const scrim = ctx.createLinearGradient(0, heroY + heroH * 0.35, 0, heroY + heroH);
  scrim.addColorStop(0, 'rgba(15,23,42,0)');
  scrim.addColorStop(0.55, 'rgba(15,23,42,0.55)');
  scrim.addColorStop(1, 'rgba(15,23,42,0.92)');
  ctx.fillStyle = scrim;
  ctx.fillRect(0, heroY + heroH * 0.35, W, heroH * 0.65);

  // Price Badge pinned top-right of hero photo
  const priceDisplay = listing.priceWan.trim() ? `${listing.priceWan.trim()} 萬` : '誠意開價';
  ctx.fillStyle = theme.priceBg;
  drawRoundedRect(ctx, W - 332, heroY + 32, 284, 88, 16);
  ctx.fill();
  ctx.fillStyle = theme.priceText;
  ctx.font = `600 20px ${FONT_SANS}`;
  ctx.textBaseline = 'top';
  ctx.fillText('推薦總價', W - 306, heroY + 44);
  ctx.font = `700 38px ${FONT_MONO}`;
  ctx.fillText(priceDisplay, W - 306, heroY + 68);

  // Headline + Subheadline on hero scrim
  const titleText = listing.headline.trim() || listing.communityName.trim() || '請輸入或使用 AI 提煉吸睛主標題';
  ctx.fillStyle = '#FFFFFF';
  ctx.font = `900 ${isTall ? 54 : 46}px ${FONT_SANS}`;
  ctx.textBaseline = 'top';
  const titleLines = wrapText(ctx, titleText, W - 104, 2);
  const titleLineH = isTall ? 70 : 60;
  const subText = listing.subheadline.trim();
  const titleBlockH = titleLines.length * titleLineH + (subText ? 44 : 0);
  const titleStartY = heroY + heroH - titleBlockH - 36;

  titleLines.forEach((line, i) => {
    ctx.fillText(line, 52, titleStartY + i * titleLineH);
  });
  if (subText) {
    ctx.fillStyle = '#E2E8F0';
    ctx.font = `500 26px ${FONT_SANS}`;
    ctx.fillText(subText.slice(0, 32), 52, titleStartY + titleLines.length * titleLineH + 10);
  }

  // Optional secondary property thumbnail strip (only in 9:16 if user uploaded 2-3 photos)
  let cursorY = heroY + heroH + (isTall ? 32 : 24);
  if (isTall && (secImg1 || secImg2)) {
    const thumbH = 175;
    const gap = 20;
    const count = secImg2 ? 2 : 1;
    const thumbW = (W - 104 - (count - 1) * gap) / count;
    [secImg1, secImg2].filter(Boolean).forEach((img, idx) => {
      const tx = 52 + idx * (thumbW + gap);
      ctx.save();
      drawRoundedRect(ctx, tx, cursorY, thumbW, thumbH, 14);
      ctx.clip();
      drawImageCover(ctx, img!, tx, cursorY, thumbW, thumbH, 0.5);
      ctx.restore();
    });
    cursorY += thumbH + 28;
  }

  // Structured Spec Grid (4 boxes: 總價, 總坪數, 格局, 樓層)
  const specs = [
    { label: '總價', value: listing.priceWan.trim() ? `${listing.priceWan.trim()} 萬` : '—' },
    { label: '總坪數', value: listing.totalPing.trim() ? `${listing.totalPing.trim()} 坪` : '—' },
    { label: '格局', value: listing.layout.trim() || '—' },
    { label: '樓層', value: listing.floor.trim() || '—' },
  ];

  const specGap = 16;
  const specW = (W - 104 - specGap * 3) / 4;
  const specH = isTall ? 128 : 112;

  specs.forEach((sp, i) => {
    const sx = 52 + i * (specW + specGap);
    ctx.fillStyle = theme.specBg;
    ctx.strokeStyle = theme.cardBorder;
    ctx.lineWidth = 2;
    drawRoundedRect(ctx, sx, cursorY, specW, specH, 14);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = theme.specLabel;
    ctx.font = `600 22px ${FONT_SANS}`;
    ctx.textBaseline = 'top';
    ctx.fillText(sp.label, sx + 22, cursorY + 20);

    ctx.fillStyle = theme.specValue;
    ctx.font = `800 30px ${FONT_MONO}`;
    const valLines = wrapText(ctx, sp.value, specW - 36, 1);
    ctx.fillText(valLines[0] || sp.value, sx + 22, cursorY + (isTall ? 60 : 54));
  });

  cursorY += specH + (isTall ? 32 : 24);

  // Core Selling Points Section (2x2 structured blocks)
  ctx.fillStyle = listing.template === 'slate' ? '#A7F3D0' : '#007A5E';
  ctx.font = `700 24px ${FONT_SANS}`;
  ctx.fillText('核心賣點亮點', 52, cursorY);
  cursorY += 42;

  const validHighlights = listing.highlights.filter((h) => h.trim().length > 0).slice(0, 4);
  const displayHighlights =
    validHighlights.length > 0
      ? validHighlights
      : ['點選 AI 亮點提煉自動生成賣點', '清楚呈現物件地段與採光優勢', '支援手動微調各項核心特色', '打造高質感手機賞屋圖卡'];

  const tagCols = 2;
  const tagGapX = 18;
  const tagGapY = 16;
  const tagW = (W - 104 - tagGapX) / tagCols;
  const tagH = isTall ? 84 : 72;

  displayHighlights.forEach((tag, i) => {
    const col = i % tagCols;
    const row = Math.floor(i / tagCols);
    const tx = 52 + col * (tagW + tagGapX);
    const ty = cursorY + row * (tagH + tagGapY);

    ctx.fillStyle = theme.tagBg;
    ctx.strokeStyle = theme.tagBorder;
    ctx.lineWidth = 2;
    drawRoundedRect(ctx, tx, ty, tagW, tagH, 12);
    ctx.fill();
    ctx.stroke();

    // Crisp check square
    ctx.fillStyle = '#007A5E';
    drawRoundedRect(ctx, tx + 20, ty + (tagH - 28) / 2, 28, 28, 6);
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.font = `700 18px ${FONT_SANS}`;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'center';
    ctx.fillText('✓', tx + 34, ty + tagH / 2 + 1);

    ctx.textAlign = 'left';
    ctx.fillStyle = theme.tagText;
    ctx.font = `700 25px ${FONT_SANS}`;
    const line = wrapText(ctx, tag, tagW - 76, 1)[0] || tag;
    ctx.fillText(line, tx + 62, ty + tagH / 2 + 1);
  });

  // Bottom Mandatory Agent Personal IP + CTA Footer
  const footerH = isTall ? 310 : 265;
  const footerY = H - footerH;
  ctx.fillStyle = theme.footerBg;
  ctx.fillRect(0, footerY, W, footerH);

  // Subtle top accent border on footer
  ctx.fillStyle = '#007A5E';
  ctx.fillRect(0, footerY, W, 6);

  // Embedded Personal IP Portrait (Right side of footer)
  const ipSize = isTall ? 234 : 200;
  const ipX = W - ipSize - 52;
  const ipY = footerY + (footerH - ipSize) / 2;

  ctx.save();
  ctx.fillStyle = '#FFFFFF';
  drawRoundedRect(ctx, ipX - 6, ipY - 6, ipSize + 12, ipSize + 12, 24);
  ctx.fill();
  ctx.restore();

  if (ipImg) {
    ctx.save();
    drawRoundedRect(ctx, ipX, ipY, ipSize, ipSize, 20);
    ctx.clip();
    drawImageCover(ctx, ipImg, ipX, ipY, ipSize, ipSize, 0.16);
    ctx.restore();
  } else {
    ctx.fillStyle = '#FEF3C7';
    drawRoundedRect(ctx, ipX, ipY, ipSize, ipSize, 20);
    ctx.fill();
    ctx.fillStyle = '#92400E';
    ctx.font = `700 22px ${FONT_SANS}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('尚未設定個人 IP 照', ipX + ipSize / 2, ipY + ipSize / 2 - 14);
    ctx.font = `500 18px ${FONT_SANS}`;
    ctx.fillText('請至分頁一設定', ipX + ipSize / 2, ipY + ipSize / 2 + 20);
    ctx.textAlign = 'left';
  }

  // Left Agent Details + Appointment CTA
  const leftMaxW = ipX - 88;
  ctx.textBaseline = 'top';

  // CTA Badge
  ctx.fillStyle = theme.ctaBg;
  drawRoundedRect(ctx, 52, footerY + (isTall ? 38 : 28), 236, 52, 10);
  ctx.fill();
  ctx.fillStyle = theme.ctaText;
  ctx.font = `800 26px ${FONT_SANS}`;
  ctx.textBaseline = 'middle';
  ctx.fillText('預約賞屋專線', 82, footerY + (isTall ? 64 : 54));

  ctx.textBaseline = 'top';
  ctx.fillStyle = theme.footerText;
  ctx.font = `800 ${isTall ? 44 : 38}px ${FONT_MONO}`;
  const phoneDisplay = profile.phone.trim() || '09XX-XXX-XXX';
  ctx.fillText(phoneDisplay, 52, footerY + (isTall ? 108 : 94));

  ctx.fillStyle = listing.template === 'minimal' ? '#334155' : 'rgba(255,255,255,0.92)';
  ctx.font = `700 ${isTall ? 30 : 27}px ${FONT_SANS}`;
  const agentLine = `${profile.brand.trim() || '太平洋房屋'} ${profile.branchName.trim() || '加盟店'} ｜ ${profile.agentName.trim() || '專業顧問'}`;
  ctx.fillText(wrapText(ctx, agentLine, leftMaxW, 1)[0] || agentLine, 52, footerY + (isTall ? 174 : 152));

  if (profile.lineId.trim()) {
    ctx.fillStyle = listing.template === 'minimal' ? '#007A5E' : '#A7F3D0';
    ctx.font = `600 24px ${FONT_MONO}`;
    ctx.fillText(`LINE ID：${profile.lineId.trim()}`, 52, footerY + (isTall ? 226 : 198));
  }
}

/**
 * MODULE 3 (Single): Stamp UNREMOVABLE Mandatory Compliance Disclaimer onto Staged Room Image
 */
export async function renderStagedSingleDataUrl(
  stagedRawUrl: string,
  roomType: string,
  interiorStyle: string
): Promise<string> {
  await ensureFontsReady();
  const img = await loadImage(stagedRawUrl);
  const W = Math.max(1200, img.width);
  const H = Math.round((img.height / img.width) * W);

  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return stagedRawUrl;

  ctx.drawImage(img, 0, 0, W, H);

  // Top-left subtle room style caption
  const badgePadX = Math.round(W * 0.02);
  const topFontSize = Math.max(20, Math.round(W * 0.018));
  ctx.font = `700 ${topFontSize}px ${FONT_SANS}`;
  const topLabel = `AI 空間變裝示意 ｜ ${roomType}・${interiorStyle}`;
  const topTextW = ctx.measureText(topLabel).width;
  ctx.fillStyle = 'rgba(15, 23, 42, 0.78)';
  drawRoundedRect(ctx, badgePadX, badgePadX, topTextW + 36, topFontSize + 24, 10);
  ctx.fill();
  ctx.fillStyle = '#FFFFFF';
  ctx.textBaseline = 'middle';
  ctx.fillText(topLabel, badgePadX + 18, badgePadX + (topFontSize + 24) / 2);

  // MANDATORY UNREMOVABLE BOTTOM COMPLIANCE DISCLAIMER BAR
  const barH = Math.max(58, Math.round(H * 0.068));
  ctx.fillStyle = 'rgba(15, 23, 42, 0.86)';
  ctx.fillRect(0, H - barH, W, barH);

  // Pacific green thin accent strip at top of disclaimer bar
  ctx.fillStyle = '#007A5E';
  ctx.fillRect(0, H - barH, W, 4);

  const fontSize = Math.max(18, Math.min(26, Math.round(W * 0.0175)));
  ctx.font = `600 ${fontSize}px ${FONT_SANS}`;
  ctx.fillStyle = '#FFFFFF';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(COMPLIANCE_DISCLAIMER, W / 2, H - barH / 2 + 2);

  return canvas.toDataURL('image/jpeg', 0.92);
}

/**
 * MODULE 3 (Comparison): Render Side-by-Side (horizontal) or Top-to-Bottom (vertical)
 * Before vs After Comparison with Mandatory Unremovable Compliance Disclaimer.
 */
export async function renderBeforeAfterComparisonDataUrl(
  originalUrl: string,
  stagedRawUrl: string,
  roomType: string,
  interiorStyle: string,
  layout: ComparisonLayout,
  profile: AgentProfile
): Promise<string> {
  await ensureFontsReady();
  const [origImg, stagedImg] = await Promise.all([loadImage(originalUrl), loadImage(stagedRawUrl)]);

  const isHorizontal = layout === 'horizontal';
  const W = isHorizontal ? 1920 : 1200;
  const H = isHorizontal ? 1020 : 1780;

  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return stagedRawUrl;

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, W, H);

  // Header bar
  const headerH = 92;
  ctx.fillStyle = '#1E293B';
  ctx.fillRect(0, 0, W, headerH);
  ctx.fillStyle = '#007A5E';
  ctx.fillRect(0, headerH - 6, W, 6);

  ctx.fillStyle = '#FFFFFF';
  ctx.font = `800 32px ${FONT_SANS}`;
  ctx.textBaseline = 'middle';
  ctx.fillText(
    `${profile.brand.trim() || '太平洋房屋'} ｜ AI 空間變裝前後對比`,
    44,
    headerH / 2 - 2
  );

  ctx.textAlign = 'right';
  ctx.fillStyle = '#A7F3D0';
  ctx.font = `600 24px ${FONT_SANS}`;
  ctx.fillText(`${roomType} ・ ${interiorStyle}風格`, W - 44, headerH / 2 - 2);
  ctx.textAlign = 'left';

  // Footer mandatory disclaimer bar
  const footerH = 74;
  const contentTop = headerH + 30;
  const contentBottom = H - footerH - 26;
  const padX = 44;

  if (isHorizontal) {
    const gap = 28;
    const panelW = (W - padX * 2 - gap) / 2;
    const panelH = contentBottom - contentTop;

    // Left: Before
    ctx.save();
    drawRoundedRect(ctx, padX, contentTop, panelW, panelH, 16);
    ctx.clip();
    drawImageCover(ctx, origImg, padX, contentTop, panelW, panelH, 0.5);
    ctx.restore();

    // Right: After
    const rightX = padX + panelW + gap;
    ctx.save();
    drawRoundedRect(ctx, rightX, contentTop, panelW, panelH, 16);
    ctx.clip();
    drawImageCover(ctx, stagedImg, rightX, contentTop, panelW, panelH, 0.5);
    ctx.restore();

    // Labels
    ctx.fillStyle = 'rgba(30, 41, 59, 0.88)';
    drawRoundedRect(ctx, padX + 20, contentTop + 20, 210, 52, 10);
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.font = `700 26px ${FONT_SANS}`;
    ctx.textBaseline = 'middle';
    ctx.fillText('原始屋況照', padX + 54, contentTop + 46);

    ctx.fillStyle = 'rgba(0, 122, 94, 0.94)';
    drawRoundedRect(ctx, rightX + 20, contentTop + 20, 250, 52, 10);
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText('AI 空間變裝照', rightX + 50, contentTop + 46);
  } else {
    const gap = 26;
    const panelW = W - padX * 2;
    const panelH = (contentBottom - contentTop - gap) / 2;

    // Top: Before
    ctx.save();
    drawRoundedRect(ctx, padX, contentTop, panelW, panelH, 16);
    ctx.clip();
    drawImageCover(ctx, origImg, padX, contentTop, panelW, panelH, 0.5);
    ctx.restore();

    // Bottom: After
    const bottomY = contentTop + panelH + gap;
    ctx.save();
    drawRoundedRect(ctx, padX, bottomY, panelW, panelH, 16);
    ctx.clip();
    drawImageCover(ctx, stagedImg, padX, bottomY, panelW, panelH, 0.5);
    ctx.restore();

    // Labels
    ctx.fillStyle = 'rgba(30, 41, 59, 0.88)';
    drawRoundedRect(ctx, padX + 20, contentTop + 20, 210, 52, 10);
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.font = `700 26px ${FONT_SANS}`;
    ctx.textBaseline = 'middle';
    ctx.fillText('原始屋況照', padX + 54, contentTop + 46);

    ctx.fillStyle = 'rgba(0, 122, 94, 0.94)';
    drawRoundedRect(ctx, padX + 20, bottomY + 20, 250, 52, 10);
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText('AI 空間變裝照', padX + 50, bottomY + 46);
  }

  // Mandatory Unremovable Disclaimer Footer
  ctx.fillStyle = '#0F172A';
  ctx.fillRect(0, H - footerH, W, footerH);
  ctx.fillStyle = '#FFFFFF';
  ctx.font = `600 ${isHorizontal ? 24 : 22}px ${FONT_SANS}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(COMPLIANCE_DISCLAIMER, W / 2, H - footerH / 2);

  return canvas.toDataURL('image/jpeg', 0.92);
}
