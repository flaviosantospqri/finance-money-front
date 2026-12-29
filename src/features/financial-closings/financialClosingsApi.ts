export type ClosingLine = {
  id: string;
  date: string;
  description: string;
  category: string | null;
  account: string;
  type: 'income' | 'expense';
  amount: string;
};

export type ClosingSnapshot = {
  period: string;
  generatedAt: string;
  responsible: string | null;
  openingBalance: string;
  incomeTotal: string;
  expenseTotal: string;
  netResult: string;
  closingBalance: string;
  entries: ClosingLine[];
  investments: { date: string; description: string; type: string; account: string; application?: string; origin?: string | null; notes?: string | null; amount: string }[];
  distributions: { name: string; valueType: string; value: string }[];
  status?: 'open' | 'closed';
  version?: number;
};

export type ClosingMonth = Pick<ClosingSnapshot, 'period' | 'openingBalance' | 'incomeTotal' | 'expenseTotal' | 'netResult' | 'closingBalance'> & {
  status: 'open' | 'closed';
  version: number;
  closedAt: string | null;
  closedBy: string | null;
  snapshot: ClosingSnapshot | null;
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
      const payload = await response.json() as { message?: string | string[] };
      message = Array.isArray(payload.message) ? payload.message.join(' ') : payload.message || message;
    } catch { /* Keep the status message when the response body is not JSON. */ }
    throw new Error(message);
  }
  return response.json() as Promise<T>;
}

export const financialClosingsApi = {
  list: (year: string) => request<ClosingMonth[]>(`/financial-closings?year=${year}`),
  preview: (period: string) => request<ClosingSnapshot>(`/financial-closings/${period}`),
  versions: (period: string) => request<{ id: string; version: number; snapshot: ClosingSnapshot; closedAt: string; closedBy: string }[]>(`/financial-closings/${period}/versions`),
  close: (period: string, responsible: string) => request<{ period: string; status: 'closed'; version: number; closedAt: string; closedBy: string; snapshot: ClosingSnapshot }>(`/financial-closings/${period}/close`, { method: 'POST', body: JSON.stringify({ responsible }) }),
  reopen: (period: string, responsible: string, reason: string) => request<{ period: string; status: 'open'; preservedVersion: number }>(`/financial-closings/${period}/reopen`, { method: 'POST', body: JSON.stringify({ responsible, reason }) }),
  remove: (period: string, responsible: string) => request<{ deleted: boolean }>(`/financial-closings/${period}`, { method: 'DELETE', body: JSON.stringify({ responsible }) }),
};
