import * as pdfjsLib from 'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.min.mjs';

pdfjsLib.GlobalWorkerOptions.workerSrc =
  'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.worker.min.mjs';

const params = new URLSearchParams(location.search);
const pdfUrl = params.get('file');
const title = params.get('title') || 'Educational PDF Reader';
const $ = id => document.getElementById(id);

let pdfDoc = null;
let currentPage = 1;
let scale = 1;
let pageText = [];
let matches = [];
let matchIndex = -1;
let pageObserver = null;
let pageViews = [];
let renderToken = 0;

$('docTitle').textContent = title;

function setStatus(s){ $('status').textContent = s; }
function showMessage(s){ $('message').textContent = s; $('message').hidden = false; }
function hideMessage(){ $('message').hidden = true; }

function getScaleForWidth(pageNo=currentPage){
  const width = Math.max(240, $('viewer').clientWidth - 34);
  return Math.min(2.5, width / pdfDoc.getPage(pageNo).then ? 1 : 1);
}

async function calculateFitWidth(pageNo=currentPage){
  const page = await pdfDoc.getPage(pageNo);
  const base = page.getViewport({scale:1});
  return Math.max(0.4, Math.min(3, ($('viewer').clientWidth - 24) / base.width));
}

async function renderOnePage(pageNo, token=renderToken){
  const view = pageViews[pageNo-1];
  if (!view || !pdfDoc || token !== renderToken) return;
  if (view.rendering) return view.rendering;
  view.rendering = (async()=>{
    const page = await pdfDoc.getPage(pageNo);
    if(token !== renderToken) return;
    const viewport = page.getViewport({scale});
    // Render above CSS pixel density for crisp zoom on high-density phone screens.
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d', {alpha:false});
    canvas.width = Math.ceil(viewport.width * dpr);
    canvas.height = Math.ceil(viewport.height * dpr);
    canvas.style.width = `${viewport.width}px`;
    canvas.style.height = `${viewport.height}px`;
    view.wrap.replaceChildren(canvas);
    view.wrap.style.width = `${viewport.width}px`;
    view.wrap.style.height = `${viewport.height}px`;
    await page.render({
      canvasContext: context,
      viewport,
      transform: [dpr,0,0,dpr,0,0]
    }).promise;
    if(token === renderToken) view.renderedScale = scale;
  })().finally(()=>{view.rendering=null;});
  return view.rendering;
}

function observePages(){
  if(pageObserver) pageObserver.disconnect();
  pageObserver = new IntersectionObserver(entries=>{
    for(const entry of entries){
      if(entry.isIntersecting){
        const n = Number(entry.target.dataset.page);
        renderOnePage(n).catch(err=>console.error(err));
        currentPage = n;
        $('pageNumber').value = n;
        $('thumbs').querySelectorAll('.thumb').forEach((el,i)=>el.classList.toggle('selected',i+1===n));
      }
    }
  },{root:$('viewer'),rootMargin:'900px 0px'});
  pageViews.forEach(v=>pageObserver.observe(v.wrap));
}

async function buildContinuousPages(){
  const root=$('pages');
  root.replaceChildren();
  pageViews=[];
  const frag=document.createDocumentFragment();
  for(let n=1;n<=pdfDoc.numPages;n++){
    const page=await pdfDoc.getPage(n);
    const vp=page.getViewport({scale});
    const wrap=document.createElement('section');
    wrap.className='page-wrap page-placeholder';
    wrap.dataset.page=String(n);
    wrap.setAttribute('aria-label',`Page ${n}`);
    wrap.style.width=`${vp.width}px`;
    wrap.style.height=`${vp.height}px`;
    const label=document.createElement('span');
    label.className='page-label';
    label.textContent=String(n);
    wrap.append(label);
    pageViews.push({wrap,rendering:null,renderedScale:0});
    frag.append(wrap);
  }
  root.append(frag);
  observePages();
  // Render the first few pages immediately; remaining pages render as the user scrolls.
  for(let n=1;n<=Math.min(3,pdfDoc.numPages);n++) await renderOnePage(n);
  setStatus(`${pdfDoc.numPages} pages · Scroll to read`);
}

async function rerenderAllPages(){
  if(!pdfDoc) return;
  const token=++renderToken;
  const viewer=$('viewer');
  const oldScroll=viewer.scrollTop;
  if(pageObserver) pageObserver.disconnect();
  for(let i=0;i<pageViews.length;i++){
    const page=await pdfDoc.getPage(i+1);
    const vp=page.getViewport({scale});
    const wrap=pageViews[i].wrap;
    wrap.style.width=`${vp.width}px`;
    wrap.style.height=`${vp.height}px`;
    wrap.classList.add('page-placeholder');
    pageViews[i].renderedScale=0;
    pageViews[i].rendering=null;
    const label=wrap.querySelector('.page-label');
    if(label) wrap.replaceChildren(label);
  }
  observePages();
  viewer.scrollTop=oldScroll;
  // Re-render pages near the current reading position at the new zoom.
  const start=Math.max(1,currentPage-1);
  for(let n=start;n<=Math.min(pdfDoc.numPages,currentPage+2);n++) await renderOnePage(n,token);
}

