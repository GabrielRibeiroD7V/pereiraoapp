export type MediaDetails = { width: number; height: number } | { duration: number };

export function validateChatMedia(bytes: Uint8Array, mime: string): MediaDetails | null {
  if (bytes.byteLength < 30 || bytes.byteLength > 5242880) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const tag = (offset: number) => String.fromCharCode(...bytes.subarray(offset, offset + 4));
  if (mime === 'image/webp') {
    if (tag(0) !== 'RIFF' || tag(8) !== 'WEBP' || view.getUint32(4, true) + 8 !== bytes.length) return null;
    let width = 0, height = 0, imageChunks = 0, extendedWidth = 0, extendedHeight = 0;
    for (let offset = 12; offset + 8 <= bytes.length;) {
      const length = view.getUint32(offset + 4, true), data = offset + 8;
      const next = data + length + length % 2;
      if (next > bytes.length) return null;
      switch (tag(offset)) {
        case 'VP8X':
          if (offset !== 12 || length !== 10 || (view.getUint8(data) & ~48) !== 0) return null;
          extendedWidth = 1 + view.getUint16(data + 4, true) + view.getUint8(data + 6) * 65536;
          extendedHeight = 1 + view.getUint16(data + 7, true) + view.getUint8(data + 9) * 65536;
          if (Math.max(extendedWidth, extendedHeight) > 1600) return null;
          break;
        case 'ICCP':
          if (!extendedWidth || length < 128 || length > 65536 || tag(data + 36) !== 'acsp') return null;
          break;
        case 'ALPH':
          break;
        case 'VP8 ':
          if (length < 10 || bytes[data + 3] !== 157 || bytes[data + 4] !== 1 || bytes[data + 5] !== 42) return null;
          width = view.getUint16(data + 6, true) & 16383;
          height = view.getUint16(data + 8, true) & 16383;
          imageChunks++;
          break;
        case 'VP8L':
          if (length < 5 || bytes[data] !== 47) return null;
          width = (view.getUint16(data + 1, true) & 16383) + 1;
          height = ((view.getUint32(data + 1, true) >>> 14) & 16383) + 1;
          imageChunks++;
          break;
        default:
          return null;
      }
      if (next === bytes.length && imageChunks === 1 && width && height && Math.max(width, height) <= 1600
        && (!extendedWidth || (extendedWidth === width && extendedHeight === height))) return { width, height };
      offset = next;
    }
    return null;
  }
  if (mime === 'audio/wav') {
    if (bytes.length <= 44 || tag(0) !== 'RIFF' || tag(8) !== 'WAVE' || tag(12) !== 'fmt ' || tag(36) !== 'data'
      || view.getUint32(4, true) !== bytes.length - 8 || view.getUint32(16, true) !== 16
      || view.getUint16(20, true) !== 1 || view.getUint16(22, true) !== 1
      || view.getUint32(24, true) !== 8000 || view.getUint32(28, true) !== 16000
      || view.getUint16(32, true) !== 2 || view.getUint16(34, true) !== 16
      || view.getUint32(40, true) !== bytes.length - 44 || bytes.length % 2) return null;
    const duration = (bytes.length - 44) / 16000;
    return duration <= 300 ? { duration } : null;
  }
  if (mime !== 'audio/mp4' || tag(4) !== 'ftyp') return null;
  let seconds = 0, audio = 0, video = 0, mediaBytes = 0, aac = 0;
  let trackId = 0, timeScale = 0;
  const defaults = new Map<number, number>();
  const fragments: [number, number][] = [];
  function scan(start: number, end: number, depth: number): boolean {
    for (let offset = start; offset < end;) {
      if (offset + 8 > end) return false;
      const size = view.getUint32(offset), type = tag(offset + 4), data = offset + 8;
      const next = offset + size;
      if (size < 8 || next > end) return false;
      if (depth === 0 && type === 'mdat') mediaBytes += size - 8;
      if (depth === 0 && type === 'moof') fragments.push([data, next]);
      if (['moov','trak','mdia','minf','stbl','mvex'].includes(type)) {
        if (depth >= 6 || !scan(data, next, depth + 1)) return false;
      }
      if (type === 'tkhd' || type === 'mdhd') {
        if (next - data < 4 || view.getUint8(data) > 1) return false;
        const field = data + (view.getUint8(data) === 1 ? 20 : 12);
        if (field + 4 > next) return false;
        if (type === 'tkhd') trackId = view.getUint32(field);
        else timeScale = view.getUint32(field);
      }
      if (type === 'trex' && next - data >= 24) defaults.set(view.getUint32(data + 4), view.getUint32(data + 12));
      if (type === 'mvhd' && next - data >= 20) {
        const version = bytes[data];
        if (version === 1 && next - data >= 32) seconds = Number(view.getBigUint64(data + 24)) / view.getUint32(data + 20);
        if (version === 0) seconds = view.getUint32(data + 16) / view.getUint32(data + 12);
      }
      if (type === 'hdlr' && next - data >= 12) {
        if (tag(data + 8) === 'soun') audio++;
        if (tag(data + 8) === 'vide') video++;
      }
      if (type === 'stsd' && next - data >= 16 && view.getUint32(data + 4) === 1 && tag(data + 12) === 'mp4a') aac++;
      offset = next;
    }
    return true;
  }
  if (!scan(0, bytes.length, 0) || audio !== 1 || aac !== 1 || video || !mediaBytes) return null;
  if (fragments.length) {
    if (!trackId || !timeScale) return null;
    const fragmentSeconds = fragmentedDuration(view, tag, fragments, trackId, timeScale, defaults.get(trackId) ?? 0);
    if (!fragmentSeconds) return null;
    seconds = Math.max(seconds, fragmentSeconds);
  }
  return seconds > 0 && seconds <= 300 ? { duration: seconds } : null;
}

