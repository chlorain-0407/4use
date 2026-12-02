export const POINTS_REQUIRED_EVENT = 'academy:points-required';

function platformLink(value: unknown): string | null {
  if (typeof value !== 'string' || !value.trim()) return null;
  try {
    const url = new URL(value, window.location.href);
    return url.protocol === 'https:' || (url.protocol === 'http:' && url.origin === window.location.origin)
      ? url.href
      : null;
  } catch {
    return null;
  }
}

export async function apiFetch(input: string, init?: RequestInit): Promise<Response> {
  const response = await fetch(input, init);
  if (![401, 402, 403].includes(response.status)) return response;

  const body = await response.clone().json().catch(() => null);
  if (response.status === 402 && body?.code === 'INSUFFICIENT_POINTS') {
    window.dispatchEvent(new CustomEvent(POINTS_REQUIRED_EVENT, {
      detail: { upgradeUrl: platformLink(body.upgrade_url) },
    }));
    throw new Error('點數不足');
  }

  const redirect =
    response.status === 401 && body?.code === 'LOGIN_REQUIRED' ? body.login_url :
    response.status === 403 && body?.code === 'SUBSCRIPTION_REQUIRED' ? body.subscribe_url :
    null;
  const url = platformLink(redirect);
  if (url) window.location.assign(url);

  return response;
}
