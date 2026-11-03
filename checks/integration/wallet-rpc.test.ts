import {test} from 'node:test';
import assert from 'node:assert/strict';
import {buildWalletChain} from '../../src/config/wallet-chain';
import {readConfig} from '../../src/config/runtime';
import {contractError} from '../../src/lib/contract-errors';

test('wallet network advertises the writable endpoint independently of public read fallbacks',()=>{
 const config=readConfig({VITE_DATA_MODE:'live',VITE_CHAIN_ID:'99901',VITE_RPC_URLS:'https://rpc.thekleos.xyz/rpc,https://rpc.eleos.fun'});
 const chain=buildWalletChain(config);
 assert.deepEqual(chain.rpcUrls.default.http,['https://rpc.eleos.fun']);
 assert.equal(chain.id,99901);assert.equal(chain.nativeCurrency.symbol,'HYPE');
 assert.equal(config.rpcUrls[0],'https://rpc.thekleos.xyz/rpc');
 assert.deepEqual(buildWalletChain(readConfig({VITE_DATA_MODE:'live',VITE_CHAIN_ID:'99901',VITE_RPC_URLS:'https://read.example',VITE_WALLET_RPC_URL:'https://write.example'})).rpcUrls.default.http,['https://write.example']);
 assert.throws(()=>readConfig({VITE_WALLET_RPC_URL:'javascript:alert(1)'}),/wallet RPC/);
});

test('relay rejection is surfaced accurately through ethers and viem error wrappers',()=>{
 const relay='Kleos relay: only Kleos, ElysPump and BOXA trades are relayed';
 assert.equal(contractError(new Error('could not coalesce error (error={"code":-32000,"message":"'+relay+'"})')),'rpcRelayRestricted');
 assert.equal(contractError({message:'TransactionExecutionError',cause:{error:{code:-32000,message:relay}}}),'rpcRelayRestricted');
 assert.equal(contractError(new Error('User rejected transaction')),'canceled');
 assert.equal(contractError(new Error('insufficient funds for gas')),'contractTransactionFailed');
 const cycle:Record<string,unknown>={message:'unknown error'};cycle.cause=cycle;
 assert.equal(contractError(cycle),'contractTransactionFailed');
});
