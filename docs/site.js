'use strict';
const options=document.querySelectorAll('.tabs button');
for (const button of options) {
  button.addEventListener('click',()=>{
    for(const option of options){
      const on=option===button;
      option.setAttribute('aria-pressed',String(on));
      document.getElementById(option.getAttribute('aria-controls')).hidden=!on;
    }
  });
}
const copy=document.getElementById('copy'),original=copy.textContent;
const zh=document.documentElement.lang==='zh-CN';
let timer;
copy.addEventListener('click',async()=>{
 const code=copy.previousElementSibling;
 try{
   await navigator.clipboard.writeText(code.textContent);
   copy.textContent=zh?'已复制':'Copied';
 }catch{
   const range=document.createRange();range.selectNodeContents(code);
   const selection=getSelection();selection.removeAllRanges();selection.addRange(range);
   copy.textContent=zh?'按 Ctrl+C':'Ctrl+C';
 }
 clearTimeout(timer);timer=setTimeout(()=>copy.textContent=original,2200);
});
