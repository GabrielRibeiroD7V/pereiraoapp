/** No sender name or private message text on a lock screen/push provider. */
export function messagePushPayload(value: unknown) {
 if(!value||typeof value!=='object')return null;
 const p=value as Record<string,unknown>,uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
 if(!['conversationId','recipientId','senderId'].every(k=>typeof p[k]==='string'&&uuid.test(p[k] as string))||p.recipientId===p.senderId)return null;
 return {title:'PEREIRÃO',body:'Você recebeu uma nova mensagem. Abra o PEREIRÃO para ler.',url:`/mensagens/${p.conversationId}`,tag:`conversation-${p.conversationId}`};
}
