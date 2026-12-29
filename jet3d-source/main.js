import {start} from './jet.js';
const hero=document.querySelector('.hero'), c=document.getElementById('jet3d'), root=document.documentElement;
const calm=matchMedia('(prefers-reduced-motion:reduce)').matches;
try{
  const j=start(c,{still:calm}); let t=0,last=0,seen=true,raf=0;
  const paint=()=>{j.draw(t); c.classList.add('on')};
  if(calm){paint(); new ResizeObserver(paint).observe(c)}
  else{
    const tick=n=>{raf=0; if(!seen||document.hidden)return; if(last)t+=Math.min(.05,(n-last)/1000); last=n; if(c.clientWidth)paint(); go()};
    const go=()=>{if(!raf)raf=requestAnimationFrame(tick)};
    new IntersectionObserver(e=>{seen=e[0].isIntersecting; last=0; if(seen)go()}).observe(hero);
    document.addEventListener('visibilitychange',()=>{last=0; if(!document.hidden)go()});
    hero.addEventListener('pointermove',e=>{if(e.pointerType==='mouse'){const b=hero.getBoundingClientRect(); j.mouse.x=(e.clientX-b.left)/b.width*2-1; j.mouse.y=(e.clientY-b.top)/b.height*2-1}});
    hero.addEventListener('pointerleave',()=>{j.mouse.x=j.mouse.y=0});
    hero.addEventListener('click',e=>{if(!e.target.closest('a')&&t>j.END){t=0; dispatchEvent(new Event('jet-replay'))}}); // click the jet to watch it again
    go()
  }
  window.__jet={at:x=>{t=x;j.draw(x);c.classList.add('on')},stop:()=>{seen=false},END:j.END,info:j.info};
  c.addEventListener('webglcontextlost',()=>root.classList.add('no3d'));
}catch(e){root.classList.add('no3d')}
