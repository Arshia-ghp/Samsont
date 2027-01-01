import { useEffect, useMemo, useState, useRef, type FormEvent, type ChangeEvent, type ReactNode } from 'react';
import { ArrowDownLeft, ArrowUpRight, Wallet, Plus, LayoutDashboard, ReceiptText, ChartNoAxesCombined, Settings, Download, Search, Trash2, Pencil, TrendingUp, Coins, CalendarDays, MessageCircle, FileSpreadsheet, BellRing, RefreshCw, ArrowLeftRight } from 'lucide-react';
import { Capacitor } from '@capacitor/core';
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import { db, initializeDatabase } from './db/database';
import type { AppSettings, Category, InvestmentAsset, InvestmentTrade, Transaction, TransactionKind } from './domain/types';
import { categoryTotals, incomeSourceStats, summarizeTransactions, sortTransactionsNewestFirst } from './domain/ledger';
import { parseSmartEntry } from './domain/smart-entry';
import { calculatePosition, unrealizedPnl } from './domain/investments';
import { MIN_DATE, todayIso, toJalaliLabel, toIsoFromJalali, getPersianRange } from './lib/date';
import { randomActionMessage, randomMessage } from './lib/messages';
import { DEFAULT_SETTINGS } from './domain/defaults';
import { parseBackup } from './domain/backup';
import { formatGroupedAmount, parseGroupedAmount, parseOptionalGroupedAmount } from './lib/amount';
import { toBluBankEvent } from './domain/blu-bank-events';
import { parseBluStatementBytes, classifyBluStatementRow, findBluStatementManualCandidates, matchBluStatementNotifications, type ParsedBluStatement } from './domain/blu-statement';
import type { BluBankEvent, BluStatementRow } from './domain/types';
import BluNotifications, { type NativeBluDiagnostics } from './plugins/blu-notifications';

