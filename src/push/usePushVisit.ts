import {useEffect,useState} from 'react';

/** One invitation opportunity per app entry, not on every focus or route change. */
export function usePushVisit() {
  const [visit,setVisit]=useState(0);
  useEffect(()=>{
    let wasHidden=document.visibilityState==='hidden';
    const visibility=()=>{
      const hidden=document.visibilityState==='hidden';
      if(wasHidden&&!hidden)setVisit(value=>value+1);
      wasHidden=hidden;
    };
    const restored=(event:PageTransitionEvent)=>{
      if(event.persisted&&document.visibilityState!=='hidden'&&!wasHidden)setVisit(value=>value+1);
    };
    document.addEventListener('visibilitychange',visibility);
    window.addEventListener('pageshow',restored);
    return()=>{document.removeEventListener('visibilitychange',visibility);window.removeEventListener('pageshow',restored);};
  },[]);
  return visit;
}
