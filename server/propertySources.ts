import { Resolver } from 'node:dns/promises';
import { request } from 'node:https';
import { loadBuffer } from 'cheerio';
import { parse } from 'csv-parse/sync';
import ipaddr from 'ipaddr.js';
import { PDFParse } from 'pdf-parse';

const MAX_PAGE_BYTES = 768 * 1024;
const MAX_FILE_BYTES = 6 * 1024 * 1024;
const resolver = new Resolver({ timeout: 1800, tries: 1 });

export class PropertySourceError extends Error {}

export function isPublicPropertyUrl(url: URL) {
  return url.protocol === 'https:' && !url.port && !url.username && !url.password &&
    url.hostname.includes('.') && !ipaddr.isValid(url.hostname) && !url.hostname.endsWith('.local');
}

async function download(url: URL, signal: AbortSignal): Promise<{ redirect: string } | { bytes: Buffer; type: string }> {
  if (!isPublicPropertyUrl(url)) throw new PropertySourceError('請使用公開 HTTPS 物件網址。');
  const addresses = await resolver.resolve4(url.hostname);
  if (!addresses.length || addresses.some((address) => ipaddr.IPv4.parse(address).range() !== 'unicast')) {
    throw new PropertySourceError('請使用公開 HTTPS 物件網址。');
  }
  // Connect to the checked address and still verify TLS for the original host.
  return new Promise((resolve, reject) => {
    const req = request({
      hostname: addresses[0], servername: url.hostname, path: url.pathname + url.search,
      signal, agent: false,
      headers: { Host: url.hostname, Accept: 'text/html, text/plain', 'Accept-Encoding': 'identity' },
    }, (response) => {
      const status = response.statusCode ?? 0;
      const redirect = response.headers.location;
      if ([301, 302, 303, 307, 308].includes(status) && redirect) {
        response.destroy();
        resolve({ redirect });
        return;
      }
      const type = response.headers['content-type'] ?? '';
      const encoding = response.headers['content-encoding'];
      if (status !== 200 || !/^text\/(html|plain)(?:;|$)/i.test(type) ||
          Number(response.headers['content-length']) > MAX_PAGE_BYTES || (encoding && encoding !== 'identity')) {
        response.destroy();
        reject(new PropertySourceError('網站沒有提供可讀的公開物件頁，請改匯入檔案。'));
        return;
      }
      const chunks: Buffer[] = [];
      let size = 0;
      response.on('data', (part: Buffer) => {
        size += part.length;
        if (size > MAX_PAGE_BYTES) {
          response.destroy();
          reject(new PropertySourceError('網頁太大，請改匯入物件的 PDF 或文字檔。'));
          return;
        }
        chunks.push(part);
      });
      response.once('error', reject);
      response.once('end', () => resolve({ bytes: Buffer.concat(chunks), type }));
    });
    req.once('error', reject);
    req.end();
  });
}

export function pageText(bytes: Buffer, type: string) {
  if (/^text\/plain/i.test(type)) return bytes.toString('utf8');
  const charset = type.match(/;\s*charset\s*=\s*["']?([^;\s"']+)/i)?.[1];
  const $ = loadBuffer(bytes, { encoding: { transportLayerEncodingLabel: charset } });
  const heading = $('title').first().text();
  const description = $('meta[name="description"]').first().attr('content') ?? '';
  $('script,style,noscript,svg,template,iframe,header,nav,footer,[hidden]').remove();
  $('br').replaceWith('\n');
  $('h1,h2,h3,p,li,dt,dd,tr,div').append('\n');
  $('td,th').append('\t');
  return [heading, description, $('main').first().text() || $('body').text()].join('\n');
}

export async function readPublicProperty(rawUrl: string) {
  const signal = AbortSignal.timeout(9000);
  try {
    let url = new URL(rawUrl);
    for (let hop = 0; hop < 4; hop++) {
      const next = await download(url, signal);
      if (!('redirect' in next)) return { name: url.hostname, text: pageText(next.bytes, next.type) };
      url = new URL(next.redirect, url);
    }
  } catch (error) {
    if (error instanceof PropertySourceError) throw error;
  }
  throw new PropertySourceError('無法讀取這個公開網址，請確認連結或改匯入檔案。');
}

function structuredText(rows: Record<string, unknown>[]) {
  return rows.slice(0, 20).map((row) => Object.entries(row).map(([label, value]) => {
    if (typeof value !== 'string' && typeof value !== 'number') return '';
    const unit = label.match(/[（(]\s*(萬元?|坪|年|天)\s*[)）]/)?.[1];
    const display = String(value).trim();
    return `${label} ${display}${unit && /^\d[\d,.]*$/.test(display) ? unit : ''}`;
  }).filter(Boolean).join('\n')).join('\n\n');
}

export async function readPropertyFile(name: string, encoded: string) {
  const extension = name.split('.').at(-1)?.toLowerCase();
  if (!extension || !['pdf', 'txt', 'csv', 'json'].includes(extension)) {
    throw new PropertySourceError('請選擇 PDF、TXT、CSV 或 JSON 檔。');
  }
  if (encoded.length > Math.ceil(MAX_FILE_BYTES / 3) * 4 ||
      !/^[A-Za-z0-9+/]+={0,2}$/.test(encoded)) throw new PropertySourceError('檔案大小上限為 6 MB。');
  const bytes = Buffer.from(encoded, 'base64');
  if (!bytes.length || bytes.length > MAX_FILE_BYTES) throw new PropertySourceError('檔案大小上限為 6 MB。');
  if (extension === 'txt') return { name, text: bytes.toString('utf8') };
  if (extension === 'csv' || extension === 'json') {
    try {
      const contents = bytes.toString('utf8').replace(/^\ufeff/, '');
      const data: unknown = extension === 'csv'
        ? parse(contents, { columns: true, skip_empty_lines: true, to: 21, max_record_size: 24_000 })
        : JSON.parse(contents);
      const rows = (Array.isArray(data) ? data : [data]).filter(
        (row): row is Record<string, unknown> => row !== null && typeof row === 'object' && !Array.isArray(row),
      );
      return { name, text: structuredText(rows), truncated: rows.length > 20 };
    } catch {
      throw new PropertySourceError('無法讀取表格內容，請確認為 UTF-8、含欄名的 CSV 或物件格式的 JSON。');
    }
  }
  if (!bytes.subarray(0, 5).equals(Buffer.from('%PDF-'))) throw new PropertySourceError('檔案不是有效的 PDF。');
  const parser = new PDFParse({ data: new Uint8Array(bytes), isEvalSupported: false });
  try {
    const pdf = await parser.getText({ first: 20, pageJoiner: '\n' });
    if (!pdf.text.trim()) throw new PropertySourceError('此 PDF 沒有可讀文字。請改用有文字層的 PDF 或 TXT。');
    return { name, text: pdf.text, truncated: pdf.total > 20 };
  } catch (error) {
    if (error instanceof PropertySourceError) throw error;
    throw new PropertySourceError('無法讀取 PDF，請確認檔案未加密且可選取文字。');
  } finally {
    await parser.destroy();
  }
}
