(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;if(root)root.AgendaContinuityEngine=api;})(typeof globalThis!=='undefined'?globalThis:this,function(){'use strict';
function clamp(n,min,max){return Math.max(min,Math.min(max,n));}
function calculateContinuityScore(anime,context={}){
 const a=anime||{},c=context||{},base=globalThis.AgendaPriorityEngine?.calculatePriorityScore?.(a)||{score:35,progressKnown:false};
 const count=Math.max(0,Number(c.weeklyCount)||0),day=Math.max(0,Number(c.dayIndex)||0),last=Number.isFinite(Number(c.lastAssignedDay))?Number(c.lastAssignedDay):-99;
 const gap=day-last,enabled=c.continuityEnabled!==false&&a.agendaContinuity!==false;
 const maxFrequency=Number(a.weeklyTarget)||0;
 const frequencyPenalty=Math.min(28,count*9+(maxFrequency>0&&count>=maxFrequency?18:0));
 const consecutivePenalty=enabled&&gap===1?18:0;
 const tooClosePenalty=enabled&&gap===2?6:0;
 const candidate=Math.max(0,Number(c.candidateEpisode)||0),expected=Math.max(0,Number(c.expectedEpisode)||0);
 const sequencePenalty=candidate>0&&expected>0?Math.min(35,Math.abs(candidate-expected)*12):0;
 const spacingBonus=enabled&&last>=0&&gap>=3?Math.min(8,gap-2)*1.5:0;
 const priorityWeight=1+base.score/50;
 const score=(priorityWeight*100)/(count+1)-frequencyPenalty-consecutivePenalty-tooClosePenalty-sequencePenalty+spacingBonus;
 return {score:Math.round(score*1000)/1000,priorityScore:base.score,frequencyPenalty,consecutivePenalty,tooClosePenalty,sequencePenalty,spacingBonus,gap,weeklyCount:count};
}
return Object.freeze({calculateContinuityScore});
});