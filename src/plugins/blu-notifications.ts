import { registerPlugin } from '@capacitor/core';

export interface NativeBluNotification {
  id: string;
  sourcePackage: string;
  direction: 'credit' | 'debit';
  amount: number | null;
  balance: number | null;
  jalaliDate: string | null;
  time: string | null;
  description: string;
  postedAt: number;
  parseStatus: 'parsed' | 'needs_review';
}

export interface BluNotificationsPlugin {
  hasAccess(): Promise<{ enabled: boolean; connected: boolean }>;
  openAppDetailsSettings(): Promise<void>;
  openAccessSettings(): Promise<void>;
  getPendingNotifications(): Promise<{ items: NativeBluNotification[] }>;
  acknowledgeNotifications(options: { ids: string[] }): Promise<void>;
}

const BluNotifications = registerPlugin<BluNotificationsPlugin>('BluNotifications');

export default BluNotifications;
