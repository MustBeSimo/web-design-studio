import {createCinematicRuntime,mountProximity,clamp} from '../runtime/index.mjs';
import {createStudioTunnel} from './studio-tunnel.mjs';
const runtime=createCinematicRuntime(document);
const tunnel=createStudioTunnel(document.querySelector('#studio-tunnel'),{wake:()=>runtime.wake()});
// The portal uses the existing runtime's read/write phases, never another clock.
const hero=document.querySelector('.hero-stage')?.closest('.hero');
const stage=hero?.querySelector('.hero-stage');
const portal=hero?.querySelector('.portal-window');
const scene=hero?.querySelector('.hero-feature');
const opening=hero?.querySelector('.hero-opening');
const heroCopy=hero?.querySelector('.hero-copy');
const caption=hero?.querySelector('.feature-caption');
const portalMedia=matchMedia('(min-width:1025px) and (pointer:fine) and (prefers-reduced-motion:no-preference)');
let heroRect=null,stageRect=null,headerHeight=76,portalProgress=0,portalEnabled=false;
// Trackpads can easily emit several hundred pixels from one light gesture. Give
// the opening a deliberate runway before the arch takes over, while keeping the
// reveal itself on the same base travel so its later pacing stays unchanged.
const portalEntryBuffer=640;
hero?.style.setProperty('--portal-entry-buffer',portalEntryBuffer+'px');
function setPortalMode(){
 if(!hero)return;
 const enabled=portalMedia.matches&&!paused;
 if(enabled===portalEnabled)return;
 portalEnabled=enabled;hero.classList.toggle('portal-enabled',enabled);
 if(!enabled){portal.style.cssText='';scene.style.cssText='';opening.style.cssText='';heroCopy.style.cssText='';caption.style.cssText='';scene.inert=false;opening.inert=false;}
 runtime.refresh();
}
portalMedia.addEventListener('change',setPortalMode);
// Keyboard users can enter the scene without scrolling a hidden link into a mask.
hero?.addEventListener('focusin',()=>runtime.wake());
hero?.addEventListener('focusout',()=>runtime.wake());
const entries=[...document.querySelectorAll('[data-gallery-preview]')].map(el=>{
 const video=el.querySelector('video');video.muted=true;video.loop=true;video.playsInline=true;
 const target=runtime.track(el,{radius:110});mountProximity(el,runtime,{variant:'depth',strength:9,radius:110});
 const entry={el,video,target,rect:null,wanted:false,failed:false,token:0};
 video.addEventListener('playing',()=>{if(entry.wanted)video.classList.add('is-playing');else video.pause();});
 video.addEventListener('error',()=>{entry.failed=true;video.classList.remove('is-playing');});
 el.addEventListener('focusin',()=>runtime.wake());el.addEventListener('focusout',()=>runtime.wake());
 return entry;
});
let paused=false;
const motionToggles=[...document.querySelectorAll('[data-gallery-pause]')];
for(const button of motionToggles){button.hidden=false;button.addEventListener('click',()=>{paused=!paused;for(const control of motionToggles){control.textContent=paused?'Resume motion':'Pause motion';control.setAttribute('aria-pressed',String(paused));}runtime.setQuality(paused?'static':'auto');setPortalMode();runtime.wake();});}
setPortalMode();
const artVideo=document.querySelector('[data-art-video]');
const artEntry=artVideo?{el:artVideo,video:artVideo,wanted:false,failed:false,token:0}:null;
if(artEntry){artEntry.el.dataset.galleryPreview=matchMedia('(max-width:768px), (pointer:coarse)').matches?'assets/brand/renaissance-h3-15s-mobile.mp4':'assets/brand/renaissance-h3-15s.mp4';artVideo.addEventListener('playing',()=>{if(artEntry.wanted)artVideo.classList.add('is-playing');else artVideo.pause();});artVideo.addEventListener('error',()=>{artEntry.failed=true;artVideo.classList.remove('is-playing');});}
const stickers=[...document.querySelectorAll('[data-sticker]')].map(el=>({el,visual:el.querySelector('[data-sticker-motion]'),rect:null}));
let artRect=null,stickerTime=0;
function playback(entry,wanted){
 if(entry.wanted===wanted)return;entry.wanted=wanted;const token=++entry.token;
 if(!wanted){entry.video.pause();entry.video.classList.remove('is-playing');return;}
 if(entry.failed)return;
 if(!entry.video.getAttribute('src'))entry.video.src=entry.el.dataset.galleryPreview;
 entry.video.play().then(()=>{if(token!==entry.token&&!entry.wanted)entry.video.pause();}).catch(()=>{if(token===entry.token){entry.failed=true;entry.video.classList.remove('is-playing');}});
}
const headings=[...document.querySelectorAll('.section-head,.end,.intro')];
let headingRects=[],headingRoom=0;
runtime.read(()=>{for(const e of entries)e.rect=e.el.getBoundingClientRect();headingRects=headings.map(el=>el.getBoundingClientRect());headingRoom=Math.max(0,document.documentElement.scrollHeight-innerHeight-scrollY);for(const e of stickers)e.rect=e.el.getBoundingClientRect();artRect=artVideo?.getBoundingClientRect();if(hero){heroRect=hero.getBoundingClientRect();stageRect=stage.getBoundingClientRect();headerHeight=document.querySelector('.site-head').getBoundingClientRect().height;}});
runtime.subscribe(s=>{
 const allowed=s.visible&&!s.reducedMotion&&!paused;
 if(hero&&portalEnabled){
  const travel=Math.max(1,heroRect.height-stageRect.height);
  // Give the first reveal more wheel travel; preserve the later choreography's pace.
  const baseTravel=Math.max(1,travel-portalEntryBuffer);
  const entryEnd=baseTravel*.45+portalEntryBuffer;
  const distance=Math.max(0,headerHeight-heroRect.top);
  portalProgress=clamp(distance<entryEnd?distance/entryEnd*.45:(distance-portalEntryBuffer)/baseTravel);
  const reveal=clamp((portalProgress-.2)/.5),ease=reveal**2.6;
  const w=stageRect.width,h=stageRect.height;
  const k=1+(Math.max(w/160*2.6,h/220*3)-1)*ease;
  const x=w*(.84-.34*ease)-80*k,y=h*(.61-.11*ease)-110*k;
  portal.style.transform=`translate3d(${x}px,${y}px,0) scale(${k})`;
  portal.style.opacity=String(clamp(reveal*12));
  if(scene.style.width!==w+'px')scene.style.width=w+'px';
  if(scene.style.height!==h+'px')scene.style.height=h+'px';
  scene.style.transform=`scale(${1/k}) translate3d(${-x}px,${-y}px,0)`;
  caption.style.opacity=String(clamp((reveal-.72)/.28));
  heroCopy.style.opacity=String(1-clamp((reveal-.2)/.24));
  // Keep essential opening copy available; only the overlaid scene enters the tab order.
  scene.inert=reveal<.99;
  opening.inert=reveal>=.44;
 }
 if(artEntry)playback(artEntry,Boolean(allowed&&artRect.bottom>0&&artRect.top<innerHeight&&(!portalEnabled||portalProgress<.7)));
 let animateStickers=false;
 if(allowed)stickerTime+=s.delta;
 stickers.forEach((entry,i)=>{const active=allowed&&entry.rect.bottom>0&&entry.rect.top<innerHeight;animateStickers||=active;entry.visual.style.transform=active?`translateY(${Math.sin(stickerTime*1.2+i)*4}px) rotate(${Math.sin(stickerTime*.75+i)*4}deg)`:'none';});
 const visible=entries.filter(e=>e.rect.bottom>70&&e.rect.top<innerHeight&&e.rect.width>0);
 let chosen=null;
 if(allowed){
  chosen=visible.find(e=>e.el.contains(document.activeElement));
  if(!chosen&&s.pointer.active)chosen=visible.filter(e=>!e.el.hasAttribute('data-autopreview')&&e.target.current.amount>.08).sort((a,b)=>a.target.current.distance-b.target.current.distance)[0];
  if(!chosen&&s.coarsePointer)chosen=visible.filter(e=>!e.el.hasAttribute('data-autopreview')&&e.rect.top<innerHeight*.7&&e.rect.bottom>innerHeight*.3).sort((a,b)=>Math.abs((a.rect.top+a.rect.bottom)/2-innerHeight/2)-Math.abs((b.rect.top+b.rect.bottom)/2-innerHeight/2))[0];
 }
 for(const e of entries){
  const behindPortal=portalEnabled&&scene?.contains(e.el)&&portalProgress<=.2;
  playback(e,Boolean(allowed&&!behindPortal&&visible.includes(e)&&(e===chosen||e.el.hasAttribute('data-autopreview'))));
  const media=e.el.querySelector('.gallery-media');
  if(media){const offset=allowed?clamp((innerHeight/2-(e.rect.top+e.rect.height/2))/innerHeight,-1,1)*22:0;media.style.transform=`translate3d(0,${offset}px,0) scale(${allowed?1.055:1})`;}
 }
 // Fade from 60% of the viewport, or from the highest point a heading can still reach, so a closing heading reaches full opacity.
 headings.forEach((el,i)=>{const r=headingRects[i],start=Math.max(innerHeight*.6,r.top-headingRoom),p=allowed?clamp((r.top-start)/(innerHeight*.4)):0;el.style.opacity=String(1-p*.45);});
 const art=document.querySelector('.studio-art-plane');if(art)art.style.transform=allowed?`translate3d(${s.pointer.active&&!s.coarsePointer?(s.pointer.x/innerWidth-.5)*12:0}px,${Math.min(s.scroll.y,600)*.03}px,0)`:'none';
 const progress=document.querySelector('.site-head .progress');if(progress)progress.style.transform=`scaleX(${s.scroll.progress})`;
 const tunnelActive=tunnel?.render(s,heroRect?clamp((innerHeight-heroRect.bottom)/250):0,paused);
 return animateStickers||tunnelActive;
});
addEventListener('pagehide',event=>{for(const e of entries)playback(e,false);if(artEntry)playback(artEntry,false);if(!event.persisted)tunnel?.dispose();});
document.addEventListener('visibilitychange',()=>{if(document.hidden){for(const e of entries)playback(e,false);if(artEntry)playback(artEntry,false);}else runtime.wake();});
addEventListener('pageshow',()=>runtime.refresh());

