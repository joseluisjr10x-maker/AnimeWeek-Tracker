(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;if(root)root.AgendaWaitlistEngine=api;})(typeof globalThis!=='undefined'?globalThis:this,function(){'use strict';
function rankEntries(entries,getAnime,confirmedDay){
 return (Array.isArray(entries)?entries:[]).map((entry,index)=>({entry,index,anime:getAnime(entry?.id)})).filter(x=>x.entry?.id&&x.anime)
 .sort((a,b)=>{const ad=confirmedDay(a.anime),bd=confirmedDay(b.anime);return (ad?0:1)-(bd?0:1)||a.index-b.index;});
}
function choosePromotionDay(anime,days,hasCapacity,occupiedCount,confirmedDay){
 const confirmed=confirmedDay(anime);
 if(confirmed&&days.includes(confirmed))return hasCapacity(confirmed)?confirmed:null;
 if(anime?.status==='airing')return null;
 const open=days.filter(day=>hasCapacity(day));
 open.sort((a,b)=>occupiedCount(a)-occupiedCount(b)||days.indexOf(a)-days.indexOf(b));
 return open[0]||null;
}
function replacementPlan(anime,oldDay,days,hasCapacity,confirmedDay){
 const confirmed=confirmedDay(anime);
 if(confirmed&&confirmed===oldDay)return {action:'protect',reason:'emission-confirmed'};
 const alternatives=days.filter(day=>day!==oldDay&&hasCapacity(day));
 alternatives.sort((a,b)=>days.indexOf(a)-days.indexOf(b));
 return alternatives.length?{action:'move-old',day:alternatives[0]}:{action:'queue-old',reason:'no-free-day'};
}
return Object.freeze({rankEntries,choosePromotionDay,replacementPlan});
});