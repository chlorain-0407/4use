import { useState } from 'react';
import { propertyImportLabels, type PropertyImportField, type PropertyImportKey } from '../types/propertyImport';
import { apiFetch } from '../utils/apiFetch';

interface Props<T> {
  state: T;
  mapping: Partial<Record<PropertyImportKey, keyof T>>;
  onApply: (values: Partial<T>) => void;
}

interface ImportResult {
  name: string;
  fields: PropertyImportField[];
  truncated?: boolean;
}

function fileData(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('無法讀取檔案。'));
    reader.onload = () => resolve(String(reader.result).split(',')[1] ?? '');
    reader.readAsDataURL(file);
  });
}

export default function PropertyImportPanel<T>({ state, mapping, onApply }: Props<T>) {
  const [url, setUrl] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [selected, setSelected] = useState<PropertyImportKey[]>([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const fields = result?.fields.filter((field) => Object.hasOwn(mapping, field.key)) ?? [];
  const existing = (key: PropertyImportKey) => String(state[mapping[key]!] ?? '');

  async function importSource(source: 'url' | 'file') {
    if (busy) return;
    setBusy(true);
    setMessage('');
    setResult(null);
    setSelected([]);
    try {
      if (source === 'file' && (!file || file.size > 6 * 1024 * 1024)) throw new Error('請選擇 6 MB 以下的檔案。');
      const body = source === 'url'
        ? { source, url: url.trim() }
        : { source, name: file!.name, data: await fileData(file!) };
      const res = await apiFetch('/api/property-import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || '匯入失敗，請稍後重試。');
      setResult(data);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : '匯入失敗，請稍後重試。');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-5">
      <h2 className="text-base font-bold text-slate-900">匯入物件資料</h2>
      <p className="mt-1 text-xs text-slate-600">支援公開 HTTPS 網頁與 6 MB 以下的 PDF、TXT、CSV、JSON。文字會交由平台 AI 整理，可能使用點數。</p>
      <div className="mt-3 flex flex-wrap items-end gap-2">
        <label className="flex min-w-48 flex-1 flex-col gap-1 text-xs font-medium">
          物件網址
          <input type="url" value={url} onChange={(event) => setUrl(event.target.value)} placeholder="https://…" className="rounded-md border border-slate-300 p-2 text-sm" />
        </label>
        <button type="button" onClick={() => importSource('url')} disabled={busy || !url.trim()} className="rounded-md bg-slate-800 px-3 py-2 text-sm text-white disabled:opacity-50">匯入網址</button>
      </div>
      <div className="mt-3 flex flex-wrap items-end gap-2">
        <label className="flex min-w-48 flex-1 flex-col gap-1 text-xs font-medium">
          物件檔案
          <input type="file" accept=".pdf,.txt,.csv,.json" onChange={(event) => setFile(event.target.files?.[0] ?? null)} className="text-xs" />
        </label>
        <button type="button" onClick={() => importSource('file')} disabled={busy || !file} className="rounded-md bg-slate-800 px-3 py-2 text-sm text-white disabled:opacity-50">匯入檔案</button>
      </div>
      {busy && <p role="status" className="mt-2 text-sm text-slate-600">正在讀取與核對來源…</p>}
      {message && <p role="status" className="mt-2 text-sm text-slate-700">{message}</p>}
      {result && (
        <div className="mt-4 border-t border-slate-200 pt-3">
          <p className="text-xs text-slate-600">來源 {result.name}{result.truncated ? '，僅擷取前段內容' : ''}。確認原文後再勾選套用。已有內容的欄位預設保留。</p>
          <ul className="mt-2 space-y-2">
            {fields.map(({ key, value, evidence }) => (
              <li key={key}>
                <label className="flex items-start gap-2 rounded-lg border border-slate-200 p-2 text-xs">
                  <input type="checkbox" checked={selected.includes(key)} onChange={(event) => setSelected(event.target.checked ? [...selected, key] : selected.filter((item) => item !== key))} className="mt-0.5" />
                  <span className="min-w-0 break-words">
                    <strong>{propertyImportLabels[key]}　{value}</strong>
                    {existing(key) && <span className="block text-slate-600">現有資料　{existing(key)}</span>}
                    <span className="block text-slate-600">原文　{evidence}</span>
                  </span>
                </label>
              </li>
            ))}
          </ul>
          {fields.length ? (
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <button type="button" onClick={() => setSelected(fields.filter(({ key }) => !existing(key).trim()).map(({ key }) => key))} className="rounded-md border border-slate-300 px-3 py-2 text-sm">勾選空白欄位</button>
              <button type="button" disabled={!selected.length} onClick={() => {
                onApply(Object.fromEntries(fields.filter((field) => selected.includes(field.key)).map(({ key, value }) => [mapping[key]!, value])) as Partial<T>);
                setResult(null);
                setMessage('已套用勾選的物件資料。');
              }} className="rounded-md bg-[#007A5E] px-3 py-2 text-sm text-white disabled:opacity-50">套用勾選欄位</button>
            </div>
          ) : <p className="mt-2 text-xs text-slate-600">這個來源沒有適合本模組的欄位。</p>}
        </div>
      )}
    </section>
  );
}