const directory=document.querySelector('.studio-directory');
if(directory){
 const summary=directory.querySelector('summary');
 directory.addEventListener('click',e=>{
  const link=e.target.closest('a[href^="#"]');
  if(!link||e.button!==0||e.metaKey||e.ctrlKey||e.shiftKey||e.altKey)return;
  const target=document.getElementById(link.hash.slice(1));
  if(!target)return;
  e.preventDefault();
  directory.open=false;
  // Search may have removed this collection from layout. Restore it before anchoring.
  if(target.hidden&&search){search.value='';search.dispatchEvent(new Event('input',{bubbles:true}));}
  if(!target.hasAttribute('tabindex')){target.tabIndex=-1;target.addEventListener('blur',()=>target.removeAttribute('tabindex'),{once:true});}
  location.hash=link.hash;
  target.focus({preventScroll:true});
  target.scrollIntoView({block:'start',behavior:'instant'});
  runtime.refresh();
 });
 document.addEventListener('keydown',e=>{if(e.key==='Escape'&&directory.open){directory.open=false;summary.focus();}});
 document.addEventListener('click',e=>{if(!directory.contains(e.target))directory.open=false;});
 // A null relatedTarget can precede link activation in browsers that don't focus
 // clicked links. Let the click/outside-click handler finish that interaction.
 directory.addEventListener('focusout',e=>{if(e.relatedTarget&&!directory.contains(e.relatedTarget))directory.open=false;});
}

