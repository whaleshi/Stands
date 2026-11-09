import {api} from '../../lib/api';
import {createDraftStorageKey,findLaunchIdea,launchIdeaMedia} from '../../lib/launch-ideas';
import {prepareTokenImage} from '../../lib/token-image';
import {useQueryClient} from '@tanstack/react-query';
import {runtime} from '../../config/runtime';
import { formatCompactNumber } from '../../lib/number';
import './onchain-dialog.css';
import { useState } from 'react';
import { useWalletClient } from 'wagmi';
import { useProduct } from '../../hooks/useProduct';
import { useI18n } from '../../hooks/useI18n';
import type { Token } from '../../lib/domain';
import type { ActionSheet, OpenSheet } from '../../types/actions';
import { standsClient, createStandsToken, swapStands, claimStandsFees, confirmStandsEndorsement, receiptEvent } from '../../lib/stands-client';
import { authApi } from '../../lib/auth-api';
import { contractError } from '../../lib/contract-errors';
import { Tray } from '../ui/Tray';
import { Fact } from '../ui/Fact';
type Sheet=Extract<ActionSheet,{type:'create'|'onchain-trade'|'claim'|'withdraw'}>;

async function pinSourceImage(path: string) {
  let file: File;
  try {
    const response = await fetch(path, { signal: AbortSignal.timeout(10000) });
    if (!response.ok) throw new Error();
    const blob = await response.blob();
    file = await prepareTokenImage(new File([blob], 'source.jpg', { type: 'image/jpeg' }));
  } catch {
    throw new Error('ipfsUploadFailed');
  }
  return (await api.pinImage(file)).uri;
}

