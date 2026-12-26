export interface SavedClient {
  id: string;
  name: string;
  phone: string;
  birthDate: string;
  birthTime: string;
  hasUnknownTime?: boolean;
  latitude: number;
  longitude: number;
  gender: 'male' | 'female';
  notes?: string;
  createdAt: any;
}

export type CaseStatus = 'Reviewing' | 'Executing' | 'Settled' | 'Canceled';
export type CaseRepeat = 'none' | 'daily' | 'monthly' | 'yearly';
export type AppLanguage = 'zh' | 'en';

export type AppointmentStatus = 'Pending' | 'Completed' | 'Canceled';

export interface AppointmentItem {
  id: string;
  clientName: string;
  clientPhone?: string;
  clientId?: string; // Associated client ID from savedClients if any
  date: string; // YYYY-MM-DD
  time?: string; // e.g. "14:30"
  services: string[]; // List of services requested, e.g. ["问事批命", "补财库"]
  notes: string; // What they want to do / detailed items
  status: AppointmentStatus;
  createdAt: number;
  updatedAt: number;
}

export interface CaseItem {
  id: string;
  title: string;
  clientId: string; // Associated client ID from savedClients
  description: string;
  status: CaseStatus;
  repeat?: CaseRepeat; // 可重复周期：不重复 / 每日 / 每月 / 每年
  dueDate?: string; // YYYY-MM-DD 当前期数日期
  createdAt: number;
  updatedAt: number;
}

export interface NoteItem {
  id: string;
  title: string;
  date: string;
  content: string;
  images: string[]; // Base64 data URLs
  createdAt: number;
  updatedAt: number;
  clientId?: string;
  keywords?: string[]; // Multiple keyword category tags (e.g. ["八字命理", "风水", "客户问事"])
}

export type AccountingType = 'income' | 'expense';
export type AccountingPaymentMethod = 'cash' | 'bank' | 'ewallet' | 'card';
export type AccountingGroup = 'revenue' | 'capital_in' | 'capital_out' | 'expense' | 'asset';
export type CustomerSource =
  | 'fb_ads'
  | 'returning'
  | 'referral'
  | 'google_web'
  | 'instagram'
  | 'other';
export type ServiceItem = 'divination' | 'amulet' | 'ritual' | 'other';

export interface CachedAdCampaign {
  id: string;
  name: string;
}

export interface AccountingEntry {
  id: string;
  type: AccountingType;
  amount: number;
  category: string;
  accountingGroup?: AccountingGroup;
  date: string; // YYYY-MM-DD
  paymentMethod: AccountingPaymentMethod;
  receiptNumber?: string;
  clientId?: string;
  clientName?: string;
  clientPhone?: string;
  source?: CustomerSource;
  campaignId?: string;
  campaignName?: string;
  serviceItem?: ServiceItem;
  goodsCost?: number;
  note?: string;
  billImage?: string;
  createdAt: number;
  updatedAt: number;
}

export interface CompanyInfo {
  name: string;
  address: string;
  ssm: string;
  phone?: string;
}

export interface BackupData {
  version: string;
  exportedAt: string;
  clients: SavedClient[];
  mainUserId: string | null;
  cases: CaseItem[];
  notes: NoteItem[];
  appointments?: AppointmentItem[];
  accounting?: AccountingEntry[];
  companyInfo?: CompanyInfo;
  reportLogo?: string;
}
