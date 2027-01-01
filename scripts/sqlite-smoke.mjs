import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createApp} from '../server/app.js';
import {SqliteStore} from '../server/store.js';
const dir=await mkdtemp(join(tmpdir(),'repairshare-browser-'));
let store,server,browser,port;
async function start(){
 store=await SqliteStore.open(join(dir,'workshops.sqlite'));
 server=createApp(store).listen(port||0,'127.0.0.1');
 await new Promise(r=>server.once('listening',r));port=server.address().port;
}
async function stop(){if(server){await new Promise(r=>server.close(r));server=null;}if(store){await store.close();store=null;}}
try{
 await start();
 browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),...(process.env.CHROMIUM_ARGS?{args:JSON.parse(process.env.CHROMIUM_ARGS)}:{})});
 const page=await browser.newPage(),errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 const url='http://127.0.0.1:'+port;
 await page.goto(url);
 await page.getByText('SQLite-backed session',{exact:false}).waitFor();
 await page.getByRole('button',{name:'Request reservation'}).click();
 await page.getByRole('status').filter({hasText:'added to the waitlist'}).waitFor();
 const booking=page.getByRole('article',{name:'Workshop C Socket wrench set'});
 await booking.getByText('Waitlisted',{exact:true}).waitFor();
 await stop();await start();await page.reload();
 await booking.getByText('Waitlisted',{exact:true}).waitFor();
 const foreign=await browser.newPage();await foreign.goto(url);
 await foreign.getByRole('article',{name:'Workshop A Socket wrench set'}).waitFor();
 assert.equal(await foreign.getByRole('article',{name:'Workshop C Socket wrench set'}).count(),0);
 await page.setViewportSize({width:375,height:812});
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),true);
 assert.deepEqual(errors,[]);
 console.log('PASS: SQLite-backed React workshop survives server restart, isolated new browser session, mobile layout.');
}finally{
 await browser?.close();await stop();await rm(dir,{recursive:true,force:true});
}
