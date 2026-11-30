import {afterEach,expect,it,vi} from 'vitest';
import {pushDeadline} from './timeout';
import {deviceLock,deviceTransaction} from './device';

afterEach(()=>{vi.useRealTimers();vi.unstubAllGlobals();});
it('bounds a stalled browser operation and cleans the timer on success',async()=>{
 vi.useFakeTimers();
 const result=pushDeadline(new Promise(()=>{}),80);
 const rejected=expect(result).rejects.toThrow('timed out');
 await vi.advanceTimersByTimeAsync(80);await rejected;
 expect(await pushDeadline(Promise.resolve(false))).toBe(false);
 expect(vi.getTimerCount()).toBe(0);
});
it('fails closed when IndexedDB never opens instead of hanging the action',async()=>{
 vi.useFakeTimers();vi.stubGlobal('indexedDB',{open:()=>({})});
 const rejected=expect(deviceTransaction()).rejects.toThrow('storage unavailable');
 await vi.advanceTimersByTimeAsync(8000);await rejected;
});
it('aborts a queued lock without running the delayed action',async()=>{
 vi.useFakeTimers();const action=vi.fn();
 vi.stubGlobal('navigator',{locks:{request:(_name:string,{signal}:{signal:AbortSignal})=>new Promise((_,reject)=>signal.addEventListener('abort',()=>reject(Error('aborted'))))}});
 const rejected=expect(deviceLock(action)).rejects.toThrow('aborted');
 await vi.advanceTimersByTimeAsync(4000);await rejected;expect(action).not.toHaveBeenCalled();
});
it('never releases an acquired lock on the queue deadline while its action is running',async()=>{
 vi.useFakeTimers();let finish!:(value:string)=>void;let signal!:AbortSignal;
 vi.stubGlobal('navigator',{locks:{request:(_name:string,options:{signal:AbortSignal},action:()=>Promise<string>)=>{signal=options.signal;return action();}}});
 const task=deviceLock(()=>new Promise<string>(resolve=>{finish=resolve;}));
 await vi.advanceTimersByTimeAsync(9000);expect(signal.aborted).toBe(false);finish('done');expect(await task).toBe('done');
});
