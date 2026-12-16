import * as pdfjsLib from 'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.min.mjs';

pdfjsLib.GlobalWorkerOptions.workerSrc =
  'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.worker.min.mjs';

const $ = id => document.getElementById(id);
const params = new URLSearchParams(location.search);
const pdfUrl = params.get('file');
const title = params.get('title') || 'Educational PDF Reader';

$('docTitle').textContent = title;

let pdfDoc = null;
let currentPage = 1;
let scale = 1;
let rotation = 0;
let pageViews = [];
let pageObserver = null;
let renderToken = 0;
let textIndex = null;
let searchMatches = [];
let searchMatchIndex = -1;
let controlsTimer = null;
let lastScrollTop = 0;
let toastTimer = null;

const isMobile = () => matchMedia('(max-width:900px)').matches;
const clamp = (n,min,max) => Math.max(min,Math.min(max,n));

function status(message){ $('status').textContent = message; }
function toast(message){
  const el = $('toast');
  el.textContent = message;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(()=>el.classList.remove('show'),2200);
}
function showMessage(message){
  $('message').textContent = message;
  $('message').hidden = false;
}
function hideMessage(){ $('message').hidden = true; }
function pageViewport(page, zoom=scale){
  return page.getViewport({scale:zoom, rotation});
}
function viewerWidth(){ return Math.max(240, $('viewer').clientWidth - (isMobile()?12:38)); }

async function fitWidth(){
  if(!pdfDoc) return;
  const page = await pdfDoc.getPage(currentPage);
  const base = page.getViewport({scale:1,rotation});
  scale = clamp(viewerWidth()/base.width,.35,3);
  $('zoom').value = 'page-width';
  await rerenderPages();
}
async function fitPage(){
  if(!pdfDoc) return;
  const page = await pdfDoc.getPage(currentPage);
  const base = page.getViewport({scale:1,rotation});
  const width = viewerWidth();
  const height = Math.max(240,$('viewer').clientHeight - 150);
  scale = clamp(Math.min(width/base.width,height/base.height),.35,3);
  $('zoom').value = 'page-fit';
  await rerenderPages();
}
function updateZoomSelect(){
  const options = [...$('zoom').options].map(o=>o.value);
  const closest = String(Math.round(scale*100)/100);
  $('zoom').value = options.includes(closest) ? closest : '';
}

async function renderPage(pageNo, token=renderToken){
  const view = pageViews[pageNo-1];
  if(!view || !pdfDoc || token !== renderToken) return;
  if(view.rendering) return view.rendering;

  view.rendering = (async()=>{
    const page = await pdfDoc.getPage(pageNo);
    if(token !== renderToken) return;
    const viewport = pageViewport(page);
    const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d',{alpha:false});
    canvas.width = Math.ceil(viewport.width*dpr);
    canvas.height = Math.ceil(viewport.height*dpr);
    canvas.style.width = `${viewport.width}px`;
    canvas.style.height = `${viewport.height}px`;
    view.wrap.replaceChildren(canvas,view.label);
    view.wrap.style.width = `${viewport.width}px`;
    view.wrap.style.height = `${viewport.height}px`;
    await page.render({
      canvasContext:context,viewport,
      transform:dpr===1?null:[dpr,0,0,dpr,0,0]
    }).promise;
    if(token===renderToken) view.renderedScale=scale;
  })().catch(err=>{
    console.error('Page rendering error:',err);
    toast(`Could not render page ${pageNo}`);
  }).finally(()=>{view.rendering=null;});
  return view.rendering;
}

function updateCurrentPage(pageNo){
  currentPage = clamp(pageNo,1,pdfDoc?.numPages || 1);
  $('pageNumber').value = currentPage;
  $('thumbs').querySelectorAll('.thumb').forEach((el,i)=>{
    el.classList.toggle('selected',i+1===currentPage);
  });
}
function observePages(){
  pageObserver?.disconnect();
  pageObserver = new IntersectionObserver(entries=>{
    let best = null;
    for(const entry of entries){
      if(entry.isIntersecting){
        const n = Number(entry.target.dataset.page);
        renderPage(n).catch(console.error);
        if(!best || entry.intersectionRatio>best.ratio) best={n,ratio:entry.intersectionRatio};
      }
    }
    if(best) updateCurrentPage(best.n);
  },{root:$('viewer'),rootMargin:'700px 0px',threshold:[0,.1,.35,.6,.9]});
  pageViews.forEach(v=>pageObserver.observe(v.wrap));
}

