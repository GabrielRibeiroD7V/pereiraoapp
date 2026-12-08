import { createClient } from 'npm:@supabase/supabase-js@2.119.2';
import { validateChatMedia } from './validate.ts';

const headers = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Cache-Control': 'no-store',
};
const respond = (status: number, body: object = {}) => Response.json(body, { status, headers });
const options = { auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false } };
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

async function readExact(request: Request, length: number) {
  if (!request.body || !Number.isInteger(length) || length < 1 || length > 5242880) return null;
  const result = new Uint8Array(length);
  const reader = request.body.getReader();
  let offset = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return offset === length ? result : null;
      if (offset + value.length > length) {
        await reader.cancel();
        return null;
      }
      result.set(value, offset);
      offset += value.length;
    }
  } finally { reader.releaseLock(); }
}

Deno.serve(async request => {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers });
  if (request.method !== 'POST') return respond(405);
  const authorization = request.headers.get('authorization');
  if (!authorization?.startsWith('Bearer ')) return respond(401);
  const params = new URL(request.url).searchParams;
  const id = params.get('id') ?? '', slot = params.get('slot') ?? '', action = params.get('action');
  if (!uuid.test(id) || !/^[0-9]$/.test(slot) || !['read', 'upload'].includes(action ?? '')) return respond(400);
  const url = Deno.env.get('SUPABASE_URL'), anon = Deno.env.get('SUPABASE_ANON_KEY'), service = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !anon || !service) return respond(503);
  const user = createClient(url, anon, { ...options, global: { headers: { Authorization: authorization } } });
  const bucket = createClient(url, service, options).storage.from('chat-attachments');
  const args = { upload_id: id, file_index: Number(slot) };

  try {
    if (action === 'read') {
      const { data: path, error } = await user.rpc('chat_attachment_path', args);
      if (error || !path) return respond(403);
      const signed = await bucket.createSignedUrl(path, 120);
      return signed.error ? respond(404) : respond(200, { url: signed.data.signedUrl });
    }
    const { data: file, error } = await user.rpc('chat_upload_file', args);
    if (error || !file) return respond(403);
    if (request.headers.get('content-type') !== file.mime) return respond(415);
    const bytes = await readExact(request, file.bytes);
    const metadata = bytes && validateChatMedia(bytes, file.mime);
    if (!metadata || (file.thumbnail && (!('width' in metadata) || Math.max(metadata.width, metadata.height) > 320))) return respond(422);
    // Recheck after the potentially slow request body. Objects are never overwritten.
    const permission = await user.rpc('chat_upload_file', args);
    if (permission.error || !permission.data) return respond(403);
    const uploaded = await bucket.upload(file.path, bytes, {
      contentType: file.mime, metadata, cacheControl: '0', upsert: false,
    });
    if (uploaded.error && !['409', 409].includes(uploaded.error.statusCode ?? '')) return respond(503);
    return respond(200);
  } catch {
    return respond(503);
  }
});
