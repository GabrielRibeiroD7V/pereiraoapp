import {createContext,useCallback,useContext,useState} from 'react';
import type {ReactNode} from 'react';
import {useAuth} from '../auth/AuthProvider';
import {supabase} from '../lib/supabase';
import {createCrmRepository} from './repository';
import type {CrmRepository} from './model';
const repository=supabase?createCrmRepository(supabase):null;
const Context=createContext<CrmRepository|null>(null);
type BusinessSelection = { userId: string; businessId: string };
const SelectionContext = createContext<{
  selection: BusinessSelection | null;
  setSelection: (selection: BusinessSelection) => void;
} | null>(null);

export function CrmProvider({children,value=repository}:{children:ReactNode;value?:CrmRepository|null}) {
  const [selection, setSelection] = useState<BusinessSelection | null>(null);
  return <Context.Provider value={value}>
    <SelectionContext.Provider value={{ selection, setSelection }}>{children}</SelectionContext.Provider>
  </Context.Provider>;
}
export const useCrm=()=>useContext(Context);

export function useCrmBusinessSelection() {
  const {session} = useAuth();
  const userId = session?.user.id;
  const preferences = useContext(SelectionContext);
  const setSelection = preferences?.setSelection;
  const selectBusiness = useCallback((businessId: string) => {
    if (userId) setSelection?.({ userId, businessId });
  }, [setSelection, userId]);

  return {
    preferredBusinessId: preferences?.selection?.userId === userId ? preferences?.selection?.businessId : undefined,
    selectBusiness,
  };
}
