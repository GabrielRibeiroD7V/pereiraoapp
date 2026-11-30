import {build} from 'vite';
import react from '@vitejs/plugin-react';
import {resolve} from 'node:path';
if(process.env.VERCEL_ENV==='preview')await build({configFile:false,root:resolve('scripts/fixtures/crm'),base:'/qa/minha-gestao/',publicDir:false,plugins:[react()],define:{'import.meta.env.VITE_SUPABASE_URL':'""','import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY':'""'},build:{outDir:resolve('dist/qa/minha-gestao'),emptyOutDir:true}});
