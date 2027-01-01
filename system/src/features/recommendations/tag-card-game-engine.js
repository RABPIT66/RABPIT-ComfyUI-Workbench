
(function(){
  "use strict";
  if (!window.__taggerCoreReady) return;
  class TagCardGameEngine {
    constructor(handSize=4){
      this.handSize=Math.max(1,Number(handSize)||4);
      this.hand=[];
      this.drawNumber=0;
      this.discardState=new Map();
      this.discardHistory=[];
    }
    reset(){
      this.hand=[];
      this.drawNumber=0;
      this.discardState.clear();
      this.discardHistory=[];
    }
    pruneDiscards(isSelected=()=>false){
      const active=new Set(this.hand.map(card=>card.norm)),seen=new Set();
      this.discardHistory=this.discardHistory.filter(card=>{if(!card?.norm||active.has(card.norm)||isSelected(card.norm)||seen.has(card.norm))return false;seen.add(card.norm);return true;});
    }
    clearDiscards(){this.discardHistory=[];}
    cooldownForDiscardCount(count){
      return Number(count)>=2?15:10;
    }
    isBlocked(norm){
      const row=this.discardState.get(norm);
      return !!row && this.drawNumber < Number(row.releaseDraw||0);
    }
    redraw(drawOne,isSelected){
      const nextDraw=this.drawNumber+1;
      for(const card of this.hand){
        if(!card?.norm || isSelected(card.norm)) continue;
        const old=this.discardState.get(card.norm)||{count:0,releaseDraw:0};
        const count=Math.min(3,Number(old.count||0)+1);
        const cooldown=this.cooldownForDiscardCount(count);
        this.discardState.set(card.norm,{count,releaseDraw:nextDraw+cooldown});
        this.discardHistory=this.discardHistory.filter(old=>old.norm!==card.norm);
        this.discardHistory.unshift({...card,discardDraw:nextDraw});
      }
      this.drawNumber=nextDraw;
      const next=[];
      const excluded=new Set();
      for(let i=0;i<this.handSize;i+=1){
        const card=drawOne({slot:i,drawNumber:this.drawNumber,excluded,isBlocked:(norm)=>this.isBlocked(norm)});
        if(!card?.norm) break;
        next.push(card);
        excluded.add(card.norm);
      }
      this.hand=next;
      this.pruneDiscards(isSelected);
      return next;
    }
    refill(drawOne,isSelected){
      const kept=[];
      const excluded=new Set();
      for(const card of this.hand){
        if(!card?.norm || isSelected(card.norm) || excluded.has(card.norm)) continue;
        kept.push(card);
        excluded.add(card.norm);
      }
      if(kept.length>=this.handSize){
        this.hand=kept.slice(0,this.handSize);
        this.pruneDiscards(isSelected);
        return this.hand;
      }
      const next=[...kept];
      for(let i=kept.length;i<this.handSize;i+=1){
        const card=drawOne({slot:i,drawNumber:this.drawNumber,excluded,isBlocked:(norm)=>this.isBlocked(norm)});
        if(!card?.norm) break;
        next.push(card);
        excluded.add(card.norm);
      }
      this.hand=next;
      this.pruneDiscards(isSelected);
      return next;
    }
    serialize(){
      return {
        handSize:this.handSize,
        discardHistory:this.discardHistory.map(card=>({...card})),
        drawNumber:this.drawNumber,
        hand:this.hand.map((card)=>({...card})),
        discardState:[...this.discardState.entries()].map(([norm,row])=>[norm,{...row}]),
      };
    }
    restore(state){
      this.reset();
      if(!state || typeof state!=="object") return;
      this.handSize=4;
      this.discardHistory=Array.isArray(state.discardHistory)?state.discardHistory.filter(card=>card?.norm&&card?.tag).map(card=>({...card})):[];
      this.drawNumber=Math.max(0,Number(state.drawNumber)||0);
      this.hand=Array.isArray(state.hand)?state.hand.filter((card)=>card&&card.norm).slice(0,this.handSize).map((card)=>({...card})):[];
      this.pruneDiscards();
      (Array.isArray(state.discardState)?state.discardState:[]).forEach((entry)=>{
        if(!Array.isArray(entry)||!entry[0]) return;
        this.discardState.set(String(entry[0]),{count:Number(entry[1]?.count)||0,releaseDraw:Number(entry[1]?.releaseDraw)||0});
      });
    }
  }
  window.TagCardGameEngine=TagCardGameEngine;
})();
