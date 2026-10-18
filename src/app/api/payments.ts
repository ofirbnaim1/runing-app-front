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
  method: PaymentMethod;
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
  payments: PaymentRecordDto[];
}

export interface PaymentsMonthDto {
  month: string;
  totals: { due: number; paid: number; count: { paid: number; unpaid: number; partial: number; exempt: number } };
  rows: PaymentRowDto[];
}

export interface CreatePaymentRequestDto {
  athleteId: string;
  period: string;
  amount: number;
  paidAt: string;
  method: PaymentMethod;
  note?: string;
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
