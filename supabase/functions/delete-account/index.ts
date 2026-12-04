import { createClient } from 'npm:@supabase/supabase-js@2.119.2';

const headers = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Cache-Control': 'no-store',
};

function reply(status: number, code?: string) {
  return Response.json(code ? { code } : { deleted: true }, { status, headers });
}

Deno.serve(async request => {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers });
  if (request.method !== 'POST') return reply(405, 'METHOD_NOT_ALLOWED');

  const authorization = request.headers.get('authorization');
  if (!authorization?.startsWith('Bearer ')) return reply(401, 'INVALID_CREDENTIALS');
  const url = Deno.env.get('SUPABASE_URL');
  const anon = Deno.env.get('SUPABASE_ANON_KEY');
  const service = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !anon || !service) return reply(503, 'UNAVAILABLE');

  try {
    const body: unknown = await request.json();
    if (!body || typeof body !== 'object' || !('password' in body)
      || typeof body.password !== 'string' || !body.password || body.password.length > 4096) {
      return reply(400, 'PASSWORD_REQUIRED');
    }

    const authOptions = { auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false } };
    const verifier = createClient(url, anon, authOptions);
    const { data: identity, error: identityError } = await verifier.auth.getUser(authorization.slice(7));
    if (identityError || !identity.user?.email) return reply(401, 'INVALID_CREDENTIALS');

    const { data: reauthenticated, error: passwordError } = await verifier.auth.signInWithPassword({
      email: identity.user.email,
      password: body.password,
    });
    if (passwordError || reauthenticated.user?.id !== identity.user.id) return reply(401, 'INVALID_CREDENTIALS');

    const admin = createClient(url, service, authOptions);
    const { error } = await admin.auth.admin.deleteUser(identity.user.id, true);
    if (error) {
      await verifier.auth.signOut({ scope: 'local' });
      return reply(503, 'DELETION_FAILED');
    }
    return reply(200);
  } catch {
    return reply(503, 'DELETION_FAILED');
  }
});
