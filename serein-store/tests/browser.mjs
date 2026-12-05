// Optional browser validation: supply PLAYWRIGHT_MODULE and BROWSER_EXECUTABLE
// when Playwright or its browser is installed outside this project.
import {createRequire} from 'node:module';
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';
const require=createRequire(import.meta.url);
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const browser=await chromium.launch({headless:true,...(process.env.BROWSER_EXECUTABLE?{executablePath:process.env.BROWSER_EXECUTABLE}:{})});
const destination=new URL('../validation/',import.meta.url);await fs.mkdir(destination,{recursive:true});
const checks=[];
const errors=[],external=[];
const context=await browser.newContext({viewport:{width:1440,height:1000},acceptDownloads:true});
const page=await context.newPage();
page.on('pageerror',e=>errors.push(e.message));page.on('request',r=>{if(!r.url().startsWith('http://127.0.0.1:4177'))external.push(r.url());});
try{
 await page.goto('http://127.0.0.1:4177',{waitUntil:'networkidle'});await page.evaluate(()=>document.fonts.ready);
 assert.equal(await page.locator('.product-card').count(),8);assert.equal(await page.locator('img').evaluateAll(images=>images.every(i=>i.complete&&i.naturalWidth>0)),true);checks.push('8 products and all images loaded');
 await page.screenshot({path:fileURLToPath(new URL('desktop.png',destination)),fullPage:true});
 await page.locator('#search').fill('CERAMIQUE');assert.equal(await page.locator('.product-card').count(),2);
 await page.locator('#search').fill('nothing-here');assert.equal(await page.locator('#empty-results').isVisible(),true);
 await page.locator('#reset-filters').click();await page.getByRole('button',{name:'Le linge',exact:true}).click();assert.equal(await page.locator('.product-card').count(),1);await page.getByRole('button',{name:'Tout',exact:true}).click();checks.push('accent search, empty state, reset and category filter');
 await page.locator('#sort').selectOption('price-asc');assert.equal(await page.locator('.product-card').first().getAttribute('data-product'),'cuilleres-bois');checks.push('numeric price sorting rendered');
 await page.locator('[data-detail="plateau-aube"]').first().click();assert.equal(await page.locator('#detail-name').textContent(),'Le plateau Aube');await page.keyboard.press('Escape');assert.equal(await page.locator('#product-dialog').isVisible(),false);assert.equal(await page.evaluate(()=>document.activeElement?.dataset.detail),'plateau-aube');checks.push('product details and Escape restore focus');
 for(let i=0;i<3;i++)await page.locator('[data-add="plateau-aube"]').first().click();assert.equal(await page.locator('[data-add="plateau-aube"]').first().isDisabled(),true);await page.locator('#open-cart').click();assert.equal(await page.locator('#plus-plateau-aube').isDisabled(),true);assert.match(await page.locator('#grand-total').textContent(),/83,90/);checks.push('cart quantities, stock cap and France shipping rendered');
 await page.locator('#minus-plateau-aube').click();assert.match(await page.locator('#grand-total').textContent(),/57,90/);await page.locator('#destination').selectOption('belgique');assert.match(await page.locator('#grand-total').textContent(),/61,90/);checks.push('quantity decrease and independent delivery rules rendered');
 const downloadPromise=page.waitForEvent('download');await page.locator('#export-quote').click();const download=await downloadPromise;const quote=JSON.parse(await fs.readFile(await download.path(),'utf8'));assert.equal(quote.totalCents,6190);assert.equal(quote.isOrder,false);assert.equal(quote.paymentCollected,false);checks.push('actual downloaded JSON has exact amounts and non-order flags');
 for(let i=0;i<14;i++){await page.keyboard.press('Tab');assert.equal(await page.evaluate(()=>document.querySelector('#cart-dialog').contains(document.activeElement)),true);}checks.push('keyboard focus stays in open cart dialog');
 await page.keyboard.press('Escape');await page.reload({waitUntil:'networkidle'});await page.locator('#open-cart').click();assert.equal(await page.locator('#destination').inputValue(),'belgique');assert.match(await page.locator('#grand-total').textContent(),/61,90/);checks.push('cart and region survive reload');
 await page.setViewportSize({width:390,height:844});await page.evaluate(()=>Promise.all(document.getAnimations().map(animation=>animation.finished)));assert.equal(await page.evaluate(()=>{const r=document.querySelector('#cart-dialog').getBoundingClientRect();return r.left>=0&&r.right<=innerWidth&&r.top>=0&&r.bottom<=innerHeight;}),true);await page.screenshot({path:fileURLToPath(new URL('mobile-cart.png',destination)),fullPage:false});await page.keyboard.press('Escape');await page.evaluate(()=>window.scrollTo(0,0));await page.locator('body').click({position:{x:3,y:3}});await page.screenshot({path:fileURLToPath(new URL('mobile.png',destination)),fullPage:true});
 for(const width of [360,390,768,1440]){await page.setViewportSize({width,height:900});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),true,`overflow at ${width}`);}checks.push('no horizontal overflow at 360, 390, 768 and 1440 px');
 await page.locator('#open-cart').click();await page.locator('[data-remove="plateau-aube"]').click();assert.equal(await page.locator('.cart-empty').isVisible(),true);assert.equal(await page.locator('#export-quote').count(),0);checks.push('removal produces usable empty cart and no export action');
 const blocked=await browser.newContext({viewport:{width:390,height:844}});await blocked.addInitScript(()=>Object.defineProperty(window,'localStorage',{get(){throw new Error('Blocked storage');}}));const blockedPage=await blocked.newPage();await blockedPage.goto('http://127.0.0.1:4177');await blockedPage.locator('[data-add="bol-sable"]').click();assert.equal(await blockedPage.locator('#cart-count').textContent(),'1');assert.equal(await blockedPage.locator('#storage-note').isVisible(),true);await blocked.close();checks.push('blocked local storage warns while cart stays usable');
 assert.deepEqual(errors,[]);assert.deepEqual(external,[]);checks.push('no browser exceptions or external runtime requests');
 await fs.writeFile(new URL('browser-results.json',destination),JSON.stringify({date:'2026-12-05',browser:'Chromium / Microsoft Edge headless',passed:checks.length,checks,errors,externalRequests:external},null,2)+'\n');console.log(JSON.stringify({passed:checks.length,checks},null,2));
}finally{await browser.close();}