async function buildPages(){
  const root=$('pages');
  root.replaceChildren();
  pageViews=[];
  const fragment=document.createDocumentFragment();

  for(let n=1;n<=pdfDoc.numPages;n++){
    const page=await pdfDoc.getPage(n);
    const viewport=pageViewport(page);
    const wrap=document.createElement('section');
    wrap.className='page-wrap';
    wrap.dataset.page=String(n);
    wrap.setAttribute('aria-label',`Page ${n}`);
    wrap.style.width=`${viewport.width}px`;
    wrap.style.height=`${viewport.height}px`;

    const label=document.createElement('span');
    label.className='page-label';
    label.textContent=String(n);
    wrap.append(label);
    pageViews.push({wrap,label,rendering:null,renderedScale:0});
    fragment.append(wrap);
  }
  root.append(fragment);
  observePages();
  for(let n=1;n<=Math.min(3,pdfDoc.numPages);n++) await renderPage(n);
  $('pageCount').textContent=pdfDoc.numPages;
  $('pageNumber').max=pdfDoc.numPages;
  status(`${pdfDoc.numPages} pages · Scroll to read`);
}

async function rerenderPages(){
  if(!pdfDoc) return;
  const token=++renderToken;
  const viewer=$('viewer');
  const oldTop=viewer.scrollTop;
  pageObserver?.disconnect();

  for(let i=0;i<pageViews.length;i++){
    const page=await pdfDoc.getPage(i+1);
    const viewport=pageViewport(page);
    const view=pageViews[i];
    view.wrap.style.width=`${viewport.width}px`;
    view.wrap.style.height=`${viewport.height}px`;
    view.wrap.replaceChildren(view.label);
    view.renderedScale=0;
    view.rendering=null;
  }
  observePages();
  viewer.scrollTop=oldTop;
  const start=Math.max(1,currentPage-1);
  for(let n=start;n<=Math.min(pdfDoc.numPages,currentPage+2);n++) await renderPage(n,token);
  updateZoomSelect();
}

async function goToPage(pageNo){
  if(!pdfDoc) return;
  const n=clamp(Number.parseInt(pageNo,10)||1,1,pdfDoc.numPages);
  updateCurrentPage(n);
  const view=pageViews[n-1];
  if(view){
    $('viewer').scrollTo({top:view.wrap.offsetTop-$('pages').offsetTop,behavior:'smooth'});
    await renderPage(n);
  }
  if(isMobile()) closeSidebar();
}

async function renderThumbnails(){
  const root=$('thumbs');
  root.replaceChildren();
  for(let n=1;n<=pdfDoc.numPages;n++){
    const page=await pdfDoc.getPage(n);
    const viewport=page.getViewport({scale:Math.min(.18,150/page.getViewport({scale:1}).width)});
    const canvas=document.createElement('canvas');
    const context=canvas.getContext('2d');
    canvas.width=Math.ceil(viewport.width);
    canvas.height=Math.ceil(viewport.height);
    await page.render({canvasContext:context,viewport}).promise;

    const button=document.createElement('button');
    button.type='button';
    button.className='thumb'+(n===1?' selected':'');
    button.append(canvas);
    const label=document.createElement('span');
    label.textContent=`Page ${n}`;
    button.append(label);
    button.addEventListener('click',()=>goToPage(n));
    root.append(button);
  }
}

async function renderOutline(){
  const root=$('outline');
  root.replaceChildren();
  const outline=await pdfDoc.getOutline();
  if(!outline?.length){
    root.textContent='No table of contents is embedded in this PDF.';
    return;
  }
  async function appendItems(items,depth=0){
    for(const item of items){
      const link=document.createElement('a');
      link.href='#';
      link.style.paddingLeft=`${8+depth*13}px`;
      link.textContent=item.title || 'Untitled section';
      link.addEventListener('click',async event=>{
        event.preventDefault();
        try{
          if(item.dest){
            const dest=typeof item.dest==='string'
              ? await pdfDoc.getDestination(item.dest) : item.dest;
            if(dest?.[0]){
              const pageIndex=await pdfDoc.getPageIndex(dest[0]);
              await goToPage(pageIndex+1);
            }
          }
        }catch(err){console.error(err);toast('Could not open this section');}
      });
      root.append(link);
      if(item.items?.length) await appendItems(item.items,depth+1);
    }
  }
  await appendItems(outline);
}

