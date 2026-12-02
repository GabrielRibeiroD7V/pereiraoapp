import { heicTo } from 'heic-to/next';

self.addEventListener('message', async (event: MessageEvent<File>) => {
  try {
    const bitmap = await heicTo({ blob: event.data, type: 'bitmap' });
    self.postMessage({ bitmap }, { transfer: [bitmap] });
  } catch {
    self.postMessage({ error: true });
  }
}, { once: true });