async function goToPage(pageNo){
  if(!pdfDoc) return;
  currentPage=Math.max(1,Math.min(pdfDoc.numPages,Number(pageNo)||1));
  const wrap=pageViews[currentPage-1]?.wrap;
  if(wrap){
    wrap.scrollIntoView({behavior:'smooth',block:'start'});
    await renderOnePage(currentPage);
  }
  $('pageNumber').value=currentPage;
  $('thumbs').querySelectorAll('.thumb').forEach((el,i)=>el.classList.toggle('selected',i+1===currentPage));
}

async function renderThumbnails(){
  const root=$('thumbs'); root.replaceChildren();
  for(let n=1;n<=pdfDoc.numPages;n++){
    const page=await pdfDoc.getPage(n);
    const vp=page.getViewport({scale:0.16});
    const c=document.createElement('canvas'),ctx=c.getContext('2d');
    c.width=Math.ceil(vp.width);c.height=Math.ceil(vp.height);
    await page.render({canvasContext:ctx,viewport:vp}).promise;
    const b=document.createElement('button');
    b.className='thumb'+(n===1?' selected':'');
    const label=document.createElement('span');label.textContent=`Page ${n}`;
    b.append(c,label);b.addEventListener('click',()=>goToPage(n));
    root.append(b);
  }
}

async function renderOutline(){
  const root=$('outline');root.replaceChildren();
  const outline=await pdfDoc.getOutline();
  if(!outline?.length){root.textContent='No table of contents is embedded in this PDF.';return;}
  async function add(items,depth=0){
    for(const item of items){
      const a=document.createElement('a');
      a.href='#';a.style.paddingLeft=(8+depth*12)+'px';a.textContent=item.title;
      a.addEventListener('click',async e=>{
        e.preventDefault();
        if(item.dest){
          const dest=typeof item.dest==='string'?await pdfDoc.getDestination(item.dest):item.dest;
          if(dest?.[0]) await goToPage((await pdfDoc.getPageIndex(dest[0]))+1);
        }
      });
      root.append(a);
      if(item.items?.length) await add(item.items,depth+1);
    }
  }
  await add(outline);
}

async function buildTextIndex(){
  pageText=[];
  for(let n=1;n<=pdfDoc.numPages;n++){
    const p=await pdfDoc.getPage(n),c=await p.getTextContent();
    pageText.push(c.items.map(x=>x.str).join(' '));
  }
}

async function search(term,direction=1){
  term=term.trim().toLowerCase();
  if(!term){$('findStatus').textContent='';return;}
  if(!pageText.length){$('findStatus').textContent='Preparing search…';await buildTextIndex();}
  matches=[];
  pageText.forEach((txt,i)=>{
    let from=0,at;
    while((at=txt.toLowerCase().indexOf(term,from))!==-1){matches.push(i+1);from=at+term.length;}
  });
  if(!matches.length){$('findStatus').textContent='No matches';return;}
  matchIndex=(matchIndex+direction+matches.length)%matches.length;
  await goToPage(matches[matchIndex]);
  $('findStatus').textContent=`Match ${matchIndex+1} of ${matches.length} · page ${matches[matchIndex]}`;
}

