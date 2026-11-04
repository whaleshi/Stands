import { readFileSync, statSync } from 'node:fs';
import { createDecipheriv, pbkdf2Sync, scryptSync, timingSafeEqual } from 'node:crypto';
import { keccak256 } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';

function privateFile(path) {
  const s=statSync(path);
  if(!s.isFile()||(s.mode&0o077)!==0)throw new Error('Keystore and password files must be regular files with permissions 0600');
  return readFileSync(path);
}
/** Decrypt standard Ethereum V3 keystores locally. Password/key material is never logged. */
export function loadKeeperAccount(keystoreFile,passwordFile) {
  if(typeof keystoreFile!=='string'||typeof passwordFile!=='string')throw new Error('Execution requires explicit keystore and password file paths');
  const encrypted=JSON.parse(privateFile(keystoreFile).toString('utf8'));
  const c=encrypted.crypto??encrypted.Crypto;
  if(encrypted.version!==3||!c||c.cipher!=='aes-128-ctr')throw new Error('Only Ethereum V3 aes-128-ctr keystores are supported');
  const p=c.kdfparams;
  if(!p||p.dklen!==32||typeof p.salt!=='string'||!/^[0-9a-fA-F]+$/.test(p.salt))throw new Error('Invalid keystore KDF parameters');
  const password=privateFile(passwordFile);
  // Accept a conventional one-line password file without changing intentional spaces.
  const pass=Buffer.from(password.toString('utf8').replace(/\r?\n$/,''),'utf8'); password.fill(0);
  const salt=Buffer.from(p.salt,'hex');let derived;
  try {
    if(c.kdf==='scrypt') {
      if(!Number.isInteger(p.n)||p.n<2||p.n>1048576||(p.n&(p.n-1))!==0||!Number.isInteger(p.r)||p.r<1||p.r>32||p.n*p.r>4194304||!Number.isInteger(p.p)||p.p<1||p.p>16)throw new Error('Unsupported scrypt parameters');
      derived=scryptSync(pass,salt,32,{N:p.n,r:p.r,p:p.p,maxmem:Math.max(64*1024*1024,128*p.n*p.r+16*1024*1024)});
    } else if(c.kdf==='pbkdf2') {
      if(p.prf!=='hmac-sha256'||!Number.isInteger(p.c)||p.c<1||p.c>10000000)throw new Error('Unsupported PBKDF2 parameters');
      derived=pbkdf2Sync(pass,salt,p.c,32,'sha256');
    } else throw new Error('Unsupported keystore KDF');
    if(!/^[0-9a-fA-F]{64}$/.test(c.ciphertext)||!/^[0-9a-fA-F]{32}$/.test(c.cipherparams?.iv??'')||!/^[0-9a-fA-F]{64}$/.test(c.mac))throw new Error('Invalid keystore ciphertext');
    const cipher=Buffer.from(c.ciphertext,'hex');
    const mac=Buffer.from(keccak256(Buffer.concat([derived.subarray(16),cipher])).slice(2),'hex');
    if(!timingSafeEqual(mac,Buffer.from(c.mac,'hex')))throw new Error('Keystore authentication failed');
    const decipher=createDecipheriv('aes-128-ctr',derived.subarray(0,16),Buffer.from(c.cipherparams.iv,'hex'));
    const key=Buffer.concat([decipher.update(cipher),decipher.final()]);
    try {
      const account=privateKeyToAccount(`0x${key.toString('hex')}`);
      if(encrypted.address&&account.address.toLowerCase()!==`0x${String(encrypted.address).replace(/^0x/,'')}`.toLowerCase())throw new Error('Keystore address does not match key');
      return account;
    }finally{key.fill(0);}
  }finally{pass.fill(0);derived?.fill(0);}
}
