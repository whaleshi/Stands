import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import path from 'node:path';
const browser=await chromium.launch({channel:'chrome',headless:true});
try {
 const page=await browser.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('http://localhost:5173/create');
 const response=page.waitForResponse(r=>r.url().includes('/api/ipfs/pin-file')&&r.request().method()==='POST',{timeout:45000});
 await page.locator('input[type=file]').setInputFiles(path.resolve('public/assets/logo.png'));
 const result=await response;const body=await result.json();
 console.log(JSON.stringify({uploadStatus:result.status(),...body}));
 assert.equal(result.status(),200);assert.match(body.data.uri,/^ipfs:\/\//);
 await page.waitForFunction(()=>{const draft=JSON.parse(sessionStorage.getItem('stands-create-draft')||'{}');return draft.image?.startsWith('ipfs://')});
 const image=await page.locator('.image-upload-preview image').last().getAttribute('href');
 assert.match(image,/^https:\/\/stands\.mypinata\.cloud\/ipfs\//);
 assert.deepEqual(errors,[]);
 console.log('PASS real Pinata upload through create form, canonical draft URI, gateway preview, no page errors');
}finally{await browser.close()}
