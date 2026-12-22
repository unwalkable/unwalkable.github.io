'use strict';
// 找出座標落在哪個鄉鎮市，不在範圍內就回傳空字串。
function townAt({lat,lon}){
  const {x,y}=projectTown(lat,lon);
  const inside=shape=>shape.reduce((hit,[x1,y1],i)=>{
    const [x2,y2]=shape[(i||shape.length)-1];
    return (y1>y)!==(y2>y)&&x<(x2-x1)*(y-y1)/(y2-y1)+x1?!hit:hit;
  },false);
  return TOWNS.find(town=>inside(town.shape))?.name||'';
}
const Geo = {
  origin:REGION.center,position:null,request:0,message:'',
  point(e){
    if(e.coords)return e.coords;
    const {lat,lon}=this.origin;
    return {lat:lat+e.y/111195.0802335,lon:lon+e.x/(111195.0802335*Math.cos(lat*Math.PI/180))};
  },
  distance(a,b){
    const r=Math.PI/180;
    const h=Math.sin((a.lat-b.lat)*r/2)**2+Math.cos(a.lat*r)*Math.cos(b.lat*r)*Math.sin((a.lon-b.lon)*r/2)**2;
    return 12742017.6*Math.asin(Math.min(1,Math.sqrt(h)));
  },
  clear(){
    this.request++;
    this.position=Atlas.center=null;
    this.message='';
  },
  use(p){
    if(currentView==="report" && draft?.busy)return;
    this.clear();
    this.position=Atlas.center=p;
    state.locationEnabled=true;
    if(currentView==='report'&&draft){
      const town=SITE.demo?draft.district:townAt(p);
      if(!town){
        this.position=null;
        // 縣外的位置不可沿用前一次的座標。
        draft.coords=null;
        draft.live=false;
        this.message='這個位置不在'+REGION.fullName+'，請在地圖上點選地點';
        render();
        $('#picker')?.setAttribute('open','');
        return;
      }
      draft.district=town;
      draft.coords=p;
      draft.live=true;
      draft.receivedAt=taipeiNow();
      if(!draft.timeConfirmed)draft.time=draft.receivedAt;
    }
    render();
  },
  locate(){
    if(currentView==="report" && draft?.busy)return;
    const id=++this.request;
    const fail=()=>{
      if(id!==this.request)return;
      this.message='定位失敗，請手動選點';
      if(currentView==='report'&&draft)draft.showGeo=true;
      if(currentView==='forum'&&!SITE.demo){render();return go('map');}
      render();
      $('#picker')?.setAttribute('open','');
    };
    if(!navigator.geolocation)return fail();
    this.message='正在定位…';
    render();
    navigator.geolocation.getCurrentPosition(({coords:c})=>{
      if(id===this.request)this.use({lat:c.latitude,lon:c.longitude,accuracy:c.accuracy});
    },fail,{enableHighAccuracy:true,timeout:12000});
  },
  controls(){
    const map=currentView==='map';
    const ref=$(map?'.map-grid':currentView==='report'?'#geo-slot':'.location-panel')||(currentView==='forum'?$('.near-head'):null);
    if(!ref||(currentView==='forum'&&!SITE.demo))return;
    const p=this.position,focus=map&&eventById();
    const c=Atlas.center||(focus&&this.point(focus))||p||this.origin;
    const status=p?(p.accuracy!=null?'裝置定位 ±'+Math.round(p.accuracy)+' m':'手動選點')+' · '+p.lat.toFixed(6)+', '+p.lon.toFixed(6):'可用裝置定位，或在地圖上點選';
    ref.insertAdjacentHTML(currentView==='report'?'afterbegin':'afterend',`<div class="panel geo">${map?'<h2>街道地圖</h2>':''}<button class="button primary" id="gps">裝置定位</button>
      <span role="status" class="meta">${this.message||status}</span>
      <details id="picker" ${map||currentView==='report'?'open':''}><summary>${map?'地圖與座標':'在地圖上選位置'}</summary>
      <canvas width="900" height="600" id="atlas" aria-label="街道地圖，點選可設定位置"></canvas><p class="meta" id="legend"></p>
      <button class="button" id="closer">放大</button> <button class="button" id="farther">縮小</button> <button class="button" id="here">回選點</button>
      <details class="advanced"><summary>輸入座標或匯入道路檔</summary>
      <div class="field-grid"><label>緯度<input id="lat" type="number" step="any" value="${c.lat.toFixed(7)}"></label>
      <label>經度<input id="lon" type="number" step="any" value="${c.lon.toFixed(7)}"></label></div>
      <button class="button" id="apply">套用座標</button>
      <label>匯入有使用權的本機道路 GeoJSON（WGS84）<input id="roads" type="file" accept=".geojson,.json"></label></details></details></div>`);
    const redraw=()=>{render();$('#picker').open=true};
    $('#gps').onclick=()=>this.locate();
    $('#apply').onclick=()=>{
      const lat=$('#lat').valueAsNumber,lon=$('#lon').valueAsNumber;
      if(!(Math.abs(lat)<=90&&Math.abs(lon)<=180))return alert('請填入有效經緯度');
      this.use({lat,lon});
    };
    $('#closer').onclick=()=>{Atlas.span=Math.max(50,Atlas.span/2);redraw()};
    $('#farther').onclick=()=>{Atlas.span=Math.min(100000,Atlas.span*2);redraw()};
    $('#here').onclick=()=>{Atlas.center=p||this.origin;redraw()};
    $('#roads').onchange=async e=>{
      const file=e.target.files[0];
      if(!file)return;
      try{
        if(file.size>10000000)throw Error();
        const lines=JSON.parse(await file.text()).features.flatMap(({geometry:g})=>g?.type==='LineString'?[g.coordinates]:g?.type==='MultiLineString'?g.coordinates:[]);
        if(!lines.length||!lines.every(line=>line.length>1&&line.every(([x,y])=>Number.isFinite(x)&&Number.isFinite(y)&&Math.abs(x)<=180&&Math.abs(y)<=90)))throw Error();
        Atlas.roads=lines;
        const [lon,lat]=lines[0][0];
        Atlas.center={lat,lon};
        redraw();
      }catch{alert('請使用 10 MB 內的道路線段 FeatureCollection')}
    };
    Atlas.draw(c,map?filterEvents():[]);
  }
};
const Atlas={
  span:400,center:null,roads:[],
  draw(c,events){
    const canvas=$('#atlas'),ctx=canvas.getContext('2d');
    const sy=111195*900/this.span,sx=sy*Math.max(.001,Math.cos(c.lat*Math.PI/180));
    const xy=({lon,lat})=>[450+(lon-c.lon)*sx,300-(lat-c.lat)*sy];
    ctx.fillStyle='#e8efe4';ctx.fillRect(0,0,900,600);
    const line=(points,width,color,dash=[])=>{
      ctx.beginPath();
      for(const point of points)ctx.lineTo(...xy(point));
      ctx.setLineDash(dash);ctx.lineWidth=width;ctx.strokeStyle=color;ctx.stroke();ctx.setLineDash([]);
    };
    ctx.lineCap=ctx.lineJoin='round';
    const zoom=Math.max(.5,Math.min(2,400/this.span));
    const size={p:26,s:24,t:20,r:13,x:4};
    const near=ROADS.find(area=>c.lon>area.lon-.004&&c.lon<area.lon+.013&&c.lat>area.lat-.004&&c.lat<area.lat+.011);
    const roads=[...(near?.lines||[]),...this.roads.map(points=>({kind:'r',name:'',points:points.map(([lon,lat])=>({lon,lat}))}))];
    if(!roads.length){
      ctx.strokeStyle='#cad9cd';ctx.lineWidth=1;
      for(let i=0;i<=900;i+=100){
        ctx.beginPath();ctx.moveTo(i,0);ctx.lineTo(i,600);ctx.moveTo(0,i);ctx.lineTo(900,i);ctx.stroke();
      }
    }
    for(const road of roads)if(road.kind!=='x')line(road.points,size[road.kind]*zoom+4,'#c3cfc2');
    for(const road of roads)if(road.kind!=='x')line(road.points,size[road.kind]*zoom,road.kind==='p'?'#f6d79a':road.kind==='r'?'#ffffff':'#fdf0c6');
    for(const road of roads)if(road.kind==='x'){line(road.points,5,'#78857d');line(road.points,2.5,'#f4f7f2',[9,9])}
    const named=new Set(),taken=events.map(e=>xy(Geo.point(e)));
    ctx.textAlign='center';ctx.textBaseline='middle';ctx.font='600 21px "Noto Sans TC","Microsoft JhengHei",sans-serif';
    for(const kind of ['p','s','t','r'])for(const road of roads){
      if(road.kind!==kind||!road.name||named.has(road.name)||(kind==='r'&&this.span>500))continue;
      let best=null;
      const at=road.points.map(xy);
      for(let i=1;i<at.length;i++){
        const [x1,y1]=at[i-1],[x2,y2]=at[i],x=(x1+x2)/2,y=(y1+y2)/2,length=Math.hypot(x2-x1,y2-y1);
        if(x>60&&x<840&&y>40&&y<560&&length>(best?.length||road.name.length*17))best={x,y,length,turn:Math.atan2(y2-y1,x2-x1)};
      }
      if(!best||taken.some(([x,y])=>Math.hypot(x-best.x,y-best.y)<75))continue;
      named.add(road.name);taken.push([best.x,best.y]);
      let turn=best.turn;
      if(turn>Math.PI/2)turn-=Math.PI;if(turn<=-Math.PI/2)turn+=Math.PI;
      const draw=(text,x,y)=>{ctx.lineWidth=5;ctx.strokeStyle='#fffdf4';ctx.strokeText(text,x,y);ctx.fillStyle='#42564b';ctx.fillText(text,x,y)};
      ctx.save();ctx.translate(best.x,best.y);
      if(Math.abs(turn)>1.05){[...road.name].forEach((letter,i)=>draw(letter,0,(i-(road.name.length-1)/2)*22))}
      else{ctx.rotate(turn);draw(road.name,0,0)}
      ctx.restore();
    }
    ctx.textAlign='left';ctx.textBaseline='alphabetic';
    if(near){
      ctx.font='17px sans-serif';const note='© OpenStreetMap 貢獻者';const width=ctx.measureText(note).width;
      ctx.fillStyle='#ffffffdd';ctx.fillRect(900-width-18,572,width+18,28);ctx.fillStyle='#42564b';ctx.fillText(note,900-width-9,592);
    }
    const markers=events.map(e=>({e,at:xy(Geo.point(e))}));
    ctx.font='bold 25px sans-serif';
    for(const {e,at:[x,y]} of markers){
      ctx.fillStyle='#fff';ctx.beginPath();ctx.arc(x,y,17,0,Math.PI*2);ctx.fill();
      ctx.fillStyle=P03.photos(e).length?'#175840':'#96521e';
      ctx.beginPath();ctx.arc(x,y,13,0,Math.PI*2);ctx.fill();
      ctx.lineWidth=6;ctx.strokeStyle='#fff';ctx.strokeText(e.id,x+20,y-12);ctx.fillText(e.id,x+20,y-12);
    }
    if(Geo.position){
      ctx.lineWidth=6;ctx.strokeStyle='#2165c6';ctx.beginPath();ctx.arc(...xy(Geo.position),19,0,Math.PI*2);ctx.stroke();
    }
    $('#legend').textContent=(near?near.label:'此處沒有內建道路資料，可輸入座標或匯入道路檔')+' · 北方朝上 · 圖寬 '+this.span+' 公尺 · 藍圈是你的位置，點圓點看貼文。';
    canvas.onclick=e=>{
      const x=e.offsetX*900/canvas.clientWidth,y=e.offsetY*600/canvas.clientHeight;
      const hit=markers.find(m=>Math.hypot(m.at[0]-x,m.at[1]-y)<18);
      if(hit)return go('event',hit.e.id);
      const lat=c.lat+(300-y)/sy,lon=c.lon+(x-450)/sx;
      if(Math.abs(lat)<=90&&Math.abs(lon)<=180)Geo.use({lat,lon});
    };
  }
};
