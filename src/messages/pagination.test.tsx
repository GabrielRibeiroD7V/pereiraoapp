import {act,fireEvent,render,screen,waitFor,within} from '@testing-library/react';
import {MemoryRouter,Route,Routes} from 'react-router-dom';
import {afterEach,expect,it,vi} from 'vitest';
import {AuthProvider} from '../auth/AuthProvider';
import {RequireAuth} from '../auth/RequireAuth';
import type {AuthGateway} from '../auth/types';
import {MessagesProvider} from './MessagesProvider';
import {ConversationPage} from './MessagesPages';
import type {ChatMessage,MessagePage,MessageRepository} from './repository';
const id='00000000-0000-4000-8000-000000000099';
const msg=(n:number):ChatMessage=>({id:`message-${n}`,body:`Histórico ${n}`,senderId:'peer',createdAt:`2026-11-30T12:00:${String(n).padStart(2,'0')}Z`});
const page=(numbers:number[],hasMore=false):MessagePage=>({items:numbers.map(msg),hasMore,customerId:'owner'});
afterEach(()=>vi.restoreAllMocks());
async function setup(){
 let poll!:()=>void;
 const native=window.setInterval.bind(window);
 vi.spyOn(window,'setInterval').mockImplementation(((callback:()=>void,ms:number)=>{if(ms===12000)poll=callback;return native(callback,ms);}) as typeof window.setInterval);
 Object.defineProperty(Element.prototype,'scrollIntoView',{configurable:true,writable:true,value:vi.fn()});
 const gateway:AuthGateway={getSession:async()=>({user:{id:'owner',email:null,displayName:'Conta'}}),subscribe:()=>()=>{},signIn:vi.fn(),signUp:vi.fn(),requestReset:vi.fn(),updatePassword:vi.fn(),signOut:vi.fn(),completeCallback:vi.fn()};
 const repo:MessageRepository={list:vi.fn(async()=>[{id,businessId:'business',businessName:'Empresa',businessSlug:'empresa',customerName:'Conta',side:'customer' as const,updatedAt:'2026-11-30T12:00:04Z',lastMessage:'Histórico 4'}]),messages:vi.fn(async()=>page([3,4],true)),open:vi.fn(),send:vi.fn()};
 render(<MemoryRouter initialEntries={[`/mensagens/${id}`]}><AuthProvider gateway={gateway}><MessagesProvider repository={repo}><Routes><Route element={<RequireAuth/>}><Route path="/mensagens/:conversationId" element={<ConversationPage/>}/></Route></Routes></MessagesProvider></AuthProvider></MemoryRouter>);
 await screen.findByText('Histórico 4');
 // DOM publication can precede passive scroll effects on a busy runner.
 await act(async()=>{});return{repo,poll};
}
it('keeps loaded history and the oldest cursor after refresh without jumping to the bottom on prepend',async()=>{
 const {repo,poll}=await setup();
 vi.mocked(Element.prototype.scrollIntoView).mockClear();
 vi.mocked(repo.messages).mockResolvedValueOnce(page([1,2]));
 fireEvent.click(screen.getByRole('button',{name:'Carregar mensagens anteriores'}));await screen.findByText('Histórico 1');
 await act(async()=>{});
 expect(Element.prototype.scrollIntoView).not.toHaveBeenCalled();
 fireEvent.change(screen.getByLabelText('Responder'),{target:{value:'Rascunho preservado'}});
 vi.mocked(repo.messages).mockResolvedValueOnce(page([3,4,5],true));await act(async()=>poll());await screen.findByText('Histórico 5');
 expect(screen.getByText('Histórico 1')).toBeVisible();expect(screen.getByText('Histórico 2')).toBeVisible();
 expect(screen.queryByRole('button',{name:'Carregar mensagens anteriores'})).not.toBeInTheDocument();
 expect(screen.getByLabelText('Responder')).toHaveValue('Rascunho preservado');expect(repo.send).not.toHaveBeenCalled();
});
it('merges a pending earlier page with a newer refresh once per message',async()=>{
 const {repo,poll}=await setup();let finish!:(p:MessagePage)=>void;
 vi.mocked(repo.messages).mockImplementationOnce(()=>new Promise(resolve=>{finish=resolve;}));
 fireEvent.click(screen.getByRole('button',{name:'Carregar mensagens anteriores'}));await waitFor(()=>expect(finish).toBeDefined());
 vi.mocked(repo.messages).mockResolvedValueOnce(page([3,4,5],true));await act(async()=>poll());await screen.findByText('Histórico 5');
 await act(async()=>finish(page([1,2,3])));
 const messages=within(screen.getByRole('list',{name:'Mensagens da conversa'})).getAllByRole('listitem');
 expect(messages.map(el=>el.querySelector('p')?.textContent)).toEqual([1,2,3,4,5].map(n=>`Histórico ${n}`));
});
it('does not advance the earlier cursor on network failure and retries without double requests',async()=>{
 const {repo}=await setup();vi.mocked(repo.messages).mockRejectedValueOnce(Error('offline'));
 fireEvent.click(screen.getByRole('button',{name:'Carregar mensagens anteriores'}));await screen.findByRole('alert');
 expect(screen.getByText('Histórico 3')).toBeVisible();vi.mocked(repo.messages).mockResolvedValueOnce(page([1,2]));
 const button=screen.getByRole('button',{name:'Carregar mensagens anteriores'});fireEvent.click(button);fireEvent.click(button);await screen.findByText('Histórico 1');
 expect(repo.messages).toHaveBeenCalledTimes(3);expect(vi.mocked(repo.messages).mock.calls.slice(1).map(args=>args[1])).toEqual(['message-3','message-3']);
});
it('discards an earlier page in transit if a disjoint latest window replaces the cursor',async()=>{
 const {repo,poll}=await setup();let finish!:(p:MessagePage)=>void;
 vi.mocked(repo.messages).mockImplementationOnce(()=>new Promise(resolve=>{finish=resolve;}));
 fireEvent.click(screen.getByRole('button',{name:'Carregar mensagens anteriores'}));await waitFor(()=>expect(finish).toBeDefined());
 vi.mocked(repo.messages).mockResolvedValueOnce(page([8,9],true));await act(async()=>poll());await screen.findByText('Histórico 9');
 await act(async()=>finish(page([1,2])));
 expect(screen.queryByText('Histórico 1')).not.toBeInTheDocument();expect(screen.getByRole('button',{name:'Carregar mensagens anteriores'})).toBeEnabled();
});
