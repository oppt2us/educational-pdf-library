import * as pdfjsLib from 'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.min.mjs';

pdfjsLib.GlobalWorkerOptions.workerSrc =
  'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.worker.min.mjs';

const params = new URLSearchParams(location.search);
const pdfUrl = params.get('file');
const title = params.get('title') || 'PDF Reader';
const $ = id => document.getElementById(id);
let pdfDoc = null, currentPage = 1, scale = 1, pageText = [], matches = [], matchIndex = -1;

$('docTitle').textContent = title;
if (pdfUrl) $('download').href = pdfUrl;

function setStatus(s){ $('status').textContent=s; }
function showMessage(s){ $('message').textContent=s; $('message').hidden=false; }
function hideMessage(){ $('message').hidden=true; }

async function renderPage(pageNo) {
  if (!pdfDoc) return;
  currentPage = Math.max(1, Math.min(pdfDoc.numPages, pageNo));
  $('pageNumber').value = currentPage;
  $('thumbs').querySelectorAll('.thumb').forEach((el,i)=>el.classList.toggle('selected',i+1===currentPage));
  const page = await pdfDoc.getPage(currentPage);
  const viewport = page.getViewport({scale});
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d');
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.floor(viewport.width*dpr);
  canvas.height = Math.floor(viewport.height*dpr);
  canvas.style.width = `${viewport.width}px`;
  canvas.style.height = `${viewport.height}px`;
  const wrap = document.createElement('div');
  wrap.className='page-wrap';
  wrap.appendChild(canvas);
  $('pages').replaceChildren(wrap);
  await page.render({canvasContext:context,viewport, transform:dpr!==1?[dpr,0,0,dpr,0,0]:null}).promise;
  $('viewer').scrollTop=0;
  setStatus(`Page ${currentPage} of ${pdfDoc.numPages}`);
}

async function renderThumbnails(){
  const root=$('thumbs'); root.replaceChildren();
  for(let n=1;n<=pdfDoc.numPages;n++){
    const page=await pdfDoc.getPage(n), vp=page.getViewport({scale:0.18});
    const c=document.createElement('canvas'), ctx=c.getContext('2d');
    c.width=vp.width;c.height=vp.height;
    await page.render({canvasContext:ctx,viewport:vp}).promise;
    const b=document.createElement('button');b.className='thumb'+(n===1?' selected':'');
    const label=document.createElement('span');label.textContent=`Page ${n}`;
    b.append(c,label);b.addEventListener('click',()=>renderPage(n));root.append(b);
  }
}

async function renderOutline(){
  const root=$('outline');root.replaceChildren();
  const outline=await pdfDoc.getOutline();
  if(!outline?.length){root.textContent='No table of contents is embedded in this PDF.';return;}
  async function add(items,depth=0){
    for(const item of items){
      const a=document.createElement('a');a.href='#';a.style.paddingLeft=(8+depth*12)+'px';a.textContent=item.title;
      a.addEventListener('click',async e=>{e.preventDefault();if(item.dest){const dest=typeof item.dest==='string'?await pdfDoc.getDestination(item.dest):item.dest;const ref=dest?.[0];if(ref){const idx=await pdfDoc.getPageIndex(ref);renderPage(idx+1)}}});
      root.append(a);if(item.items?.length)await add(item.items,depth+1);
    }
  }
  await add(outline);
}

async function buildTextIndex(){
  pageText=[];
  for(let n=1;n<=pdfDoc.numPages;n++){
    const p=await pdfDoc.getPage(n), c=await p.getTextContent();
    pageText.push(c.items.map(x=>x.str).join(' '));
  }
}

async function search(term, direction=1){
  term=term.trim().toLowerCase();
  if(!term){$('findStatus').textContent='';return}
  if(!pageText.length){$('findStatus').textContent='Preparing search…';await buildTextIndex()}
  matches=[];
  pageText.forEach((txt,i)=>{let from=0,at;while((at=txt.toLowerCase().indexOf(term,from))!==-1){matches.push(i+1);from=at+term.length}});
  if(!matches.length){$('findStatus').textContent='No matches';return}
  matchIndex=(matchIndex+direction+matches.length)%matches.length;
  await renderPage(matches[matchIndex]);
  $('findStatus').textContent=`Match ${matchIndex+1} of ${matches.length} (page ${matches[matchIndex]})`;
}

$('prev').onclick=()=>renderPage(currentPage-1);
$('next').onclick=()=>renderPage(currentPage+1);
$('pageNumber').onchange=()=>renderPage(Number($('pageNumber').value)||1);
$('zoom').onchange=async()=>{const v=$('zoom').value;if(v==='page-width'){const p=await pdfDoc.getPage(currentPage);scale=($('viewer').clientWidth-35)/p.getViewport({scale:1}).width}else scale=Number(v);await renderPage(currentPage)};
$('zoomIn').onclick=()=>{$('zoom').value='';scale=Math.min(3,scale+0.15);renderPage(currentPage)};
$('zoomOut').onclick=()=>{$('zoom').value='';scale=Math.max(0.4,scale-0.15);renderPage(currentPage)};
$('fullScreen').onclick=()=>{if(!document.fullscreenElement)$('viewer').requestFullscreen?.();else document.exitFullscreen?.()};
$('searchBtn').onclick=()=>{$('searchbar').hidden=!$('searchbar').hidden;if(!$('searchbar').hidden)$('findText').focus()};
$('findNext').onclick=()=>search($('findText').value,1);
$('findPrev').onclick=()=>search($('findText').value,-1);
$('findText').addEventListener('keydown',e=>{if(e.key==='Enter')search(e.target.value,1)});
$('sidebarBtn').onclick=()=> $('sidebar').classList.toggle('hidden');
$('outlineBtn').onclick=()=>{ $('sidebar').classList.remove('hidden');$('thumbs').hidden=true;$('outline').hidden=false;$('thumbTab').classList.remove('active');$('outlineTab').classList.add('active')};
$('thumbTab').onclick=()=>{$('thumbs').hidden=false;$('outline').hidden=true;$('thumbTab').classList.add('active');$('outlineTab').classList.remove('active')};
$('outlineTab').onclick=()=>{$('thumbs').hidden=true;$('outline').hidden=false;$('thumbTab').classList.remove('active');$('outlineTab').classList.add('active')};

if(!pdfUrl){showMessage('No PDF supplied. Open this reader with ?file=YOUR_PUBLIC_PDF_URL');}
else{
  try{
    setStatus('Loading PDF…');
    const task=pdfjsLib.getDocument({url:pdfUrl,withCredentials:false});
    pdfDoc=await task.promise;
    $('pageCount').textContent=pdfDoc.numPages;
    hideMessage();
    await renderPage(1);
    // Render thumbnails and outline in the background after the first page is visible.
    renderThumbnails().catch(()=>{});
    renderOutline().catch(()=>{});
  }catch(err){
    showMessage('Unable to open this PDF. Check that the URL is public and the PDF host allows CORS. Details: '+err.message);
    setStatus('PDF loading failed');
  }
}