const money=(n:number)=>new Intl.NumberFormat('en-US',{maximumFractionDigits:0}).format(Math.round(n))+' ریال';
const id=()=>crypto.randomUUID();
type Tab='home'|'history'|'invest'|'bank'|'settings';
type Period='day'|'week'|'month'|'year'|'custom';
type BluEventDraft = {
  kind: TransactionKind;
  amount: number;
  date: string;
  categoryId?: string;
  source?: string;
  counterparty?: string;
  note?: string;
};
type StatementPreview = {
  report: ParsedBluStatement;
  duplicateCount: number;
  existingCount: number;
  matchedCount: number;
  ambiguousCount: number;
  newCount: number;
  outOfRangeCount: number;
  missingNotificationCount: number;
  manualCandidateCount: number;
};
function range(period:Exclude<Period,'custom'>,base=todayIso()){return getPersianRange(period,base);}
function parseJalaliDateText(value:string):string|null{
 const normalized=value.replace(/[۰-۹٠-٩]/g,d=>{const code=d.charCodeAt(0);return String(code>=0x06f0&&code<=0x06f9?code-0x06f0:code-0x0660);});
 const match=/^(\d{4})\/(\d{1,2})\/(\d{1,2})$/.exec(normalized);
 if(!match)return null;
 try{return toIsoFromJalali(Number(match[1]),Number(match[2]),Number(match[3]));}catch{return null;}
}
type Palette = {id:string;name:string;dark:string[];light:string[];samples:string[]};
const PALETTES:Palette[] = [
 {id:'forest',name:'سرمه‌ای و برنز',dark:['#111827','#1B2638','#29374D','#9CB4D8','#D6B77D','#F4F7FB','#B0BED0'],light:['#EFF3F8','#FFFFFF','#E3EAF2','#536F95','#A47C45','#1D2B3F','#66768B'],samples:['#111827','#9CB4D8','#D6B77D','#E3EAF2']},
 {id:'gold',name:'طلایی اشرافی',dark:['#12110F','#1D1B17','#2B2720','#D8B66A','#3DAB9B','#F5F1E8','#B9AD96'],light:['#F6F1E5','#FFFCF5','#E9DFC8','#9B762F','#167C77','#2E281D','#766A52'],samples:['#12110F','#D8B66A','#3DAB9B','#E9DFC8']},
 {id:'mono',name:'مشکی مات و سفید',dark:['#090909','#151515','#222222','#EAEAEA','#FFFFFF','#F8F8F8','#B2B2B2'],light:['#F7F7F7','#FFFFFF','#ECECEC','#2C2C2C','#111111','#1C1C1C','#707070'],samples:['#090909','#222222','#EAEAEA','#FFFFFF']},
 {id:'graphiteAqua',name:'گرافیت و فیروزه‌ای',dark:['#0B1518','#122329','#1B3036','#65D8C8','#F3B36D','#F1F7F6','#A6BCBA'],light:['#EAF4F2','#F8FCFB','#DCEBE8','#167D78','#BD7D34','#1A3031','#617C7A'],samples:['#0B1518','#1B3036','#65D8C8','#F3B36D']},
 {id:'ocean',name:'آبی اقیانوسی',dark:['#0D1526','#172238','#22314B','#82B4FF','#56D5C2','#F4F7FF','#AABBD4'],light:['#EDF3FC','#FBFDFF','#DFE8F7','#3D70C5','#188D87','#1C2A42','#667891'],samples:['#0D1526','#22314B','#82B4FF','#56D5C2']},
 {id:'emerald',name:'زمردی و شامپاینی',dark:['#0D1714','#15241F','#20352C','#73D5A5','#D8BD83','#F2F8F3','#A9BDB2'],light:['#EFF6F1','#FCFEFC','#DFECE2','#267B55','#A77D3D','#1D3326','#687D6F'],samples:['#0D1714','#20352C','#73D5A5','#D8BD83']},
 {id:'ember',name:'ذغالی و کهربایی',dark:['#171411','#24201A','#332B22','#F3B36E','#9FC9D1','#FFF8EF','#C5B7A7'],light:['#F7F1E8','#FFFDF8','#EBE1D2','#B56D2E','#3E8391','#30271F','#786D60'],samples:['#171411','#332B22','#F3B36E','#9FC9D1']},
 {id:'ice',name:'اسلیت و آبی یخی',dark:['#101922','#192630','#243541','#A5D8E8','#D6B87A','#F2F8FA','#AFC2CB'],light:['#EFF5F8','#FCFEFF','#DFE9EE','#397D9D','#A57D42','#1D3039','#647D88'],samples:['#101922','#243541','#A5D8E8','#D6B87A']}
]
function luminance(hex:string){const n=Number.parseInt(hex.replace('#',''),16);const channels=[(n>>16)&255,(n>>8)&255,n&255].map(v=>v/255).map(v=>v<=0.04045?v/12.92:Math.pow((v+0.055)/1.055,2.4));return 0.2126*channels[0]+0.7152*channels[1]+0.0722*channels[2];}
function readableText(hex:string){const l=luminance(hex),dark='#17231D';const darkContrast=(l+0.05)/(luminance(dark)+0.05),lightContrast=1.05/(l+0.05);return darkContrast>=lightContrast?dark:'#FFFFFF';}
function hexWithAlpha(hex:string,alpha:number){const n=Number.parseInt(hex.replace('#',''),16);return 'rgba('+((n>>16)&255)+','+((n>>8)&255)+','+(n&255)+','+alpha+')';}
function App(){
 const [startupError,setStartupError]=useState('');
 const [ready,setReady]=useState(false),[tab,setTab]=useState<Tab>('home'),[transactions,setTransactions]=useState<Transaction[]>([]),[categories,setCategories]=useState<Category[]>([]),[assets,setAssets]=useState<InvestmentAsset[]>([]),[trades,setTrades]=useState<InvestmentTrade[]>([]),[bankEvents,setBankEvents]=useState<BluBankEvent[]>([]),[bankStatementRows,setBankStatementRows]=useState<BluStatementRow[]>([]),[bluAccess,setBluAccess]=useState<boolean|null>(null),[bluListenerConnected,setBluListenerConnected]=useState(false),[bluDiagnostics,setBluDiagnostics]=useState<NativeBluDiagnostics|null>(null);
 const [period,setPeriod]=useState<Period>('month'),[customFromText,setCustomFromText]=useState(toJalaliLabel(range('month')[0])),[customToText,setCustomToText]=useState(toJalaliLabel(todayIso())),[toast,setToast]=useState(''),[search,setSearch]=useState(''),[kind,setKind]=useState<TransactionKind>('expense'),[amount,setAmount]=useState(''),[date,setDate]=useState(todayIso()),[dateText,setDateText]=useState(toJalaliLabel(todayIso())),[categoryId,setCategoryId]=useState('food'),[source,setSource]=useState(''),[counterparty,setCounterparty]=useState(''),[note,setNote]=useState(''),[newCategoryName,setNewCategoryName]=useState(''),[messagesEnabled,setMessagesEnabled]=useState(true),[accountingMethod,setAccountingMethod]=useState<'FIFO'|'AVERAGE'>('FIFO'),[paletteId,setPaletteId]=useState('forest'),[darkMode,setDarkMode]=useState(true),[editing,setEditing]=useState<string|null>(null),[smartText,setSmartText]=useState('');
 const [assetName,setAssetName]=useState(''),[assetKind,setAssetKind]=useState<'stock'|'gold'|'other'>('stock'),[assetUnit,setAssetUnit]=useState('واحد'),[assetId,setAssetId]=useState(''),[renamingAsset,setRenamingAsset]=useState<string|null>(null),[assetNameDraft,setAssetNameDraft]=useState(''),[tradeSide,setTradeSide]=useState<'buy'|'sell'>('buy'),[tradeQty,setTradeQty]=useState(''),[tradePrice,setTradePrice]=useState(''),[tradeFee,setTradeFee]=useState('0'),[tradeTax,setTradeTax]=useState('0'),[tradeDateText,setTradeDateText]=useState(toJalaliLabel(todayIso())),[marketPrice,setMarketPrice]=useState('');
 const [statementPreview,setStatementPreview]=useState<StatementPreview|null>(null),[statementBusy,setStatementBusy]=useState(false);
 const [bluSetupOpen,setBluSetupOpen]=useState(false);
 const bluSyncLock=useRef(false);
 useEffect(()=>{
  let active=true;
  const startupTimer=window.setTimeout(()=>{
   if(active)setStartupError('راه‌اندازی پایگاه داده بیش از ۱۵ ثانیه طول کشیده است. برنامه را دوباره بارگذاری کن؛ اطلاعات ذخیره‌شده پاک نمی‌شوند.');
  },15000);
  (async()=>{
   try{
    await initializeDatabase();
    const [t,c,as,tr,s,be,bsr]=await Promise.all([
     db.transactions.orderBy('date').reverse().toArray(),
     db.categories.toArray(),
     db.assets.toArray(),
     db.trades.toArray(),
     db.settings.get('main'),
     db.bankEvents.orderBy('receivedAt').reverse().toArray(),
     db.bankStatementRows.orderBy('date').reverse().toArray()
    ]);
    if(!active)return;
    setTransactions(sortTransactionsNewestFirst(t));
    setSource([...t].filter(row=>row.kind==='income'&&row.source?.trim()).sort((a,b)=>b.createdAt.localeCompare(a.createdAt))[0]?.source||'');
    setCategories(c);
    setAssets(as);
    setTrades(tr);
    setBankEvents(be);
    setBankStatementRows(bsr);
    setMessagesEnabled(s?.value.messagesEnabled??true);
    setAccountingMethod(s?.value.accountingMethod==='AVERAGE'?'AVERAGE':'FIFO');
    const savedPalette=s?.value.paletteId;
    setPaletteId(savedPalette&&PALETTES.some(p=>p.id===savedPalette)?savedPalette:'forest');
    setDarkMode(s?.value.darkMode??true);
    setStartupError('');
    if(s?.value.messagesEnabled??true)setToast(randomActionMessage());
    setReady(true);
    // Notification access is optional and must never block the financial workspace from opening.
    void syncBluNotifications(false);
   }catch(error){
    if(!active)return;
    const detail=error instanceof Error?error.message:'خطای ناشناخته';
    setStartupError('بازکردن اطلاعات محلی سامسونت ناموفق بود. اطلاعات حذف نشده‌اند. جزئیات: '+detail.slice(0,180));
   }finally{
    window.clearTimeout(startupTimer);
   }
  })();
  return()=>{
   active=false;
   window.clearTimeout(startupTimer);
  };
 },[]);
 useEffect(()=>{if(!toast)return;const t=setTimeout(()=>setToast(''),5200);return()=>clearTimeout(t);},[toast]);
 useEffect(()=>{if(ready&&tab==='bank'&&Capacitor.getPlatform()==='android')void syncBluNotifications(false);},[ready,tab]);
 useEffect(()=>{
  if(!ready||!Capacitor.isNativePlatform())return;
  let active=true;let syncing=false;
  const sync=()=>{if(!active||syncing||document.visibilityState!=='visible')return;syncing=true;void syncBluNotifications(false).finally(()=>{syncing=false;});};
  const timer=window.setInterval(sync,20000);
  window.addEventListener('focus',sync);
  document.addEventListener('visibilitychange',sync);
  return()=>{active=false;window.clearInterval(timer);window.removeEventListener('focus',sync);document.removeEventListener('visibilitychange',sync);};
 },[ready]);
 useEffect(()=>{const palette=PALETTES.find(p=>p.id===paletteId)||PALETTES[0];const colors=darkMode?palette.dark:palette.light;const root=document.documentElement;const bg=colors[0],surface=colors[1],card=colors[2],primary=colors[3],accent=colors[4],textColor=colors[5],muted=colors[6];root.style.colorScheme=darkMode?'dark':'light';root.dataset.theme=darkMode?'dark':'light';root.style.setProperty('--bg',bg);root.style.setProperty('--surface',surface);root.style.setProperty('--card',card);root.style.setProperty('--panel',surface);root.style.setProperty('--panel2',card);root.style.setProperty('--primary',primary);root.style.setProperty('--accent',primary);root.style.setProperty('--gold',accent);root.style.setProperty('--text',textColor);root.style.setProperty('--muted',muted);root.style.setProperty('--on-primary',readableText(primary));root.style.setProperty('--primary-soft',hexWithAlpha(primary,.16));root.style.setProperty('--accent-soft',hexWithAlpha(accent,.18));root.style.setProperty('--line',hexWithAlpha(muted,.27));root.style.setProperty('--green',darkMode?'#4adea0':'#287A56');root.style.setProperty('--red',darkMode?'#fb7185':'#B6445A');},[paletteId,darkMode]);
 const presetRange=range(period==='custom'?'month':period);const parsedCustomFrom=parseJalaliDateText(customFromText);const parsedCustomTo=parseJalaliDateText(customToText);const validCustomRange=Boolean(parsedCustomFrom&&parsedCustomTo&&parsedCustomFrom<=parsedCustomTo&&parsedCustomFrom>=MIN_DATE);const from=period==='custom'&&validCustomRange?parsedCustomFrom!:presetRange[0];const to=period==='custom'&&validCustomRange?parsedCustomTo!:presetRange[1];const summary=useMemo(()=>period==='custom'&&!validCustomRange?{income:0,expense:0,deposits:0,net:0}:summarizeTransactions(transactions,from,to),[transactions,from,to,period,validCustomRange]);const cats=useMemo(()=>period==='custom'&&!validCustomRange?[]:categoryTotals(transactions,from,to),[transactions,from,to,period,validCustomRange]);const incomeStats=useMemo(()=>period==='custom'&&!validCustomRange?[]:incomeSourceStats(transactions,from,to),[transactions,from,to,period,validCustomRange]);const allTimeMetrics=useMemo(()=>{let income=0,expense=0,deposits=0;for(const transaction of transactions){if(transaction.kind==='income')income+=transaction.amount;else if(transaction.kind==='expense')expense+=transaction.amount;else if(transaction.kind==='deposit')deposits+=transaction.amount;}return {income,expense,net:income+deposits-expense,count:transactions.length};},[transactions]);const incomeSources=useMemo(()=>{const seen=new Set<string>();return [...transactions].filter(t=>t.kind==='income'&&t.source?.trim()).sort((a,b)=>b.createdAt.localeCompare(a.createdAt)).map(t=>t.source!.trim()).filter(s=>{const key=s.toLocaleLowerCase('fa-IR');if(seen.has(key))return false;seen.add(key);return true;});},[transactions]);
  function showGratitude(fallback:string,kind?:'income'|'deposit'|'expense'){
   if(messagesEnabled){setToast(kind?randomMessage(kind):randomActionMessage());return;}
   setToast(fallback);
  }

  async function refresh(){const [t,c,as,tr,be,bsr]=await Promise.all([db.transactions.orderBy('date').reverse().toArray(),db.categories.toArray(),db.assets.toArray(),db.trades.toArray(),db.bankEvents.orderBy('receivedAt').reverse().toArray(),db.bankStatementRows.orderBy('date').reverse().toArray()]);setTransactions(sortTransactionsNewestFirst(t));setCategories(c);setAssets(as);setTrades(tr);setBankEvents(be);setBankStatementRows(bsr);}

 async function syncBluNotifications(showMessage=false){
  if(Capacitor.getPlatform()!=='android'){setBluAccess(false);setBluListenerConnected(false);setBankEvents(await db.bankEvents.orderBy('receivedAt').reverse().toArray());return;}
  if(bluSyncLock.current)return;
  bluSyncLock.current=true;
  try{
   const access=await BluNotifications.hasAccess();
   setBluAccess(access.enabled);setBluListenerConnected(Boolean(access.connected));
   setBluDiagnostics(await BluNotifications.getDiagnostics());
   if(access.enabled)setBluSetupOpen(false);
   if(access.enabled){
    const response=await BluNotifications.getPendingNotifications();
    const mapped=response.items.map(toBluBankEvent);
    if(mapped.length){
     const uniqueMapped=[...new Map(mapped.map(event=>[event.id,event])).values()];
     const existingRows=await db.bankEvents.bulkGet(uniqueMapped.map(event=>event.id));
     const newEvents=uniqueMapped.filter((event,index)=>!existingRows[index]);
     const statementRows=await db.bankStatementRows.toArray();
     const unmatchedStatementRows=statementRows.filter(row=>!row.matchedNotificationId);
     const reconciliation=matchBluStatementNotifications(unmatchedStatementRows,newEvents);
     const eventToRow=new Map<string,string>(reconciliation.matches.map(match=>[match.eventId,match.rowId] as [string,string]));
     await db.transaction('rw',[db.bankEvents,db.bankStatementRows,db.transactions],async()=>{
      for(const event of newEvents){
       const existing=await db.bankEvents.get(event.id);
       if(existing)continue;
       const rowId=eventToRow.get(event.id);
       const statementRow=rowId?await db.bankStatementRows.get(rowId):undefined;
       if(!statementRow){
        await db.bankEvents.add(event);
        continue;
       }
       if(statementRow.status==='ignored'||statementRow.status==='out_of_range'){
        await db.bankEvents.add({...event,status:'ignored'});
        await db.bankStatementRows.update(statementRow.id,{matchedNotificationId:event.id});
        continue;
       }
       if(statementRow.transactionId&&(statementRow.status==='imported'||statementRow.status==='matched')){
        const linkedTransaction=await db.transactions.get(statementRow.transactionId);
        if(linkedTransaction){
         await db.bankEvents.add({...event,status:'imported',transactionId:linkedTransaction.id});
         await db.bankStatementRows.update(statementRow.id,{matchedNotificationId:event.id});
         continue;
        }
       }
       // Keep both records linked in review when the statement row has not yet been classified.
       // Reviewing either side later updates the other side and creates only one ledger entry.
       await db.bankEvents.add(event);
       await db.bankStatementRows.update(statementRow.id,{matchedNotificationId:event.id});
      }
     });
     await BluNotifications.acknowledgeNotifications({ids:uniqueMapped.map(event=>event.id)});
     setBluDiagnostics(await BluNotifications.getDiagnostics());
    }
   }
   setBankEvents(await db.bankEvents.orderBy('receivedAt').reverse().toArray());
   setBankStatementRows(await db.bankStatementRows.orderBy('date').reverse().toArray());
   if(showMessage){if(access.enabled)showGratitude('اعلان‌های جدید بلو دریافت و بررسی شدند.');else setToast('دسترسی اعلان‌های بلو هنوز فعال نشده است.');}
  }catch(error){
   if(showMessage)setToast('دریافت اعلان‌های بلو ناموفق بود؛ دوباره تلاش کن.');
  }finally{bluSyncLock.current=false;}
 }
 async function showBluPermissionGuide(){
  if(Capacitor.getPlatform()!=='android'){setToast('خواندن اعلان‌ها فقط در نسخهٔ اندروید امکان‌پذیر است.');return;}
  try{
   const access=await BluNotifications.hasAccess();
   setBluAccess(access.enabled);setBluListenerConnected(Boolean(access.connected));
   setBluDiagnostics(await BluNotifications.getDiagnostics());
   if(access.enabled){setToast('دسترسی اعلان‌های بلو از قبل فعال است.');return;}
   setBluSetupOpen(true);
  }catch{setBluSetupOpen(true);setToast('وضعیت دسترسی خوانده نشد؛ راهنمای فعال‌سازی را دنبال کن.');}
 }
 async function openBluAppDetails(){
  try{await BluNotifications.openAppDetailsSettings();}
  catch{setToast('بازکردن اطلاعات برنامه ناموفق بود؛ از تنظیمات گوشی وارد Apps و سپس Samsont شو.');}
 }
 async function openBluAccessSettings(){
  try{await BluNotifications.openAccessSettings();}
  catch{setToast('بازکردن صفحهٔ دسترسی اعلان‌ها ناموفق بود؛ از تنظیمات گوشی Notification access را جست‌وجو کن.');}
 }
 async function verifyBluAccess(){
  try{
   const access=await BluNotifications.hasAccess();
   setBluAccess(access.enabled);setBluListenerConnected(Boolean(access.connected));
   setBluDiagnostics(await BluNotifications.getDiagnostics());
   if(access.enabled){
    setBluSetupOpen(false);
    await syncBluNotifications(false);
    showGratitude('دسترسی فعال شد؛ از این پس اعلان‌های بلو دریافت می‌شوند.');
   }else{
    setToast('هنوز دسترسی فعال نیست. اگر کلید خاکستری است، ابتدا «Allow restricted settings» را در اطلاعات برنامه فعال کن.');
   }
  }catch{setToast('بررسی دسترسی ناموفق بود؛ دوباره تلاش کن.');}
 }
 async function recordBankEvent(event:BluBankEvent,draft:BluEventDraft){
  if(!Number.isSafeInteger(draft.amount)||draft.amount<=0){setToast("مبلغ معتبر وارد کن.");return;}
  if(draft.date<MIN_DATE){setToast("تاریخ تراکنش قبل از محدودهٔ قابل ثبت دفتر مالی است.");return;}
  if(draft.kind==="expense"&&!categories.some(category=>category.id===draft.categoryId&&category.active)){
   setToast("برای هزینه یک دسته‌بندی فعال انتخاب کن.");return;
  }
  const row:Transaction={
   id:id(),kind:draft.kind,amount:draft.amount,date:draft.date,createdAt:event.receivedAt,
   categoryId:draft.kind==="expense"?draft.categoryId:undefined,
   source:draft.kind==="income"||draft.kind==="deposit"||draft.kind==="transfer"?(draft.source?.trim()||undefined):undefined,
   counterparty:draft.kind==="deposit"?(draft.counterparty?.trim()||undefined):undefined,
   note:draft.note?.trim()||undefined,
  };
  let alreadyHandled=false,needsStatementReview=false;
  try{
   await db.transaction("rw",[db.transactions,db.bankEvents,db.bankStatementRows],async()=>{
    const current=await db.bankEvents.get(event.id);
    if(!current||current.status==="imported"||current.status==="ignored"){alreadyHandled=true;return;}
    const linkedRows=await db.bankStatementRows.where("matchedNotificationId").equals(event.id).toArray();
    if(linkedRows.some(statementRow=>statementRow.status==="needs_review"&&(statementRow.possibleTransactionIds?.length??0)>0)){
     needsStatementReview=true;return;
    }
    await db.transactions.add(row);
    await db.bankEvents.update(event.id,{status:"imported",transactionId:row.id});
    for(const statementRow of linkedRows){
     if(statementRow.status==="needs_review")await db.bankStatementRows.update(statementRow.id,{
      status:"matched",reviewRequired:false,transactionId:row.id,possibleTransactionIds:[],
     });
    }
   });
  }catch(error){
   const detail=error instanceof Error?error.message:"خطای ناشناخته";
   setToast("ثبت نهایی انجام نشد: "+detail.slice(0,120));return;
  }
  if(needsStatementReview){setToast("برای جلوگیری از ثبت تکراری، ابتدا ردیف متناظر را در بخش تطبیق گزارش بلو بررسی کن.");return;}
  if(alreadyHandled){setToast("این اعلان قبلاً بررسی شده است.");return;}
  await refresh();
  showGratitude(draft.kind==="income"?"تراکنش با عنوان درآمد ثبت شد.":draft.kind==="deposit"?"واریزی غیرِدرآمدی ثبت شد.":draft.kind==="transfer"?"انتقال ثبت شد.":"هزینه ثبت شد.",draft.kind==='income'||draft.kind==='deposit'||draft.kind==='expense'?draft.kind:undefined);
 }

 async function handleBluStatementFile(e:ChangeEvent<HTMLInputElement>){
  const input=e.currentTarget;
  const file=input.files?.[0];
  input.value='';
  if(!file)return;
  setStatementBusy(true);
  setStatementPreview(null);
  try{
   const report=await parseBluStatementBytes(new Uint8Array(await file.arrayBuffer()),file.name);
   const existingRows=await db.bankStatementRows.bulkGet(report.rows.map(row=>row.id));
   const existingIds=new Set(existingRows.filter((row):row is BluStatementRow=>Boolean(row)).map(row=>row.id));
   const events=await db.bankEvents.toArray();
   const matchResult=matchBluStatementNotifications(report.rows,events);
   const matchedIds=new Set(matchResult.matches.map(match=>match.rowId));
   const newRows=report.rows.filter(row=>!existingIds.has(row.id));
   const manualCandidates=findBluStatementManualCandidates(
    newRows.filter(row=>row.date>=MIN_DATE&&!matchedIds.has(row.id)),
    await db.transactions.toArray(),
   );
   const newMatched=newRows.filter(row=>matchedIds.has(row.id)).length;
   const outOfRange=newRows.filter(row=>row.date<MIN_DATE).length;
   const missing=newRows.filter(row=>row.date>=MIN_DATE&&!matchedIds.has(row.id)).length;
   setStatementPreview({
    report,
    duplicateCount:report.duplicateRows+existingIds.size,
    existingCount:existingIds.size,
    matchedCount:newMatched,
    ambiguousCount:matchResult.ambiguousRowIds.filter(rowId=>!existingIds.has(rowId)).length,
    newCount:newRows.length,
    outOfRangeCount:outOfRange,
    missingNotificationCount:missing,
    manualCandidateCount:[...manualCandidates.values()].length,
   });
   showGratitude('گزارش با موفقیت روی همین دستگاه خوانده شد و جمع‌های بانکی کنترل شدند.');
  }catch(error){
   setToast(error instanceof Error?error.message:'خواندن گزارش بلو ناموفق بود.');
  }finally{
   setStatementBusy(false);
  }
 }

 function makeStatementTransaction(row:BluStatementRow,kind:TransactionKind,categoryId?:string):Transaction{
  const document=row.documentNumber?' · سند '+row.documentNumber:'';
  const descriptor=row.transactionType||'نوع تراکنش نامشخص';
  const noteText='ثبت از گزارش رسمی بلو · '+descriptor+document;
  return {
   id:id(),
   kind,
   amount:row.amount,
   date:row.date,
   createdAt:new Date().toISOString(),
   categoryId:kind==='expense'?(categoryId||'other'):undefined,
   source:kind==='expense'?undefined:kind==='income'?'بلو — منبع نیازمند تکمیل':kind==='deposit'?'بلو — واریزی غیرِدرآمدی':'بلو',
   note:noteText,
  };
 }

 async function importBluStatement(){
  const preview=statementPreview;
  if(!preview||statementBusy)return;
  setStatementBusy(true);
  try{
   const report=preview.report;
   const previousRows=await db.bankStatementRows.bulkGet(report.rows.map(row=>row.id));
   const existingIds=new Set(previousRows.filter((row):row is BluStatementRow=>Boolean(row)).map(row=>row.id));
   const events=await db.bankEvents.toArray();
   const eventById=new Map<string,BluBankEvent>(events.map(event=>[event.id,event] as [string,BluBankEvent]));
   const transactionsById=new Map<string,Transaction>((await db.transactions.toArray()).map(row=>[row.id,row] as [string,Transaction]));
   const eligibleRows=report.rows.filter(row=>!existingIds.has(row.id));
   const matchResult=matchBluStatementNotifications(eligibleRows,events);
   const matchByRow=new Map<string,string>(matchResult.matches.map(match=>[match.rowId,match.eventId] as [string,string]));
   const ambiguousIds=new Set(matchResult.ambiguousRowIds);
   const manualCandidates=findBluStatementManualCandidates(
    eligibleRows.filter(row=>row.date>=MIN_DATE&&!matchByRow.has(row.id)),
    [...transactionsById.values()],
   );
   const importedAt=new Date().toISOString();
   const newStatementRows:BluStatementRow[]=[];
   const newTransactions:Transaction[]=[];
   const transactionUpdates:Array<{id:string;note:string}>=[];
   const eventUpdates:Array<{id:string;transactionId:string}>=[];
   let matchedCount=0;
   let needsReviewCount=0;
   let outOfRangeCount=0;
   let ignoredCount=0;
   let possibleManualDuplicateCount=0;

   for(const parsedRow of report.rows){
    if(existingIds.has(parsedRow.id))continue;
    const suggestion=classifyBluStatementRow(parsedRow);
    const matchId=matchByRow.get(parsedRow.id);
    const matchedEvent=matchId?eventById.get(matchId):undefined;
    const base:BluStatementRow={
     ...parsedRow,
     importedAt,
     status:'needs_review',
     reviewRequired:suggestion.reviewRequired,
     ...(suggestion.kind?{suggestedKind:suggestion.kind}:{}),
     ...(suggestion.categoryId?{suggestedCategoryId:suggestion.categoryId}:{}),
     ...(matchId?{matchedNotificationId:matchId}:{}),
    };

    if(parsedRow.date<MIN_DATE){
     newStatementRows.push({...base,status:'out_of_range'});
     outOfRangeCount++;
     continue;
    }

    if(ambiguousIds.has(parsedRow.id)){
     const candidates=manualCandidates.get(parsedRow.id)||[];
     newStatementRows.push({...base,status:'needs_review',reviewRequired:true,...(candidates.length?{possibleTransactionIds:candidates}:{})});
     needsReviewCount++;
     if(candidates.length)possibleManualDuplicateCount++;
     continue;
    }

    if(matchedEvent?.status==='ignored'){
     newStatementRows.push({...base,status:'ignored',reviewRequired:false});
     ignoredCount++;
     continue;
    }

    if(matchedEvent?.transactionId){
     const existingTransaction=transactionsById.get(matchedEvent.transactionId);
     if(existingTransaction){
      const marker='جزئیات گزارش بلو: '+(parsedRow.transactionType||'نامشخص')+(parsedRow.documentNumber?' · سند '+parsedRow.documentNumber:'');
      const currentNote=existingTransaction.note||'';
      if(!currentNote.includes(marker)){
       transactionUpdates.push({id:existingTransaction.id,note:currentNote?currentNote+' · '+marker:marker});
      }
      newStatementRows.push({
       ...base,status:'matched',reviewRequired:false,
       transactionId:existingTransaction.id,
      });
      matchedCount++;
      continue;
     }
    }

    const manualCandidateIds=manualCandidates.get(parsedRow.id)||[];
    if(!matchedEvent&&manualCandidateIds.length){
     newStatementRows.push({...base,status:'needs_review',reviewRequired:true,possibleTransactionIds:manualCandidateIds});
     needsReviewCount++;
     possibleManualDuplicateCount++;
     continue;
    }

    if(suggestion.kind&&!suggestion.reviewRequired){
     const transaction=makeStatementTransaction(parsedRow,suggestion.kind,suggestion.categoryId);
     newTransactions.push(transaction);
     newStatementRows.push({
      ...base,
      status:matchedEvent?'matched':'imported',
      reviewRequired:false,
      transactionId:transaction.id,
     });
     if(matchedEvent) {
      eventUpdates.push({id:matchedEvent.id,transactionId:transaction.id});
      matchedCount++;
     }
     continue;
    }

    newStatementRows.push(base);
    needsReviewCount++;
   }

   await db.transaction('rw',[db.transactions,db.bankEvents,db.bankStatementRows],async()=>{
    if(newTransactions.length)await db.transactions.bulkAdd(newTransactions);
    for(const update of transactionUpdates)await db.transactions.update(update.id,{note:update.note});
    for(const update of eventUpdates)await db.bankEvents.update(update.id,{status:'imported',transactionId:update.transactionId});
    if(newStatementRows.length)await db.bankStatementRows.bulkAdd(newStatementRows);
   });
   await refresh();
   setStatementPreview(null);
   showGratitude('گزارش پردازش شد: '+newTransactions.length.toLocaleString('fa-IR')+' ثبت جدید، '+matchedCount.toLocaleString('fa-IR')+' تطبیق با اعلان، '+needsReviewCount.toLocaleString('fa-IR')+' مورد نیازمند بررسی، '+outOfRangeCount.toLocaleString('fa-IR')+' خارج از محدوده و '+ignoredCount.toLocaleString('fa-IR')+' مورد نادیده‌گرفته‌شده و '+possibleManualDuplicateCount.toLocaleString('fa-IR')+' احتمال تکرار با ثبت دستی.');
  }catch(error){
   setToast(error instanceof Error?error.message:'ورود گزارش بلو ناموفق بود؛ اطلاعاتی ثبت نشد.');
  }finally{
   setStatementBusy(false);
  }
 }


 async function linkStatementToExisting(row:BluStatementRow,transactionId:string){
  let unavailable=false,ignoredEvent=false;
  await db.transaction('rw',[db.transactions,db.bankEvents,db.bankStatementRows],async()=>{
   const current=await db.bankStatementRows.get(row.id);
   if(!current||current.status!=='needs_review'){unavailable=true;return;}
   const linkedEvent=row.matchedNotificationId?await db.bankEvents.get(row.matchedNotificationId):undefined;
   if(linkedEvent?.status==='ignored'){
    await db.bankStatementRows.update(row.id,{status:'ignored',reviewRequired:false,possibleTransactionIds:[]});
    ignoredEvent=true;
    return;
   }
   if(linkedEvent?.transactionId){
    const linkedTransaction=await db.transactions.get(linkedEvent.transactionId);
    if(linkedTransaction){
     await db.bankStatementRows.update(row.id,{status:'matched',reviewRequired:false,transactionId:linkedTransaction.id,possibleTransactionIds:[]});
     ignoredEvent=false;
     return;
    }
   }
   const existing=await db.transactions.get(transactionId);
   if(!existing){unavailable=true;return;}
   const marker='جزئیات گزارش بلو: '+(row.transactionType||'نامشخص')+(row.documentNumber?' · سند '+row.documentNumber:'');
   const note=existing.note||'';
   if(!note.includes(marker))await db.transactions.update(existing.id,{note:note?note+' · '+marker:marker});
   await db.bankStatementRows.update(row.id,{
    status:linkedEvent?'matched':'matched',reviewRequired:false,transactionId:existing.id,possibleTransactionIds:[],
   });
   if(linkedEvent)await db.bankEvents.update(linkedEvent.id,{status:'imported',transactionId:existing.id});
  });
  if(unavailable){setToast('این ثبت قبلی دیگر در دفتر مالی موجود نیست یا ردیف قبلاً تعیین تکلیف شده است.');return;}
  if(ignoredEvent){await refresh();showGratitude('اعلان متناظر قبلاً نادیده گرفته شده و ردیف به همان وضعیت منتقل شد.');return;}
  await refresh();
  showGratitude('ردیف گزارش به تراکنش دستی موجود متصل شد و ثبت تکراری ساخته نشد.');
 }

 async function recordStatementRow(row:BluStatementRow,kind:TransactionKind){
  if(row.amount<=0||row.date<MIN_DATE){setToast('این ردیف در محدودهٔ قابل ثبت دفتر مالی نیست.');return;}
  const transaction=makeStatementTransaction(row,kind,row.suggestedCategoryId);
  let unavailable=false,ignoredEvent=false,alreadyLinked=false;
  await db.transaction('rw',[db.transactions,db.bankEvents,db.bankStatementRows],async()=>{
   const current=await db.bankStatementRows.get(row.id);
   if(!current||current.status!=='needs_review'){unavailable=true;return;}
   const linkedEvent=row.matchedNotificationId?await db.bankEvents.get(row.matchedNotificationId):undefined;
   if(linkedEvent?.status==='ignored'){
    await db.bankStatementRows.update(row.id,{status:'ignored',reviewRequired:false});
    ignoredEvent=true;
    return;
   }
   if(linkedEvent?.transactionId){
    const linkedTransaction=await db.transactions.get(linkedEvent.transactionId);
    if(linkedTransaction){
     await db.bankStatementRows.update(row.id,{status:'matched',reviewRequired:false,transactionId:linkedTransaction.id});
     alreadyLinked=true;
     return;
    }
   }
   await db.transactions.add(transaction);
   await db.bankStatementRows.update(row.id,{
    status:linkedEvent?'matched':'imported',reviewRequired:false,transactionId:transaction.id,
    suggestedKind:kind,possibleTransactionIds:[],
   });
   if(linkedEvent)await db.bankEvents.update(linkedEvent.id,{status:'imported',transactionId:transaction.id});
  });
  if(unavailable){setToast('این ردیف قبلاً تعیین تکلیف شده است.');return;}
  if(ignoredEvent){await refresh();showGratitude('اعلان متناظر قبلاً نادیده گرفته شده و ردیف دوباره ثبت نشد.');return;}
  if(alreadyLinked){await refresh();showGratitude('اعلان متناظر قبلاً در دفتر مالی ثبت شده بود؛ ردیف گزارش به همان تراکنش متصل شد.');return;}
  await refresh();
  showGratitude('ردیف گزارش بلو به دفتر مالی اضافه شد.',kind==='income'||kind==='deposit'||kind==='expense'?kind:undefined);
 }

 async function ignoreStatementRow(row:BluStatementRow){
  await db.transaction('rw',[db.bankEvents,db.bankStatementRows],async()=>{
   const current=await db.bankStatementRows.get(row.id);
   if(current&&current.status==='needs_review')await db.bankStatementRows.update(row.id,{status:'ignored',reviewRequired:false,possibleTransactionIds:[]});
   if(row.matchedNotificationId){
    const event=await db.bankEvents.get(row.matchedNotificationId);
    if(event&&event.status!=='imported')await db.bankEvents.update(event.id,{status:'ignored'});
   }
  });
  await refresh();
  showGratitude('ردیف گزارش بانکی نادیده گرفته شد.');
 }

 async function ignoreBankEvent(event:BluBankEvent){
  await db.transaction('rw',[db.bankEvents,db.bankStatementRows],async()=>{
   const current=await db.bankEvents.get(event.id);
   if(current&&current.status!=='imported'){
    await db.bankEvents.update(event.id,{status:'ignored'});
    const linkedRows=await db.bankStatementRows.where('matchedNotificationId').equals(event.id).toArray();
    for(const statementRow of linkedRows){
     if(statementRow.status==='needs_review')await db.bankStatementRows.update(statementRow.id,{status:'ignored',reviewRequired:false,possibleTransactionIds:[]});
    }
   }
  });
  await refresh();
  showGratitude('اعلان برای ثبت در دفتر مالی نادیده گرفته شد.');
 }
 function applySmartEntry(){const mostRecentIncomeSource=source.trim()||[...transactions].filter(row=>row.kind==='income'&&row.source?.trim()).sort((a,b)=>b.createdAt.localeCompare(a.createdAt))[0]?.source?.trim()||incomeSources[0]||'';const parsed=parseSmartEntry(smartText,incomeSources,mostRecentIncomeSource);if(!parsed){setToast('جمله را واضح‌تر بنویس؛ مثلاً ۲۹۰ هزار ریال درآمد از فروش اپ');return;}setKind(parsed.kind);setAmount(formatGroupedAmount(parsed.amount));setSource(parsed.source);setCounterparty('');setNote('');setSmartText('');showGratitude(parsed.sourceInferred&&parsed.kind==='income'?`درآمد ${money(parsed.amount)} با منبع «${parsed.source}» تشخیص داده شد`:`مبلغ و نوع تراکنش تشخیص داده شد؛ بررسی کن و ثبت را بزن`,parsed.kind==='income'||parsed.kind==='deposit'||parsed.kind==='expense'?parsed.kind:undefined);}
 async function saveTransaction(e:FormEvent){
  e.preventDefault();
  const n=parseGroupedAmount(amount);
  if(!Number.isFinite(n)||n<=0){setToast('مبلغ معتبر وارد کن');return;}
  let transactionDate:string;
  try{
   const normalizedDate=dateText.replace(/[۰-۹]/g,d=>'۰۱۲۳۴۵۶۷۸۹'.indexOf(d).toString());
   const parts=normalizedDate.split('/').map(Number);
   if(parts.length!==3)throw new Error();
   transactionDate=toIsoFromJalali(parts[0],parts[1],parts[2]);
  }catch{setToast('تاریخ شمسی را به شکل ۱۴۰۵/۰۲/۱۹ وارد کن');return;}
  if(transactionDate<MIN_DATE){setToast('ثبت قبل از ۱۹ اردیبهشت ۱۴۰۵ مجاز نیست');return;}
  const row:Transaction={
   id:editing||id(),kind,amount:n,date:transactionDate,createdAt:new Date().toISOString(),
   categoryId:kind==='expense'?categoryId:undefined,
   source:kind==='expense'?undefined:(source.trim()||undefined),
   counterparty:kind==='deposit'?(counterparty.trim()||undefined):undefined,
   note:note.trim()||undefined
  };
  const clearEntry=()=>{
   setEditing(null);setAmount('');
   if(kind!=='income')setSource('');
   setCounterparty('');setNote('');
   setDate(todayIso());setDateText(toJalaliLabel(todayIso()));
  };
  try{
   await db.transactions.put(row);
   const persisted=await db.transactions.get(row.id);
   if(!persisted)throw new Error('ذخیره انجام شد اما رکورد از پایگاه داده قابل خواندن نیست.');
   const latest=sortTransactionsNewestFirst(await db.transactions.toArray());
   if(!latest.some(item=>item.id===row.id))throw new Error('رکورد ذخیره شد اما در فهرست بازخوانی‌شده پیدا نشد.');
   setTransactions(latest);
   clearEntry();
   showGratitude('تراکنش ثبت شد',kind==='expense'||kind==='deposit'||kind==='income'?kind:undefined);
  }catch(error){
   let persisted:Transaction|undefined;
   try{persisted=await db.transactions.get(row.id);}catch{}
   if(persisted){
    try{setTransactions(sortTransactionsNewestFirst(await db.transactions.toArray()));}catch{}
    clearEntry();
    setToast('تراکنش در حافظه ذخیره شده است، اما بازخوانی کامل دفتر با خطا روبه‌رو شد. بخش تراکنش‌ها را دوباره بررسی کن.');
   }else{
    const detail=error instanceof Error?error.message:'خطای ناشناخته در پایگاه داده';
    setToast('تراکنش ذخیره نشد: '+detail.slice(0,140));
   }
  }
 }
 async function editTransaction(t:Transaction){setEditing(t.id);setKind(t.kind);setAmount(formatGroupedAmount(t.amount));setDate(t.date);setDateText(toJalaliLabel(t.date));setCategoryId(t.categoryId||'food');setSource(t.source||'');setCounterparty(t.counterparty||'');setNote(t.note||'');setTab('home');window.scrollTo({top:0,behavior:'smooth'});}
 async function deleteTransaction(t:Transaction){
  if(!confirm('این تراکنش حذف شود؟'))return;
  await db.transaction('rw',[db.transactions,db.bankEvents,db.bankStatementRows],async()=>{
   await db.transactions.delete(t.id);
   const relatedEvents=await db.bankEvents.toArray();
   for(const event of relatedEvents){
    if(event.transactionId===t.id)await db.bankEvents.update(event.id,{status:'pending',transactionId:undefined});
   }
   const linkedRows=await db.bankStatementRows.where('transactionId').equals(t.id).toArray();
   for(const statementRow of linkedRows){
    await db.bankStatementRows.update(statementRow.id,{
     status:'needs_review',reviewRequired:true,transactionId:undefined,possibleTransactionIds:[],
    });
   }
   const candidateRows=await db.bankStatementRows.toArray();
   for(const statementRow of candidateRows){
    if(statementRow.possibleTransactionIds?.includes(t.id)){
     await db.bankStatementRows.update(statementRow.id,{
      possibleTransactionIds:statementRow.possibleTransactionIds.filter(id=>id!==t.id),
     });
    }
   }
  });
  await refresh();
  showGratitude('تراکنش حذف شد؛ اعلان یا ردیف گزارش مرتبط دوباره برای بررسی باز شد.');
 }
 async function addAsset(e:FormEvent){e.preventDefault();const name=assetName.trim();if(!name)return;if(assets.some(a=>a.name===name)){setToast('این نام دارایی قبلاً ثبت شده است');return;}const a={id:id(),name,kind:assetKind,unit:assetKind==='gold'?'گرم':assetUnit,currentPrice:0};await db.assets.add(a);setAssets(await db.assets.toArray());setAssetName('');showGratitude('دارایی اضافه شد');}
 function startRenameAsset(a:InvestmentAsset){setRenamingAsset(a.id);setAssetNameDraft(a.name);}
 async function saveAssetName(a:InvestmentAsset){const name=assetNameDraft.trim();if(!name){setToast('نام صندوق نمی‌تواند خالی باشد');return;}if(assets.some(other=>other.id!==a.id&&other.name.toLocaleLowerCase()===name.toLocaleLowerCase())){setToast('این نام برای دارایی دیگری ثبت شده است');return;}if(name!==a.name){await db.assets.update(a.id,{name});setAssets(await db.assets.toArray());showGratitude('نام صندوق / دارایی اصلاح شد');}setRenamingAsset(null);setAssetNameDraft('');}
 function cancelRenameAsset(){setRenamingAsset(null);setAssetNameDraft('');}
 async function addTrade(e:FormEvent){e.preventDefault();const q=Number(tradeQty),p=parseGroupedAmount(tradePrice),f=parseOptionalGroupedAmount(tradeFee),tax=parseOptionalGroupedAmount(tradeTax);let tradeDate:string;try{const normalized=tradeDateText.replace(/[۰-۹]/g,d=>'۰۱۲۳۴۵۶۷۸۹'.indexOf(d).toString());const parts=normalized.split('/').map(Number);if(parts.length!==3)throw new Error();tradeDate=toIsoFromJalali(parts[0],parts[1],parts[2]);}catch{setToast('تاریخ شمسی معامله معتبر نیست');return;}if(tradeDate<MIN_DATE){setToast('تاریخ معامله نمی‌تواند قبل از ۱۹ اردیبهشت ۱۴۰۵ باشد');return;}if(!assetId||!Number.isFinite(q)||q<=0||!Number.isFinite(p)||p<=0){setToast('دارایی، تعداد و قیمت را بررسی کن');return;}const row:InvestmentTrade={id:id(),assetId,date:tradeDate,createdAt:new Date().toISOString(),side:tradeSide,quantity:q,unitPrice:p,fee:f,tax,note};try{calculatePosition([...trades.filter(x=>x.assetId===assetId),row],accountingMethod);await db.trades.add(row);setTrades(await db.trades.toArray());setTradeQty('');setTradePrice('');showGratitude(tradeSide==='buy'?'خرید ثبت شد':'فروش ثبت شد');}catch(err){setToast(err instanceof Error?err.message:'خطا در ثبت معامله');}}
 async function addCategory(e:FormEvent){e.preventDefault();const name=newCategoryName.trim();if(!name)return;if(categories.some(c=>c.name===name)){setToast('این دسته‌بندی قبلاً وجود دارد');return;}const palette=PALETTES.find(p=>p.id===paletteId)||PALETTES[0];await db.categories.add({id:id(),name,icon:'📌',color:(darkMode?palette.dark:palette.light)[4],active:true});setCategories(await db.categories.toArray());setNewCategoryName('');showGratitude('دسته‌بندی اضافه شد');}
 async function savePreferences(patch:Partial<AppSettings>){const current=await db.settings.get('main');await db.settings.put({id:'main',value:{...DEFAULT_SETTINGS,...current?.value,...patch}});}
 async function changePalette(next:string){setPaletteId(next);await savePreferences({paletteId:next});showGratitude('رنگ‌بندی ذخیره شد.');}
 async function changeThemeMode(next:boolean){setDarkMode(next);await savePreferences({darkMode:next});showGratitude('حالت نمایش ذخیره شد.');}
 async function renameCategory(c:Category){const name=prompt('نام جدید دسته‌بندی',c.name)?.trim();if(!name||name===c.name)return;await db.categories.update(c.id,{name});setCategories(await db.categories.toArray());showGratitude('نام دسته‌بندی تغییر کرد');}
 async function toggleCategory(c:Category){await db.categories.update(c.id,{active:!c.active});setCategories(await db.categories.toArray());showGratitude(c.active?'دسته‌بندی غیرفعال شد':'دسته‌بندی فعال شد');}
 async function updateMarketPrice(a:InvestmentAsset){const p=parseGroupedAmount(marketPrice);if(!(p>0))return;await db.assets.update(a.id,{currentPrice:p});setAssets(await db.assets.toArray());setMarketPrice('');showGratitude('قیمت روز ذخیره شد');}
 async function exportBackup(){const data={format:'samsont-finance-backup',schemaVersion:5,currency:'IRR',exportedAt:new Date().toISOString(),transactions,categories,assets,trades,bankEvents,bankStatementRows,settings:{messagesEnabled,accountingMethod,paletteId,darkMode,currency:'IRR'}};const blob=new Blob([JSON.stringify(data,null,2)],{type:'application/json'});download(blob,`samsont-backup-${todayIso()}.json`);showGratitude('نسخهٔ پشتیبان آماده دانلود است.');}
 async function importBackup(e:ChangeEvent<HTMLInputElement>){
  const input=e.target,file=input.files?.[0];if(!file)return;
  try{
   const backup=parseBackup(JSON.parse(await file.text()));
   if(!confirm('اطلاعات فعلی این برنامه با داده‌های فایل پشتیبان جایگزین می‌شود. قبل از ادامه مطمئن شو که از اطلاعات فعلی نسخه پشتیبان داری. ادامه می‌دهی؟'))return;
   const current=await db.settings.get('main');
   const nextSettings:AppSettings={...DEFAULT_SETTINGS,...current?.value,...backup.settings,minDate:MIN_DATE,currency:'IRR'};
   await db.transaction('rw',[db.transactions,db.categories,db.assets,db.trades,db.settings,db.bankEvents,db.bankStatementRows],async()=>{
    await db.transactions.clear();await db.categories.clear();await db.assets.clear();await db.trades.clear();await db.bankEvents.clear();await db.bankStatementRows.clear();
    await db.transactions.bulkAdd(backup.transactions);await db.categories.bulkAdd(backup.categories);await db.assets.bulkAdd(backup.assets);await db.trades.bulkAdd(backup.trades);if(backup.bankEvents.length)await db.bankEvents.bulkAdd(backup.bankEvents);if(backup.bankStatementRows.length)await db.bankStatementRows.bulkAdd(backup.bankStatementRows);
    await db.settings.put({id:'main',value:nextSettings});
   });
   await refresh();
   setMessagesEnabled(nextSettings.messagesEnabled);
   setAccountingMethod(nextSettings.accountingMethod==='AVERAGE'?'AVERAGE':'FIFO');
   setPaletteId(PALETTES.some(p=>p.id===nextSettings.paletteId)?nextSettings.paletteId:'forest');
   setDarkMode(nextSettings.darkMode??true);
   showGratitude('بازیابی اطلاعات انجام شد');
  }catch(err){
   setToast(err instanceof Error?err.message:'فایل پشتیبان نامعتبر است؛ اطلاعات فعلی حفظ شد');
  }finally{input.value='';}
 }
 async function exportCsv(){
  const kindLabel=(value:TransactionKind)=>value==='income'?'درآمد':value==='expense'?'هزینه':value==='deposit'?'واریزی غیر‌درآمدی':'انتقال';
  const rows=[['تاریخ شمسی','نوع تراکنش','مبلغ (ریال)','دسته‌بندی','منبع / علت دریافت','نام پرداخت‌کننده','توضیحات'],
    ...transactions.map(t=>[toJalaliLabel(t.date),kindLabel(t.kind),t.amount,categories.find(c=>c.id===t.categoryId)?.name||'',t.source||'',t.counterparty||'',t.note||''])];
  const csv='\uFEFF'+rows.map(r=>r.map(x=>`"${String(x).replaceAll('"','""')}"`).join(',')).join('\r\n');
  const filename=`samsont-transactions-${todayIso()}.csv`;
  const blob=new Blob([csv],{type:'text/csv;charset=utf-8'});
  try{
   if(Capacitor.isNativePlatform()){
    const saved=await Filesystem.writeFile({path:filename,data:csv,directory:Directory.Cache,encoding:Encoding.UTF8});
    await Share.share({title:'خروجی تراکنش‌های سامسونت',text:'فایل CSV تراکنش‌های مالی سامسونت',files:[saved.uri],dialogTitle:'ذخیره یا ارسال فایل CSV'});
    showGratitude('فایل CSV آماده اشتراک‌گذاری است');
    return;
   }
   if(typeof navigator!=='undefined'&&typeof navigator.share==='function'&&typeof File!=='undefined'){
    const file=new File([blob],filename,{type:'text/csv;charset=utf-8'});
    if(!navigator.canShare||navigator.canShare({files:[file]})){
     await navigator.share({title:'خروجی تراکنش‌های سامسونت',files:[file]});
     showGratitude('فایل CSV آماده اشتراک‌گذاری است');
     return;
    }
   }
   download(blob,filename);
   showGratitude('فایل CSV آماده دانلود شد');
  }catch(error){
   if(error instanceof Error&&/cancel|abort/i.test(error.name+' '+error.message))return;
   try{download(blob,filename);showGratitude('اشتراک‌گذاری در دسترس نبود؛ دانلود فایل آغاز شد');}
   catch{setToast('ساخت فایل CSV ناموفق بود؛ دوباره تلاش کن');}
  }
 }
 async function requestSupport(){
  const message='سلام، برای استفاده از برنامه سامسونت به پشتیبانی نیاز دارم.\nنسخه برنامه: ۰.۱.۱۵\nلطفاً راهنمایی‌ام کنید.';
  try{
   if(Capacitor.isNativePlatform()){
    await Share.share({title:'درخواست پشتیبانی سامسونت',text:message,dialogTitle:'ارسال درخواست پشتیبانی'});
    showGratitude('درخواست پشتیبانی آماده ارسال شد.');
    return;
   }
   if(typeof navigator!=='undefined'&&typeof navigator.share==='function'){
    await navigator.share({title:'درخواست پشتیبانی سامسونت',text:message});
    showGratitude('درخواست پشتیبانی آماده ارسال شد.');
    return;
   }
   if(navigator.clipboard?.writeText){
    await navigator.clipboard.writeText(message);
    showGratitude('متن درخواست پشتیبانی کپی شد؛ آن را برای پشتیبانی ارسال کن');
    return;
   }
   setToast('امکان بازکردن مسیر اشتراک‌گذاری وجود ندارد');
  }catch(error){
   if(error instanceof Error&&/cancel|abort/i.test(error.name+' '+error.message))return;
   setToast('بازکردن اشتراک‌گذاری پشتیبانی ناموفق بود');
  }
 }
 if(!ready)return <div className="loading"><div className="brand-mark"><img src="./logo-transparent.png" alt=""/></div><h2>سامسونت</h2>{startupError?<><p className="startup-error">{startupError}</p><button className="primary-btn" type="button" onClick={()=>window.location.reload()}>تلاش دوباره</button><small className="hint">برنامه را حذف نکن و داده‌های آن را پاک نکن.</small></>:<p>در حال آماده‌سازی فضای مالی تو…</p>}</div>;
 const pendingBankEvents=bankEvents.filter(event=>event.status==='pending'||event.status==='needs_review');
 const visibleTransactions=transactions.filter(t=>`${t.source||''} ${t.counterparty||''} ${t.note||''} ${categories.find(c=>c.id===t.categoryId)?.name||''}`.toLowerCase().includes(search.toLowerCase()));
 return <div className="app-shell"><aside className="sidebar"><div className="brand"><div className="brand-mark"><img src="./logo-transparent.png" alt=""/></div><div><b>سامسونت</b><small>دفتر مالی شخصی</small></div></div><div className="side-label">فضای مالی</div><button className={tab==='home'?'nav active':'nav'} onClick={()=>setTab('home')}><LayoutDashboard/> ثبت روزانه</button><button className={tab==='history'?'nav active':'nav'} onClick={()=>setTab('history')}><ReceiptText/> تراکنش‌ها</button><button className={tab==='invest'?'nav active':'nav'} onClick={()=>setTab('invest')}><ChartNoAxesCombined/> سرمایه‌گذاری</button><button className={tab==='bank'?'nav active':'nav'} onClick={()=>setTab('bank')}><BellRing/> اعلان‌های بلو {bankEvents.filter(event=>event.status==='pending'||event.status==='needs_review').length>0&&<span className="bank-nav-count">{bankEvents.filter(event=>event.status==='pending'||event.status==='needs_review').length.toLocaleString('fa-IR')}</span>}</button><div className="side-bottom"><button className={tab==='settings'?'nav active':'nav'} onClick={()=>setTab('settings')}><Settings/> تنظیمات و پشتیبان</button><div className="privacy-card"><span className="privacy-dot"/> اطلاعاتت روی همین دستگاه ذخیره می‌شود.<small>Local-first · Offline ready</small></div></div></aside>
 <main className="main"><header className="topbar"><div><div className="eyebrow">PERSONAL FINANCE / ۱۴۰۵</div><h1>{tab==='home'?'ثبت روزانه':tab==='history'?'دفتر تراکنش‌ها':tab==='invest'?'سبد سرمایه‌گذاری':tab==='bank'?'اعلان‌های بانکی':'تنظیمات برنامه'}</h1></div><div className="top-actions"><span className="today-chip"><CalendarDays size={15}/>{toJalaliLabel(todayIso())}</span><div className="avatar">S</div></div></header>
 {tab==='home'&&<> <section className="stat-grid"><Stat title="کل درآمد ثبت‌شده" detail="مجموع درآمدها از ابتدای استفاده" value={money(allTimeMetrics.income)} icon={<ArrowDownLeft/>} tone="green"/><Stat title="کل هزینه ثبت‌شده" detail="مجموع هزینه‌های دفتر مالی" value={money(allTimeMetrics.expense)} icon={<ArrowUpRight/>} tone="red"/><Stat title="خالص جریان پول" detail="درآمد + واریزی غیر‌درآمدی − هزینه؛ بدون انتقال" value={money(allTimeMetrics.net)} icon={<Wallet/>} tone="blue"/><Stat title="تعداد کل تراکنش‌ها" detail="شامل درآمد، هزینه، واریزی و انتقال" value={allTimeMetrics.count.toLocaleString('fa-IR')} icon={<ReceiptText/>} tone="purple"/></section>
 {period==='custom'&&<div className="panel analysis-range-panel"><div className="panel-heading"><div><span className="eyebrow">CUSTOM DATE RANGE</span><h3>بازهٔ دلخواه تحلیل‌ها</h3></div><CalendarDays size={18}/></div><div className="analysis-date-fields"><label><span>از تاریخ (شمسی)</span><input className="field" inputMode="numeric" dir="ltr" value={customFromText} onChange={e=>setCustomFromText(e.target.value.replace(/[^0-9۰-۹٠-٩\/]/g,''))} placeholder="۱۴۰۵/۰۲/۱۹"/></label><label><span>تا تاریخ (شمسی)</span><input className="field" inputMode="numeric" dir="ltr" value={customToText} onChange={e=>setCustomToText(e.target.value.replace(/[^0-9۰-۹٠-٩\/]/g,''))} placeholder="۱۴۰۵/۰۳/۱۹"/></label></div>{!validCustomRange&&<small className="analysis-date-error">{!parsedCustomFrom||!parsedCustomTo?"هر دو تاریخ را به‌صورت معتبر و شمسی وارد کن.":parsedCustomFrom<MIN_DATE?"شروع بازه نمی‌تواند قبل از حداقل تاریخ دفتر مالی باشد.":"تاریخ شروع باید کوچک‌تر یا مساوی تاریخ پایان باشد."}</small>}<p className="hint">این بازه به‌صورت هم‌زمان روی تحلیل هزینه‌ها و تحلیل درآمدها اعمال می‌شود.</p></div>}<section className="content-grid"><div className="panel transaction-panel"><div className="panel-heading"><div><span className="eyebrow">QUICK ENTRY</span><h3>{editing?'ویرایش تراکنش':'ثبت سریع تراکنش'}</h3></div><span className="live-dot">● آماده ثبت</span></div><form onSubmit={saveTransaction} className="entry-form"><div className="smart-entry"><label className="field-label">ثبت هوشمند با جمله</label><div className="smart-entry-row"><input className="field" value={smartText} onChange={e=>setSmartText(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();applySmartEntry();}}} placeholder="مثلاً ۲۹۰ هزار ریال درآمد از فروش اپ"/><button type="button" className="secondary-btn" onClick={applySmartEntry}>تشخیص</button></div><small className="hint">مبلغ و نوع تراکنش را تشخیص می‌دهد؛ منبع آخرین درآمد به‌صورت خودکار حفظ می‌شود و برای ثبت چند دریافت مشابه نیازی به ورود دوباره منبع نیست.</small></div><div className="kind-switch"><button type="button" className={kind==='expense'?'selected expense':''} onClick={()=>setKind('expense')}><ArrowUpRight size={17}/> هزینه</button><button type="button" className={kind==='income'?'selected income':''} onClick={()=>setKind('income')}><ArrowDownLeft size={17}/> درآمد</button><button type="button" className={kind==='deposit'?'selected deposit':''} onClick={()=>setKind('deposit')}><Wallet size={17}/> واریزی غیرِدرآمدی</button><button type="button" className={kind==='transfer'?'selected transfer':''} onClick={()=>setKind('transfer')}><ArrowLeftRight size={17}/> انتقال</button></div><label className="field-label">مبلغ (ریال)</label><div className="amount-wrap"><input type="text" required inputMode="numeric" dir="ltr" autoComplete="off" placeholder="مثلاً 2,900,000" value={amount} onChange={e=>setAmount(formatGroupedAmount(e.target.value))}/><span>ریال</span></div><div className="form-two single-field"><div><label className="field-label">تاریخ</label><input className="field" type="text" inputMode="numeric" dir="ltr" placeholder="۱۴۰۵/۰۲/۱۹" value={dateText} onChange={e=>setDateText(e.target.value.replace(/[^0-9۰-۹/]/g,''))}/><small className="hint">تاریخ شمسی · شروع ثبت از ۱۹ اردیبهشت ۱۴۰۵</small></div></div>{kind==='expense'&&<><label className="field-label">دسته‌بندی هزینه</label><div className="category-grid">{categories.filter(c=>c.active).map(c=><button type="button" key={c.id} onClick={()=>setCategoryId(c.id)} className={categoryId===c.id?'category selected-cat':'category'}><span>{c.icon}</span>{c.name}</button>)}</div></>}{kind==='income'?<><label className="field-label">منبع درآمد</label><input className="field" list="income-source-suggestions" value={source} onChange={e=>setSource(e.target.value)} placeholder="مثلاً فروش اپ، مشاوره، پروژه"/><datalist id="income-source-suggestions">{incomeSources.map(s=><option key={s} value={s}/>)}</datalist>{incomeSources.length>0&&<div className="source-quick-picks"><span className="hint">منابع ثبت‌شده</span>{incomeSources.slice(0,5).map(s=><button type="button" key={s} className={source===s?'source-chip selected':'source-chip'} onClick={()=>setSource(s)}>{s}</button>)}</div>}</>:kind==='deposit'?<><label className="field-label">از چه راهی یا بابت چه چیزی؟</label><input className="field" value={source} onChange={e=>setSource(e.target.value)} placeholder="مثلاً بازپرداخت قرض، برگشت وجه، فروش وسیله"/><label className="field-label">چه کسی پرداخت کرده؟ (اختیاری)</label><input className="field" value={counterparty} onChange={e=>setCounterparty(e.target.value)} placeholder="نام شخص یا مجموعه"/></>:null}<label className="field-label">توضیحات (اختیاری)</label><input className="field" value={note} onChange={e=>setNote(e.target.value)} placeholder="برای چی پرداخت یا دریافت شد؟"/><div className="form-actions"><button className="primary-btn" type="submit"><Plus size={18}/>{editing?'ذخیره تغییرات':'ثبت تراکنش'}</button>{editing&&<button type="button" className="secondary-btn" onClick={()=>{setEditing(null);setAmount('');setNote('');setSource('');setCounterparty('')}}>انصراف</button>}<span className="entry-tip">ثبت سریع · بدون توقف</span></div></form></div>
 <div className="panel report-panel"><div className="panel-heading"><div><span className="eyebrow">SPENDING INSIGHTS</span><h3>تحلیل هزینه‌ها</h3></div><select className="period-select" value={period} onChange={e=>setPeriod(e.target.value as Period)}><option value="day">امروز</option><option value="week">این هفته</option><option value="month">این ماه</option><option value="year">امسال</option><option value="custom">بازه دلخواه</option></select></div><div className="report-total"><span>مجموع هزینه‌ها در بازهٔ انتخابی</span><b>{money(summary.expense)}</b></div><div className="report-range-label">{period==='custom'&&!validCustomRange?'بازهٔ انتخابی معتبر نیست':'از '+toJalaliLabel(from)+' تا '+toJalaliLabel(to)}</div>{cats.length===0?<Empty text="در این بازه هنوز هزینه‌ای ثبت نشده است."/>:<div className="category-bars">{cats.map(x=>{const c=categories.find(z=>z.id===x.categoryId);const pct=summary.expense?x.amount/summary.expense*100:0;return <div className="bar-row" key={x.categoryId}><div className="bar-meta"><span>{c?.icon} {c?.name||'حذف‌شده'}</span><b>{money(x.amount)}</b></div><div className="bar-track"><div className="bar-fill" style={{width:`${pct}%`,background:'var(--gold)'}}/></div></div>})}</div>}</div></section>
 <section className="panel income-report-panel"><div className="panel-heading"><div><span className="eyebrow">INCOME INSIGHTS</span><h3>تحلیل درآمدها</h3></div><select className="period-select" value={period} onChange={e=>setPeriod(e.target.value as Period)}><option value="day">امروز</option><option value="week">این هفته</option><option value="month">این ماه</option><option value="year">امسال</option><option value="custom">بازه دلخواه</option></select></div><div className="report-total"><span>مجموع درآمد در بازهٔ انتخابی</span><b>{money(summary.income)}</b></div><div className="report-range-label">{period==='custom'&&!validCustomRange?'بازهٔ انتخابی معتبر نیست':'از '+toJalaliLabel(from)+' تا '+toJalaliLabel(to)}</div>{incomeStats.length===0?<Empty text="در این بازه هنوز درآمدی ثبت نشده است."/>:<><div className="income-summary-line"><span>تعداد دریافتی‌ها: <b>{transactions.filter(t=>t.kind==='income'&&t.date>=from&&t.date<=to).length.toLocaleString('fa-IR')}</b></span><span>میانگین هر دریافتی: <b>{money(Math.round(summary.income/Math.max(1,transactions.filter(t=>t.kind==='income'&&t.date>=from&&t.date<=to).length)))}</b></span><span>منبع برتر: <b>{incomeStats[0].source}</b></span></div><div className="income-source-list">{incomeStats.map(s=><div className="income-source-item" key={s.source}><div className="bar-meta"><span>{s.source} <small>({s.count.toLocaleString('fa-IR')} ثبت)</small></span><b>{money(s.total)} · {s.share.toLocaleString('fa-IR',{maximumFractionDigits:1})}٪</b></div><div className="bar-track"><div className="bar-fill" style={{width:s.share+'%',background:'var(--green)'}}/></div><div className="income-source-meta">میانگین هر ثبت: {money(s.average)}</div></div>)}</div></>}</section>
 <section className="panel recent-panel"><div className="panel-heading"><div><span className="eyebrow">LATEST ACTIVITY</span><h3>آخرین تراکنش‌ها</h3></div><button className="text-btn" onClick={()=>setTab('history')}>مشاهده همه ←</button></div><Transactions rows={transactions.slice(0,5)} categories={categories} onEdit={editTransaction} onDelete={deleteTransaction}/></section></>}
 {tab==='history'&&<section className="panel history-panel"><div className="panel-heading"><div><span className="eyebrow">TRANSACTION LOG</span><h3>تمام تراکنش‌ها</h3></div><div className="search-box"><Search size={17}/><input placeholder="جست‌وجو در توضیحات و منابع…" value={search} onChange={e=>setSearch(e.target.value)}/></div></div><Transactions rows={visibleTransactions} categories={categories} onEdit={editTransaction} onDelete={deleteTransaction}/></section>}
 {tab==='bank'&&<section className="bank-page" data-blu-access={bluAccess?'enabled':'disabled'}>
 <div className="panel bank-connect-panel">
  <div className="panel-heading"><div><span className="eyebrow">BLU NOTIFICATION READER</span><h3>دریافت خودکار اعلان‌های بلو</h3></div><span className={bluAccess?'status-ok':'muted'}>{bluAccess?(bluListenerConnected?'● فعال و متصل':'● مجوز فعال؛ سرویس در حال اتصال'):'● غیرفعال'}</span></div>
  <p className="muted">سامسونت فقط اعلان‌های برنامهٔ بلو را می‌خواند. اعلان‌ها ابتدا روی همین گوشی ذخیره می‌شوند و پس از انتقال امن به صندوق محلی، از صف موقت اندروید پاک می‌شوند.</p>
  {Capacitor.getPlatform()==='android'&&bluDiagnostics&&<div className="blu-diagnostics" aria-live="polite">
   <b>گزارش فنی دریافت اعلان</b>
   <div className="bank-event-meta">
    <span>کل اعلان‌های دیده‌شده: {bluDiagnostics.observedCount.toLocaleString('fa-IR')}</span>
    <span>اعلان‌های بلو: {bluDiagnostics.bluObservedCount.toLocaleString('fa-IR')}</span>
    <span>ثبت‌شده در صف اندروید: {bluDiagnostics.capturedCount.toLocaleString('fa-IR')}</span>
    <span>قالب ناشناخته: {bluDiagnostics.unrecognizedCount.toLocaleString('fa-IR')}</span>
    <span>اعلان بدون متن: {bluDiagnostics.emptyCount.toLocaleString('fa-IR')}</span>
    <span>تکراری: {bluDiagnostics.duplicateCount.toLocaleString('fa-IR')}</span>
    <span>خطای ذخیره: {bluDiagnostics.storageErrorCount.toLocaleString('fa-IR')}</span>
    <span>در صف موقت اندروید: {bluDiagnostics.pendingCount.toLocaleString('fa-IR')}</span>
    <span>آخرین اعلان بلو: {bluDiagnostics.lastBluNotificationAt>0?new Date(bluDiagnostics.lastBluNotificationAt).toLocaleString('fa-IR'):'هنوز ثبت نشده'}</span>
   </div>
   <p className="hint">{bluAccess===false?'دسترسی Notification access هنوز فعال نیست.':!bluListenerConnected?'مجوز فعال است اما سرویس دریافت اندروید هنوز اتصال خود را اعلام نکرده است.':bluDiagnostics.bluObservedCount===0?'سرویس متصل است، اما هنوز هیچ اعلان از بستهٔ بلو به callback سرویس نرسیده است.':bluDiagnostics.capturedCount===0&&bluDiagnostics.unrecognizedCount>0?'اعلان‌های بلو به گوشی رسیده‌اند، اما قالب متنشان شناخته نشده است؛ نتیجهٔ آخر: '+bluDiagnostics.lastOutcome:bluDiagnostics.capturedCount>0?'لایهٔ Native اعلان بلو را دریافت و در صف محلی ثبت کرده است. اگر در صندوق چیزی نمی‌بینی، مشکل در انتقال به دفتر محلی یا نمایش است.':'اعلان بلو دیده شده اما متن کافی برای تشخیص نوع تراکنش نداشته است؛ نتیجهٔ آخر: '+bluDiagnostics.lastOutcome}</p>
  </div>}
  <div className="settings-actions">
   {Capacitor.getPlatform()==='android'&&<button className="primary-btn" type="button" onClick={()=>void showBluPermissionGuide()}>{bluAccess?'بررسی وضعیت دسترسی':'راهنمای فعال‌سازی دسترسی'}</button>}
   <button className="secondary-btn" type="button" onClick={()=>void syncBluNotifications(true)}><RefreshCw size={16}/> بررسی اعلان‌های جدید</button>
  </div>
  {bluSetupOpen&&!bluAccess&&Capacitor.getPlatform()==='android'&&<div className="blu-permission-guide">
   <div className="blu-guide-step"><b>گام ۱ — ابتدا تلاش برای فعال‌کردن دسترسی</b><p>صفحهٔ دسترسی اعلان‌ها را باز کن. ردیف «سامسونت» را پیدا کن و روی کلید خاکستری یا خود ردیف بزن. اگر پیام امنیتی اندروید دربارهٔ تنظیمات محدودشده نمایش داده شد، «تأیید / OK» را بزن. این تلاش اولیه لازم است تا گزینهٔ مجازسازی در اطلاعات برنامه ظاهر شود.</p>
    <button className="primary-btn" type="button" onClick={()=>void openBluAccessSettings()}>بازکردن صفحهٔ دسترسی اعلان‌ها</button>
   </div>
   <div className="blu-guide-step"><b>گام ۲ — مجازکردن تنظیمات محدودشده</b><p>حالا به سامسونت برگرد و اطلاعات برنامه را باز کن. در صفحهٔ اطلاعات برنامه، منوی سه‌نقطهٔ بالای صفحه را باز کن و «Allow restricted settings» یا «اجازهٔ تنظیمات محدودشده» را انتخاب و تأیید کن. این گزینه ممکن است پیش از تلاش گام اول اصلاً نمایش داده نشود.</p>
    <button className="secondary-btn" type="button" onClick={()=>void openBluAppDetails()}>بازکردن اطلاعات برنامهٔ سامسونت</button>
   </div>
   <div className="blu-guide-step"><b>گام ۳ — فعال‌کردن دسترسی</b><p>دوباره صفحهٔ دسترسی اعلان‌ها را باز کن و کلید سامسونت را روشن کن. پیام تأیید سیستم را بپذیر.</p>
    <button className="primary-btn" type="button" onClick={()=>void openBluAccessSettings()}>بازکردن دوبارهٔ صفحهٔ دسترسی</button>
   </div>
   <div className="blu-guide-step"><b>گام ۴ — آزمایش اتصال سرویس</b><p>به سامسونت برگرد و وضعیت را بررسی کن. پس از نمایش «فعال و متصل»، یک تراکنش آزمایشی تازه در بلو انجام بده و سپس «بررسی اعلان‌های جدید» را بزن.</p>
    <button className="secondary-btn" type="button" onClick={()=>void verifyBluAccess()}>بررسی مجوز و اتصال</button>
   </div>
   <small className="hint">اگر در Honor X8b منوی سه‌نقطه هنوز دیده نمی‌شود، مطمئن شو ابتدا کلید خاکستری را در صفحهٔ Notification access لمس کرده‌ای و پیام محدودیت را تأیید کرده‌ای؛ در اندروید ۱۳ به بعد این منو ممکن است فقط پس از همان تلاش ظاهر شود.</small>
  </div>}
  {Capacitor.getPlatform()!=='android'&&<small className="hint">این قابلیت به نسخهٔ اندروید سامسونت نیاز دارد و در نسخهٔ وب فعال نیست.</small>}
 </div>

 <div className="panel bank-statement-panel">
  <div className="panel-heading"><div><span className="eyebrow">LOCAL STATEMENT AUDIT</span><h3>تطبیق دوره‌ای با گزارش رسمی بلو</h3></div><FileSpreadsheet size={20}/></div>
  <p className="muted">اعلان‌های بلو منبع اصلی ثبت لحظه‌ای هستند. این گزارش فقط برای پیدا کردن اعلان‌های ازدست‌رفته، تکمیل جزئیات و کنترل صحت مانده‌هاست. فایل Excel در همین دستگاه خوانده می‌شود و به هیچ سروری ارسال نمی‌شود.</p>
  <div className="settings-actions">
   <label className="secondary-btn file-label"><FileSpreadsheet size={16}/> انتخاب گزارش Excel بلو<input type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" disabled={statementBusy} onChange={e=>void handleBluStatementFile(e)}/></label>
   {statementBusy&&<span className="hint">در حال بررسی فایل روی دستگاه…</span>}
  </div>
  {statementPreview&&<>
   <div className="stat-grid bank-statement-stats">
    <Stat title="ردیف‌های معتبر گزارش" value={statementPreview.report.totalRows.toLocaleString('fa-IR')} icon={<FileSpreadsheet/>} tone="blue"/>
    <Stat title="ردیف جدید برای پردازش" value={statementPreview.newCount.toLocaleString('fa-IR')} icon={<Plus/>} tone="green"/>
    <Stat title="تطبیق با اعلان‌های بلو" value={statementPreview.matchedCount.toLocaleString('fa-IR')} icon={<BellRing/>} tone="blue"/>
    <Stat title="موارد تکراری" value={statementPreview.duplicateCount.toLocaleString('fa-IR')} icon={<RefreshCw/>} tone="purple"/>
   </div>
   <div className="report-total"><span>ماندهٔ ابتدا: <b>{money(statementPreview.report.summary.openingBalance)}</b></span><span>ماندهٔ پایان: <b>{money(statementPreview.report.summary.closingBalance)}</b></span></div>
   <div className="bank-event-meta">
    <span>واریز: {money(statementPreview.report.summary.totalCredit)}</span>
    <span>برداشت: {money(statementPreview.report.summary.totalDebit)}</span>
    <span>خارج از محدودهٔ دفتر: {statementPreview.outOfRangeCount.toLocaleString('fa-IR')}</span>
    <span>بدون اعلان متناظر: {statementPreview.missingNotificationCount.toLocaleString('fa-IR')}</span>
    <span>احتمال ثبت دستی قبلی: {statementPreview.manualCandidateCount.toLocaleString('fa-IR')}</span>
    {statementPreview.ambiguousCount>0&&<span>تطبیق مبهم: {statementPreview.ambiguousCount.toLocaleString('fa-IR')}</span>}
   </div>
   <p className="hint status-ok">جمع واریزها، برداشت‌ها و معادلهٔ ماندهٔ ابتدا و انتهای دوره با خلاصهٔ خود بانک تطبیق دارد.</p>
   {Capacitor.getPlatform()==='android'&&<p className="hint">برای گوشی Honor، از Settings بخش App launch یا راه‌اندازی برنامه‌ها، مدیریت خودکار سامسونت را خاموش و Auto-launch، Secondary launch و Run in background را روشن کن. در Battery optimization نیز سامسونت را از بهینه‌سازی باتری مستثنا کن و کارت برنامه را در صفحهٔ برنامه‌های اخیر قفل کن.</p>}
   <div className="settings-actions">
    <button className="primary-btn" type="button" disabled={statementBusy||statementPreview.newCount===0} onClick={()=>void importBluStatement()}><FileSpreadsheet size={16}/> تطبیق و ثبت ردیف‌های جدید</button>
    <button className="secondary-btn" type="button" disabled={statementBusy} onClick={()=>setStatementPreview(null)}>لغو پیش‌نمایش</button>
   </div>
  </>}
  {bankStatementRows.length>0&&<div className="bank-event-meta"><span>ردیف‌های آرشیوشدهٔ گزارش: {bankStatementRows.length.toLocaleString('fa-IR')}</span><span>منتظر تعیین ماهیت: {bankStatementRows.filter(row=>row.status==='needs_review').length.toLocaleString('fa-IR')}</span><span>خارج از محدوده: {bankStatementRows.filter(row=>row.status==='out_of_range').length.toLocaleString('fa-IR')}</span></div>}
 </div>
 {bankStatementRows.some(row=>row.status==='needs_review')&&<div className="panel bank-statement-review-panel">
  <div className="panel-heading"><div><span className="eyebrow">STATEMENT REVIEW QUEUE</span><h3>ردیف‌های گزارش نیازمند تعیین ماهیت</h3></div><span className="live-dot">{bankStatementRows.filter(row=>row.status==='needs_review').length.toLocaleString('fa-IR')} مورد</span></div>
  <div className="bank-event-list">{bankStatementRows.filter(row=>row.status==='needs_review').map(row=><article className="bank-event" key={row.id}>
   <div className="bank-event-top"><span className={row.direction==='credit'?'bank-direction credit':'bank-direction debit'}>{row.transactionType||'نوع نامشخص'}</span><b className={row.direction==='credit'?'positive':'negative'}>{money(row.amount)}</b></div>
   <div className="bank-event-meta"><span>{row.jalaliDate}</span><span>{row.time}</span>{row.documentNumber&&<span>سند {row.documentNumber}</span>}</div>
   {row.description&&<div className="bank-event-status">{row.description}</div>}
   {row.possibleTransactionIds&&row.possibleTransactionIds.length>0&&<div className="bank-event-status">
    <b>احتمال ثبت دستی قبلی:</b> اگر یکی از موارد زیر همان تراکنش است، آن را متصل کن تا دوباره شمرده نشود.
    {row.possibleTransactionIds.map(transactionId=>{
     const candidate=transactions.find(item=>item.id===transactionId);
     return candidate?<div className="bank-event-meta" key={transactionId}><span>{candidate.kind==='expense'?'هزینه':candidate.kind==='income'?'درآمد':candidate.kind==='deposit'?'واریزی':'انتقال'} · {candidate.note||candidate.source||'ثبت بدون توضیح'}</span><button className="mini-action" type="button" onClick={()=>void linkStatementToExisting(row,transactionId)}>تطبیق با این ثبت</button></div>:null;
    })}
   </div>}
   <div className="bank-event-actions">
    {row.direction==='credit'&&<><button className="primary-btn" type="button" onClick={()=>void recordStatementRow(row,'income')}>ثبت درآمد</button><button className="secondary-btn" type="button" onClick={()=>void recordStatementRow(row,'deposit')}>واریزی غیرِدرآمدی</button></>}
    {row.direction==='debit'&&<><button className="primary-btn" type="button" onClick={()=>void recordStatementRow(row,'expense')}>ثبت هزینه</button><button className="secondary-btn" type="button" onClick={()=>void recordStatementRow(row,'transfer')}>ثبت انتقال</button></>}
    <button className="mini-action" type="button" onClick={()=>void ignoreStatementRow(row)}>نادیده گرفتن</button>
   </div>
  </article>)}</div>
 </div>}

 <div className="panel bank-queue-panel">
  <div className="panel-heading"><div><span className="eyebrow">LOCAL REVIEW QUEUE</span><h3>صندوق تراکنش‌های بانکی</h3></div><span className="live-dot">{bankEvents.filter(event=>event.status==="pending"||event.status==="needs_review").length.toLocaleString("fa-IR")} مورد منتظر بررسی</span></div>
  {pendingBankEvents.length===0?<Empty text="اعلان در انتظار بررسی وجود ندارد. اعلان‌های جدید بلو در این قسمت نمایش داده می‌شوند."/>:
   <div className="bank-event-list">{pendingBankEvents.map(event=>
    event.status==="pending"||event.status==="needs_review"
     ? <BluPendingReviewCard key={event.id} event={event} categories={categories} onConfirm={recordBankEvent} onIgnore={ignoreBankEvent}/>
     : <article className="bank-event" key={event.id}>
        <div className="bank-event-top">
         <span className={event.direction==="credit"?"bank-direction credit":event.direction==="debit"?"bank-direction debit":"bank-direction"}>{event.direction==="credit"?"واریز پول":event.direction==="debit"?"برداشت پول":"نوع تراکنش نامشخص"}</span>
         <b className={event.direction==="credit"?"positive":event.direction==="debit"?"negative":""}>{event.amount===null?"مبلغ نامشخص":money(event.amount)}</b>
        </div>
        <div className="bank-event-meta"><span>{event.jalaliDate||toJalaliLabel(event.date)}</span><span>{event.time||"ساعت نامشخص"}</span>{event.balance!==null&&<span>موجودی پس از تراکنش: {money(event.balance)}</span>}</div>
        <div className="bank-event-status">{event.status==="imported"?"ثبت‌شده در دفتر مالی":"نادیده گرفته‌شده"}</div>
       </article>
   )}</div>
  }
 </div>
</section>}
 {tab==='invest'&&<><section className="stat-grid"><Stat title="تعداد دارایی‌ها" value={String(assets.length)} icon={<Coins/>} tone="blue"/><Stat title="سود و زیان تحقق‌یافته" value={money(assets.reduce((s,a)=>s+calculatePosition(trades.filter(t=>t.assetId===a.id),accountingMethod).realizedPnl,0))} icon={<TrendingUp/>} tone="green"/><Stat title="ارزش روز ثبت‌شده" value={money(assets.reduce((s,a)=>s+(a.currentPrice||0)*calculatePosition(trades.filter(t=>t.assetId===a.id),accountingMethod).quantity,0))} icon={<Wallet/>} tone="purple"/><Stat title="مجموع تعداد / وزن دارایی‌ها" value={assets.reduce((s,a)=>s+calculatePosition(trades.filter(t=>t.assetId===a.id),accountingMethod).quantity,0).toLocaleString('fa-IR')} icon={<ChartNoAxesCombined/>} tone="red"/></section><section className="content-grid"><div className="panel"><div className="panel-heading"><div><span className="eyebrow">PORTFOLIO</span><h3>دارایی‌های من</h3></div></div><form className="asset-form" onSubmit={addAsset}><input className="field" placeholder="نام دارایی؛ مثلاً صندوق طلا" value={assetName} onChange={e=>setAssetName(e.target.value)}/><select className="field" value={assetKind} onChange={e=>setAssetKind(e.target.value as typeof assetKind)}><option value="stock">سهام / صندوق (مفید)</option><option value="gold">طلا</option><option value="other">سایر</option></select><button className="primary-btn"><Plus size={16}/> افزودن</button></form>{assets.length===0?<Empty text="هنوز دارایی‌ای اضافه نکرده‌ای."/>:assets.map(a=>{const pos=calculatePosition(trades.filter(t=>t.assetId===a.id),accountingMethod);const up=unrealizedPnl(pos,a.currentPrice||0);return <div className="asset-row" key={a.id}><div className="asset-symbol">{a.kind==='gold'?'Au':a.kind==='stock'?'M':'+'}</div><div className="asset-info"><b>{a.name}</b><small>{pos.quantity.toLocaleString('fa-IR')} {a.unit} · میانگین خرید {money(pos.averageCost)}</small></div><div className="asset-pnl"><b className={up+pos.realizedPnl>=0?'positive':'negative'}>{money(up+pos.realizedPnl)}</b><small>سود/زیان کل</small></div>{renamingAsset===a.id?<div className="asset-rename-editor"><input className="field" aria-label="نام جدید صندوق یا دارایی" value={assetNameDraft} onChange={e=>setAssetNameDraft(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();void saveAssetName(a);}if(e.key==='Escape')cancelRenameAsset();}} autoFocus/><button type="button" className="mini-action" onClick={()=>void saveAssetName(a)}>ذخیره</button><button type="button" className="mini-action" onClick={cancelRenameAsset}>لغو</button></div>:<button type="button" className="mini-action asset-rename" title="ویرایش نام صندوق یا دارایی" onClick={()=>startRenameAsset(a)}><Pencil size={14}/> تغییر نام</button>}<div className="price-editor"><input aria-label="قیمت روز" placeholder="قیمت روز (ریال)" inputMode="numeric" value={assetId===a.id?marketPrice:formatGroupedAmount(a.currentPrice||'')} onFocus={()=>{setAssetId(a.id);setMarketPrice(formatGroupedAmount(a.currentPrice||''));}} onChange={e=>setMarketPrice(formatGroupedAmount(e.target.value))}/><button onClick={()=>updateMarketPrice(a)}>ثبت قیمت</button></div></div>})}</div><div className="panel"><div className="panel-heading"><div><span className="eyebrow">NEW TRADE</span><h3>ثبت خرید / فروش</h3></div></div><form className="entry-form" onSubmit={addTrade}><div className="kind-switch"><button type="button" className={tradeSide==='buy'?'selected income':''} onClick={()=>setTradeSide('buy')}>خرید</button><button type="button" className={tradeSide==='sell'?'selected expense':''} onClick={()=>setTradeSide('sell')}>فروش</button></div><label className="field-label">تاریخ معامله (شمسی)</label><input className="field" dir="ltr" value={tradeDateText} onChange={e=>setTradeDateText(e.target.value.replace(/[^0-9۰-۹/]/g,''))} placeholder="۱۴۰۵/۰۲/۱۹"/><label className="field-label">دارایی</label><select className="field" value={assetId} onChange={e=>setAssetId(e.target.value)}><option value="">انتخاب دارایی</option>{assets.map(a=><option key={a.id} value={a.id}>{a.name}</option>)}</select><div className="form-two"><div><label className="field-label">تعداد / وزن</label><input className="field" type="number" min="0" step="any" value={tradeQty} onChange={e=>setTradeQty(e.target.value)} placeholder="مثلاً ۱۲.۵"/></div><div><label className="field-label">قیمت هر واحد</label><input className="field" inputMode="numeric" value={tradePrice} onChange={e=>setTradePrice(formatGroupedAmount(e.target.value))} placeholder="ریال"/></div><div><label className="field-label">کارمزد</label><input className="field" inputMode="numeric" value={tradeFee} onChange={e=>setTradeFee(formatGroupedAmount(e.target.value))}/></div><div><label className="field-label">مالیات / عوارض</label><input className="field" inputMode="numeric" value={tradeTax} onChange={e=>setTradeTax(formatGroupedAmount(e.target.value))}/></div></div><button className="primary-btn full-btn"><Plus size={17}/> ثبت {tradeSide==='buy'?'خرید':'فروش'}</button><p className="hint">قیمت هر واحد، کارمزد، مالیات و قیمت روز دارایی را به ریال وارد کن. محاسبه سود تحقق‌یافته با روش {accountingMethod==='FIFO'?'FIFO (اولین خرید، اولین فروش)':'میانگین موزون'} انجام می‌شود.</p></form></div></section><section className="panel"><div className="panel-heading"><div><span className="eyebrow">TRADE HISTORY</span><h3>تاریخچه معاملات</h3></div></div>{trades.length===0?<Empty text="معامله‌ای ثبت نشده است."/>:trades.slice().sort((a,b)=>b.date.localeCompare(a.date)).map(t=><div className="trade-row" key={t.id}><span className={t.side==='buy'?'trade-buy':'trade-sell'}>{t.side==='buy'?'خرید':'فروش'}</span><b>{assets.find(a=>a.id===t.assetId)?.name}</b><span>{t.quantity} واحد</span><span>{money(t.unitPrice)}</span><small>{toJalaliLabel(t.date)}</small></div>)}</section></>}
 {tab==='settings'&&<section className="settings-grid">
 <div className="panel theme-panel"><div className="panel-heading"><div><span className="eyebrow">COLOR & APPEARANCE</span><h3>شخصی‌سازی رنگ‌بندی</h3></div></div><p className="muted">هشت پالت مدرن با کنتراست دقیق در حالت روشن و تاریک؛ از مشکی مات و فیروزه‌ای تا آبی اقیانوسی، زمردی و کهربایی.</p><div className="theme-mode-switch"><button type="button" className={darkMode?'selected':''} onClick={()=>changeThemeMode(true)}>تاریک</button><button type="button" className={!darkMode?'selected':''} onClick={()=>changeThemeMode(false)}>روشن</button></div><div className="palette-list">{PALETTES.map(p=><button type="button" key={p.id} className={paletteId===p.id?'palette-option selected':'palette-option'} onClick={()=>changePalette(p.id)}><span className="palette-copy"><b>{p.name}</b><small>{darkMode?'حالت تاریک':'حالت روشن'}</small></span><span className="swatches">{p.samples.map((color,i)=><i key={i} style={{background:color}}/>)}</span>{paletteId===p.id&&<span className="palette-check">✓</span>}</button>)}</div></div>
 <div className="panel"><div className="panel-heading"><div><span className="eyebrow">DATA CONTROL</span><h3>پشتیبان‌گیری و بازیابی</h3></div></div><p className="muted">اطلاعات روی همین دستگاه نگهداری می‌شود. برای جلوگیری از ازدست‌رفتن داده‌ها، مرتباً نسخه پشتیبان بگیر.</p><div className="settings-actions"><button className="primary-btn" onClick={exportBackup}><Download size={17}/> دریافت پشتیبان JSON</button><button className="secondary-btn" type="button" onClick={()=>void exportCsv()}><FileSpreadsheet size={17}/> دریافت / اشتراک‌گذاری CSV</button><label className="secondary-btn file-label"><Plus size={17}/> بازیابی پشتیبان JSON<input type="file" accept="application/json" onChange={importBackup}/></label></div></div>
 <div className="panel"><div className="panel-heading"><div><span className="eyebrow">BLU BANK CONNECTION</span><h3>اتصال به بلوبانک</h3></div><BellRing size={18}/></div><p className="muted">در نسخهٔ اندروید، سامسونت اعلان‌های تراکنش بلو را به‌صورت خودکار و فقط روی همین دستگاه دریافت می‌کند. برای اعلان‌های ازدست‌رفته، گزارش رسمی بانک بعداً برای تطبیق استفاده می‌شود.</p><div className="setting-line"><span><b>وضعیت دسترسی اعلان‌ها</b><small>مجوز را خودت از تنظیمات ویژهٔ اندروید فعال می‌کنی.</small></span><b className={bluAccess?'status-ok':'muted'}>{Capacitor.getPlatform()!=='android'?'فقط نسخه اندروید':bluAccess?(bluListenerConnected?'فعال و متصل':'مجوز فعال؛ سرویس هنوز متصل نشده'):'فعال نشده'}</b></div><div className="settings-actions"><button className="primary-btn" type="button" onClick={()=>void openBluAccessSettings()}>تنظیم دسترسی اعلان‌ها</button><button className="secondary-btn" type="button" onClick={()=>setTab('bank')}>باز کردن صندوق اعلان‌های بلو</button></div></div>
 <div className="panel"><div className="panel-heading"><div><span className="eyebrow">HELP & SUPPORT</span><h3>پشتیبانی سامسونت</h3></div></div><p className="muted">برای دریافت راهنمایی، درخواست پشتیبانی را از طریق پیام‌رسان یا برنامه ایمیل گوشی به اشتراک بگذار.</p><div className="settings-actions"><button className="primary-btn" type="button" onClick={requestSupport}><MessageCircle size={17}/> درخواست پشتیبانی</button></div></div>
 <div className="panel"><div className="panel-heading"><div><span className="eyebrow">PREFERENCES</span><h3>ترجیحات برنامه</h3></div></div><label className="setting-line"><span><b>پیام‌های شکرگزاری</b><small>یادآوری شکر نعمت‌ها پس از ثبت تراکنش</small></span><input type="checkbox" checked={messagesEnabled} onChange={async e=>{const enabled=e.target.checked;setMessagesEnabled(enabled);await savePreferences({messagesEnabled:enabled});setToast(randomActionMessage());}}/></label><div className="setting-line"><span><b>روش محاسبه بهای تمام‌شده</b><small>مبنای محاسبه سود و زیان معاملات فروش</small></span><select className="period-select" value={accountingMethod} onChange={async e=>{const next=e.target.value as 'FIFO'|'AVERAGE';setAccountingMethod(next);await savePreferences({accountingMethod:next});showGratitude('روش محاسبه ذخیره شد.');}}><option value="FIFO">FIFO</option><option value="AVERAGE">میانگین موزون</option></select></div><div className="accounting-method-help" aria-live="polite">{accountingMethod==="FIFO"?<><b>FIFO — اولین خرید، اولین فروش</b><p>در هر فروش، سامسونت بهای واحدها را از قدیمی‌ترین خریدهایی که هنوز در موجودی باقی مانده‌اند محاسبه می‌کند. کارمزد و مالیات خرید به بهای همان خرید اضافه می‌شود و کارمزد و مالیات فروش از مبلغ فروش کسر می‌شود.</p><small>مثال بدون کارمزد: ۱۰ واحد با قیمت ۱۰۰ و سپس ۱۰ واحد با قیمت ۱۵۰ می‌خری. با فروش ۱۰ واحد، بهای تمام‌شدهٔ فروش ۱٬۰۰۰ است؛ چون خرید اول مصرف می‌شود.</small></>:<><b>میانگین موزون متحرک</b><p>پیش از هر فروش، سامسونت بهای دفتری کل موجودی را بر تعداد واحدهای باقی‌مانده تقسیم می‌کند و بهای فروش را با همین میانگین محاسبه می‌کند. هر خرید جدید، با احتساب کارمزد و مالیات، میانگین موجودی را تغییر می‌دهد.</p><small>مثال بدون کارمزد: ۱۰ واحد با قیمت ۱۰۰ و سپس ۱۰ واحد با قیمت ۱۵۰ می‌خری. میانگین هر واحد ۱۲۵ می‌شود؛ پس فروش ۱۰ واحد، بهای تمام‌شدهٔ ۱٬۲۵۰ خواهد داشت.</small></>}</div><div className="setting-line"><span><b>حداقل تاریخ قابل ثبت</b><small>۱۹ اردیبهشت ۱۴۰۵</small></span><b>۱۴۰۵/۰۲/۱۹</b></div><div className="setting-line"><span><b>واحد پول</b><small>واحد استاندارد تراکنش‌ها و دارایی‌های سامسونت</small></span><b>ریال (IRR)</b></div><div className="setting-line"><span><b>ذخیره‌سازی</b><small>IndexedDB روی همین دستگاه</small></span><span className="status-ok">فعال</span></div></div>
 <div className="panel"><div className="panel-heading"><div><span className="eyebrow">CATEGORIES</span><h3>دسته‌بندی هزینه‌ها</h3></div></div><form className="asset-form" onSubmit={addCategory}><input className="field" placeholder="نام دسته‌بندی جدید" value={newCategoryName} onChange={e=>setNewCategoryName(e.target.value)}/><button className="primary-btn"><Plus size={16}/> افزودن</button></form>{categories.map(c=><div className="category-row" key={c.id}><span>{c.icon}</span><b>{c.name}</b><span className={c.active?'status-ok':'muted'}>{c.active?'فعال':'غیرفعال'}</span><button className="mini-action" onClick={()=>renameCategory(c)}>ویرایش</button><button className="mini-action" onClick={()=>toggleCategory(c)}>{c.active?'غیرفعال':'فعال'}</button></div>)}</div>
 </section>}
 <footer className="footer">سامسونت · دفتر ثبت و مدیریت امور مالی <span>نسخه ۰.۱.۱۷</span></footer></main>{toast&&<div className="toast"><span>✦</span>{toast}</div>}<nav className="mobile-nav"><button onClick={()=>setTab('home')} className={tab==='home'?'active':''}><LayoutDashboard/>خانه</button><button onClick={()=>setTab('history')} className={tab==='history'?'active':''}><ReceiptText/>تراکنش</button><button onClick={()=>setTab('invest')} className={tab==='invest'?'active':''}><ChartNoAxesCombined/>سرمایه</button><button onClick={()=>setTab('bank')} className={tab==='bank'?'active':''}><BellRing/>بلو</button><button onClick={()=>setTab('settings')} className={tab==='settings'?'active':''}><Settings/>تنظیمات</button></nav></div>
}
function BluPendingReviewCard({event,categories,onConfirm,onIgnore}:{
 event:BluBankEvent;
 categories:Category[];
 onConfirm:(event:BluBankEvent,draft:BluEventDraft)=>Promise<void>;
 onIgnore:(event:BluBankEvent)=>Promise<void>;
}){
 const initialKind:TransactionKind|""=event.direction==="credit"?"income":event.direction==="debit"?"expense":"";
 const availableCategories=categories.filter(category=>category.active);
 const [kind,setKind]=useState<TransactionKind|''>(initialKind);
 const [amount,setAmount]=useState(event.amount===null?"":formatGroupedAmount(event.amount));
 const [dateText,setDateText]=useState(event.jalaliDate||toJalaliLabel(event.date));
 const [categoryId,setCategoryId]=useState(availableCategories.find(category=>category.id==="other")?.id||availableCategories[0]?.id||"");
 const [source,setSource]=useState("");
 const [counterparty,setCounterparty]=useState("");
 const [note,setNote]=useState([event.description,event.time?"ساعت "+event.time:""].filter(Boolean).join(" · "));
 const [busy,setBusy]=useState(false);
 const normalizedDate=dateText.replace(/[۰-۹٠-٩]/g,d=>{
  const code=d.charCodeAt(0);return String(code>=0x06f0&&code<=0x06f9?code-0x06f0:code-0x0660);
 });
 const dateParts=normalizedDate.split("/");
 let resolvedDate="";
 let validDate=dateParts.length===3&&dateParts.every(part=>part.length>0&&[...part].every(char=>char>="0"&&char<="9"))&&Number(dateParts[0])>=1300&&Number(dateParts[1])>=1&&Number(dateParts[1])<=12&&Number(dateParts[2])>=1&&Number(dateParts[2])<=31;
 if(validDate){
  try{resolvedDate=toIsoFromJalali(Number(dateParts[0]),Number(dateParts[1]),Number(dateParts[2]));if(resolvedDate<MIN_DATE)validDate=false;}
  catch{validDate=false;}
 }
 const numericAmount=parseGroupedAmount(amount);
 const validAmount=Number.isSafeInteger(numericAmount)&&numericAmount>0;
 const validKind=kind!=="";
  const validCategory=kind!=="expense"||availableCategories.some(category=>category.id===categoryId);
 const handleSubmit=async(e:FormEvent<HTMLFormElement>)=>{
  e.preventDefault();
  if(!validKind||!validAmount||!validDate||!validCategory)return;
  const isoDate=resolvedDate;
  const draft:BluEventDraft={
   kind:kind as TransactionKind,amount:numericAmount,date:isoDate,
   categoryId:kind==="expense"?categoryId:undefined,
   source:kind==="income"||kind==="deposit"||kind==="transfer"?source.trim()||undefined:undefined,
   counterparty:kind==="deposit"?counterparty.trim()||undefined:undefined,
   note:note.trim()||undefined,
  };
  setBusy(true);
  try{await onConfirm(event,draft);}finally{setBusy(false);}
 };
 return <article className="bank-event bank-review-card">
  <div className="bank-event-top">
   <span className={event.direction==="credit"?"bank-direction credit":event.direction==="debit"?"bank-direction debit":"bank-direction"}>{event.direction==="credit"?"واریز پول":event.direction==="debit"?"برداشت پول":"نوع تراکنش نامشخص"}</span>
   <b className={event.direction==="credit"?"positive":event.direction==="debit"?"negative":""}>{event.amount===null?"مبلغ نامشخص":money(event.amount)}</b>
  </div>
  <div className="bank-event-meta"><span>{event.jalaliDate||toJalaliLabel(event.date)}</span><span>{event.time||"ساعت نامشخص"}</span>{event.balance!==null&&<span>موجودی پس از تراکنش: {money(event.balance)}</span>}</div>
  {event.status==="needs_review"&&<div className="bank-event-status">اطلاعات اعلان کامل نیست؛ فیلدهای زیر را بررسی و تکمیل کن.</div>}
  <form className="bank-review-form" onSubmit={handleSubmit}>
   <div className="bank-review-grid">
    <label className="bank-review-field"><span>ثبت به‌عنوان</span><select className="field" value={kind} onChange={e=>setKind(e.target.value as TransactionKind|'')}>{event.direction==="credit"?<><option value="income">درآمد</option><option value="deposit">واریزی غیرِدرآمدی</option></>:event.direction==="debit"?<><option value="expense">هزینه</option><option value="transfer">انتقال</option></>:<><option value="">نوع تراکنش را انتخاب کن</option><option value="income">درآمد</option><option value="deposit">واریزی غیرِدرآمدی</option><option value="expense">هزینه</option><option value="transfer">انتقال</option></>}</select></label>
    <label className="bank-review-field"><span>مبلغ (ریال)</span><input className="field" inputMode="numeric" dir="ltr" value={amount} onChange={e=>setAmount(formatGroupedAmount(e.target.value))} placeholder="مبلغ تراکنش"/></label>
    <label className="bank-review-field"><span>تاریخ (شمسی)</span><input className="field" inputMode="numeric" dir="ltr" value={dateText} onChange={e=>setDateText(e.target.value.replace(/[^0-9۰-۹٠-٩/]/g,""))} placeholder="۱۴۰۵/۰۲/۱۹"/>{!validDate&&<small className="bank-review-error">تاریخ را به شکل سال/ماه/روز وارد کن.</small>}</label>
    {kind==="expense"&&<label className="bank-review-field"><span>دسته‌بندی هزینه</span><select className="field" value={categoryId} onChange={e=>setCategoryId(e.target.value)}><option value="">انتخاب دسته‌بندی</option>{availableCategories.map(category=><option key={category.id} value={category.id}>{category.name}</option>)}</select></label>}
    {kind==="income"&&<label className="bank-review-field"><span>منبع درآمد (اختیاری)</span><input className="field" value={source} onChange={e=>setSource(e.target.value)} placeholder="مثلاً حقوق، فروش، پروژه"/></label>}
    {kind==="deposit"&&<><label className="bank-review-field"><span>بابت چه چیزی؟ (اختیاری)</span><input className="field" value={source} onChange={e=>setSource(e.target.value)} placeholder="علت یا منبع واریز"/></label><label className="bank-review-field"><span>پرداخت‌کننده (اختیاری)</span><input className="field" value={counterparty} onChange={e=>setCounterparty(e.target.value)} placeholder="نام شخص یا مجموعه"/></label></>}
    {kind==="transfer"&&<label className="bank-review-field"><span>مقصد یا شرح انتقال (اختیاری)</span><input className="field" value={source} onChange={e=>setSource(e.target.value)} placeholder="مثلاً انتقال به کارت دیگر"/></label>}
    <label className="bank-review-field bank-review-full"><span>توضیحات (اختیاری)</span><input className="field" value={note} onChange={e=>setNote(e.target.value)} placeholder="شرحی برای یادآوری این تراکنش"/></label>
   </div>
   <div className="bank-review-actions">
    <button className="primary-btn" type="submit" disabled={busy||!validKind||!validAmount||!validDate||!validCategory}>{busy?"در حال ثبت…":"تأیید و ثبت نهایی"}</button>
    <button className="mini-action" type="button" disabled={busy} onClick={()=>void onIgnore(event)}>نادیده گرفتن</button>
   </div>
   {!validKind&&<small className="bank-review-error">نوع تراکنش را مشخص کن؛ سامسونت آن را حدس نمی‌زند.</small>}
    {!validAmount&&<small className="bank-review-error">برای تأیید، مبلغ معتبر و بزرگ‌تر از صفر وارد کن.</small>}
   {kind==="expense"&&!validCategory&&<small className="bank-review-error">یک دسته‌بندی فعال انتخاب کن.</small>}
  </form>
 </article>;
}

