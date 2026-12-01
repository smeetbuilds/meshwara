import { expect, test, type Locator } from '@playwright/test'

async function changeRange(range: Locator, value: number) {
  const slider = range.locator('input[type="range"]')
  await slider.evaluate((element,next)=>{
    const setter=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value')?.set
    if(!setter)throw Error('Input value setter unavailable')
    setter.call(element,String(next))
    element.dispatchEvent(new Event('input',{bubbles:true}))
    element.dispatchEvent(new Event('change',{bubbles:true}))
  },value)
}

test('benchmark lighting preserves camera and exposure controls',async({page},testInfo)=>{
  test.skip(!['desktop-chromium','mobile-chromium'].includes(testInfo.project.name))
  test.setTimeout(60000)
  await page.emulateMedia({reducedMotion:'reduce'})
  const errors:string[]=[]
  page.on('pageerror',e=>errors.push(e.message))
  await page.goto('/assets/croissant-study')
  const canvas=page.locator('.detail-stage .asset-canvas canvas')
  await expect(canvas).toBeVisible()
  await expect.poll(async()=>canvas.evaluate(el=>{
    const c=el as HTMLCanvasElement
    const gl=c.getContext('webgl2')
    return c.width>100&&c.height>100&&!!gl&&!gl.isContextLost()
  }),{timeout:15000}).toBe(true)
  // Poll until real geometry is visible, not only a mounted canvas.
  const capture=async()=>canvas.screenshot({animations:'disabled'})
  await expect.poll(async()=>{
    const png=await capture()
    return page.evaluate(async b64=>{
      const im=await createImageBitmap(new Blob([Uint8Array.from(atob(b64),c=>c.charCodeAt(0))],{type:'image/png'}))
      const c=document.createElement('canvas');c.width=64;c.height=64
      const ctx=c.getContext('2d')!;ctx.drawImage(im,0,0,64,64);im.close()
      const data=ctx.getImageData(0,0,64,64).data
      let count=0
      const bg=(3*64+3)*4
      for(let y=12;y<52;y++)for(let x=10;x<54;x++){
        const i=(y*64+x)*4
        if(Math.abs(data[i]-data[bg])+Math.abs(data[i+1]-data[bg+1])+Math.abs(data[i+2]-data[bg+2])>65)count++
      }
      return count
    },png.toString('base64'))
  },{timeout:20000}).toBeGreaterThan(70)
  for(const [label,value] of [['Camera zoom',1.20],['Field of view',40],['Exposure',.78]] as const){
    const range=page.locator('label.playground-range').filter({hasText:label})
    const before=await capture()
    await changeRange(range,value)
    await expect(range.locator('input')).toHaveValue(String(value))
    await expect.poll(async()=>!(await capture()).equals(before),{timeout:10000}).toBe(true)
  }
  await expect(page.locator('.scene-error')).toHaveCount(0)
  expect(errors).toEqual([])
})
