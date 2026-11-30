import {act,render,screen,waitFor,fireEvent} from '@testing-library/react';
import {MemoryRouter,Route,Routes,useParams} from 'react-router-dom';
import {expect,it,vi} from 'vitest';
import {AuthProvider} from './AuthProvider';
import type {AuthGateway,AuthSession} from './types';
import {RequireAuth} from './RequireAuth';
import {ProfessionalProvider} from '../professional/ProfessionalProvider';
import type {ProfessionalRepository} from '../professional/types';
import type {BusinessRow} from '../lib/database.types';
import {ProfessionalSpacePage} from '../pages/ProfessionalSpacePage';
const session=(id:string)=>({user:{id,email:null,displayName:id}}) as AuthSession;
function Target(){return <p>Perfil: {useParams().businessId}</p>;}
it('restarts a pending professional lookup on account switch and ignores the former response',async()=>{
 let emit!:(s:AuthSession)=>void,finish!:(rows:BusinessRow[])=>void;
 const gateway={getSession:async()=>session('a'),subscribe:(listener:typeof emit)=>{emit=listener;return()=>{};}} as AuthGateway;
 const list=vi.fn().mockImplementationOnce(()=>new Promise(resolve=>{finish=resolve;})).mockResolvedValue([{id:'business-b'}]);
 const repository={listMine:list} as unknown as ProfessionalRepository;
 render(<MemoryRouter initialEntries={['/entry']}><AuthProvider gateway={gateway}><ProfessionalProvider repository={repository}><Routes><Route element={<RequireAuth/>}><Route path="/entry" element={<ProfessionalSpacePage/>}/><Route path="/conta/profissional/:businessId/perfil" element={<Target/>}/></Route></Routes></ProfessionalProvider></AuthProvider></MemoryRouter>);
 await waitFor(()=>expect(list).toHaveBeenCalledOnce());await act(async()=>emit(session('b')));
 expect(await screen.findByText('Perfil: business-b')).toBeVisible();
 await act(async()=>finish([{id:'business-a'} as BusinessRow]));
 expect(screen.queryByText('Perfil: business-a')).not.toBeInTheDocument();
});
it('preserves an in-progress private form when the same account refreshes its session',async()=>{
 let emit!:(s:AuthSession)=>void;
 const gateway={getSession:async()=>session('a'),subscribe:(listener:typeof emit)=>{emit=listener;return()=>{};}} as AuthGateway;
 render(<MemoryRouter><AuthProvider gateway={gateway}><Routes><Route element={<RequireAuth/>}><Route path="/" element={<input aria-label="Edição em andamento" defaultValue=""/>}/></Route></Routes></AuthProvider></MemoryRouter>);
 const field=await screen.findByLabelText('Edição em andamento');fireEvent.change(field,{target:{value:'Rascunho preservado'}});
 await act(async()=>emit({...session('a'),pushSessionId:'refreshed-session'}));
 expect(screen.getByLabelText('Edição em andamento')).toBe(field);expect(field).toHaveValue('Rascunho preservado');
});
