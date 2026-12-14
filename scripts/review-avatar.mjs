// Run from this checkout with a disposable output directory. No identity or public host required.
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {writeFileSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {createServer} from '../apps/mlv-web/node_modules/vite/dist/node/index.js';
const out=process.env.AVATAR_OUT;
assert.ok(out && !process.env.VITE_SUPABASE_URL && !process.env.VITE_SUPABASE_ANON_KEY);
const host='127.0.0.1',port=3930,base='http://'+host+':'+port;
const server=await createServer({root:resolve('apps/mlv-web'),envFile:false,
  server:{host,port,strictPort:true,open:false},logLevel:'error',cacheDir:join(out,'vite-cache')});
const report={deniedNonlocalRequests:0,source:process.env.AVATAR_SOURCE,checks:[],errors:[]};
let browser;
try {
  await server.listen();
  browser=await chromium.launch({executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    headless:true,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
  report.browser=browser.version();
  for(const touch of [false,true]) {
    const kind=touch?'touch':'desktop';
    const p=await browser.newPage({viewport:touch?{width:393,height:852}:{width:1350,height:940},hasTouch:touch,isMobile:touch});
    p.on('pageerror',e=>{report.errors.push(e.message);console.log('ERROR',e.message)});
    p.on('console',msg=>{if(msg.type()==='error')console.log('console',msg.text().slice(0,220))});
    await p.route('**/*',r=>{
      if(new URL(r.request().url()).origin===base) return r.continue();
      report.deniedNonlocalRequests++;
      return r.abort();
    });
    p.setDefaultTimeout(18000);
    const button=name=>p.getByRole('button',{name,exact:true});
    const activate=async name=>touch?button(name).tap():button(name).click();
    const capture=async (loc,name)=>{await p.waitForTimeout(480);await loc.screenshot({path:join(out,kind+'-'+name+'.png'),timeout:9000});};
    try {
      await p.goto(base);
      await activate('Enter local test identity');
      await activate('Go to Home');
      const world=p.locator('[data-world-runtime]');
      await p.locator('[data-scene-id="home-yard"]').waitFor();
      const coords=()=>world.evaluate(el=>[el.dataset.avatarX,el.dataset.avatarZ]);
      await activate('My avatar');
      const dialog=p.getByRole('dialog',{name:'My 3k avatar'});
      await dialog.waitFor();
      const before=await coords();
      await p.keyboard.press('w');
      assert.deepEqual(before,await coords());
      await activate('Folio');
      await capture(dialog,'studio');
      assert.ok(await dialog.evaluate(d=>d.scrollWidth<=d.clientWidth+1));
      await dialog.locator('summary').click();
      await dialog.getByLabel('Hearing aids').selectOption('Both');
      await activate('Store outfit 1');
      await activate('Wear this look');
      await p.getByText('Look saved in this tab.').waitFor();
      await p.reload();
      await activate('My avatar');
      await dialog.locator('summary').click();
      assert.equal(await dialog.getByLabel('Hearing aids').inputValue(),'Both');
      assert.equal(await dialog.getByLabel('Proportions').inputValue(),'Folio');
      await activate('Weekend');
      await p.getByText(/Headphones rest on your collar/).waitFor();
      await dialog.getByLabel('Pose').selectOption('reach');
      await capture(dialog,'collar');
      await activate('Load outfit 1 · Iris Blazer');
      assert.equal(await dialog.getByLabel('Footwear').inputValue(),'Loafers');
      assert.equal(await dialog.getByLabel('Hearing aids').inputValue(),'Both');
      await activate('Clear outfit 1');
      await activate('Pulse');
      await p.keyboard.press('Escape');
      await dialog.waitFor({state:'hidden'});
      await activate('Go to Campus');
      await p.locator('[data-scene-id="transit"]').waitFor();
      await activate('My avatar');
      await dialog.locator('summary').click();
      assert.equal(await dialog.getByLabel('Proportions').inputValue(),'Folio');
      await dialog.getByRole('button',{name:'Load outfit 1 · Iris Blazer'}).waitFor();
      await activate('Scout');
      await activate('Wear this look');
      await activate('Go to Home');
      await p.locator('[data-scene-id="home-yard"]').waitFor();
      const stage=p.locator('.mlv-world-canvas');
      await stage.scrollIntoViewIfNeeded();
      await stage.focus();
      if(!touch){
        const was=await coords();
        await p.keyboard.down('w');
        try {await p.waitForFunction(x=>document.querySelector('[data-world-runtime]').dataset.avatarZ!==x,was[1]);}
        finally {await p.keyboard.up('w');}
        assert.notDeepEqual(await coords(),was);
      }
      await activate('Wave');
      await capture(stage,'home');
      await activate('My avatar');
      await activate('Pulse');
      await capture(dialog,'pulse');
      await activate('Cancel');
      assert.ok(!p.url().includes('Scout')&&!p.url().includes('Folio'));
      report.checks.push({kind,tabRestored:true,escapeDiscards:true,campusReturn:true,movement:!touch,world:await coords()});
      console.log(kind,'journey passed');
    } catch(err){await p.screenshot({path:join(out,kind+'-error.png')});throw err;}
    finally {await p.close();}
  }
  const review=await browser.newPage({viewport:{width:1200,height:800}});
  await review.route(base+'/review.html',route=>route.fulfill({contentType:'text/html',body:'<body style="margin:0"></body>'}));
  await review.goto(base+'/review.html');
  report.models=await review.evaluate(async()=> (await import('/reviewAvatar.mjs')).prepare());
  for(const name of Object.keys(report.models)) {
    const bytes=await review.evaluate(name=>window.models[name],name);
    writeFileSync(join(out,name+'.glb'),Buffer.from(bytes,'base64'));
  }
  for(const plate of ['directions','Scout','Folio','Pulse','expressions','wardrobe','motions','skeleton']) {
    await review.evaluate(plate=>window.plate(plate),plate);
    await review.locator('main').screenshot({path:join(out,plate+'.png')});
  }
  assert.deepEqual(report.errors,[]);
  report.passed=true;
} finally {
  try {await browser?.close();} finally {await server.close();}
  writeFileSync(join(out,'results.json'),JSON.stringify(report,null,2));
}
