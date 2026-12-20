'use strict';
// 儲存層。網站其他程式只透過 Repository 的 open、read、write 存取資料。
// 之後要接雲端資料庫，改寫這三個函式即可。
const legacyKey='P03_MIAOLI-v0.5:state';
const databaseName=SITE.demo?'P03-Miaoli':'RenRenYouLu-'+REGION.id;
let committed;
let database;
let migration='此裝置的 IndexedDB';
function validateState(data){
  if(!Array.isArray(data?.events)||!data.wallets?.A||!data.wallets?.B||
    !['A','B'].includes(data.person)||!Number.isSafeInteger(data.nextId)||
    !['forum','map','data'].includes(data.home))throw Error('format');
  const timestamp=value=>typeof value==='string'&&/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d$/.test(value)&&Number.isFinite(P03.stamp(value));
  const person=id=>id==='A'||id==='B'||id==='C';
  const count=n=>Number.isSafeInteger(n)&&n>=0;
  const list=items=>Array.isArray(items)&&items.every(x=>typeof x==='string');
  if(!timestamp(data.time)||!['latest','popular','nearby'].includes(data.sort)||
    (data.pendingReviews&&!Array.isArray(data.pendingReviews)))throw Error('format');
  for(const pending of data.pendingReviews||[]){
    if(!timestamp(pending.time)||!person(pending.person))throw Error('format');
  }
  for(const wallet of [data.wallets.A,data.wallets.B]){
    if(!count(wallet.points)||!count(wallet.draws)||!list(wallet.boxes)||
      !wallet.boxes.every(id=>['street','travel'].includes(id))||
      !wallet.items||!Object.values(wallet.items).every(count)||
      !wallet.days||!Object.values(wallet.days).every(d=>count(d.count)&&count(d.points)))throw Error('format');
  }
  const ids=new Set();
  for(const event of data.events){
    if(ids.has(event.id)||typeof event.id!=='string'||Number(event.id.slice(1))>=data.nextId||
      !person(event.author)||!P03.districts.includes(event.district)||!timestamp(event.created)||typeof event.place!=='string'||
      ![event.x,event.y,event.mapX,event.mapY].every(Number.isFinite)||
      !list(event.experiences)||!event.observations?.length)throw Error('format');
    ids.add(event.id);
    if(event.coords&&(!Number.isFinite(event.coords.lat)||!Number.isFinite(event.coords.lon)||
      Math.abs(event.coords.lat)>90||Math.abs(event.coords.lon)>180))throw Error('format');
    for(const message of event.comments){
      if(!person(message.person)||!count(message.id)||!list(message.reactions)||
        (message.replyTo!=null&&!count(message.replyTo)))throw Error('format');
    }
    for(const group of Object.values(event.suggestions)){
      if(!Array.isArray(group)||!group.every(item=>person(item.person)))throw Error('format');
    }
    if(!/^E[0-9]+$/.test(event.id)||!Array.isArray(event.comments)||!Array.isArray(event.observations)||
      !Array.isArray(event.experiences)||!event.suggestions)throw Error('format');
    for(const row of event.observations){
      if(!person(row.person)||!timestamp(row.time)||(row.acceptedAt&&!timestamp(row.acceptedAt))||
        (row.photo&&!/^(p\d+|local-[a-f0-9-]+)$/.test(row.photo))||
        (row.sampleMasks&&!Array.isArray(row.sampleMasks)))throw Error('format');
      if(row.image&&!/^data:image\/jpeg;base64,[a-zA-Z0-9+/=]+$/.test(row.image))throw Error('image');
    }
  }
  return data;
}
const Repository={
  async open(){
    database=await new Promise((resolve,reject)=>{
      const request=indexedDB.open(databaseName,1);
      request.onupgradeneeded=()=>request.result.createObjectStore('snapshots');
      request.onsuccess=()=>resolve(request.result);
      request.onerror=()=>reject(request.error);
      request.onblocked=()=>reject(Error('blocked'));
    });
    database.onversionchange=()=>database.close();
    committed=await this.read();
    if(committed!==undefined)return validateState(JSON.parse(committed));
    const old=SITE.demo&&localStorage.getItem(legacyKey);
    const value=old?validateState(JSON.parse(old)):P03.seed();
    await this.write(JSON.stringify(value));
    if(await this.read()!==committed)throw Error('verify');
    if(old)migration='已移轉並讀回核對，原 localStorage 仍保留';
    return value;
  },
  read(){
    return new Promise((resolve,reject)=>{
      const request=database.transaction('snapshots').objectStore('snapshots').get('current');
      request.onsuccess=()=>resolve(request.result);
      request.onerror=()=>reject(request.error);
    });
  },
  write(next){
    const expected=committed;
    return new Promise((resolve,reject)=>{
      const tx=database.transaction('snapshots','readwrite');
      const store=tx.objectStore('snapshots');
      let conflict=false;
      const request=store.get('current');
      request.onsuccess=()=>{
        if(request.result!==expected){
          conflict=true;
          tx.abort();
          return;
        }
        store.put(next,'current');
      };
      tx.oncomplete=()=>{committed=next;resolve()};
      tx.onabort=()=>reject(conflict?Error('changed'):tx.error||Error('abort'));
    });
  }
};
