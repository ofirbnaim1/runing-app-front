// S10-01: manual payment log. Coach, owner and admin only: athletes never call these and never see amounts.
import { apiClient } from './client';

export type PaymentStatus = 'paid' | 'unpaid' | 'partial' | 'exempt' | 'not_applicable';
export type PaymentMethod = 'cash' | 'bit' | 'paybox' | 'bank_transfer' | 'check' | 'other';

export interface PaymentRecordDto {
  paymentId: string;
  athleteId: string;
  /** YYYY-MM */
  period: string;
  amount: number;
  currency: 'ILS';
  /** YYYY-MM-DD */
  paidAt: string;
  /** '' for a one-tap "mark as paid" without a method. */
  method: PaymentMethod | '';
  note?: string | null;
  markedByName?: string | null;
  createdAt?: string;
  voidedAt?: string | null;
  voidReason?: string | null;
}

export interface PaymentRowDto {
  athleteId: string;
  athleteName: string;
  groupIds: string[];
  due: number;
  paid: number;
  status: PaymentStatus;
  /** Open (unpaid / partial) after the club's payment day of that month. */
  late?: boolean;
  daysLate?: number;
  payments: PaymentRecordDto[];
}

export interface PaymentsMonthDto {
  month: string;
  /** The club's payment day (1-28) and that month's last day to pay (YYYY-MM-DD). */
  dueDay?: number;
  dueDate?: string;
  totals: { due: number; paid: number; count: { paid: number; unpaid: number; partial: number; exempt: number } };
  rows: PaymentRowDto[];
}

export interface CreatePaymentRequestDto {
  athleteId: string;
  period: string;
  amount: number;
  paidAt: string;
  /** Left out by the one-tap "mark as paid". */
  method?: PaymentMethod;
  note?: string;
}

export interface PaymentSettingsDto {
  dueDay: number;
}

export interface LatePaymentMonthDto {
  /** YYYY-MM */
  period: string;
  remaining: number;
  /** YYYY-MM-DD */
  dueDate: string;
}

export interface LatePaymentItemDto {
  athleteId: string;
  athleteName: string;
  /** Oldest first. */
  months: LatePaymentMonthDto[];
  remaining: number;
  daysLate: number;
}

export interface LatePaymentsDto {
  dueDay: number;
  items: LatePaymentItemDto[];
}

export async function fetchPaymentSettings() {
  const response = await apiClient.get<PaymentSettingsDto>('/api/coach/payments/settings');
  return response.data;
}

export async function savePaymentSettings(dueDay: number) {
  const response = await apiClient.put<PaymentSettingsDto>('/api/coach/payments/settings', { dueDay });
  return response.data;
}

/** The coach's Home: every athlete with a month still open after the payment day. */
export async function fetchLatePayments() {
  const response = await apiClient.get<LatePaymentsDto>('/api/coach/payments/late');
  return response.data;
}

export interface PaymentPlanDto {
  /** null (with an empty billingStartMonth) for an athlete without a plan yet. */
  monthlyFee: number | null;
  /** YYYY-MM */
  billingStartMonth: string;
  paymentExempt: boolean;
}

export async function fetchPaymentsMonth(month: string) {
  const response = await apiClient.get<PaymentsMonthDto>('/api/coach/payments', { params: { month } });
  return response.data;
}

export async function createPayment(payload: CreatePaymentRequestDto) {
  const response = await apiClient.post<PaymentRecordDto>('/api/coach/payments', payload);
  return response.data;
}

export async function voidPayment(paymentId: string, reason: string) {
  const response = await apiClient.post<PaymentRecordDto | void>(`/api/coach/payments/${encodeURIComponent(paymentId)}/void`, { reason });
  return response.data;
}

export async function fetchAthletePayments(athleteId: string) {
  const response = await apiClient.get<PaymentRecordDto[]>(`/api/coach/athletes/${encodeURIComponent(athleteId)}/payments`);
  return response.data;
}

export async function fetchPaymentPlan(athleteId: string) {
  const response = await apiClient.get<PaymentPlanDto>(`/api/coach/athletes/${encodeURIComponent(athleteId)}/payment-plan`);
  return response.data;
}

export async function savePaymentPlan(athleteId: string, plan: PaymentPlanDto) {
  const response = await apiClient.put<PaymentPlanDto | void>(`/api/coach/athletes/${encodeURIComponent(athleteId)}/payment-plan`, plan);
  return response.data;
}

/** The month as CSV (UTF-8 with BOM, Hebrew headers) for the bookkeeper. */
export async function exportPaymentsCsv(month: string) {
  const response = await apiClient.get<Blob>('/api/coach/payments/export', { params: { month }, responseType: 'blob' });
  return response.data;
}
