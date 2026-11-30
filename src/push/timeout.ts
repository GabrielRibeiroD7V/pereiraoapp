/** Bounds browser/storage operations without treating timeout as confirmation. */
export async function pushDeadline<T>(promise:PromiseLike<T>,ms=8000):Promise<T>{
 let timer:ReturnType<typeof setTimeout>|undefined;
 try{return await Promise.race([promise,new Promise<never>((_,reject)=>{timer=setTimeout(()=>reject(Error('Push operation timed out')),ms);})]);}
 finally{clearTimeout(timer);}
}
