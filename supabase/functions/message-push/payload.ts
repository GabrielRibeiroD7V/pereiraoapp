/** Apenas o nome de exibição e a rota são enviados ao dispositivo. */
export function messagePushPayload(value: unknown) {
 if(!value||typeof value!=='object')return null;
 const p=value as Record<string,unknown>,uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
 if(!['conversationId','recipientId','senderId'].every(k=>typeof p[k]==='string'&&uuid.test(p[k] as string))||p.recipientId===p.senderId)return null;
 const sender = typeof p.senderName === 'string' ? p.senderName.replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, ' ').trim().slice(0, 80) : '';
 const body = p.mediaKind === 'photo' ? 'Enviou uma foto.' :
   p.mediaKind === 'photos' ? 'Enviou fotos.' :
   p.mediaKind === 'voice' ? 'Enviou uma mensagem de voz.' :
   'Você recebeu uma nova mensagem. Abra o PEREIRÃO para ler.';
 return {title:'PEREIRÃO',sender,body,url:`/mensagens/${p.conversationId}`,tag:`conversation-${p.conversationId}`};
}
