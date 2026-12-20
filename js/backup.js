'use strict';
const Backup={
  header:new TextEncoder().encode('P03B01'),
  async key(password,salt){
    const material=await crypto.subtle.importKey('raw',new TextEncoder().encode(password),'PBKDF2',false,['deriveKey']);
    return crypto.subtle.deriveKey(
      {name:'PBKDF2',hash:'SHA-256',salt,iterations:600000},material,
      {name:'AES-GCM',length:256},false,['encrypt','decrypt']);
  },
  async pack(text,password){
    validateState(JSON.parse(text));
    if(password.length<12)throw Error('short');
    const salt=crypto.getRandomValues(new Uint8Array(16));
    const iv=crypto.getRandomValues(new Uint8Array(12));
    const key=await this.key(password,salt);
    const ciphertext=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:this.header},key,new TextEncoder().encode(text));
    return new Blob([this.header,salt,iv,ciphertext],{type:'application/octet-stream'});
  },
  async unpack(file,password){
    if(!file||file.size<51||file.size>134217728)throw Error('size');
    const bytes=new Uint8Array(await file.arrayBuffer());
    if(!this.header.every((byte,i)=>bytes[i]===byte))throw Error('format');
    const key=await this.key(password,bytes.slice(6,22));
    const result=await crypto.subtle.decrypt({name:'AES-GCM',iv:bytes.slice(22,34),additionalData:this.header},key,bytes.subarray(34));
    return validateState(JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(result)));
  }
};
function dataPanel(){
  const photos=state.events.flatMap(e=>e.observations).filter(o=>o.image).length;
  return `<section class="panel field-stack" id="manage">
    <h2>備份與還原</h2>
    <div>${state.events.length} 件事件 · ${photos} 張本機照片</div>
    <p class="meta">資料只存在這個瀏覽器。清除瀏覽器資料、換手機或空間不足，都可能讓回報消失，建議偶爾備份。密碼忘記就無法還原。</p>
    <label>備份密碼（至少 12 字元）<input type="password" id="passphrase" autocomplete="off"></label>
    <button class="button primary" data-store="export">匯出加密備份</button>
    ${say("", '<button class="button" data-store="old">另存舊版 localStorage 加密檔</button>')}
    <label>還原檔案（上限 128 MiB）<input type="file" id="restore-file" accept=".p03"></label>
    <button class="button" data-store="restore">檢查並還原</button>
    <button class="button danger" data-store="clear">${say("清除我的所有資料", "清除本版資料並重設示範")}</button>
    <p role="status" id="store-message"></p>
  </section>`;
}
document.addEventListener('click',async event=>{
  const action=event.target.closest('[data-store]')?.dataset.store;
  if(!action||document.body.inert)return;
  const status=$('#store-message');
  const password=$('#passphrase').value;
  $('#passphrase').value='';
  const file=$('#restore-file').files[0];
  const before=committed;
  document.body.inert=true;
  status.textContent='處理中…';
  try{
    if(action==='clear'||action==='restore'){
      const clear=action==='clear';
      const data=clear?P03.seed():await Backup.unpack(file,password);
      const question=clear?say('清除這台裝置上的所有回報、留言和收藏？清除後無法復原。','清除本版所有個人資料並重設示範？舊版 localStorage 會保留。'):
        `以備份的 ${data.events.length} 件事件、照片、留言及錢包覆蓋本版全部資料？`;
      if(!await ask(question)){status.textContent='已取消';return}
      if(before!==committed)throw Error('changed');
      await Repository.write(JSON.stringify(data));
      location.reload();
      return;
    }
    const text=action==='old'?localStorage.getItem(legacyKey):await Repository.read();
    if(!text){status.textContent='找不到可以備份的資料。';return}
    const blob=await Backup.pack(text,password);
    if(blob.size>134217728)throw Error('size');
    const link=document.createElement('a');
    link.href=URL.createObjectURL(blob);
    link.download=SITE.name+'-'+say('備份',action)+'-'+Date.now()+'.p03';
    link.click();
    setTimeout(()=>URL.revokeObjectURL(link.href),30000);
    status.textContent='已建立加密檔，請確認下載完成。';
  }catch(error){
    const messages={short:'密碼至少需要 12 字元',changed:'資料已更新，請重新載入',size:'請選擇有效的 128 MiB 內備份檔',format:'檔案格式不符'};
    status.textContent=messages[error.message]||(error.name==='QuotaExceededError'?'空間不足，請釋出空間重試':'操作失敗。請核對密碼、檔案完整性、儲存權限及安全連線。');
  }finally{document.body.inert=false}
});