async function buildTextIndex(){
  status('Preparing text search…');
  textIndex=[];
  for(let n=1;n<=pdfDoc.numPages;n++){
    const page=await pdfDoc.getPage(n);
    const content=await page.getTextContent();
    textIndex.push(content.items.map(item=>item.str).join(' '));
  }
  status(`${pdfDoc.numPages} pages loaded`);
}

async function search(direction=1){
  const term=$('findText').value.trim().toLocaleLowerCase();
  if(!term){$('findStatus').textContent='Enter a word or phrase';return;}
  if(!textIndex) await buildTextIndex();

  searchMatches=[];
  textIndex.forEach((text,index)=>{
    let from=0,at;
    const lower=text.toLocaleLowerCase();
    while((at=lower.indexOf(term,from))!==-1){
      searchMatches.push(index+1);
      from=at+Math.max(1,term.length);
    }
  });
  if(!searchMatches.length){
    $('findStatus').textContent='No matches found';
    return;
  }
  searchMatchIndex=(searchMatchIndex+direction+searchMatches.length)%searchMatches.length;
  const pageNo=searchMatches[searchMatchIndex];
  await goToPage(pageNo);
  $('findStatus').textContent=`Match ${searchMatchIndex+1}/${searchMatches.length} · Page ${pageNo}`;
}

function showSearch(){
  $('searchPanel').hidden=false;
  $('findText').focus();
  showControls(true);
}
function hideSearch(){
  $('searchPanel').hidden=true;
  $('findText').blur();
  releaseControls();
}
function openSidebar(tab='pages'){
  if(tab==='contents') showOutlineTab();
  else showPagesTab();
  if(isMobile()){
    document.body.classList.add('mobile-sidebar-open');
    $('sidebarBackdrop').hidden=false;
  }else{
    $('sidebar').classList.remove('sidebar-collapsed');
  }
}
function closeSidebar(){
  document.body.classList.remove('mobile-sidebar-open');
  $('sidebarBackdrop').hidden=true;
}
function showPagesTab(){
  $('thumbs').hidden=false;
  $('outline').hidden=true;
  $('thumbTab').classList.add('active');
  $('outlineTab').classList.remove('active');
}
function showOutlineTab(){
  $('thumbs').hidden=true;
  $('outline').hidden=false;
  $('outlineTab').classList.add('active');
  $('thumbTab').classList.remove('active');
}

/* Toolbar events */
$('prev').addEventListener('click',()=>goToPage(currentPage-1));
$('next').addEventListener('click',()=>goToPage(currentPage+1));
$('pageNumber').addEventListener('change',()=>goToPage($('pageNumber').value));
$('pageNumber').addEventListener('keydown',event=>{
  if(event.key==='Enter'){goToPage($('pageNumber').value);$('pageNumber').blur();}
});
$('zoom').addEventListener('change',async()=>{
  if(!pdfDoc)return;
  const value=$('zoom').value;
  if(value==='page-width') return fitWidth();
  if(value==='page-fit') return fitPage();
  scale=Number(value);
  await rerenderPages();
});
$('zoomIn').addEventListener('click',async()=>{
  if(!pdfDoc)return;
  scale=clamp(Math.round((scale+.15)*100)/100,.35,3);
  await rerenderPages();
});
$('zoomOut').addEventListener('click',async()=>{
  if(!pdfDoc)return;
  scale=clamp(Math.round((scale-.15)*100)/100,.35,3);
  await rerenderPages();
});
$('fullScreen').addEventListener('click',async()=>{
  try{
    if(!document.fullscreenElement) await document.documentElement.requestFullscreen();
    else await document.exitFullscreen();
  }catch(err){console.error(err);toast('Fullscreen is unavailable in this browser');}
});
document.addEventListener('fullscreenchange',()=>{
  $('fullScreen').textContent=document.fullscreenElement?'Exit full screen':'Full screen';
  if($('zoom').value==='page-width') fitWidth();
});
$('searchBtn').addEventListener('click',()=> $('searchPanel').hidden ? showSearch() : hideSearch());
$('closeSearch').addEventListener('click',hideSearch);
$('findNext').addEventListener('click',()=>search(1));
$('findPrev').addEventListener('click',()=>search(-1));
$('findText').addEventListener('keydown',event=>{
  if(event.key==='Enter') search(1);
  if(event.key==='Escape') hideSearch();
});
$('sidebarBtn').addEventListener('click',()=>openSidebar('pages'));
$('outlineBtn').addEventListener('click',()=>openSidebar('contents'));
$('thumbTab').addEventListener('click',showPagesTab);
$('outlineTab').addEventListener('click',showOutlineTab);
$('closeSidebar').addEventListener('click',closeSidebar);
$('sidebarBackdrop').addEventListener('click',closeSidebar);

