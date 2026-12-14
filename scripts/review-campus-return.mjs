#!/usr/bin/env node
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
const report={source:process.env.AVATAR_SOURCE,localTestIdentity:true,runs:[],errors:[]};
let browser;
try {
  await server.listen();
  browser=await chromium.launch({executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    headless:true,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
  report.browser=browser.version();
  for(const touch of [false,true]) {
    const kind=touch?'touch':'desktop';
    const p=await browser.newPage({viewport:touch?{width:393,height:852}:{width:1350,height:940},hasTouch:touch,isMobile:touch});
    const visits=[];
    p.on('pageerror',e=>{report.errors.push(e.message);console.log('ERROR',e.message)});
    await p.route('**/*',r=>new URL(r.request().url()).origin===base?r.continue():r.abort());
    p.setDefaultTimeout(14500);
    const activate=async name=>{
      const b=p.getByRole('button',{name,exact:true});
      return touch?b.tap():b.click();
    };
    const go=async scene=>{
      await p.goto(base+'/#/mlv/scene/'+scene);
      await p.locator('[data-scene-id="'+scene+'"]').waitFor();
    };
    try {
      await p.goto(base);
      await activate('Enter local test identity');
      await p.locator('[data-world-runtime]').waitFor();
      const pages=['ghana','germany','guyana','graham-land','gaza','geelong','gary'];
      for(const slug of pages) {
        await go(slug+'-gallery');
        const input=p.getByTestId(slug==='gary'?'gary-learner-input':slug==='geelong'?'geelong-db-input':slug+'-specialty-input');
        assert.equal(await input.inputValue(),'');
        await input.fill('A fictional planning exercise for '+slug);
        await activate('Save practice draft');
        await p.getByText('Draft saved on this browser.',{exact:true}).waitFor();
        visits.push(slug);
      }
      await go('ghana-gallery');
      await p.reload();
      const field=p.getByTestId('ghana-specialty-input');
      assert.equal(await field.inputValue(),'A fictional planning exercise for ghana');
      const note=p.getByTestId('nubuke-observation');
      const observation='The garden and raised gallery offer different ways to gather. This is a qualitative model.';
      await note.fill(observation);
      await activate('Save private observation on this browser');
      await p.getByTestId('nubuke-private-artifact').waitFor();
      const section=p.locator('.mlv-room-bound-specialty');
      await p.context().setOffline(true);
      try {
        for(const [i,text] of ['Plan a civic directory', 'Use the local copy', 'Explain the route with a private sketch', 'Local planning route only', 'Return Home'].entries()) {
          await field.fill(text);
          await activate('Complete specialty task');
          await section.getByText('Progress '+(i+1)+'/5',{exact:false}).waitFor();
        }
      } finally {await p.context().setOffline(false);}
      await p.reload();
      await section.getByText('Progress 5/5',{exact:false}).waitFor();
      await section.screenshot({path:join(out,kind+'-ghana.png')});
      await go('gallery-lobby');
      assert.equal(await note.inputValue(),'');
      await activate('Open my saved observation');
      assert.equal(await note.inputValue(),observation);
      assert.ok(!p.url().includes('garden'));
      await go('gary-gallery');
      assert.equal(await p.getByTestId('gary-learner-input').inputValue(),'A fictional planning exercise for gary');
      report.runs.push({kind,visits,offlineGhanaSteps:5,reload:true,galleryPrivateReopen:true});
      console.log('PASS',kind,visits.join(','));
    } catch(err) {
      console.log('Failed at',p.url(),visits.join(','),await p.locator('.mlv-room-bound-specialty [role=status]').allTextContents());
      await p.screenshot({path:join(out,kind+'-error.png')});
      throw err;
    } finally {await p.close();}
  }
  assert.deepEqual(report.errors,[]);
  report.passed=true;
} finally {
  try {await browser?.close();} finally {await server.close();}
  writeFileSync(join(out,'results.json'),JSON.stringify(report,null,2));
}
