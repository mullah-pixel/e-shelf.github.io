(function(){
var KEY="eshelf-v2",S={cabs:[],cur:null},book=null,editing=null,$=function(i){return document.getElementById(i)};
function uid(){return Date.now().toString(36)+Math.random().toString(36).slice(2,6)}
function hash(s){var h=0;for(var i=0;i<s.length;i++)h=(h*31+s.charCodeAt(i))|0;return Math.abs(h)}
function load(){
  try{var v=localStorage.getItem(KEY);
    if(v){var p=JSON.parse(v);if(p&&Array.isArray(p.cabs))S=p}
    else{var o=JSON.parse(localStorage.getItem("spine-shelf-v1")||"[]");if(Array.isArray(o)&&o.length)S.cabs.push({id:uid(),name:"My Library",books:o})}
  }catch(e){}
  if(!S.cabs.some(function(c){return c.id===S.cur}))S.cur=null;
}
var saveSeq=0,DIRTY="eshelf-dirty",retries=0;
function save(){saveSeq++;
  try{localStorage.setItem(DIRTY,"1")}catch(e){}
  try{localStorage.setItem(KEY,JSON.stringify(S))}catch(e){if(!dbReady)setSync("Your browser storage is full. Download a backup from the home screen so nothing is lost.")}
  queueSync()}

/* ---------- Persistent storage (db capability) ----------
   Local copy (localStorage) paints instantly; the db copy is the durable one.
   Layout, private to each person:
     data/users/<id>/_meta          marker that this library has been synced
     data/users/<id>/<cabinetId>    {name, order}
     data/users/<id>/lists/books/<bookId>   book fields + {cab, order}   */
var DB=null,UID=null,dbReady=false,synced={cabs:{},books:{}},syncTimer=null,syncing=false,again=false;
function setSync(t){var e=document.getElementById("syncmsg");if(e)e.textContent=t}
function cabCol(){return DB.collection("data/users/"+UID)}
function bookCol(){return DB.collection("data/users/"+UID+"/lists/books")}
function clean(o){return JSON.parse(JSON.stringify(o))}
function desired(){var d={cabs:{},books:{}};
  S.cabs.forEach(function(c,ci){d.cabs[c.id]=JSON.stringify({name:c.name,wood:c.wood||"oak",order:ci});
    c.books.forEach(function(b,bi){if(!b.id)b.id=uid();
      d.books[b.id]=JSON.stringify(Object.assign({},b,{cab:c.id,order:bi}))})});
  return d}
function queueSync(){if(!dbReady)return;setSync("Saving…");clearTimeout(syncTimer);syncTimer=setTimeout(flushSync,500)}
async function flushSync(){
  if(!dbReady)return;if(syncing){again=true;return}
  syncing=true;clearTimeout(syncTimer);var failed=false,mySeq=saveSeq;
  try{
    var d=desired(),k;
    for(k in d.cabs){if(synced.cabs[k]!==d.cabs[k]){try{await cabCol().doc(k).set(JSON.parse(d.cabs[k]));synced.cabs[k]=d.cabs[k]}catch(e){failed=true}}}
    for(k in d.books){if(synced.books[k]!==d.books[k]){try{await bookCol().doc(k).set(JSON.parse(d.books[k]));synced.books[k]=d.books[k]}catch(e){failed=true}}}
    for(k in synced.books){if(!(k in d.books)){try{await bookCol().doc(k).delete();delete synced.books[k]}catch(e){failed=true}}}
    for(k in synced.cabs){if(!(k in d.cabs)){try{await cabCol().doc(k).delete();delete synced.cabs[k]}catch(e){failed=true}}}
    if(!synced.meta){try{await cabCol().doc("_meta").set({v:1});synced.meta=true}catch(e){failed=true}}
  }finally{syncing=false}
  if(!failed&&mySeq===saveSeq){try{localStorage.setItem(DIRTY,"0")}catch(e){}}
  setSync(failed?"Couldn’t reach your saved library just now. Your shelves are kept in this browser and I’ll try again.":"Saved to your account. Your shelves will be here next time you visit.");
  if(failed&&retries<6){retries++;clearTimeout(syncTimer);syncTimer=setTimeout(flushSync,5000*retries)}else if(!failed)retries=0;
  if(again){again=false;flushSync()}
}
function firstDefinitive(q){return new Promise(function(res,rej){
  var un=null,done=false,tm=setTimeout(function(){if(done)return;done=true;if(un)un();rej(new Error("timeout"))},10000);
  un=q.onSnapshot(function(snap){if(done||snap.metadata.fromCache)return;done=true;clearTimeout(tm);if(un)un();res(snap)},
    function(e){if(done)return;done=true;clearTimeout(tm);rej(e)})})}
var dbTry=0,dbGone=false,initing=false,NOACCT="Saved in this browser only. Your library lives in this browser; use Backup to keep a copy.";
async function initDb(){
  if(dbReady||dbGone||initing)return;initing=true;
  try{
    if(typeof claude==="undefined"||!claude.use){dbGone=true;setSync(NOACCT);return}
    var user=await claude.use("user"),db=await claude.use("db");
    if(!user||!db){dbGone=true;setSync(NOACCT);return}
    var id=await user.id();if(!id){dbGone=true;setSync(NOACCT);return}
    DB=db;UID=id;
    var cs=await firstDefinitive(cabCol()),bs=await firstDefinitive(bookCol());
    var hasMeta=cs.docs.some(function(x){return x.id==="_meta"}),dirty=false;
    try{dirty=localStorage.getItem(DIRTY)==="1"}catch(e){}
    if(hasMeta&&!dirty){
      var cabs=cs.docs.filter(function(x){return x.id!=="_meta"}).map(function(x){var v=x.data();return{id:x.id,name:String(v.name||"Untitled"),wood:String(v.wood||"oak"),order:Number(v.order)||0,books:[]}});
      cabs.sort(function(a,b){return a.order-b.order});
      var by={};cabs.forEach(function(c){by[c.id]=c});
      var bl=bs.docs.map(function(x){return x.data()}).filter(function(v){return v&&by[v.cab]});
      bl.sort(function(a,b){return (Number(a.order)||0)-(Number(b.order)||0)});
      bl.forEach(function(v){var b=clean(v),cid=b.cab;delete b.cab;delete b.order;by[cid].books.push(b)});
      cabs.forEach(function(c){delete c.order});
      S.cabs=cabs;if(!cab())S.cur=null;
      try{localStorage.setItem(KEY,JSON.stringify(S))}catch(e){}
      var d=desired();synced={cabs:d.cabs,books:d.books,meta:true};
      dbReady=true;setSync("Saved to your account. Your shelves will be here next time you visit.");
      render();
    }else if(hasMeta){
      /* this browser has changes that never reached your account: keep them and upload */
      synced={cabs:{},books:{},meta:true};
      cs.docs.forEach(function(x){if(x.id!=="_meta")synced.cabs[x.id]=""});
      bs.docs.forEach(function(x){synced.books[x.id]=""});
      dbReady=true;setSync("Saving…");flushSync();
    }else{
      /* first time: upload whatever is in this browser */
      dbReady=true;synced={cabs:{},books:{},meta:false};setSync("Saving…");flushSync();
    }
  }catch(e){
    if(dbTry<4){dbTry++;setSync("Saved in this browser. Reconnecting to your account…");setTimeout(initDb,5000*dbTry)}
    else setSync("Saved in this browser only (couldn’t reach your account just now). I’ll try again when you come back to this tab.")
  }finally{initing=false}
}
function flushNow(){if(dbReady&&!syncing){clearTimeout(syncTimer);flushSync()}}
document.addEventListener("visibilitychange",function(){if(document.visibilityState==="hidden")flushNow();else if(!dbReady&&!dbGone&&!initing){dbTry=0;initDb()}});
window.addEventListener("pagehide",flushNow);
function cab(){return S.cabs.filter(function(c){return c.id===S.cur})[0]}
function confirmBtn(b,label,fn){b.onclick=function(){
  if(b.dataset.arm!=="1"){b.dataset.arm="1";b.textContent="Tap again to confirm";setTimeout(function(){b.dataset.arm="";b.textContent=label},3000);return}
  b.dataset.arm="";b.textContent=label;fn()}}

function closeMenu(){$("menu").hidden=true;$("logo").setAttribute("aria-expanded","false")}
$("logo").onclick=function(){var m=$("menu");m.hidden=!m.hidden;this.setAttribute("aria-expanded",String(!m.hidden))};
document.addEventListener("click",function(e){if(!$("hwrap").contains(e.target))closeMenu()});
document.addEventListener("keydown",function(e){if(e.key==="Escape")closeMenu()});
function mi(label,count,on,fn){var b=document.createElement("button");b.type="button";b.className="mi"+(on?" on":"");
  var s=document.createElement("span");s.textContent=label;b.appendChild(s);
  if(count!=null){var n=document.createElement("small");n.textContent=count;b.appendChild(n)}
  b.onclick=fn;return b}
function renderMenu(){var m=$("menu");m.textContent="";
  m.appendChild(mi("🏠 Home",null,!S.cur,function(){go(null)}));
  S.cabs.forEach(function(c){m.appendChild(mi("📖 "+c.name,c.books.length,c.id===S.cur,function(){go(c.id)}))});
  m.appendChild(document.createElement("hr"));
  m.appendChild(mi("＋ New cabinet",null,false,function(){closeMenu();openName(null)}))}

function go(id){S.cur=id;save();closeMenu();$("status").textContent="";render();window.scrollTo(0,0)}
function render(){renderMenu();var c=cab();$("home").hidden=!!c;$("cabv").hidden=!c;if(c){renderCab(c);ivy()}else renderHome()}

function renderHome(){var el=$("cabs");el.textContent="";
  S.cabs.forEach(function(c){
    var b=document.createElement("button");b.type="button";b.className="cabcard wood-"+(c.wood||"oak");
    var m=document.createElement("div");m.className="mini";
    c.books.slice(0,14).forEach(function(k){var i=document.createElement("i"),h=hash(k.title);i.style.height=(22+h%32)+"px";i.style.background=k.spine?'url("'+k.spine+'") center/cover':tone(h);m.appendChild(i)});
    var n=document.createElement("div");n.className="cn";n.textContent=c.name;
    var s=document.createElement("div");s.className="cc";s.textContent=c.books.length+(c.books.length===1?" book":" books");
    b.appendChild(m);b.appendChild(n);b.appendChild(s);b.onclick=function(){go(c.id)};el.appendChild(b)});
  var nb=document.createElement("button");nb.type="button";nb.className="cabcard new";nb.textContent="＋ New cabinet";nb.onclick=function(){openName(null)};el.appendChild(nb);
  $("homehint").hidden=S.cabs.length>0}

function renderCab(c){
  $("ctitle").textContent=c.name;var cse=document.querySelector(".case");if(cse)cse.className="case wood-"+(c.wood||"oak");
  var el=$("shelf");el.textContent="";var books=c.books;
  if(!books.length){var e=document.createElement("div");e.className="empty";e.textContent="This cabinet is empty. Tap Scan to add your first book.";el.appendChild(e);return}
  var rows=[],cr=[],used=0,avail=el.clientWidth-24;
  books.forEach(function(b){var w=bw(b);if(cr.length&&used+w+3>avail){rows.push(cr);cr=[];used=0}cr.push(b);used+=w+3});
  if(cr.length)rows.push(cr);
  rows.forEach(function(rb){
    var row=document.createElement("div");row.className="row";
    rb.forEach(function(b){
      var h=hash(b.title),btn=document.createElement("button");
      btn.type="button";btn.className="spine";btn.setAttribute("aria-label",b.title+" by "+b.author);
      btn.style.height=(140+h%60)+"px";btn.style.width=(38+(h>>3)%16)+"px";
      btn.style.background=tone(h);btn.style.color=lum(tone(h))>.55?"#2b2118":"#f6ecd8";
      if(b.spine){btn.className+=" photo";btn.title=b.title;btn.style.height=bh(b)+"px";btn.style.width=bw(b)+"px";btn.style.background='url("'+b.spine+'") center/cover'}
      var sp=document.createElement("span");sp.textContent=b.title;btn.appendChild(sp);
      btn._b=b;if(b===dragB)btn.className+=" ghosted";
      btn.onclick=function(){if(Date.now()<noClickUntil)return;openBook(b)};
      btn.onpointerdown=function(e){armDrag(e,b,btn)};
      btn.oncontextmenu=function(e){if(arm||drag)e.preventDefault()};
      btn.onkeydown=function(e){if(e.shiftKey&&(e.key==="ArrowLeft"||e.key==="ArrowRight")){e.preventDefault();nudge(b,e.key==="ArrowLeft"?-1:1)}};
      row.appendChild(btn)});
    el.appendChild(row);var bd=document.createElement("div");bd.className="board";el.appendChild(bd)});
}

/* ---------- drag to rearrange ---------- */
var dragB=null,arm=null,drag=null,noClickUntil=0;
function armDrag(e,b,el){
  if(drag||arm||(e.button!==undefined&&e.button!==0))return;
  var touch=e.pointerType!=="mouse";
  arm={b:b,el:el,x:e.clientX,y:e.clientY,touch:touch,timer:null};
  if(touch)arm.timer=setTimeout(beginDrag,350);
  document.addEventListener("pointermove",onMove);
  document.addEventListener("pointerup",onUp);
  document.addEventListener("pointercancel",onCancel);
  document.addEventListener("keydown",onDragKey);
}
function unlisten(){
  document.removeEventListener("pointermove",onMove);document.removeEventListener("pointerup",onUp);
  document.removeEventListener("pointercancel",onCancel);document.removeEventListener("keydown",onDragKey)}
function cancelArm(){if(arm){clearTimeout(arm.timer);arm=null}if(!drag)unlisten()}
function place(){if(!drag)return;drag.g.style.left=(drag.x-drag.ox)+"px";drag.g.style.top=(drag.y-drag.oy)+"px"}
function beginDrag(){
  if(!arm||drag)return;var c=cab();if(!c){cancelArm();return}
  clearTimeout(arm.timer);
  var el=arm.el,r=el.getBoundingClientRect(),g=el.cloneNode(true);
  g.classList.remove("ghosted");g.classList.add("dragghost");g.removeAttribute("title");
  g.style.width=r.width+"px";g.style.height=r.height+"px";
  document.body.appendChild(g);
  drag={b:arm.b,g:g,ox:arm.x-r.left,oy:arm.y-r.top,x:arm.x,y:arm.y,orig:c.books.slice(),tm:setInterval(tick,40)};
  dragB=arm.b;arm=null;el.classList.add("ghosted");
  document.body.classList.add("dragging");place();
  if(navigator.vibrate){try{navigator.vibrate(12)}catch(e){}}
}
function onMove(e){
  if(drag){drag.x=e.clientX;drag.y=e.clientY;place();retarget();return}
  if(!arm)return;
  var dx=e.clientX-arm.x,dy=e.clientY-arm.y,d=Math.sqrt(dx*dx+dy*dy);
  if(arm.touch){if(d>8)cancelArm()}else if(d>5){beginDrag();if(drag){drag.x=e.clientX;drag.y=e.clientY;place();retarget()}}
}
function onUp(){if(drag)endDrag(true);else cancelArm()}
function onCancel(){if(drag)endDrag(false);else cancelArm()}
function onDragKey(e){if(e.key==="Escape"){if(drag)endDrag(false);else cancelArm()}}
function tick(){
  if(!drag)return;
  if(drag.y<80)window.scrollBy(0,-14);else if(drag.y>window.innerHeight-80)window.scrollBy(0,14);
  retarget()}
function retarget(){
  var c=cab();if(!c||!drag)return;
  var els=document.querySelectorAll("#shelf .spine"),best=null,bd=1e12,px=drag.x,py=drag.y;
  for(var i=0;i<els.length;i++){var r=els[i].getBoundingClientRect(),
    dx=px<r.left?r.left-px:(px>r.right?px-r.right:0),dy=py<r.top?r.top-py:(py>r.bottom?py-r.bottom:0),d=dx*dx+dy*dy;
    if(d<bd){bd=d;best=els[i]}}
  if(!best||!best._b||best._b===drag.b)return;
  var rr=best.getBoundingClientRect(),after=px>rr.left+rr.width/2;
  var arr=c.books.filter(function(x){return x!==drag.b}),ti=arr.indexOf(best._b)+(after?1:0);
  arr.splice(ti,0,drag.b);
  if(arr.every(function(x,i){return x===c.books[i]}))return;
  c.books=arr;renderCab(c)}
function endDrag(commit){
  if(!drag)return;var c=cab(),d=drag;
  clearInterval(d.tm);if(d.g.parentNode)d.g.parentNode.removeChild(d.g);
  document.body.classList.remove("dragging");
  drag=null;arm=null;dragB=null;unlisten();noClickUntil=Date.now()+400;
  if(c){
    if(!commit)c.books=d.orig;
    else if(!c.books.every(function(x,i){return x===d.orig[i]}))save();
    renderCab(c)}
}
function nudge(b,dir){
  var c=cab();if(!c)return;var i=c.books.indexOf(b),j=i+dir;
  if(i<0||j<0||j>=c.books.length)return;
  c.books.splice(i,1);c.books.splice(j,0,b);save();renderCab(c);
  var els=document.querySelectorAll("#shelf .spine");
  for(var k=0;k<els.length;k++){if(els[k]._b===b){els[k].focus();break}}}
document.addEventListener("touchmove",function(e){if(drag&&e.cancelable)e.preventDefault()},{passive:false});

/* ---------- wood types (Minecraft plank look) ---------- */
var WOODS=[
 {id:"oak",name:"Oak",mid:"#b08d57",light:"#c4a46c",dark:"#8e6f3f",edge:"#5e4526"},
 {id:"spruce",name:"Spruce",mid:"#7a5a36",light:"#8d6a40",dark:"#5c4127",edge:"#3e2a16"},
 {id:"birch",name:"Birch",mid:"#d3bf86",light:"#e3d4a0",dark:"#b3a068",edge:"#8a7a4a"},
 {id:"jungle",name:"Jungle",mid:"#b07f58",light:"#c4936b",dark:"#8a5f3e",edge:"#5f3f27"},
 {id:"acacia",name:"Acacia",mid:"#b9693a",light:"#cf7d4b",dark:"#8f4d28",edge:"#653319"},
 {id:"dark_oak",name:"Dark Oak",mid:"#4a3319",light:"#5d4224",dark:"#35230f",edge:"#231607"},
 {id:"mangrove",name:"Mangrove",mid:"#7d3433",light:"#944645",dark:"#5c2424",edge:"#3f1818"},
 {id:"cherry",name:"Sakura",mid:"#e2b1aa",light:"#efc9c3",dark:"#c68f8a",edge:"#a06a66"},
 {id:"bamboo",name:"Bamboo",mid:"#c4af50",light:"#d6c364",dark:"#a2903a",edge:"#77691f"},
 {id:"pale_oak",name:"Pale Oak",mid:"#e0d1c2",light:"#eee3d7",dark:"#c4b19f",edge:"#9a8873"},
 {id:"crimson",name:"Crimson",mid:"#6b344b",light:"#84445f",dark:"#4d2335",edge:"#331625"},
 {id:"warped",name:"Warped",mid:"#2a6e6b",light:"#3b8884",dark:"#1d4f4c",edge:"#123432"}
],selWood="oak";
function rng(a){return function(){a|=0;a=a+0x6D2B79F5|0;var t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}}
function plankSVG(w){
  var r=rng(hash(w.id)+7),px={},joints=[11,4,13,6],x,y,row,c,q;
  function put(c,x,y){(px[c]=px[c]||[]).push("M"+x+" "+y+"h1v1h-1z")}
  for(row=0;row<4;row++)for(y=row*4;y<row*4+4;y++)for(x=0;x<16;x++){
    if(y===row*4+3||x===joints[row]&&y<row*4+3)c=w.dark;
    else{q=r();c=q<.16?w.dark:q<.42?w.light:w.mid}
    put(c,x,y)}
  var out='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" width="16" height="16" shape-rendering="crispEdges">';
  for(c in px)out+='<path fill="'+c+'" d="'+px[c].join("")+'"/>';
  return out+"</svg>"}
function woodById(id){return WOODS.filter(function(w){return w.id===id})[0]||WOODS[0]}
(function(){
  var css="";
  WOODS.forEach(function(w){
    css+=".wood-"+w.id+"{--tex:url(\"data:image/svg+xml,"+encodeURIComponent(plankSVG(w))+"\");--w-mid:"+w.mid+";--w-light:"+w.light+";--w-dark:"+w.dark+";--w-edge:"+w.edge+"}\n"});
  var st=document.createElement("style");st.id="woodcss";st.textContent=css;document.head.appendChild(st);
  var box=$("woods");
  WOODS.forEach(function(w){
    var b=document.createElement("button");b.type="button";b.className="sw";b.dataset.w=w.id;b.setAttribute("aria-pressed","false");
    var i=document.createElement("i");i.className="wood-"+w.id;var t=document.createElement("span");t.textContent=w.name;
    b.appendChild(i);b.appendChild(t);b.onclick=function(){selWood=w.id;markWood()};box.appendChild(b)})
})();
function markWood(){var bs=$("woods").children;for(var i=0;i<bs.length;i++)bs[i].setAttribute("aria-pressed",String(bs[i].dataset.w===selWood))}

var PAL=["#d9b99b","#ece0c6","#2f4a5a","#1f2a44","#a33a2b","#7b8f6a","#c98b6b","#f1e8d6","#3b3b3b","#8c5a3c","#b95c50","#d8c8a8","#5f6f52","#c4a35a"];
function tone(h){return PAL[h%PAL.length]}
function lum(x){return(parseInt(x.substr(1,2),16)*.299+parseInt(x.substr(3,2),16)*.587+parseInt(x.substr(5,2),16)*.114)/255}
var LEAF_IVY="M0 0C5-6 13-4 14 3C15 10 6 14 0 20C-6 14-15 10-14 3C-13-4-5-6 0 0Z",
  LEAF_PETAL="M0 0C-9-3-12 8-6 15C-4 17-2 17 0 14C2 17 4 17 6 15C12 8 9-3 0 0Z",
  LEAF_SLIM="M0 0C4 4 6 15 0 26C-6 15-4 4 0 0Z",
  LEAFS={
 oak:{c:["#4a6a26","#5e7e2c","#587a40","#6f8f40","#3f5a1c"],v:"#2f4a22"},
 spruce:{c:["#2a4a3a","#3c5c46","#1a3a28","#527a62","#33503e"],v:"#2a3a22"},
 birch:{c:["#7a8a48","#93a456","#adbd66","#6a6a44","#c4cf7c"],v:"#6b6a3a"},
 jungle:{c:["#3f8f20","#5aa82c","#7cc43e","#2f7018","#9ad85c"],v:"#2f4a22",f:"#c870e4"},
 acacia:{c:["#718a36","#8a9c3a","#a8b448","#58702a","#dba04c"],v:"#6a4a22"},
 dark_oak:{c:["#2a420e","#3a5612","#304a16","#1c3008","#4c6a1e"],v:"#22301a"},
 mangrove:{c:["#3e5e2c","#52803c","#6c9c50","#2e4a24","#8cba6c"],v:"#4a3020"},
 cherry:{c:["#fcb4e4","#e89cd0","#f8c8e8","#f08cc8","#ffe0f2"],v:"#7a4a45",d:LEAF_PETAL,w:8},
 bamboo:{c:["#7ab83a","#9acb4a","#b4dc62","#5fa02e","#cfe88a"],v:"#4f7f2a",d:LEAF_SLIM,w:3},
 pale_oak:{c:["#8c908c","#a4a8a2","#bcc0b8","#6c706a","#d6dad0"],v:"#8a8a78"},
 crimson:{c:["#8c2626","#a82e2c","#c4452a","#6c2424","#d9602e"],v:"#4a1a2a"},
 warped:{c:["#1f8f8a","#2fb0aa","#4fcfc6","#17706c","#7ae6dc"],v:"#14403e"}};
function leafStyle(id){var o=LEAFS[id]||LEAFS.oak;return{c:o.c,v:o.v,d:o.d||LEAF_IVY,w:o.w||12,f:o.f||""}}
function ivy(){
  var cs=document.querySelector(".case");if(!cs)return;var o=cs.querySelector(".ivy");if(o)o.remove();
  var W=cs.clientWidth,H=cs.clientHeight,ns="http://www.w3.org/2000/svg",s=document.createElementNS(ns,"svg"),sd=11,n=0,L=[],cc=cab(),LS=leafStyle(cc?cc.wood:null),G=LS.c;
  function r(){sd=(sd*9301+49297)%233280;return sd/233280}
  var sd2=hash(String(cc&&cc.wood||"oak"))%1000+5;function r2(){sd2=(sd2*9301+49297)%233280;return sd2/233280}
  function el(t,a){var e=document.createElementNS(ns,t);for(var k in a)e.setAttribute(k,a[k]);s.appendChild(e);return e}
  s.setAttribute("class","ivy");s.setAttribute("width",W);s.setAttribute("height",H+50);s.setAttribute("viewBox","0 -50 "+W+" "+(H+50));s.setAttribute("aria-hidden","true");
  function vine(pts){
    el("path",{d:"M"+pts.map(function(p){return p[0]+" "+p[1]}).join("L"),fill:"none",stroke:LS.v,"stroke-width":2.2});
    pts.forEach(function(p,i){var k=.7+r()*.6,a=(i%2?1:-1)*(35+r()*50)+(r()*30-15);
      var lf=el("g",{transform:"translate("+p[0]+" "+p[1]+") rotate("+a+") scale("+k+")"}),lp=document.createElementNS(ns,"path"),q,sq,fl;
      lp.setAttribute("d",LS.d);lp.setAttribute("fill",G[Math.floor(r()*G.length)]);lf.appendChild(lp);
      for(q=0;q<3;q++){sq=document.createElementNS(ns,"rect");sq.setAttribute("x",((r2()-.5)*LS.w).toFixed(1));sq.setAttribute("y",(3+r2()*10).toFixed(1));
        sq.setAttribute("width","2.6");sq.setAttribute("height","2.6");sq.setAttribute("fill",G[Math.floor(r2()*G.length)]);sq.setAttribute("opacity",".9");lf.appendChild(sq)}
      if(LS.f&&r2()<.2){fl=document.createElementNS(ns,"circle");fl.setAttribute("cx",((r2()-.5)*6).toFixed(1));fl.setAttribute("cy","13");fl.setAttribute("r","2.2");fl.setAttribute("fill",LS.f);lf.appendChild(fl)}
      L.push({e:lf,x:p[0],y:p[1],a:a,k:k,th:0,w:0,ph:Math.random()*6.28,amp:70+Math.random()*70});
      if(i%4===1){n++;var c=el("circle",{cx:p[0]+4,cy:p[1]+9,r:3,fill:"#ffe6a0"});c.setAttribute("class","lt");c.style.animationDelay=(n%5)*.5+"s"}})}
  var a=[],b=[],c2=[],x,y;
  for(x=-8;x<=W+8;x+=15)a.push([x,-2+12*Math.sin(x/48)]);vine(a);
  for(y=0;y<=H*.7;y+=17)b.push([W-4+7*Math.sin(y/33),y]);vine(b);
  for(y=0;y<=H*.4;y+=17)c2.push([4+7*Math.sin(y/29),y]);vine(c2);
  cs.appendChild(s);leafPhysics(s,L)}

/* ---------- jiggly, grabbable leaves (spring pendulums) ---------- */
var LV=null,leafTok=0,ptr={x:0,y:0,t:0,has:false},grab=null,leafEvents=false;
function leafSet(l){l.e.setAttribute("transform","translate("+l.x+" "+l.y+") rotate("+(l.a+l.th).toFixed(2)+") scale("+l.k+")")}
function moveGrab(e){
  var g=grab;if(!g)return;var rc=g.svg.getBoundingClientRect(),now=performance.now(),
    dx=e.clientX-rc.left-g.l.x,dy=e.clientY-rc.top-50-g.l.y;
  var th=Math.atan2(-dx,dy)*180/Math.PI-g.l.a;th=((th+540)%360)-180;th=Math.max(-110,Math.min(110,th));
  var dt=Math.max(8,now-(g.t||now-16))/1000;g.l.w=Math.max(-700,Math.min(700,(th-g.l.th)/dt));g.t=now;g.l.th=th;leafSet(g.l)}
function leafEvts(){
  if(leafEvents)return;leafEvents=true;
  document.addEventListener("pointermove",function(e){
    var now=performance.now(),dt=Math.max(8,now-ptr.t),vx=ptr.has?(e.clientX-ptr.x)/dt*1000:0,vy=ptr.has?(e.clientY-ptr.y)/dt*1000:0;
    ptr.x=e.clientX;ptr.y=e.clientY;ptr.t=now;ptr.has=true;
    if(!LV||!LV.svg.isConnected)return;
    if(grab){moveGrab(e);return}
    var rc=LV.svg.getBoundingClientRect(),px=e.clientX-rc.left,py=e.clientY-rc.top-50;
    if(Math.abs(vx)+Math.abs(vy)<60)return;
    LV.L.forEach(function(l){
      var kk=10*l.k,A=(l.a+l.th)*Math.PI/180,cx=l.x-Math.sin(A)*kk,cy=l.y+Math.cos(A)*kk,dx=cx-px,dy=cy-py,d=Math.sqrt(dx*dx+dy*dy);
      if(d<32){var f=1-d/32,rx=cx-l.x,ry=cy-l.y,rl=Math.sqrt(rx*rx+ry*ry)||1;
        l.w=Math.max(-520,Math.min(520,l.w+(vx*(-ry/rl)+vy*(rx/rl))/rl*57.3*.04*f))}})});
  var up=function(){if(grab){grab.l.e.style.cursor="grab";grab=null}};
  document.addEventListener("pointerup",up);document.addEventListener("pointercancel",up)}
function leafPhysics(svg,L){
  var tok=++leafTok,K=38,D=3.1,last=performance.now(),t0=last,
    reduce=window.matchMedia&&window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  LV={svg:svg,L:L};leafEvts();
  L.forEach(function(l){
    l.e.style.pointerEvents="auto";l.e.style.cursor="grab";l.e.style.touchAction="none";
    l.e.addEventListener("pointerdown",function(ev){ev.preventDefault();ev.stopPropagation();
      grab={l:l,svg:svg,t:0};l.e.style.cursor="grabbing";moveGrab(ev)})});
  function frame(now){
    if(tok!==leafTok||!svg.isConnected)return;
    var dt=Math.min(.033,(now-last)/1000);last=now;
    var t=(now-t0)/1000,gust=.6+.4*Math.sin(t*.35);
    L.forEach(function(l){
      if(grab&&grab.l===l)return;
      var wind=reduce?0:l.amp*gust*Math.sin(t*1.25+l.ph);
      l.w+=(-K*l.th-D*l.w+wind)*dt;l.th+=l.w*dt;
      if(l.th>100){l.th=100;l.w=0}else if(l.th<-100){l.th=-100;l.w=0}
      leafSet(l)});
    requestAnimationFrame(frame)}
  requestAnimationFrame(frame)}
function bh(b){return Math.round(Math.max(110,Math.min(250,180*(b.rh||1))))}
function bw(b){return b.spine?Math.max(18,Math.min(110,Math.round(bh(b)*(b.ar||.15)))):38+(hash(b.title)>>3)%16}
function loadImg(bl){return new Promise(function(res,rej){var i=new Image();i.onload=function(){res(i)};i.onerror=function(){rej()};i.src=URL.createObjectURL(bl)})}
function crop(img,bx){
  if(!img||!Array.isArray(bx)||bx.length<4)return null;
  var v=bx.map(Number);if(v.some(function(n){return !isFinite(n)||n<0||n>1.001}))return null;
  var x=v[0],y=v[1],w=Math.min(1-x,v[2]),h=Math.min(1-y,v[3]);
  if(w<.01||h<.05)return null;
  var sx=x*img.width,sy=y*img.height,sw=w*img.width,sh=h*img.height,k=Math.min(1,260/sh),c=document.createElement("canvas");
  c.width=Math.max(8,Math.round(sw*k));c.height=Math.max(8,Math.round(sh*k));
  try{c.getContext("2d").drawImage(img,sx,sy,sw,sh,0,0,c.width,c.height);return{u:c.toDataURL("image/jpeg",.8),ar:sw/sh}}catch(e){return null}}
function drawCover(b){var c=$("cover");c.textContent="";c.style.background="";
  if(b.cover){var i=document.createElement("img");i.src=b.cover;i.alt="Front cover of "+b.title;c.className="cover real";c.appendChild(i);return}
  var h=hash(b.title);c.className="cover";c.style.background="linear-gradient(135deg,hsl("+(h%360)+",40%,30%),hsl("+(h%360)+",45%,16%))";
  var t=document.createElement("div");t.className="ct";t.textContent=b.title;var a=document.createElement("div");a.className="ca";a.textContent=b.author||"";c.appendChild(t);c.appendChild(a)}
function openBook(b){
  book=b;drawCover(b);var dbk=$("delbook");dbk.dataset.arm="";dbk.textContent="Delete book";$("dT").textContent=b.title;$("dA").textContent="by "+(b.author||"Unknown author");
  $("dY").textContent="Published: "+(b.published||"unknown");
  $("dG").textContent=b.genre||"Book";$("dG").style.display=b.genre?"":"none";
  $("dS").textContent=b.synopsis||"No synopsis available.";$("dlg").showModal()}
$("cfile").onchange=async function(){var f=this.files[0];this.value="";if(!f||!book)return;
  try{var bl=await shrink(f,420),r=new FileReader();r.onload=function(){book.cover=r.result;save();drawCover(book)};r.readAsDataURL(bl)}catch(e){}};
$("close").onclick=function(){$("dlg").close()};
confirmBtn($("delbook"),"Delete book",function(){
  var c=cab();if(!c||!book)return;var t=book.title;
  c.books=c.books.filter(function(x){return x!==book});book=null;
  save();$("dlg").close();render();$("status").textContent="Removed “"+t+"” from “"+c.name+"”."});
["dlg","ndlg"].forEach(function(id){$(id).addEventListener("click",function(e){if(e.target===this)this.close()})});

function openName(id){editing=id;var c=S.cabs.filter(function(x){return x.id===id})[0];
  $("nT").textContent=id?"Edit cabinet":"New cabinet";$("nname").value=c?c.name:"";selWood=c?(c.wood||"oak"):"oak";markWood();$("nok").textContent=id?"Save":"Create";
  $("ndlg").showModal();setTimeout(function(){$("nname").focus()},50)}
function submitName(){var v=$("nname").value.trim().slice(0,40);if(!v){$("nname").focus();return}
  if(editing){var c=S.cabs.filter(function(x){return x.id===editing})[0];if(c){c.name=v;c.wood=selWood}save();$("ndlg").close();render()}
  else{var n={id:uid(),name:v,wood:selWood,books:[]};S.cabs.push(n);$("ndlg").close();go(n.id)}}
$("nok").onclick=submitName;$("ncancel").onclick=function(){$("ndlg").close()};
$("nname").addEventListener("keydown",function(e){if(e.key==="Enter")submitName()});
$("back").onclick=function(){go(null)};
$("ren").onclick=function(){openName(S.cur)};
confirmBtn($("clear"),"Clear",function(){var c=cab();if(c){c.books=[];save();render()}});
confirmBtn($("del"),"Delete cabinet",function(){S.cabs=S.cabs.filter(function(c){return c.id!==S.cur});S.cur=null;save();render()});

function shrink(file,max){return new Promise(function(res,rej){
  var img=new Image(),u=URL.createObjectURL(file);
  img.onload=function(){var s=Math.min(1,(max||1600)/Math.max(img.width,img.height)),c=document.createElement("canvas");
    c.width=Math.round(img.width*s);c.height=Math.round(img.height*s);c.getContext("2d").drawImage(img,0,0,c.width,c.height);
    URL.revokeObjectURL(u);c.toBlob(function(b){b?res(b):rej(new Error("resize"))},"image/jpeg",.85)};
  img.onerror=function(){rej(new Error("load"))};img.src=u})}

function scanErr(e){var c=e&&e.code;
  if(c==="not_granted"||c==="sampling_disabled"||c==="not_declared"||c==="images_unavailable")return"Claude isn’t allowed to read photos here, so scanning is off. Allow it when asked, or open the page from your claude.ai link.";
  if(c==="rate_limited")return"Scanning is busy or you’ve reached your usage limit. Please wait a little and try again.";
  if(c==="image_rejected"||(e&&e.message==="load"))return"I couldn’t read that photo. Try a clear JPG or PNG under 20 MB.";
  if(c==="invalid_json"||c==="empty_completion"||c==="refused")return"I couldn’t make sense of that photo. Try a closer, well-lit shot of the spines.";
  if(c==="session_expired")return"Please sign in to Claude again, then retry.";
  return"Something went wrong while scanning. Please try again."}
async function scan(f){
  var c=cab();if(!f||!c)return;
  var st=$("status");
  if(typeof claude==="undefined"||!claude.use){st.textContent="Photo scanning needs the Claude runtime and isn’t available on this site. See the README for details.";return}
  st.textContent="Reading the book…";$("scanLbl").style.opacity=.6;$("scanLbl").style.pointerEvents="none";
  try{
    var sample=await claude.use("sample");
    if(!sample){st.textContent="Scanning isn’t available in this view. Open the page from its claude.ai link.";return}
    var lim=null;try{lim=await sample.limits()}catch(e){}
    if(lim&&!lim.images){st.textContent="Photo scanning isn’t available in this view. Open the page from its claude.ai link.";return}
    st.textContent="Reading the book… this can take up to a minute.";
    var blob=await shrink(f);
    var out=await sample.json("This photo shows one or more books or book spines. Identify every book whose title you can read. For each, give the title, author, original publication year (or date if known), a primary genre, and a 2–3 sentence spoiler-light synopsis. If you are unsure about a detail, say so briefly instead of inventing it. Respond ONLY with a JSON array of objects with keys: title, author, published, genre, synopsis, box. For each book, box is [x, y, w, h]: the tight bounding box of that book’s spine in the photo, running from the very top edge to the very bottom edge of that book and from its left edge to its right edge (so w is its true thickness and h its true height, without including neighbouring books), as fractions from 0 to 1 of the image width and height, measured from the top-left corner. If no books are readable, respond with [].",{images:[blob],cache:false,modelTier:"default"});
    var list=Array.isArray(out)?out:(out&&out.books)||[],added=0,fixed=0,img=null;try{img=await loadImg(blob)}catch(e){}
    var hs=list.map(function(b){return b&&Array.isArray(b.box)?Number(b.box[3]):NaN}).filter(function(n){return n>.05&&n<=1}).sort(function(a,b){return a-b}),med=hs.length?hs[Math.floor(hs.length/2)]:0;
    list.forEach(function(b){if(!b||!b.title)return;
      var sp=crop(img,b.box),ex=c.books.filter(function(x){return x.title.toLowerCase()===String(b.title).toLowerCase()})[0];if(sp)sp.rh=med?Number(b.box[3])/med:1;if(ex){if(sp&&!ex.spine){ex.spine=sp.u;ex.ar=sp.ar;ex.rh=sp.rh;fixed++}return}
      c.books.push({title:String(b.title),author:String(b.author||""),published:String(b.published||""),genre:String(b.genre||""),synopsis:String(b.synopsis||""),spine:sp?sp.u:"",ar:sp?sp.ar:0,rh:sp?sp.rh:0});added++});
    save();render();
    st.textContent=(!added&&fixed)?("Updated the spine photos for "+fixed+(fixed>1?" books.":" book.")):added?("Added "+added+" book"+(added>1?"s":"")+" to “"+c.name+"”. Click a spine to open it."):"I couldn’t read any new titles. Try a closer, well-lit photo.";
  }catch(e){
    st.textContent=scanErr(e);
  }finally{$("scanLbl").style.opacity=1;$("scanLbl").style.pointerEvents=""}
}
function pick(){var f=this.files[0];this.value="";scan(f)}
$("file").onchange=pick;$("upl").onchange=pick;
$("uplBtn").onclick=function(){$("upl").click()};
function cleanBook(b){function t(x){return String(x==null?"":x)}function img(x){x=t(x);return /^data:image\/(jpeg|png|webp);base64,/.test(x)?x:""}
  return{id:uid(),title:t(b.title).slice(0,200),author:t(b.author).slice(0,200),published:t(b.published).slice(0,60),genre:t(b.genre).slice(0,80),synopsis:t(b.synopsis).slice(0,2000),
    spine:img(b.spine),ar:Number(b.ar)||0,rh:Number(b.rh)||0,cover:img(b.cover)}}
$("bkup").onclick=async function(){var st=$("status");
  if(typeof claude==="undefined"||!claude.use){
    var blob=new Blob([JSON.stringify({app:"e-shelf",v:2,saved:new Date().toISOString(),cabs:S.cabs})],{type:"application/json"}),a=document.createElement("a");
    a.href=URL.createObjectURL(blob);a.download="e-shelf-backup-"+new Date().toISOString().slice(0,10)+".json";document.body.appendChild(a);a.click();a.remove();
    setTimeout(function(){URL.revokeObjectURL(a.href)},1000);st.textContent="Backup saved. Keep the file somewhere safe.";return}
  try{var d=await claude.use("downloads");if(!d){st.textContent="Saving a backup file isn’t available in this view.";return}
    var data=JSON.stringify({app:"e-shelf",v:2,saved:new Date().toISOString(),cabs:S.cabs});
    await d.save({filename:"e-shelf-backup-"+new Date().toISOString().slice(0,10)+".json",data:new Blob([data],{type:"application/json"})});
    st.textContent="Backup saved. Keep the file somewhere safe."}
  catch(e){st.textContent=(e&&e.code==="declined")?"Backup cancelled.":"I couldn’t save a backup file here."}};
$("rest").onclick=function(){$("restf").click()};
$("restf").onchange=function(){var f=this.files[0];this.value="";if(!f)return;var rd=new FileReader();
  rd.onload=function(){try{var d=JSON.parse(rd.result);if(!d||!Array.isArray(d.cabs))throw new Error("bad");
    var nc=0,nb=0;
    d.cabs.forEach(function(c){if(!c||!c.name||!Array.isArray(c.books))return;
      var ex=S.cabs.filter(function(x){return x.id===c.id})[0];
      if(!ex){ex={id:c.id?String(c.id).replace(/[^A-Za-z0-9_-]/g,"").slice(0,40)||uid():uid(),name:String(c.name).slice(0,40),wood:woodById(c.wood).id,books:[]};S.cabs.push(ex);nc++}
      c.books.forEach(function(b){if(!b||!b.title)return;
        if(ex.books.some(function(x){return x.title.toLowerCase()===String(b.title).toLowerCase()}))return;
        ex.books.push(cleanBook(b));nb++})});
    save();render();$("status").textContent="Restored "+nc+" cabinet"+(nc===1?"":"s")+" and "+nb+" book"+(nb===1?"":"s")+" from your backup."}
  catch(e){$("status").textContent="That doesn’t look like an E-Shelf backup file."}};
  rd.readAsText(f)};
var stream=null;
function stopCam(){if(stream){stream.getTracks().forEach(function(k){k.stop()});stream=null}$("vid").srcObject=null}
$("scanLbl").onclick=async function(){
  if(window.matchMedia&&window.matchMedia("(pointer:coarse)").matches){$("file").click();return}
  if(!navigator.mediaDevices||!navigator.mediaDevices.getUserMedia){$("file").click();return}
  try{stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:"environment"},width:{ideal:1920}},audio:false});
    $("vid").srcObject=stream;$("cam").showModal();$("vid").play().catch(function(){})}
  catch(e){stopCam();$("status").textContent="I couldn’t open the camera here. Tap Upload to take or choose a photo instead."}
};
$("snap").onclick=function(){var v=$("vid");if(!v.videoWidth)return;
  var c=document.createElement("canvas");c.width=v.videoWidth;c.height=v.videoHeight;c.getContext("2d").drawImage(v,0,0);
  c.toBlob(function(b){$("cam").close();if(b)scan(b)},"image/jpeg",.9)};
$("camx").onclick=function(){$("cam").close()};
$("cam").addEventListener("close",stopCam);
var t;window.addEventListener("resize",function(){clearTimeout(t);t=setTimeout(function(){var c=cab();if(c){renderCab(c);ivy()}},150)});
load();render();initDb();
})();
