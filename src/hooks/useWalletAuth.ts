import {useQuery,useQueryClient} from '@tanstack/react-query';
import type { Endorsement } from '../lib/contracts';
import { openXPopup, authorizeXPopup } from '../lib/x-popup';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useSignMessage } from 'wagmi';
import { authApi, type WalletSession } from '../lib/auth-api';
import { runtime } from '../config/runtime';
function errorCode(reason: unknown, fallback: string) {
  const message = reason instanceof Error ? reason.message : '';
  return /rejected|denied|4001/i.test(message) ? 'canceled' : /^[a-zA-Z]+$/.test(message) ? message : fallback;
}
const signedOut: WalletSession = { authenticated: false, xConfigured: false };
export function useWalletAuth(address?: `0x${string}`) {
  const { signMessageAsync } = useSignMessage();
  const [session, setSession] = useState<WalletSession>(signedOut), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const client=useQueryClient();
  const sessionKey=['session',runtime.chainId,address?.toLowerCase()];
  const sessionQuery=useQuery({queryKey:sessionKey,queryFn:({signal})=>authApi.session(signal),enabled:!!address&&!busy});
  const epoch = useRef(0);
  const xFlow = useRef<AbortController | null>(null);
  const currentAddress = useRef(address), currentSession = useRef(session), lock = useRef(false);
  currentAddress.current = address; currentSession.current = session;
  const authenticated = !!address && session.authenticated && session.address?.toLowerCase() === address.toLowerCase() && session.chainId === runtime.chainId;
  useEffect(()=>{
    xFlow.current?.abort();++epoch.current;
    const previous=currentSession.current;
    setSession(signedOut);setError('');
    if(previous.authenticated&&previous.csrfToken&&previous.address?.toLowerCase()!==address?.toLowerCase())void authApi.logout(previous.csrfToken).then(()=>client.invalidateQueries({queryKey:['session']})).catch(()=>{});
    return()=>{xFlow.current?.abort();};
  },[address]);
  useEffect(()=>{
    if(busy||!address||!sessionQuery.data)return;
    const next=sessionQuery.data;
    setSession(next.authenticated&&(next.address?.toLowerCase()!==address.toLowerCase()||next.chainId!==runtime.chainId)?{...signedOut,xConfigured:next.xConfigured}:next);
  },[sessionQuery.data,address,busy]);
  const login = useCallback(async () => {
    if (!address) throw new Error('walletAddress');
    if (lock.current) throw new Error('authBusy');
    epoch.current++; lock.current = true; setBusy(true); setError('');
    try {
      await client.cancelQueries({queryKey:['session']});
      const { message } = await authApi.nonce(address);
      if (currentAddress.current !== address) throw new Error('accountChanged');
      const signature = await signMessageAsync({ account: address, message });
      if (currentAddress.current !== address) throw new Error('accountChanged');
      const next = await authApi.verify(message, signature);
      if (!next.authenticated || next.address?.toLowerCase() !== address.toLowerCase() || next.chainId !== runtime.chainId) throw new Error('invalidResponse');
      if (currentAddress.current !== address) { if (next.csrfToken) await authApi.logout(next.csrfToken); throw new Error('accountChanged'); }
      setSession(next); currentSession.current = next; client.setQueryData(sessionKey,next);
      return next;
    } catch (reason) { setError(errorCode(reason, 'authUnavailable')); throw reason; }
    finally { lock.current = false; setBusy(false); }
  }, [address, signMessageAsync]);
  async function logout() {
    xFlow.current?.abort();
    epoch.current++;
    const previous = currentSession.current;
    await client.cancelQueries({queryKey:['session']});
    client.removeQueries({queryKey:['session']});
    setSession(signedOut); currentSession.current = signedOut;
    if (previous.csrfToken) await authApi.logout(previous.csrfToken);
  }
  async function linkX() {
    if (xFlow.current) return;
    setError('');
    let popup: Window | undefined;
    const controller = new AbortController(); xFlow.current = controller;
    try {
      popup = openXPopup();
      await client.cancelQueries({queryKey:['session']});
      let next = authenticated ? currentSession.current : await login();
      if (next.signedInAt && Date.now() - new Date(next.signedInAt).getTime() > 15 * 60000) next = await login();
      if (controller.signal.aborted || currentAddress.current !== address || !next.csrfToken) throw new Error('accountChanged');
      setBusy(true);
      const result = await authApi.startX(next.csrfToken);
      if (controller.signal.aborted || currentAddress.current !== address) throw new Error('accountChanged');
      await authorizeXPopup(popup, result.url, controller.signal);
      const refreshed = await client.fetchQuery({queryKey:sessionKey,queryFn:({signal})=>authApi.session(signal),staleTime:0});
      if (controller.signal.aborted || currentAddress.current !== address) throw new Error('accountChanged');
      if (!refreshed.authenticated || refreshed.address?.toLowerCase() !== address?.toLowerCase() || refreshed.chainId !== runtime.chainId) throw new Error('loginRequired');
      setSession(refreshed); currentSession.current = refreshed; client.setQueryData(sessionKey,refreshed);
    } catch (reason) {
      try { popup?.close(); } catch {}
      if (currentAddress.current === address) setError(errorCode(reason, 'xLinkFailed'));
      throw reason;
    } finally { if (xFlow.current === controller) xFlow.current = null; setBusy(false); }
  }
  async function endorsement(launchId: string) {
    let next = authenticated ? currentSession.current : await login();
    if (next.signedInAt && Date.now() - new Date(next.signedInAt).getTime() > 15 * 60000) next = await login();
    if (!next.csrfToken || currentAddress.current !== address) throw new Error('accountChanged');
    const credential = await authApi.endorsement(launchId, next.csrfToken);
    if (currentAddress.current !== address) throw new Error('accountChanged');
    const p = credential.payload;
    return { payload: { launchId: BigInt(p.launchId), targetXId: BigInt(p.targetXId), recipientWallet: p.recipientWallet as `0x${string}`, nonce: BigInt(p.nonce), deadline: BigInt(p.deadline), signerEpoch: BigInt(p.signerEpoch) } as Endorsement, signature: credential.signature };
  }
  async function unlinkX() {
    setError(''); setBusy(true);
    try {
      await client.cancelQueries({queryKey:['session']});
      const active = currentSession.current;
      if (!authenticated || !active.csrfToken) throw new Error('loginRequired');
      const next = await authApi.unlinkX(active.csrfToken);
      if (currentAddress.current === address) {setSession(next);client.setQueryData(sessionKey,next);}
    } catch (reason) { setError(errorCode(reason, 'xLinkFailed')); throw reason; }
    finally { setBusy(false); }
  }
  return { authenticated, identity: authenticated ? session.identity : undefined, xConfigured: session.xConfigured, busy, error, login, logout, linkX, unlinkX, endorsement };
}
