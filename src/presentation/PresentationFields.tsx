import { presentationLimits } from './model';
import type { Presentation } from './model';

export function PresentationFields({ input, company, identityAvailable = true, onChange }: {
  input: Presentation;
  company: boolean;
  identityAvailable?: boolean;
  onChange: (key: keyof Presentation, value: string) => void;
}) {
  const labels: Record<keyof Presentation,string> = { profession: company ? 'Atuação declarada da empresa' : 'Profissão declarada', linkedin_url: 'LinkedIn (opcional)', headline: company ? 'Título da empresa' : 'Título profissional', experience: company ? 'Histórico e experiência da empresa' : 'Experiência profissional', education: company ? 'Qualificação da equipe (com atribuição)' : 'Formação', certifications:'Certificações (opcional)', professional_registration:'Registro profissional (opcional)' };
  return <>
        <div className="form-field"><label htmlFor="presentation-profession">{labels.profession}</label><input id="presentation-profession" disabled={!identityAvailable} value={input.profession} maxLength={100} placeholder={company ? 'Ex.: escritório de arquitetura' : 'Ex.: Engenheiro ou Arquiteto'} onChange={event=>onChange('profession',event.target.value)}/><p className="field-help">{company ? 'Descreva a atuação da empresa. Isso não atribui profissão ou registro a uma pessoa da equipe.' : 'Diferente da categoria de serviços. Informação declarada por você, sem verificação automática.'}</p></div>
        <div className="form-field"><label htmlFor="presentation-headline">{labels.headline}</label><input id="presentation-headline" value={input.headline} maxLength={120} onChange={event=>onChange('headline',event.target.value)}/></div>
        <div className="form-field"><label htmlFor="presentation-linkedin_url">LinkedIn (opcional)</label><input id="presentation-linkedin_url" type="url" inputMode="url" disabled={!identityAvailable} value={input.linkedin_url} maxLength={300} placeholder="https://www.linkedin.com/in/seu-perfil" onChange={event=>onChange('linkedin_url',event.target.value)}/><p className="field-help">Link público de perfil ou página da empresa no LinkedIn. Não inclua links de login ou dados privados.</p></div>
        <details className="presentation-editor__details"><summary>Experiência, formação e credenciais (opcional)</summary>
          {(Object.keys(labels) as (keyof Presentation)[]).filter(key=>!['headline','profession','linkedin_url'].includes(key)).map(key=><div className="form-field" key={key}><label htmlFor={`presentation-${key}`}>{labels[key]}</label><textarea id={`presentation-${key}`} rows={key==='professional_registration'?2:3} value={input[key]} maxLength={presentationLimits[key]} onChange={event=>onChange(key,event.target.value)}/></div>)}
        </details>
  </>;
}
