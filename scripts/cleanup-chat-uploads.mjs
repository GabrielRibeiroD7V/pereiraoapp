import { createClient } from "@supabase/supabase-js";

const url = process.env.SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) throw new Error("Configure SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY no ambiente seguro.");
const supabase = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
const { data: batches, error } = await supabase.rpc("expired_chat_uploads");
if (error) throw error;

if (process.argv.includes("--apply")) {
  for (const batch of batches) {
    const { error: storageError } = await supabase.storage.from("chat-attachments").remove(batch.paths.map(file => file.path));
    if (storageError) throw storageError;
    const { error: markError } = await supabase.rpc("mark_chat_upload_cleaned", { upload_id: batch.id });
    if (markError) throw markError;
  }
}
console.log(JSON.stringify({ mode: process.argv.includes("--apply") ? "cleanup" : "preview", batches: batches.length }));
