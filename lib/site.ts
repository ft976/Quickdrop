export const SITE_URL = 'https://quickdrop-hazel.vercel.app';
export const SITE_NAME = 'QuickDrop';
export const SITE_TITLE = 'QuickDrop — Temporary Text & File Sharing';
export const SITE_DESCRIPTION =
  'Share text and files up to 10 MB temporarily with a unique 6-digit secret code, pause sessions anytime, and auto-delete on expiry.';

export function getCanonicalBaseUrl(): string {
  const configured = process.env.NEXT_PUBLIC_SITE_URL || SITE_URL;
  return configured.replace(/\/+$/, '');
}

export function buildReceiverShareUrl(
  code: string,
  origin?: string,
): string {
  const base = (origin || SITE_URL).replace(/\/+$/, '');
  return `${base}/receiver?code=${encodeURIComponent(code)}`;
}
