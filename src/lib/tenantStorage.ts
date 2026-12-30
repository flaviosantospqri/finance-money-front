const legacyTenantId = '8d7f84a8-88da-4ac5-9707-f6f9e24f5842';

export function tenantStorageKey(key: string): string {
  if (key === 'fllatech-money-theme') return key;
  const tenantId = localStorage.getItem('fllatech-money-active-tenant');
  return tenantId ? `${key}:tenant:${tenantId}` : `${key}:tenant:unselected`;
}

export function getTenantStorageItem(key: string): string | null {
  const scopedKey = tenantStorageKey(key);
  const scoped = localStorage.getItem(scopedKey);
  if (scoped !== null) return scoped;
  if (localStorage.getItem('fllatech-money-active-tenant') !== legacyTenantId) return null;
  const legacy = localStorage.getItem(key);
  if (legacy !== null) {
    localStorage.setItem(scopedKey, legacy);
    localStorage.removeItem(key);
  }
  return legacy;
}

export function setTenantStorageItem(key: string, value: string): void {
  localStorage.setItem(tenantStorageKey(key), value);
}
