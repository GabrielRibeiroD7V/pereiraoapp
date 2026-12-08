export const MAX_SOURCE_BYTES = 10 * 1024 * 1024;
export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
export type ImagePreparationNotice = 'native-format' | 'native-null' | 'native-error';
export function validateImage(file: Blob) {
  const supported = ['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif', 'image/heic-sequence', 'image/heif-sequence'];
  const hasImageExtension = file instanceof File && !file.type && /\.(jpe?g|png|webp|heic|heif)$/i.test(file.name);
  if (!supported.includes(file.type) && !hasImageExtension) throw new Error('Formato não aceito. Escolha uma foto JPEG, PNG, WebP ou HEIC.');
  if (!file.size || file.size > MAX_SOURCE_BYTES) throw new Error('Escolha uma imagem de até 10 MB.');
}
async function boundedImageTask<T>(task: Promise<T>, ms: number, message: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try { return await Promise.race([task, new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error(message)), ms); })]); }
  finally { if (timer !== undefined) clearTimeout(timer); }
}
function loadBrowserImage(file: File) {
  return new Promise<{ source: HTMLImageElement; width: number; height: number; close: () => void }>((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const image = new Image();
    const close = () => URL.revokeObjectURL(url);
    const fail = () => {
      clearTimeout(timer);
      image.onload = null;
      image.onerror = null;
      image.removeAttribute('src');
      close();
      reject(new Error('Não foi possível abrir a foto. Se estiver em HEIC, envie uma cópia em JPEG.'));
    };
    const timer = setTimeout(fail, 8_000);
    image.onerror = fail;
    image.onload = () => {
      clearTimeout(timer);
      resolve({ source: image, width: image.naturalWidth, height: image.naturalHeight, close });
    };
    image.src = url;
  });
}

function decodeHeic(file: File) {
  return new Promise<ImageBitmap>((resolve, reject) => {
    const worker = new Worker(new URL('./heic.worker.ts', import.meta.url), { type: 'module' });
    const timer = setTimeout(() => fail(), 20_000);
    function fail() {
      clearTimeout(timer);
      worker.terminate();
      reject(new Error('Não foi possível converter esta foto HEIC. Envie uma cópia em JPEG.'));
    }
    worker.onerror = fail;
    worker.onmessage = (event: MessageEvent<{ bitmap?: ImageBitmap }>) => {
      const bitmap = event.data.bitmap;
      if (!bitmap) { fail(); return; }
      clearTimeout(timer);
      worker.terminate();
      resolve(bitmap);
    };
    try { worker.postMessage(file); }
    catch { fail(); }
  });
}

async function decodeImage(file: File) {
  if (typeof createImageBitmap === 'function') {
    let expired = false;
    try {
      const image = await boundedImageTask(createImageBitmap(file, { imageOrientation: 'from-image' }).then(value => {
        if (expired) value.close();
        return value;
      }), 8_000, 'Tempo limite ao abrir a foto.');
      return { source: image, width: image.width, height: image.height, close: () => image.close() };
    } catch {
      expired = true;
    }
  }
  try {
    return await loadBrowserImage(file);
  } catch (error) {
    if (!/^image\/hei[cf]/i.test(file.type) && !/\.hei[cf]$/i.test(file.name)) throw error;
    const image = await decodeHeic(file);
    return { source: image, width: image.width, height: image.height, close: () => image.close() };
  }
}

export async function optimizeImage(file: File, onFallback?: (reason: ImagePreparationNotice) => void, options?: { maxSide?: number; targetBytes?: number }): Promise<Blob> {
  validateImage(file);
  const image = await decodeImage(file);
  try {
    if (!image.width || !image.height || image.width * image.height > 64_000_000) throw new Error('Esta imagem tem resolução muito alta. Escolha uma versão menor.');
    const ratio = Math.min(1, (options?.maxSide ?? 1600) / Math.max(image.width, image.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(image.width * ratio)); canvas.height = Math.max(1, Math.round(image.height * ratio));
    try {
      const context = canvas.getContext('2d');
      if (!context) throw new Error('Canvas unavailable');
      context.drawImage(image.source, 0, 0, canvas.width, canvas.height);
    } catch { throw new Error('Seu navegador não conseguiu desenhar esta foto. Nenhuma foto foi alterada; escolha outra imagem.'); }
    const blob = await encodeCanvasWebp(canvas, onFallback);
    if (!options?.targetBytes || blob.size <= options.targetBytes) return blob;
    const reduced = await encodeCanvasWebp(canvas, onFallback, .72);
    return reduced.size < blob.size ? reduced : blob;
  } finally { image.close(); }
}

export async function encodeCanvasWebp(canvas: HTMLCanvasElement, onFallback?: (reason: ImagePreparationNotice) => void, quality = .85): Promise<Blob> {
    let blob: Blob | null = null, reason: ImagePreparationNotice | undefined;
    try {
      blob = await new Promise<Blob | null>((resolve, reject) => {
        const timer = window.setTimeout(() => reject(new Error('Canvas timeout')), 10_000);
        try { canvas.toBlob(value => { window.clearTimeout(timer); resolve(value); }, 'image/webp', quality); }
        catch (error) { window.clearTimeout(timer); reject(error); }
      });
      if (!blob || !blob.size) reason = 'native-null';
      else if (blob.type !== 'image/webp') reason = 'native-format';
    } catch { reason = 'native-error'; }
    if (reason) {
      onFallback?.(reason);
      try {
        const pixels = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height);
        blob = await boundedImageTask(
          import('./webpFallback').then(({ encodeWebpFallback }) => encodeWebpFallback(pixels, quality * 100)),
          20_000,
          'Tempo limite ao converter a foto.',
        );
      } catch { throw new Error('A conversão compatível desta foto não pôde ser concluída. Nenhuma foto foi alterada. Confira a conexão e escolha outra foto JPEG, PNG ou WebP.'); }
    }
    if (!blob || blob.type !== 'image/webp' || !blob.size) throw new Error('A conversão não gerou uma foto WebP válida. Escolha outra imagem.');
    if (blob.size > MAX_UPLOAD_BYTES) throw new Error('A foto preparada ultrapassou o limite de 5 MB. Escolha uma imagem com menos detalhes ou resolução menor.');
    return blob;
}
