import type { Category, Account, AppSettings } from './types';
export const DEFAULT_CATEGORIES: Category[] = [
 {id:'food',name:'خوراک و نوشیدنی',icon:'🍽️',color:'#f59e0b',active:true},
 {id:'clothing',name:'پوشاک و زیبایی',icon:'🧥',color:'#ec4899',active:true},
 {id:'transport',name:'رفت‌وآمد',icon:'🚕',color:'#38bdf8',active:true},
 {id:'fun',name:'تفریح و سرگرمی',icon:'🎮',color:'#a78bfa',active:true},
 {id:'growth',name:'توسعه فردی',icon:'📚',color:'#34d399',active:true},
 {id:'shopping',name:'خرید و لوازم',icon:'🛍️',color:'#fb7185',active:true},
 {id:'business',name:'مغازه و کسب‌وکار',icon:'🏪',color:'#f97316',active:true},
 {id:'internet',name:'اینترنت و ارتباطات',icon:'🌐',color:'#60a5fa',active:true},
 {id:'health',name:'سلامت و درمان',icon:'🩺',color:'#2dd4bf',active:true},
 {id:'home',name:'خانه و قبض‌ها',icon:'🏠',color:'#c084fc',active:true},
 {id:'gift',name:'هدیه و مناسبت',icon:'🎁',color:'#f472b6',active:true},
 {id:'investment',name:'سرمایه‌گذاری',icon:'📈',color:'#4ade80',active:true},
 {id:'other',name:'سایر هزینه‌ها',icon:'📦',color:'#94a3b8',active:true}
];
export const DEFAULT_ACCOUNTS: Account[] = [{id:'cash',name:'کیف پول / نقد',openingBalance:0,color:'#38bdf8'},{id:'main-card',name:'کارت اصلی',openingBalance:0,color:'#a78bfa'}];
export const DEFAULT_SETTINGS: AppSettings = {messagesEnabled:true,accountingMethod:'FIFO',minDate:'2026-05-09',currency:'IRR',paletteId:'forest',darkMode:true};