$('prev').onclick=()=>goToPage(currentPage-1);
$('next').onclick=()=>goToPage(currentPage+1);
$('pageNumber').onchange=()=>goToPage($('pageNumber').value);
$('zoom').onchange=async()=>{
  if(!pdfDoc)return;
  const v=$('zoom').value;
  scale=v==='page-width'?await calculateFitWidth():Number(v);
  await rerenderAllPages();
};
$('zoomIn').onclick=async()=>{
  if(!pdfDoc)return;
  scale=Math.min(3,Math.round((scale+0.15)*100)/100);
  $('zoom').value='';
  await rerenderAllPages();
};
$('zoomOut').onclick=async()=>{
  if(!pdfDoc)return;
  scale=Math.max(0.4,Math.round((scale-0.15)*100)/100);
  $('zoom').value='';
  await rerenderAllPages();
};
$('fullScreen').onclick=async()=>{
  try{
    // Fullscreen the whole document, not only the PDF canvas, so the
    // header, zoom controls and page navigation remain available.
    if(!document.fullscreenElement){
      await document.documentElement.requestFullscreen?.();
    }else{
      await document.exitFullscreen?.();
    }
  }catch(err){
    console.error('Fullscreen request failed:', err);
    setStatus('Fullscreen is not supported by this browser');
  }
};
document.addEventListener('fullscreenchange',()=>{
  $('fullScreen').textContent = document.fullscreenElement ? 'Exit full screen' : 'Full screen';
});
$('searchBtn').onclick=()=>{
  $('searchbar').hidden=!$('searchbar').hidden;
  if(!$('searchbar').hidden)$('findText').focus();
};
$('findNext').onclick=()=>search($('findText').value,1);
$('findPrev').onclick=()=>search($('findText').value,-1);
$('findText').addEventListener('keydown',e=>{if(e.key==='Enter')search(e.target.value,1);});
$('sidebarBtn').onclick=()=>$('sidebar').classList.toggle('hidden');
$('outlineBtn').onclick=()=>{
  $('sidebar').classList.remove('hidden');$('thumbs').hidden=true;$('outline').hidden=false;
  $('thumbTab').classList.remove('active');$('outlineTab').classList.add('active');
};
$('thumbTab').onclick=()=>{
  $('thumbs').hidden=false;$('outline').hidden=true;
  $('thumbTab').classList.add('active');$('outlineTab').classList.remove('active');
};
$('outlineTab').onclick=()=>{
  $('thumbs').hidden=true;$('outline').hidden=false;
  $('thumbTab').classList.remove('active');$('outlineTab').classList.add('active');
};


// Floating reader controls auto-hide while reading, then reappear on upward scroll,
// pointer movement near the top edge, or a tap near the top of the screen.
let controlsTimer = null;
let lastScrollTop = 0;
let controlsPinned = false;

function showControls(pin=false){
  document.body.classList.remove('controls-hidden');
  if(pin) controlsPinned = true;
  clearTimeout(controlsTimer);
  if(!controlsPinned){
    controlsTimer = setTimeout(()=>{
      if(document.activeElement && ['INPUT','SELECT','TEXTAREA'].includes(document.activeElement.tagName)) return;
      document.body.classList.add('controls-hidden');
    }, 2800);
  }
}
function hideControls(){
  if(controlsPinned) return;
  clearTimeout(controlsTimer);
  document.body.classList.add('controls-hidden');
}
function releaseControls(){
  controlsPinned = false;
  showControls(false);
}
$('controlsReveal').addEventListener('pointerenter',()=>showControls());
document.addEventListener('pointermove',e=>{ if(e.clientY < 18 || e.clientY > window.innerHeight-24) showControls(); },{passive:true});
document.addEventListener('touchstart',e=>{ if(e.touches[0]?.clientY < 75 || e.touches[0]?.clientY > window.innerHeight-85) showControls(); },{passive:true});
$('viewer').addEventListener('scroll',()=>{
  const now=$('viewer').scrollTop;
  if(now < lastScrollTop-8) showControls();
  else if(now > lastScrollTop+8) hideControls();
  lastScrollTop=now;
},{passive:true});
document.querySelectorAll('.toolbar,.reader-footer').forEach(el=>{
  el.addEventListener('pointerdown',()=>showControls(true));
  el.addEventListener('focusin',()=>showControls(true));
  el.addEventListener('focusout',()=>{
    setTimeout(()=>{
      if(!document.querySelector('.toolbar :focus,.reader-footer :focus')) releaseControls();
    },150);
  });
});
document.addEventListener('keydown',e=>{
  if(e.key==='Escape'){releaseControls();return;}
  if(['+','=','-','ArrowUp','ArrowDown','PageUp','PageDown'].includes(e.key)) showControls();
});
document.addEventListener('pointerdown',e=>{
  if(!e.target.closest('.toolbar,.reader-footer') && e.clientY>150) releaseControls();
},{passive:true});
showControls();

if(!pdfUrl){
  showMessage('No PDF supplied. Open this reader using a book link from the library.');
}else{
  try{
    setStatus('Loading PDF…');
    const task=pdfjsLib.getDocument({url:pdfUrl,withCredentials:false,disableAutoFetch:false});
    pdfDoc=await task.promise;
    $('pageCount').textContent=pdfDoc.numPages;
    hideMessage();
    await buildContinuousPages();
    renderThumbnails().catch(()=>{});
    renderOutline().catch(()=>{});
    window.addEventListener('resize',()=>{
      if($('zoom').value==='page-width'){
        calculateFitWidth().then(v=>{scale=v;rerenderAllPages();});
      }
    });
  }catch(err){
    showMessage('Unable to open this PDF. Check that its URL is public and the PDF host allows CORS. Details: '+err.message);
    setStatus('PDF loading failed');
  }
}
