// Local only. No browser automation, credentials, Push permission or remote writes.
import {createServer} from 'vite';
import {resolve} from 'node:path';
const server=await createServer({root:resolve('scripts/fixtures/push'),configFile:resolve('vite.config.ts'),publicDir:resolve('public'),define:{'import.meta.env.VITE_SUPABASE_URL':'""','import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY':'""'},server:{host:'127.0.0.1',port:5208,strictPort:true,fs:{allow:[resolve('.')]}}});
await server.listen();server.printUrls();
