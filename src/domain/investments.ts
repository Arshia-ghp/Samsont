import type { InvestmentTrade } from './types';
export interface Position { quantity:number; cost:number; averageCost:number; realizedPnl:number; invested:number }
export function calculatePosition(trades:InvestmentTrade[],method:'FIFO'|'AVERAGE'='FIFO'):Position {
 const sorted=[...trades].sort((a,b)=>a.date.localeCompare(b.date)||(a.createdAt || '').localeCompare(b.createdAt || '')||a.id.localeCompare(b.id));
 let quantity=0,cost=0,realizedPnl=0,invested=0;
 const lots:{qty:number;unitCost:number}[]=[];
 for(const t of sorted){
  if(!(t.quantity>0)||t.unitPrice<0||t.fee<0||t.tax<0) throw new Error('مقادیر معامله نامعتبر است');
  const gross=t.quantity*t.unitPrice;
  if(t.side==='buy'){
   const total=gross+t.fee+t.tax; quantity+=t.quantity; cost+=total; invested+=total;
   if(method==='FIFO') lots.push({qty:t.quantity,unitCost:total/t.quantity});
  } else {
   if(t.quantity>quantity+1e-8) throw new Error('تعداد فروش از موجودی قابل فروش بیشتر است');
   const proceeds=gross-t.fee-t.tax; let soldCost=0;
   if(method==='FIFO'){
    let remain=t.quantity;
    while(remain>1e-8){const lot=lots[0];if(!lot)throw new Error('لات خرید کافی وجود ندارد');const take=Math.min(remain,lot.qty);soldCost+=take*lot.unitCost;lot.qty-=take;remain-=take;if(lot.qty<=1e-8)lots.shift();}
   } else soldCost=quantity===0?0:cost*(t.quantity/quantity);
   realizedPnl+=proceeds-soldCost; quantity-=t.quantity; cost-=soldCost;
  }
 }
 return {quantity,cost,averageCost:quantity>0?cost/quantity:0,realizedPnl,invested};
}
export function unrealizedPnl(position:Position,currentPrice:number):number { return position.quantity*currentPrice-position.cost; }
