import {chromium} from 'playwright-core'
import {serve} from '../backend/server.mjs'
import {mkdir} from 'node:fs/promises'
import assert from 'node:assert/strict'
const server=await serve({port:0})
let browser
try{
  await mkdir('artifacts',{recursive:true})
  browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-unsafe-swiftshader','--disable-background-timer-throttling']})
  const page=await browser.newPage({viewport:{width:1440,height:900}})
  const errors=[]
  page.on('pageerror',e=>{errors.push(e.message);console.error(e.message)})
  page.on('console',m=>{if(m.type()==='error')console.log(m.text().slice(0,180))})
  page.setDefaultTimeout(12000)
  await page.goto('http://127.0.0.1:'+server.address().port)
  await page.waitForSelector('.play')
  await page.waitForTimeout(2400)
  console.log('actors',await page.locator('.actor').allTextContents())
  await page.screenshot({path:'artifacts/theater.png'})
  await page.waitForFunction(()=>document.querySelectorAll('.actor').length===4)
  await page.getByTitle('次のイベント').click()
  await page.locator('.events button').first().click()
  assert.match(await page.getByRole('dialog').innerText(),/event/)
  await page.keyboard.press('Escape')
  await page.locator('.director>button').click()
  await page.locator('.menu button').last().click()
  await page.waitForSelector('text=よし、フォームに命を吹き込みます！')
  await page.getByLabel('再生速度').selectOption('5')
  await page.getByTitle('最初から').click()
  await page.locator('.play').click()
  await page.waitForTimeout(800)
  await page.locator('.play').click()
  assert.ok(Number(await page.getByLabel('再生位置').inputValue())>0)
  await page.locator('.project>button').click()
  await page.locator('.menu button').last().click()
  await page.waitForSelector('text=検索をもっと速くしましょう。')
  await page.setViewportSize({width:390,height:844})
  await page.waitForTimeout(650)
  await page.screenshot({path:'artifacts/mobile.png'})
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=390))
  assert.deepEqual(errors,[])
  console.log('WebGL, seeking, evidence, direction, speed, cases, mobile layout OK')
}finally{await browser?.close();server.close()}
