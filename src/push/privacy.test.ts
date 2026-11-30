import {expect,it} from 'vitest';
import {messagePushPayload} from '../../supabase/functions/message-push/payload';
const input={recipientId:'00000000-0000-4000-8000-000000000001',senderId:'00000000-0000-4000-8000-000000000002',conversationId:'00000000-0000-4000-8000-000000000003',senderName:'Nome privado',body:'Mensagem privada'};
it('sends only generic content and a validated conversation path',()=>{const data=messagePushPayload(input);expect(data?.url).toBe('/mensagens/'+input.conversationId);expect(JSON.stringify(data)).not.toContain(input.senderName);expect(JSON.stringify(data)).not.toContain(input.body);});
it('never sends to the sender or to an invalid conversation target',()=>{expect(messagePushPayload({...input,recipientId:input.senderId})).toBeNull();expect(messagePushPayload({...input,conversationId:'https://evil.invalid'})).toBeNull();});
