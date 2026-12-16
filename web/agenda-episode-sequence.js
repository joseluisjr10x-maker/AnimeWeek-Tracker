(function(root,factory){
 const api=factory();
 if(typeof module==='object'&&module.exports)module.exports=api;
 if(root)root.AgendaEpisodeSequence=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(){
 'use strict';
 function nextPendingEpisode(tokens,id){
  const pending=(Array.isArray(tokens)?tokens:[])
   .filter(token=>token&&token.id===id)
   .map(token=>Number(token.ep))
   .filter(ep=>Number.isFinite(ep)&&ep>0);
  return pending.length?Math.min(...pending):null;
 }
 function isNextPendingEpisode(tokens,token){
  if(!token||!token.id)return false;
  return Number(token.ep)===nextPendingEpisode(tokens,token.id);
 }
 return Object.freeze({nextPendingEpisode,isNextPendingEpisode});
});
