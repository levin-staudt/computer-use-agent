import type { BrowserWindow } from 'electron'

// Exercise both locales without a paid request or a microphone prompt.
export async function checkInterface(win: BrowserWindow) {
  const contents = win.webContents
  const result = await contents.executeJavaScript(`(async () => {
    const wait = () => new Promise(resolve => setTimeout(resolve,130))
    const get = selector => document.querySelector(selector)
    const click = async selector => { const el=get(selector); if(!el) throw Error(selector);el.click();await wait() }
    const fit = async () => {
      for(let i=0;i<12 && (document.body.scrollHeight>innerHeight+1 || innerHeight>get('#root').offsetHeight+2);i++) await wait()
      if(document.body.scrollHeight>innerHeight+1 || document.body.scrollWidth>innerWidth+1)
        throw Error('Overflow ' + innerWidth + '×' + innerHeight + ' / ' + document.body.scrollHeight)
    }
    await document.fonts.ready
    await wait()
    if(typeof window.glide.start!=='function' || typeof window.require!=='undefined') throw Error('Unsafe bridge')
    if(get('[data-action=back]')) await click('[data-action=back]')
    const original=document.documentElement.lang
    for(const lang of ['en','de',original]){
      await click('[data-action=settings]')
      await click('[data-lang='+lang+']')
      await fit()
      await click('[data-action=back]')
      await fit()
      if(document.documentElement.lang!==lang || get('.scope span').textContent!==(lang==='en'?'Choose app':'App wählen')) throw Error('Wrong locale')
      if(innerWidth>432 || innerHeight>175) throw Error('Idle surface too large '+innerWidth+' × '+innerHeight)
      for(const button of document.querySelectorAll('.controls button')){
        if(button.scrollWidth>button.clientWidth+1) throw Error('Clipped control '+button.textContent)
      }
      await click('[data-mode=guide]')
      if(get('.modes [aria-pressed=true]').dataset.mode!=='guide') throw Error('Guide mode')
      await click('[data-mode=drive]')
      if(get('.modes [aria-pressed=true]').dataset.mode!=='drive') throw Error('Drive mode')
      await click('.scope')
      await fit()
      await click('[data-action=back]')
    }
    const info=await window.glide.settings()
    if(info.gateway && info.hasKey){
      await click('.live')
      await fit()
      await click('.approval button')
      if(get('.approval'))throw Error('Live consent stayed open')
      await fit()
    }
    if(innerHeight>175) throw Error('Window did not shrink')
    return [innerWidth,innerHeight]
  })()`)
  console.log('Glide English / Deutsch', result)
}
