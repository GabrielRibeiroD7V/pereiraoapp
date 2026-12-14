import {testFinanceConcurrency} from './test-finance-concurrency.mjs';
import {testAgendaConcurrency} from './test-agenda-concurrency.mjs';
import {testCrmConcurrency} from './test-crm-concurrency.mjs';
import {testFreeContainment} from './test-free-containment.mjs';
import { testSpecialtyConcurrency } from './test-specialty-concurrency.mjs';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, mkdirSync, rmSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

// Não aceita URL de conexão: só inicia e testa um cluster temporário sem TCP.
const bin = process.env.PG_BIN ?? '';
const executable = (name) => bin ? join(bin, name) : name;
const root = mkdtempSync(join(tmpdir(), 'pereirao-sql-'));
const socket = join(root, 'socket');
mkdirSync(socket);
let started = false;
function run(command, args, quiet = false) {
  const result = spawnSync(command, args, { encoding: 'utf8' });
  if (result.error || result.status !== 0) {
    throw new Error(`${command} falhou: ${result.error?.message ?? ''}\n${result.stdout ?? ''}\n${result.stderr ?? ''}`);
  }
  if (!quiet && result.stdout?.trim()) process.stdout.write(result.stdout);
  if (!quiet && result.stderr) process.stdout.write(result.stderr);
}
try {
  run(executable('initdb'), ['-D', join(root, 'data'), '-A', 'trust', '-U', 'postgres', '--no-locale', '-E', 'UTF8'], true);
  run(executable('pg_ctl'), ['-D', join(root, 'data'), '-l', join(root, 'postgres.log'), '-o', `-k ${socket} -h '' -p 54329`, '-w', 'start'], true);
  started = true;
  const args = ['-X', '-qAt', '-h', socket, '-p', '54329', '-U', 'postgres', '-d', 'postgres', '-v', 'ON_ERROR_STOP=1'];
  run(executable('psql'), [...args, '-f', resolve('supabase/tests/bootstrap.sql')], true);
  for (const file of readdirSync('supabase/migrations').filter((file) => file.endsWith('.sql')).sort()) {
    if (file.endsWith('_chat_attachments.sql') || file.endsWith('_chat_contact_avatars.sql')) continue;
    if (file.endsWith('_professional_public_location.sql') || file.endsWith('_localidades_oeste_parana.sql')) continue;
    if (file.endsWith('_pools_category.sql') || file.endsWith('_publish_work_services.sql') || file.endsWith('_publish_portfolio_to_feed.sql') || file.endsWith('_show_portfolio_in_recent_feed.sql')) continue;
    if (file.endsWith('_self_service_account_deletion.sql') || file.endsWith('_border_service_cities.sql') || file.endsWith('_automotive_bodywork_category.sql')) continue;
    if (file.endsWith('_mini_crm_phase1.sql') || file.endsWith('_mini_crm_agenda.sql') || file.endsWith('_mini_crm_finance.sql')) continue;
    if (file.endsWith('_message_push_session_isolation.sql') || file.endsWith('_crm_operational_reads.sql')) continue;
    if (file.endsWith('_deduplicate_search_service_cards.sql')) continue;
    if (file.endsWith('_discovery_search_region.sql')) continue; // Depende de busca unificada e do catálogo regional.
    if (file.endsWith('_direct_publication_and_chat_profiles.sql') || file.endsWith('_optional_business_description.sql')) continue;
    if (file.endsWith('_message_push_confirmation.sql')) continue; // Depende da infraestrutura de notificações.
    if (file.endsWith('_business_working_hours.sql')) continue; // Depende dos helpers de publicação aberta, aplicados abaixo.
    if(file.endsWith('_business_team_location.sql'))continue;
    if(file.endsWith('_admin_oneoff_payment_tests.sql')||file.endsWith('_admin_oneoff_rejected_checkout_recovery.sql')||file.endsWith('_admin_oneoff_payer_rejection_recovery.sql'))continue;
    if(file.endsWith('_marketplace_sixteen_categories.sql') || file.endsWith('_expand_local_service_categories.sql') || file.endsWith('_search_prefix_and_new_categories.sql') || file.endsWith('_beach_tennis_category.sql'))continue; // Depende de offers_unified_search, aplicada abaixo.
    if (file.endsWith('_admin_monetization_policy.sql')) continue;
    if (file.endsWith('_sandbox_monthly_1990.sql')) continue;
    if (file.endsWith('_offers_unified_search.sql') || file.endsWith('_realtime_messaging_and_notifications.sql')) continue;
    if (file.endsWith('_owner_publication.sql') || file.endsWith('_personal_posts.sql') || file.endsWith('_account_conversations.sql')) continue;
    if (file === '20261124163000_initial_free_phase.sql') continue; // Testa atualização após a arquitetura anterior, abaixo.
    const storageGuard = file === '20261123000107_fix_profile_storage_guard.sql';
    if(storageGuard)run(executable('psql'), [...args, '-v', 'guard_fixed=false', '-f', resolve('supabase/tests/profile_storage_phase.sql')]);
    const specialties = file === '20261121193603_business_specialties.sql';
    if (specialties) run(executable('psql'), [...args, '-f', resolve('supabase/tests/specialties_migration_before.sql')], true);
    run(executable('psql'), [...args, '-f', resolve('supabase/migrations', file)], true);
    if (specialties) run(executable('psql'), [...args, '-f', resolve('supabase/tests/specialties_migration_after.sql')]);
    if(storageGuard)run(executable('psql'), [...args, '-v', 'guard_fixed=true', '-f', resolve('supabase/tests/profile_storage_phase.sql')]);
  }
  run(executable('psql'), [...args, '-f', resolve('supabase/tests/rls.sql')]);
  run(executable('psql'), [...args, '-f', resolve('supabase/tests/storage.sql')]);
  run(executable('psql'), [...args, '-f', resolve('supabase/tests/marketplace.sql')]);
  run(executable('psql'), [...args, '-f', resolve('supabase/tests/work_posts.sql')]);
  run(executable('psql'), [...args, '-f', resolve('supabase/tests/admin.sql')]);
  run(executable('psql'), [...args, '-f', resolve('supabase/tests/subscriptions.sql')]);
  run(executable('psql'), [...args, '-f', resolve('supabase/tests/billing_exemption.sql')]);
  run(executable('psql'), [...args, '-f', resolve('supabase/tests/internal_messages.sql')]);
  run(executable('psql'), [...args, '-f', resolve('supabase/tests/sandbox_billing.sql')]);
  run(executable('psql'), [...args, '-f', resolve('supabase/tests/admin_bootstrap.sql')]);
  run(executable('psql'), [...args, '-f', resolve('supabase/tests/regional_cities.sql')]);
  run(executable('psql'), [...args, '-f', resolve('supabase/tests/business_specialties.sql')]);
  run(executable('psql'), [...args, '-f', resolve('supabase/tests/profile_images.sql')]);
  run(executable('psql'), [...args, '-f', resolve('supabase/tests/business_presentation.sql')]);
  run(executable('psql'), [...args, '-f', resolve('supabase/tests/admin_review_catalog.sql')]);
  run(executable('psql'), [...args, '-f', resolve('supabase/tests/business_profession_linkedin.sql')]);
  run(executable('psql'), [...args, '-f', resolve('supabase/tests/post_direct_photos.sql')]);
  await testSpecialtyConcurrency(executable('psql'), args);
  run(executable('psql'), [...args, '-f', resolve('supabase/migrations/20261124163000_initial_free_phase.sql')], true);
  run(executable('psql'), [...args, '-f', resolve('supabase/tests/initial_free_phase.sql')]);
  run(executable('psql'), [...args, '-f', resolve('supabase/tests/production_billing.sql')]);
  testFreeContainment(executable,args);
  for (const file of readdirSync('supabase/migrations').filter(f=>f.endsWith('_owner_publication.sql')||f.endsWith('_personal_posts.sql')||f.endsWith('_account_conversations.sql')).sort()){
    run(executable('psql'), [...args,'-f',resolve('supabase/migrations',file)],true);
    if (file.endsWith('_owner_publication.sql')) {
      const migration = readdirSync('supabase/migrations').find(name => name.endsWith('_optional_business_description.sql'));
      run(executable('psql'), [...args,'-f',resolve('supabase/migrations',migration)],true);
    }
    run(executable('psql'), [...args,'-f',resolve('supabase/tests',file.endsWith('_owner_publication.sql')?'owner_publication.sql':file.endsWith('_personal_posts.sql')?'personal_posts.sql':'account_conversations.sql')]);
  }
  run(executable('psql'), [...args,'-f',resolve('supabase/migrations/20261125181733_business_working_hours.sql')],true);
  run(executable('psql'), [...args,'-f',resolve('supabase/tests/business_working_hours.sql')]);
  run(executable('psql'), [...args,'-f',resolve('supabase/migrations/20261125183249_offers_unified_search.sql')],true);
  run(executable('psql'), [...args,'-f',resolve('supabase/tests/offers_unified_search.sql')]);
  // A migração depende de account_conversations. Antes ela era pulada e nunca aplicada.
  // Infraestrutura de transporte é simulada explicitamente, sem rede ou segredos reais.
  run(executable('psql'), [...args,'-f',resolve('supabase/tests/notifications_bootstrap.sql')],true);
  const notificationSql=readFileSync('supabase/migrations/20261125131147_realtime_messaging_and_notifications.sql','utf8');
  const extensionLine='create extension if not exists pg_net with schema extensions;';
  if(notificationSql.split(extensionLine).length!==2)throw new Error('Revisar preparação local da extensão pg_net.');
  const localNotificationSql=join(root,'notifications.sql');
  writeFileSync(localNotificationSql,notificationSql.replace(extensionLine,'-- pg_net simulado no bootstrap local, sem HTTP.'));
  run(executable('psql'), [...args,'-f',localNotificationSql],true);
  run(executable('psql'), [...args,'-f',resolve('supabase/migrations/20261202184554_direct_publication_and_chat_profiles.sql')],true);
  run(executable('psql'), [...args,'-f',resolve('supabase/tests/direct_publication.sql')]);
  // Revalidar os dois canais porque a migração substitui funções de ambos.
  run(executable('psql'), [...args,'-f',resolve('supabase/tests/internal_messages.sql')]);
  run(executable('psql'), [...args,'-f',resolve('supabase/tests/account_conversations.sql')]);
  run(executable('psql'), [...args,'-f',resolve('supabase/tests/notifications.sql')]);
  run(executable('psql'), [...args,'-f',resolve('supabase/tests/categories_before.sql')],true);
  run(executable('psql'), [...args,'-f',resolve('supabase/migrations/20261127192706_marketplace_sixteen_categories.sql')],true);
  run(executable('psql'), [...args,'-f',resolve('supabase/migrations/20261127192706_marketplace_sixteen_categories.sql')],true);
  run(executable('psql'), [...args,'-f',resolve('supabase/tests/categories_sixteen.sql')]);
  run(executable('psql'), [...args,'-f',resolve('supabase/tests/registration_matrix.sql')]);
  run(executable('psql'), [...args, '-f', resolve('supabase/tests/professional_registration_backups.sql')]);
  run(executable('psql'), [...args,'-f',resolve('supabase/migrations/20261127200456_admin_monetization_policy.sql')],true);
  run(executable('psql'), [...args,'-f',resolve('supabase/tests/admin_monetization.sql')]);
  run(executable('psql'), [...args,'-f',resolve('supabase/tests/sandbox_monthly_before.sql')],true);
  run(executable('psql'), [...args,'-f',resolve('supabase/migrations/20261127200512_sandbox_monthly_1990.sql')],true);
  run(executable('psql'), [...args,'-f',resolve('supabase/tests/sandbox_monthly_1990.sql')]);
  run(executable('psql'), [...args,'-f',resolve('supabase/migrations/20261127223630_business_team_location.sql')],true);
  run(executable('psql'), [...args,'-f',resolve('supabase/tests/business_team_location.sql')]);
  run(executable('psql'), [...args,'-f',resolve('supabase/migrations/20261127230000_admin_oneoff_payment_tests.sql')],true);
  run(executable('psql'), [...args,'-f',resolve('supabase/tests/admin_oneoff.sql')]);
  run(executable('psql'), [...args,'-f',resolve('supabase/migrations/20261128052010_admin_oneoff_rejected_checkout_recovery.sql')],true);
  run(executable('psql'), [...args,'-f',resolve('supabase/tests/admin_oneoff_recovery.sql')]);
  run(executable('psql'), [...args,'-f',resolve('supabase/migrations/20261128054927_admin_oneoff_payer_rejection_recovery.sql')],true);
  run(executable('psql'), [...args,'-f',resolve('supabase/tests/admin_oneoff_payer_recovery.sql')]);
  run(executable('psql'), [...args,'-f',resolve('supabase/migrations/20261130031355_message_push_confirmation.sql')],true);
  run(executable('psql'), [...args,'-f',resolve('supabase/tests/message_push_confirmation.sql')]);
  run(executable('psql'), [...args,'-v','before=true','-f',resolve('supabase/tests/message_push_legacy.sql')]);
  run(executable('psql'), [...args,'-f',resolve('supabase/migrations/20261130034713_message_push_session_isolation.sql')],true);
  run(executable('psql'), [...args,'-v','before=false','-f',resolve('supabase/tests/message_push_legacy.sql')]);
  run(executable('psql'), [...args,'-f',resolve('supabase/tests/message_push_session_isolation.sql')]);
  run(executable('psql'), [...args,'-f',resolve('supabase/migrations/20261130161722_mini_crm_phase1.sql')],true);
  run(executable('psql'), [...args,'-f',resolve('supabase/tests/mini_crm_phase1.sql')]);
  await testCrmConcurrency(executable('psql'),args);
  run(executable('psql'), [...args,'-f',resolve('supabase/migrations/20261130200157_mini_crm_agenda.sql')],true);
  run(executable('psql'), [...args,'-f',resolve('supabase/tests/mini_crm_agenda.sql')]);
  await testAgendaConcurrency(executable('psql'),args);
  run(executable('psql'), [...args,'-f',resolve('supabase/migrations/20261201015853_mini_crm_finance.sql')],true);
  run(executable('psql'), [...args,'-f',resolve('supabase/tests/mini_crm_finance.sql')]);
  await testFinanceConcurrency(executable('psql'),args);
  run(executable('psql'), [...args,'-f',resolve('supabase/tests/mini_crm_phase1.sql')]);
  run(executable('psql'), [...args,'-f',resolve('supabase/tests/mini_crm_agenda.sql')]);
  const expandedCategories = readdirSync('supabase/migrations').find(file => file.endsWith('_expand_local_service_categories.sql'));
  run(executable('psql'), [...args,'-f',resolve('supabase/migrations',expandedCategories)],true);
  run(executable('psql'), [...args,'-f',resolve('supabase/tests/expanded_service_categories.sql')]);
  const searchPrefix = readdirSync('supabase/migrations').find(file => file.endsWith('_search_prefix_and_new_categories.sql'));
  run(executable('psql'), [...args,'-f',resolve('supabase/migrations',searchPrefix)],true);
  run(executable('psql'), [...args,'-f',resolve('supabase/tests/search_prefix_and_new_categories.sql')]);
  const beachTennis = readdirSync('supabase/migrations').find(file => file.endsWith('_beach_tennis_category.sql'));
  run(executable('psql'), [...args,'-f',resolve('supabase/migrations',beachTennis)],true);
  run(executable('psql'), [...args,'-f',resolve('supabase/tests/beach_tennis_category.sql')]);
  run(executable('psql'), [...args,'-f',resolve('supabase/migrations/20261204213000_self_service_account_deletion.sql')],true);
  run(executable('psql'), [...args,'-f',resolve('supabase/tests/account_deletion.sql')]);
  run(executable('psql'), [...args,'-f',resolve('supabase/migrations/20261204220000_border_service_cities.sql')],true);
  run(executable('psql'), [...args,'-f',resolve('supabase/tests/border_cities.sql')]);
  run(executable('psql'), [...args,'-f',resolve('supabase/migrations/20261204221000_automotive_bodywork_category.sql')],true);
  run(executable('psql'), [...args,'-f',resolve('supabase/tests/automotive_bodywork_category.sql')]);
  run(executable('psql'), [...args,'-f',resolve('supabase/migrations/20261205015146_discovery_search_region.sql')],true);
  run(executable('psql'), [...args,'-f',resolve('supabase/tests/discovery_search_region.sql')]);
  run(executable('psql'), [...args,'-f',resolve('supabase/migrations/20261205031827_crm_operational_reads.sql')],true);
  run(executable('psql'), [...args,'-f',resolve('supabase/tests/crm_operational_reads.sql')]);
  run(executable('psql'), [...args,'-f',resolve('supabase/migrations/20261205192000_pools_category.sql')],true);
  run(executable('psql'), [...args,'-f',resolve('supabase/tests/pools_category.sql')]);
  run(executable('psql'), [...args,'-f',resolve('supabase/migrations/20261206130000_publish_work_services.sql')],true);
  run(executable('psql'), [...args,'-f',resolve('supabase/tests/publish_work_services.sql')]);
  const deduplicatedSearch = readdirSync('supabase/migrations').find(file => file.endsWith('_deduplicate_search_service_cards.sql'));
  run(executable('psql'), [...args,'-f',resolve('supabase/migrations',deduplicatedSearch)],true);
  run(executable('psql'), [...args,'-f',resolve('supabase/tests/deduplicate_search_service_cards.sql')]);
  run(executable('psql'), [...args,'-f',resolve('supabase/migrations/20261206142100_publish_portfolio_to_feed.sql')],true);
  run(executable('psql'), [...args,'-f',resolve('supabase/migrations/20261206162602_show_portfolio_in_recent_feed.sql')],true);
  run(executable('psql'), [...args,'-f',resolve('supabase/tests/publish_portfolio_to_feed.sql')]);
  const publicLocation = readdirSync('supabase/migrations').find(file => file.endsWith('_professional_public_location.sql'));
  run(executable('psql'), [...args,'-f',resolve('supabase/tests/professional_public_location_before.sql')],true);
  run(executable('psql'), [...args,'-f',resolve('supabase/migrations',publicLocation)],true);
  run(executable('psql'), [...args,'-f',resolve('supabase/tests/professional_public_location.sql')]);
  const chatAttachments = readdirSync('supabase/migrations').find(file => file.endsWith('_chat_attachments.sql'));
  run(executable('psql'), [...args,'-f',resolve('supabase/migrations',chatAttachments)],true);
  run(executable('psql'), [...args,'-f',resolve('supabase/tests/chat_attachments.sql')]);
  const chatContactAvatars = readdirSync('supabase/migrations').find(file => file.endsWith('_chat_contact_avatars.sql'));
  run(executable('psql'), [...args,'-f',resolve('supabase/migrations',chatContactAvatars)],true);
  run(executable('psql'), [...args,'-f',resolve('supabase/tests/chat_contact_avatars.sql')]);
  const oesteParana = readdirSync('supabase/migrations').find(file => file.endsWith('_localidades_oeste_parana.sql'));
  run(executable('psql'), [...args, '-f', resolve('supabase/migrations', oesteParana)], true);
  run(executable('psql'), [...args, '-f', resolve('supabase/migrations', oesteParana)], true);
  run(executable('psql'), [...args, '-f', resolve('supabase/tests/localidades_oeste_parana.sql')]);
  console.log('SQL e RLS: testes concluídos em PostgreSQL isolado; nenhum projeto remoto foi acessado.');
} finally {
  if (started) run(executable('pg_ctl'), ['-D', join(root, 'data'), '-m', 'immediate', '-w', 'stop'], true);
  // Diretório criado exclusivamente por este processo, nunca contém dados do usuário.
  rmSync(root, { recursive: true, force: true });
}