const picker=document.querySelector('.agent-picker');
if(picker){picker.hidden=false;picker.addEventListener('click',e=>{const button=e.target.closest('[data-agent]');if(!button)return;for(const option of picker.querySelectorAll('button'))option.setAttribute('aria-pressed',String(option===button));const agent=button.dataset.agent;document.querySelector('#install-command').textContent='npx skills add MustBeSimo/web-design-studio'+(agent?' --agent '+agent:'');document.querySelector('#agent-install-note').textContent=agent?`Install for ${button.textContent} in this project.`:'The installer lets you choose from its supported coding agents.';runtime.refresh();});}
const search=document.querySelector('#project-search');
if(search){
 document.querySelector('.project-toolbar').hidden=false;
 const cards=[...document.querySelectorAll('.project-card')];
 search.addEventListener('input',()=>{
  const query=search.value.trim().toLowerCase();let total=0;
  for(const card of cards){card.hidden=!`${card.dataset.project} ${card.textContent}`.toLowerCase().includes(query);if(!card.hidden)total++;}
  for(const id of ['flagships','worlds']){const section=document.getElementById(id);const count=section.querySelectorAll('.project-card:not([hidden])').length;section.hidden=count===0;document.querySelector(`[data-count-for="${id}"]`).textContent=`${count} project${count===1?'':'s'}`;}
  document.getElementById('project-result-count').textContent=`${total} project${total===1?'':'s'}`;
  document.querySelector('.project-empty').hidden=total>0;
  runtime.refresh();
 });
 document.querySelectorAll('.project-prompt').forEach(el=>el.addEventListener('toggle',()=>runtime.refresh()));
}