/* Auto-hide: controls return on upward scroll, edge tap, or keyboard activity. */
function showControls(pin=false){
  document.body.classList.remove('controls-hidden');
  if(pin) clearTimeout(controlsTimer);
  else{
    clearTimeout(controlsTimer);
    controlsTimer=setTimeout(()=>{
      const active=document.activeElement;
      if(active && ['INPUT','SELECT','TEXTAREA'].includes(active.tagName)) return;
      document.body.classList.add('controls-hidden');
    },3200);
  }
}
function releaseControls(){showControls(false);}
$('viewer').addEventListener('scroll',()=>{
  const top=$('viewer').scrollTop;
  if(top<lastScrollTop-8) showControls();
  else if(top>lastScrollTop+8) document.body.classList.add('controls-hidden');
  lastScrollTop=top;
},{passive:true});
document.addEventListener('pointermove',event=>{
  if(event.clientY<14 || event.clientY>innerHeight-22) showControls();
},{passive:true});
document.addEventListener('touchstart',event=>{
  const y=event.touches[0]?.clientY;
  if(y<70 || y>innerHeight-80) showControls();
},{passive:true});
document.querySelectorAll('.toolbar,.reader-footer,.search-panel').forEach(element=>{
  element.addEventListener('pointerdown',()=>showControls(true));
  element.addEventListener('focusin',()=>showControls(true));
  element.addEventListener('focusout',()=>setTimeout(()=>{
    if(!document.querySelector('.toolbar :focus,.reader-footer :focus,.search-panel :focus')) releaseControls();
  },120));
});
document.addEventListener('keydown',event=>{
  if(event.key==='Escape'){
    closeSidebar();
    if(!$('searchPanel').hidden) hideSearch();
    releaseControls();
  }else if(['+','=','-','ArrowUp','ArrowDown','PageUp','PageDown'].includes(event.key)){
    showControls();
  }
});
window.addEventListener('resize',()=>{
  if(pdfDoc && $('zoom').value==='page-width'){
    clearTimeout(window.__fitResizeTimer);
    window.__fitResizeTimer=setTimeout(()=>fitWidth(),180);
  }
},{passive:true});

/* PDF initialization */
async function initialize(){
  if(!pdfUrl){
    showMessage('No PDF was specified. Open a book from the library to start reading.');
    status('No PDF selected');
    return;
  }
  try{
    status('Loading PDF…');
    const loadingTask=pdfjsLib.getDocument({
      url:pdfUrl,
      withCredentials:false,
      disableAutoFetch:false
    });
    pdfDoc=await loadingTask.promise;
    hideMessage();
    $('pageCount').textContent=pdfDoc.numPages;
    $('pageNumber').max=pdfDoc.numPages;
    await buildPages();
    // Build navigation aids after the first visible pages have rendered.
    renderThumbnails().catch(err=>{console.error(err);toast('Thumbnails could not be created');});
    renderOutline().catch(console.error);
    status(`${pdfDoc.numPages} pages · Ready`);
    if($('zoom').value==='page-width') await fitWidth();
  }catch(error){
    console.error('PDF loading failed:',error);
    showMessage(`Unable to load this PDF. Check the PDF URL, file availability, and hosting CORS settings. (${error.message || 'Unknown error'})`);
    status('PDF loading failed');
  }
}

initialize();
