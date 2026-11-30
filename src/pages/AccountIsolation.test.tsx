import {act,render,screen,waitFor} from '@testing-library/react';
import {MemoryRouter} from 'react-router-dom';
import {expect,it,vi} from 'vitest';
import {AuthProvider} from '../auth/AuthProvider';
import type {AuthGateway,AuthSession} from '../auth/types';
import {ProfessionalProvider} from '../professional/ProfessionalProvider';
import type {ProfessionalRepository} from '../professional/types';
import type {BusinessRow} from '../lib/database.types';
import {AccountPage} from './AccountPage';
vi.mock('./ProfilePreviewPage',()=>({ProfilePreviewPage:({businessIdOverride}:{businessIdOverride:string})=><p>{businessIdOverride}</p>}));
const a={user:{id:'account-a',email:null,displayName:'Conta A'}} as AuthSession;
const b={user:{id:'account-b',email:null,displayName:'Conta B'}} as AuthSession;
const row=(id:string)=>({id,name:id,type:'empresa'}) as BusinessRow;
function setup(listMine:ProfessionalRepository['listMine']){
 let emit!:(s:AuthSession|null)=>void;
 const gateway={getSession:async()=>a,subscribe:(listener:typeof emit)=>{emit=listener;return()=>{};}} as AuthGateway;
 const repository={listMine} as ProfessionalRepository;
 render(<MemoryRouter><AuthProvider gateway={gateway}><ProfessionalProvider repository={repository}><AccountPage/></ProfessionalProvider></AuthProvider></MemoryRouter>);
 return{emit:(s:AuthSession|null)=>emit(s)};
}
it('clears the former business and its private links while another account loads',async()=>{
 let finish!:(rows:BusinessRow[])=>void;
 const list=vi.fn().mockResolvedValueOnce([row('business-a')]).mockImplementationOnce(()=>new Promise(resolve=>{finish=resolve;}));
 const f=setup(list);await screen.findByText('business-a');
 expect(screen.getByRole('link',{name:'Dados empresariais privados'})).toHaveAttribute('href','/conta/profissional/business-a/dados-empresariais');
 await act(async()=>f.emit(b));
 expect(screen.queryByText('business-a')).not.toBeInTheDocument();
 expect(screen.queryByRole('link',{name:'Dados empresariais privados'})).not.toBeInTheDocument();
 await act(async()=>finish([row('business-b')]));
 expect(await screen.findByText('business-b')).toBeVisible();
});
it('ignores a pending former-account response after logout and another login',async()=>{
 let finish!:(rows:BusinessRow[])=>void;
 const list=vi.fn().mockImplementationOnce(()=>new Promise(resolve=>{finish=resolve;})).mockResolvedValue([row('business-b')]);
 const f=setup(list);await waitFor(()=>expect(finish).toBeDefined());
 await act(async()=>f.emit(null));await act(async()=>f.emit(b));
 await screen.findByText('business-b');await act(async()=>finish([row('business-a')]));
 expect(screen.queryByText('business-a')).not.toBeInTheDocument();expect(screen.getByText('business-b')).toBeVisible();
});
