import {createContext,useContext} from 'react';
import type {ReactNode} from 'react';
import {supabase} from '../lib/supabase';
import {createCrmRepository} from './repository';
import type {CrmRepository} from './model';
const repository=supabase?createCrmRepository(supabase):null;
const Context=createContext<CrmRepository|null>(null);
export function CrmProvider({children,value=repository}:{children:ReactNode;value?:CrmRepository|null}){return <Context.Provider value={value}>{children}</Context.Provider>;}
export const useCrm=()=>useContext(Context);
