import {deviceTransaction} from './device';
import {useEffect,useState} from 'react';
import {Bell,X} from 'lucide-react';
import {Link,useLocation} from 'react-router-dom';
import {usePush} from './PushProvider';
import {usePwa,InstallAppAccess,VersionDiagnostics} from '../pwa/PwaProvider';
import {useInstallOpportunity} from '../pwa/useInstallOpportunity';
import {usePushVisit} from './usePushVisit';
import { DeleteAccountControl } from '../auth/DeleteAccountControl';
import {PageHeader} from '../components/PageHeader';
const settings='/conta/configuracoes/notificacoes';
const login=`/entrar?${new URLSearchParams({next:settings})}`;
export function PushInvitation(){
  const push=usePush(),{state:pwa}=usePwa(),{pathname}=useLocation(),visit=usePushVisit(),opportunity=useInstallOpportunity(pathname,visit);
  const [dismissed,setDismissed]=useState<{userId:string;visit:number}|null>(null);
  const installing=!pwa.installed&&(pwa.canInstall||pwa.ios||pwa.android||pwa.installing||pwa.installError);
  const dismissedThisVisit=dismissed?.userId===push.userId&&dismissed.visit===visit;
  if((push.state==='error'&&!push.failedAction)||!opportunity||!pwa.online||installing||dismissedThisVisit||['enabled','unsupported','install-required','setup-required','loading'].includes(push.state))return null;
  return <section className="pwa-install push-invitation" aria-label="Ativar notificações do PEREIRÃO">
    <button type="button" className="pwa-install-close icon-button" aria-label="Adiar convite de notificações" disabled={push.pending} onClick={()=>setDismissed({userId:push.userId,visit})}><X size={17} aria-hidden="true"/></button>
    <Bell className="push-invitation__icon" size={28} aria-hidden="true"/>
    <div><h2>Não perca nenhuma oportunidade!</h2><p>Ative as notificações para receber novas mensagens e atualizações importantes do Pereirão.</p><PushControl compact/></div>
  </section>;
}
export function PushControl({compact=false}:{compact?:boolean}){
  const push=usePush();
  if(push.state==='loading')return compact?null:<p role="status">Verificando notificações…</p>;
  if(push.state==='setup-required')return compact?null:<><p>A ativação está temporariamente indisponível enquanto a atualização de segurança é concluída.</p><button type="button" className="button button--secondary" onClick={push.refresh}>Verificar disponibilidade</button></>;
  if(push.state==='unsupported')return compact?null:<p>Este navegador não oferece notificações Push. Use um navegador compatível.</p>;
  if(push.state==='install-required')return compact?null:<><p>No iPhone ou iPad, abra o PEREIRÃO pelo ícone adicionado à Tela de Início para ativar as notificações.</p><InstallAppAccess/></>;
  if(!push.userId)return <Link className="button button--secondary" to={login}>Entrar para ativar notificações</Link>;
  if(push.state==='enabled')return <div className="push-controls"><p role="status"><Bell size={17} aria-hidden="true"/> {push.pending?'Desativando notificações…':'Notificações ativadas neste dispositivo.'}</p>{!compact&&<><button type="button" className="button button--secondary" disabled={push.pending} onClick={()=>void push.disable()}>{push.pending?'Desativando…':'Desativar neste dispositivo'}</button><button type="button" className="button button--secondary" disabled={push.pending} onClick={push.refresh}>Verificar novamente</button></>}</div>;
  if(push.state==='error'&&!push.failedAction)return <><p role="alert">Não foi possível confirmar o vínculo com o servidor. Confira a conexão e sua sessão.</p><button type="button" className="button button--secondary" onClick={push.refresh}>Verificar novamente</button></>;
  if(push.state==='error'&&push.failedAction==='disable')return <div className="push-controls"><p role="alert">Não foi possível confirmar a desativação. As notificações podem continuar até concluir.</p><button type="button" className="button button--secondary" disabled={push.pending} onClick={()=>void push.disable()}>Tentar desativar novamente</button></div>;
  return <div className="push-controls">
    {push.state==='denied'?<><p>As notificações estão bloqueadas. Permita o PEREIRÃO nos ajustes de notificações do aparelho ou nas permissões deste site no navegador. Depois volte aqui.</p>{compact?<Link className="button button--secondary" to={settings}>Ver configurações</Link>:<button type="button" className="button button--secondary" onClick={push.refresh}>Verificar permissão novamente</button>}</>:<>
      {push.state==='error'&&<p role="alert">Não foi possível confirmar as notificações. Confira a conexão e tente novamente.</p>}
      <button type="button" className="button button--secondary" disabled={push.pending} onClick={()=>void push.enable()}><Bell size={17} aria-hidden="true"/>{push.pending?'Ativando…':push.state==='error'?'Tentar ativar novamente':'Ativar notificações'}</button>
    </>}
  </div>;
}
export function AccountSettingsPage(){return <><PageHeader title="Configurações"/><Link className="button button--secondary" to={settings}><Bell size={18} aria-hidden="true"/>Notificações</Link><DeleteAccountControl /></>;}
export function NotificationSettingsPage(){return <div className="notification-settings"><Link className="back-link" to="/conta/configuracoes">Voltar às configurações</Link><PageHeader title="Notificações"/><p>Gerencie as mensagens Push deste dispositivo. A permissão do navegador e a inscrição vinculada à sua conta precisam estar confirmadas.</p><PushControl/><p className="field-help">A tela bloqueada mostra um aviso de nova mensagem, sem o nome ou o texto privado. Abra o PEREIRÃO para ler a conversa. Alterar esta preferência não afeta seus outros dispositivos.</p><VersionDiagnostics/></div>;}

export function PushSafetyNotice(){
 const [pending,setPending]=useState(false);
 useEffect(()=>{
  let live=true;
  const refresh=()=>{if(typeof indexedDB!=='undefined')void deviceTransaction().then(state=>{if(live)setPending(state?.status==='blocked'&&!state.serverDetached&&state.reason!=='disabled');}).catch(()=>{});};
  refresh();window.addEventListener('pereirao-push-safety',refresh);
  const channel=typeof BroadcastChannel!=='undefined'?new BroadcastChannel('pereirao-push-safety'):null;if(channel)channel.onmessage=refresh;
  return()=>{live=false;window.removeEventListener('pereirao-push-safety',refresh);channel?.close();};
 },[]);
 return pending?<p role="status" className="page-container">A desvinculação das notificações no servidor ainda não foi confirmada. Revise a permissão de notificações deste site e conecte-se novamente para concluir.</p>:null;
}