function Stat({title,value,icon,tone,detail}:{title:string;value:string;icon:ReactNode;tone:string;detail?:string}){return <div className={`stat-card`}><div className={`stat-icon ${tone}`}>{icon}</div><span>{title}</span><b>{value}</b>{detail&&<small className="stat-detail">{detail}</small>}</div>}
function Empty({text}:{text:string}){return <div className="empty-state">{text}</div>}
function Transactions({rows,categories,onEdit,onDelete}:{rows:Transaction[];categories:Category[];onEdit:(t:Transaction)=>void;onDelete:(t:Transaction)=>void}){
 if(!rows.length)return <Empty text="تراکنشی برای نمایش وجود ندارد."/>;
 return <div className="transactions">{rows.map(t=><div className="transaction-row" key={t.id}>
 <div className={`transaction-icon ${t.kind}`}>{t.kind==='expense'?<ArrowUpRight/>:t.kind==='transfer'?<ArrowLeftRight/>:<ArrowDownLeft/>}</div>
 <div className="transaction-desc"><b>{t.kind==='expense'?categories.find(c=>c.id===t.categoryId)?.name||'هزینه':t.kind==='income'?'درآمد از '+(t.source||'نامشخص'):t.kind==='deposit'?'واریزی غیرِدرآمدی'+(t.source?' · '+t.source:'')+(t.counterparty?' · پرداخت‌کننده: '+t.counterparty:''):'انتقال بانکی'+(t.source?' · '+t.source:'')}</b><small>{t.note||'بدون توضیحات'}</small></div>
 <div className="transaction-date">{toJalaliLabel(t.date)}</div><b className={`transaction-amount ${t.kind==='expense'?'negative':t.kind==='transfer'?'neutral':'positive'}`}>{t.kind==='expense'?'−':t.kind==='transfer'?'↔':'+'}{money(t.amount)}</b>
 <div className="row-actions"><button title="ویرایش" onClick={()=>onEdit(t)}><Pencil size={15}/></button><button title="حذف" onClick={()=>onDelete(t)}><Trash2 size={15}/></button></div>
 </div>)}</div>}

function download(blob:Blob,name:string){const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download=name;a.click();URL.revokeObjectURL(url);}
export default App;