export default function OnchainDialog({sheet,close,open,onCreated,onIdeaPublished}:{sheet:Sheet;close:()=>void;open:OpenSheet;onCreated:(token:Pick<Token,'id'|'address'>)=>void;onIdeaPublished:(id:string)=>void}) {
  const {data:walletClient}=useWalletClient(),{store,address,wrongChain,connect,login,authenticated,issueEndorsement,refresh}=useProduct(),{t,error}=useI18n();
  const queryClient=useQueryClient();
  const [busy,setBusy]=useState(false),[issue,setIssue]=useState(''),[hash,setHash]=useState(''),[createdId,setCreatedId]=useState(''),[consent,setConsent]=useState(false),[metadataWarning,setMetadataWarning]=useState(false);
  const token='tokenId'in sheet?store.tokens.find(v=>v.id===sheet.tokenId):undefined;
  const isCreate=sheet.type==='create',isEndorse=sheet.type==='claim';
  const [createdToken,setCreatedToken]=useState<Pick<Token,"id"|"address">>();
  async function submit(){
    if(busy)return;
    if(wrongChain){connect();return;}
    if(!walletClient||!address){setIssue('walletAddress');return;}
    setBusy(true);setIssue('');
    try{
      let confirmedBlock:bigint|undefined;
      let launchId:string|undefined;
      let targetAddress:string|undefined;
      let metadataTask:Promise<void>|undefined;
      if(sheet.type==='create'){
        const d=sheet.draft;
        if(!authenticated)await login();
        const first=d.initialBuyText??String(d.initialBuy);
        const targetXId = d.mode === 'self' ? '0' : d.target?.id || '';
        const idea = findLaunchIdea(sheet.ideaId);
        const launchIdeaId = idea?.targetXId === targetXId ? idea.id : undefined;
        const source = idea && sheet.useIdeaMedia ? launchIdeaMedia(idea) : undefined;
        const image = d.image ?? (source ? await pinSourceImage(source.path) : undefined);
        const metadata=await api.pinMetadata({name:d.name,symbol:d.symbol,description:d.description,image,x:d.xUrl,telegram:d.telegramUrl,website:d.websiteUrl,launchIdeaId});
        const result=await createStandsToken(standsClient,walletClient,{name:d.name,symbol:d.symbol,metadataURI:metadata.uri,targetXId,buyPercent:d.buyTax,sellPercent:d.sellTax,initialBuy:first});
        setHash(result.receipt.transactionHash);setCreatedId(result.launchId.toString());setCreatedToken({id:result.launchId.toString(),address:result.token});targetAddress=result.token;
        if (launchIdeaId) onIdeaPublished(launchIdeaId);
        confirmedBlock=result.receipt.blockNumber;launchId=result.launchId.toString();
        metadataTask=(async()=>{try{
          const session=await queryClient.fetchQuery({queryKey:['session',runtime.chainId,address.toLowerCase()],queryFn:({signal})=>authApi.session(signal),staleTime:0});
          if(!session.csrfToken||session.address?.toLowerCase()!==address.toLowerCase())throw new Error('accountChanged');
          await authApi.metadata({launchId:result.launchId.toString(),description:d.description,image,x:d.xUrl,telegram:d.telegramUrl,website:d.websiteUrl},session.csrfToken);
          sessionStorage.removeItem(createDraftStorageKey(sheet.ideaId));
        }catch{setMetadataWarning(true);}})();
      }else if(sheet.type==='onchain-trade'){
        if(!token?.onchain)throw new Error('tokenNotFound');
        const receipt=await swapStands(standsClient,walletClient,BigInt(token.onchain.launchId),sheet.quote.buy,sheet.quote.amount,sheet.minimumOut,sheet.quote.deadline,!!token.hookLaunch);
        setHash(receipt.transactionHash);confirmedBlock=receipt.blockNumber;
      }else if(sheet.type==='claim'){
        if(!consent)throw new Error('consent');
        if(!issueEndorsement)throw new Error('endorsementSignerNotConfigured');
        const credential=await issueEndorsement(sheet.tokenId);
        const receipt=await confirmStandsEndorsement(standsClient,walletClient,credential.payload,credential.signature);
        if(!receiptEvent(receipt,'EndorsementConfirmed'))throw new Error('invalidResponse');
        setHash(receipt.transactionHash);confirmedBlock=receipt.blockNumber;
      }else{
        const receipt=await claimStandsFees(standsClient,walletClient,BigInt(sheet.tokenId));
        if(!receiptEvent(receipt,'FeesClaimed'))throw new Error('invalidResponse');
        setHash(receipt.transactionHash);confirmedBlock=receipt.blockNumber;
      }
      // Show inclusion immediately; metadata and indexer refresh do not delay success.
      const results=await Promise.allSettled([refresh?.(confirmedBlock,targetAddress),metadataTask]);
      const snapshot=results[0].status==='fulfilled'?results[0].value:undefined;
      if(metadataTask&&snapshot?.tokens.some(token=>token.id===launchId&&!token.onchain?.metadataReady))void refresh?.(confirmedBlock,targetAddress).catch(()=>{});
    }catch(e){setIssue(contractError(e));}finally{setBusy(false);}
  }
  const title=isCreate?t('确认发行','Review launch'):isEndorse?t('确认站台','Confirm endorsement'):sheet.type==='withdraw'?t('领取手续费','Claim fees'):t('确认交易','Review trade');
  return <Tray className="onchain-dialog" title={title} onClose={busy&&!hash?()=>{}:close}>{hash?<><h3>{t('链上交易已确认','Transaction confirmed')}</h3><p className="wallet-address">{hash}</p>{metadataWarning&&<p className="field-error">{t('交易已成功，但图片与描述保存失败，草稿已保留。','The transaction succeeded, but metadata could not be saved. Your draft was retained.')}</p>}<button className="primary wide"  onClick={()=>{if(!createdId){close();return;}const created=createdToken??store.tokens.find(token=>token.id===createdId);if(created)onCreated(created);}}>{createdId?(createdToken?t('查看代币','View token'):t('正在同步代币…','Syncing token…')):t('完成','Done')}</button></>:<>
    <dl className="facts dialog-facts"><Fact label={t('钱包','Wallet')}>{address}</Fact>
      <Fact label={t('代币','Token')}>{isCreate?sheet.draft.name:token?.name||('tokenId'in sheet?sheet.tokenId:'')}</Fact>
      {isCreate&&<><Fact label={t('买入 / 卖出费','Buy / sell fee')}>{sheet.draft.buyTax}% / {sheet.draft.sellTax}%</Fact><Fact label={t('首买金额','Initial buy')}>{sheet.draft.initialBuyText||'0'} HYPE</Fact><Fact label={t('站台对象 X ID','Endorser X ID')}>{sheet.draft.mode==='self'?'—':sheet.draft.target?.id}</Fact></>}
      {sheet.type==='onchain-trade'&&<><Fact label={t('支付','Pay')}>{formatCompactNumber(sheet.quote.amount.toString(), {decimals:18})} {sheet.quote.buy?'HYPE':token?.symbol}</Fact><Fact label={t('最低收到','Minimum received')}>{formatCompactNumber(sheet.minimumOut.toString(), {decimals:18})} {sheet.quote.buy?token?.symbol:'HYPE'}</Fact></>}
      {sheet.type==='withdraw'&&<Fact label={t('当前可领合计','Currently claimable')}>{token?.onchain?.claimable!==undefined?formatCompactNumber(token.onchain.claimable, {decimals:18}):'—'} HYPE</Fact>}
    </dl>
    {isEndorse&&<><p className="action-note">{t('确认后，本次发行的收款钱包永久锁定，无法通过网站解绑或换绑迁移。','Confirmation permanently locks this launch to this wallet. Website unlinking cannot migrate it.')}</p><label className="consent"><input type="checkbox" checked={consent} onChange={e=>setConsent(e.target.checked)}/>{t('我确认永久绑定此钱包并同意站台规则。','I accept the endorsement terms and permanent wallet binding.')}</label></>}
    {issue&&<p className="field-error" role="alert">{error(issue)}</p>}
    {issue==='xBindingRequired' &&<button className="secondary wide" onClick={()=>open({type:'account'})}>{t('绑定 X','Link X')}</button>}
    <button className="primary wide" disabled={busy||(isEndorse&&!consent)} onClick={()=>void submit()}>{busy?t('等待钱包与链上确认…','Waiting for wallet and chain…'):wrongChain?t('切换网络','Switch network'):t('确认并发送交易','Confirm and send transaction')}</button>
  </>}</Tray>;
}
