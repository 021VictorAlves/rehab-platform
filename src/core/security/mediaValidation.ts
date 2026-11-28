const ALLOWED_IMAGE_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/svg+xml',
]);

const MAX_DATA_URL_LENGTH = 1_500_000;
const DANGEROUS_SVG_PATTERN = /<script\b|<foreignObject\b|\bon[a-z]+\s*=|javascript\s*:/i;
const CSS_INJECTION_CHARS = /["'()<>;\\\n\r]/;

function decodeSvgBase64(dataUrl: string): string | null {
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx < 0) return null;
  const payload = dataUrl.slice(commaIdx + 1).replace(/\s+/g, '');
  try {
    if (typeof Buffer !== 'undefined') {
      return Buffer.from(payload, 'base64').toString('utf8');
    }
    if (typeof atob === 'function') {
      return decodeURIComponent(escape(atob(payload)));
    }
  } catch {
    return null;
  }
  return null;
}

/**
 * Valida e higieniza URLs de cenários de fundo contra XSS, `javascript:`, `http://` inseguro e CSS injection.
 */
export function sanitizeBackgroundUrl(rawUrl?: string): string | undefined {
  if (!rawUrl || typeof rawUrl !== 'string') return undefined;
  const trimmed = rawUrl.trim();
  if (!trimmed) return undefined;

  if (trimmed.startsWith('/backgrounds/')) {
    if (trimmed.includes('..') || CSS_INJECTION_CHARS.test(trimmed)) {
      return undefined;
    }
    return trimmed;
  }

  if (trimmed.startsWith('data:image/')) {
    if (trimmed.length > MAX_DATA_URL_LENGTH) {
      return undefined;
    }
    const dataImagePattern = /^data:image\/(png|jpeg|jpg|webp|svg\+xml);base64,[A-Za-z0-9+/=\s]+$/i;
    if (!dataImagePattern.test(trimmed)) {
      return undefined;
    }
    if (trimmed.toLowerCase().startsWith('data:image/svg+xml')) {
      const decoded = decodeSvgBase64(trimmed);
      if (decoded !== null && DANGEROUS_SVG_PATTERN.test(decoded)) {
        return undefined;
      }
    }
    return trimmed;
  }

  if (CSS_INJECTION_CHARS.test(trimmed)) {
    return undefined;
  }

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:') {
      return parsed.toString();
    }
  } catch {
    return undefined;
  }

  return undefined;
}

/**
 * Valida tamanho/MIME de upload, bloqueia SVGs com scripts e comprime bitmaps para caber leve no IndexedDB.
 */
export async function validateAndCompressBackgroundFile(
  file: File,
  options?: { maxBytes?: number; maxWidth?: number; maxHeight?: number }
): Promise<string> {
  const maxBytes = options?.maxBytes ?? 5 * 1024 * 1024;
  const maxWidth = options?.maxWidth ?? 1280;
  const maxHeight = options?.maxHeight ?? 720;

  if (!ALLOWED_IMAGE_MIME_TYPES.has(file.type)) {
    throw new Error('Formato não suportado. Use imagens PNG, JPG, WEBP ou SVG seguro.');
  }

  if (file.size > maxBytes) {
    throw new Error(
      `A imagem excede o limite de ${(maxBytes / (1024 * 1024)).toFixed(0)} MB.`
    );
  }

  if (file.type === 'image/svg+xml') {
    const svgText = await file.text();
    if (DANGEROUS_SVG_PATTERN.test(svgText)) {
      throw new Error('Arquivo SVG rejeitado por conter scripts ou atributos ativos.');
    }

    const base64 =
      typeof Buffer !== 'undefined'
        ? Buffer.from(svgText, 'utf8').toString('base64')
        : btoa(unescape(encodeURIComponent(svgText)));
    const dataUrl = `data:image/svg+xml;base64,${base64}`;
    const safe = sanitizeBackgroundUrl(dataUrl);
    if (!safe) {
      throw new Error('Arquivo SVG inválido ou muito grande após codificação.');
    }
    return safe;
  }

  const rawDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Falha ao ler arquivo de imagem.'));
    reader.readAsDataURL(file);
  });

  if (typeof document === 'undefined' || typeof Image === 'undefined') {
    const safe = sanitizeBackgroundUrl(rawDataUrl);
    if (!safe) throw new Error('Imagem inválida ou acima do limite permitido.');
    return safe;
  }

  const compressedUrl = await new Promise<string>((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const iw = img.naturalWidth || maxWidth;
      const ih = img.naturalHeight || maxHeight;
      const ratio = Math.min(1, maxWidth / iw, maxHeight / ih);
      const targetW = Math.max(1, Math.round(iw * ratio));
      const targetH = Math.max(1, Math.round(ih * ratio));

      const canvas = document.createElement('canvas');
      canvas.width = targetW;
      canvas.height = targetH;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(rawDataUrl);
        return;
      }
      ctx.drawImage(img, 0, 0, targetW, targetH);
      resolve(canvas.toDataURL('image/jpeg', 0.82));
    };
    img.onerror = () => reject(new Error('Arquivo de imagem corrompido ou ilegível.'));
    img.src = rawDataUrl;
  });

  const safe = sanitizeBackgroundUrl(compressedUrl);
  if (!safe) {
    throw new Error('Imagem excede o limite de segurança após compressão.');
  }
  return safe;
}

/**
 * Higieniza células CSV contra CSV Formula Injection (=, +, -, @, TAB, CR) e escapa aspas.
 */
export function sanitizeCsvCell(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return '';
  let str = String(value);
  let formulaPrefixed = false;

  if (/^[\s]*[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
    formulaPrefixed = true;
  }

  const needsQuotes =
    formulaPrefixed || str.includes(',') || str.includes('"') || str.includes('\n') || str.includes('\r');

  if (!needsQuotes) {
    return str;
  }

  return `"${str.replace(/"/g, '""')}"`;
}
