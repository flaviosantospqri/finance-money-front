import type { FinancialAccount } from '../cash-book/cashBookApi';

export type ReportType = 'complete' | 'income' | 'expense' | 'movement' | 'balance';
export type ReportFormat = 'pdf' | 'xlsx' | 'csv';
export type MovementDirection = 'all' | 'income' | 'expense';
export type ReportBlock = 'income' | 'expense' | 'result' | 'balances' | 'details' | 'categories' | 'evolution';

export type ReportOptions = {
  accounts: FinancialAccount[];
  categories: { id: string; name: string; nature: 'income' | 'expense'; active: boolean; parentCategoryId: string | null; parentCategoryName: string | null }[];
};

export type ReportEntry = {
  id: string;
  date: string;
  description: string;
  type: 'income' | 'expense' | 'transfer_debit' | 'transfer_credit';
  amount: string;
  accountId: string;
  account: string;
  categoryId: string | null;
  category: string | null;
  parentCategoryId: string | null;
  parentCategory: string | null;
  notes: string | null;
};

export type ReportResult = {
  generatedAt: string;
  startDate: string;
  endDate: string;
  entries: ReportEntry[];
  totals: { income: string; expense: string; result: string; openingBalance: string; closingBalance: string; movement: string };
  categoryTotals: { categoryId: string | null; category: string; type: 'income' | 'expense'; total: string; count: number }[];
  monthly: { period: string; income: string; expense: string; result: string; balanceMovement: string }[];
};

const base = (import.meta.env.VITE_API_BASE_URL ?? '/api').replace(/\/$/, '');

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(`${base}${path}`, {
    ...init,
    headers: { ...(init.body ? { 'Content-Type': 'application/json' } : {}), ...init.headers },
  });
  if (!response.ok) {
    let message = `Falha na comunicação com o servidor (${response.status}).`;
    try {
      const body = await response.json() as { message?: string | string[] };
      message = Array.isArray(body.message) ? body.message.join(' ') : body.message || message;
    } catch { /* Preserve the HTTP status message if the body is not JSON. */ }
    throw new Error(message);
  }
  return response.json() as Promise<T>;
}

export const reportsApi = {
  getOptions: () => request<ReportOptions>('/reports/options'),
  query: (input: {
    startDate: string; endDate: string; reportType: ReportType; movementDirection?: MovementDirection;
    accountIds?: string[]; categoryIds?: string[]; subcategoryIds?: string[]; search?: string;
  }) => request<ReportResult>('/reports/query', { method: 'POST', body: JSON.stringify(input) }),
};