// MediaRecorder can leave mvhd.duration at zero and put timing in tfhd/trun.
function fragmentedDuration(view: DataView, tag: (offset: number) => string, fragments: [number, number][],
  trackId: number, scale: number, defaultDuration: number) {
  function boxes(start: number, end: number, visit: (type: string, body: number, until: number) => boolean) {
    for (let offset = start; offset < end;) {
      if (offset + 8 > end) return false;
      const size = view.getUint32(offset), next = offset + size;
      if (size < 8 || next > end || !visit(tag(offset + 4), offset + 8, next)) return false;
      offset = next;
    }
    return true;
  }
  let samples = 0, duration = 0, timelineEnd = 0;
  for (const [start, end] of fragments) {
    if (!boxes(start, end, (type, body, limit) => {
      if (type !== 'traf') return true;
      let sampleDuration = defaultDuration, header = false, base = 0, elapsed = 0;
      const valid = boxes(body, limit, (kind, data, next) => {
        if (kind === 'tfhd') {
          if (header || data + 8 > next || view.getUint32(data + 4) !== trackId) return false;
          header = true;
          const flags = view.getUint32(data) & 0xffffff;
          const field = data + 8 + (flags & 1 ? 8 : 0) + (flags & 2 ? 4 : 0);
          if (flags & 8) {
            if (field + 4 > next) return false;
            sampleDuration = view.getUint32(field);
          }
        }
        if (kind === 'tfdt') {
          if (data + 8 > next) return false;
          const version = view.getUint8(data);
          if (version > 1 || (version === 1 && data + 12 > next)) return false;
          base = version === 1 ? Number(view.getBigUint64(data + 4)) : view.getUint32(data + 4);
        }
        if (kind === 'trun') {
          if (!header || data + 8 > next) return false;
          const flags = view.getUint32(data) & 0xffffff, count = view.getUint32(data + 4);
          const offset = data + 8 + (flags & 1 ? 4 : 0) + (flags & 4 ? 4 : 0);
          const stride = [0x100, 0x200, 0x400, 0x800].filter(flag => flags & flag).length * 4;
          samples += count;
          if (samples > 100000 || offset + stride * count > next) return false;
          if (flags & 0x100) {
            for (let i = 0; i < count; i++) elapsed += view.getUint32(offset + i * stride);
          } else {
            if (!sampleDuration) return false;
            elapsed += count * sampleDuration;
          }
        }
        return true;
      });
      duration += elapsed;
      timelineEnd = Math.max(timelineEnd, base + elapsed);
      return valid && header && elapsed > 0;
    })) return 0;
  }
  return Math.max(duration, timelineEnd) / scale;
}
