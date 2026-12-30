import { useEffect, useState } from 'react';
import { Toaster } from 'sonner';
import { DeleteConfirmation } from './components/cash-flow/DeleteConfirmation';
import {
  LaunchDrawer,
  type TransactionInput,
} from './components/cash-flow/LaunchDrawer';
import { Sidebar } from './components/layout/Sidebar';
import { TopHeader } from './components/layout/TopHeader';
import { CashFlowPage } from './pages/cash-flow/CashFlowPage';
import { CashBookPage } from './pages/cash-book/CashBookPage';
import { ForecastsPage } from './pages/forecasts/ForecastsPage';
import { RepassesPage } from './pages/repasses/RepassesPage';
import { InvestmentsPage } from './pages/investments/InvestmentsPage';
import { InvestmentEvolutionPage } from './pages/investment-evolution/InvestmentEvolutionPage';
import { DashboardPage } from './pages/dashboard/DashboardPage';
import { FinancialClosingsPage } from './pages/financial-closings/FinancialClosingsPage';
import { ReportsPage } from './pages/reports/ReportsPage';
import { ReportEmissionPage } from './pages/reports/ReportEmissionPage';
import { ComparisonCreatePage } from './pages/reports/ComparisonCreatePage';
import { ReportsHistoryPage } from './pages/reports/ReportsHistoryPage';
import { PlaceholderPage } from './pages/placeholder/PlaceholderPage';
import { ProfilePage } from './pages/profile/ProfilePage';
import { UsersPage } from './pages/users/UsersPage';
import { RbacPage } from './pages/users/RbacPage';
import { PlatformTenantsPage } from './pages/platform/PlatformTenantsPage';
import { PlatformBillingPage } from './pages/platform/PlatformBillingPage';
import { Icon } from './components/ui/Icon';
import { demoTransactions } from './data/demoTransactions';
import { usePersistentState } from './lib/usePersistentState';
import type { PageKey, Transaction, UserProfile } from './types';
import './App.css';
import { authClient } from './auth/authClient';
import { setTenantStorageItem } from './lib/tenantStorage';

type DrawerState = {
  mode: 'create' | 'edit' | 'view';
  transaction: Transaction | null;
} | null;
const pageRoutes: Record<PageKey, string> = {
  dashboard: '/',
  'cash-flow': '/cash-flow',
  'cash-book': '/cash-book',
  forecasts: '/forecasts',
  repasses: '/repasses',
  investments: '/investments',
  'investment-evolution': '/investment-evolution',
  closing: '/closing',
  reports: '/reports',
  'report-emission': '/reports/emit',
  'report-comparison': '/reports/compare',
  'report-history': '/reports/history',
  settings: '/settings',
  users: '/users',
  rbac: '/users/roles',
  profile: '/profile',
};

function pageFromPath(path: string): PageKey {
  return (
    (Object.entries(pageRoutes).find(([, route]) => route === path)?.[0] as
      PageKey | undefined) ?? 'dashboard'
  );
}

const defaultProfile: UserProfile = {
  name: 'Lucas Mendes',
  email: 'lucas@fllatech.com',
  photo: null,
};
const profileStorageKey = 'fllatech-money-profile';
const lastPageStorageKey = 'fllatech-money-last-page';

function loadInitialPage(): PageKey {
  const routePage = pageFromPath(window.location.pathname);
  if (window.location.pathname !== '/') return routePage;
  try {
    const storedPage = localStorage.getItem(lastPageStorageKey);
    if (storedPage && storedPage in pageRoutes) return storedPage as PageKey;
  } catch { /* The URL remains the fallback when storage is unavailable. */ }
  return routePage;
}

function loadProfile(): UserProfile {
  try {
    const storedProfile = localStorage.getItem(profileStorageKey);
    return storedProfile
      ? ({ ...defaultProfile, ...JSON.parse(storedProfile) } as UserProfile)
      : defaultProfile;
  } catch {
    return defaultProfile;
  }
}

function App({ authUser }: { authUser: { id: string; name: string; email: string; permissions: string[]; supportReadOnly?: boolean } }) {
  const [activePage, setActivePage] = useState<PageKey>(loadInitialPage);
  const [historyEntryId, setHistoryEntryId] = useState<string | null>(null);
  const [transactions, setTransactions] = useState(demoTransactions);
  const [drawer, setDrawer] = useState<DrawerState>(null);
  const [pendingDelete, setPendingDelete] = useState<Transaction | null>(null);
  const [month, setMonth] = usePersistentState('fllatech-money-month', () => {
    const today = new Date();
    return `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}`;
  });
  const [theme, setTheme] = usePersistentState<'light' | 'dark'>('fllatech-money-theme', 'light');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [profile, setProfile] = useState<UserProfile>(() => ({ ...loadProfile(), name: authUser.name, email: authUser.email }));
  const requiredPermission: Partial<Record<PageKey, string>> = {
    dashboard: 'dashboard.view', 'cash-flow': 'cashbook.view', 'cash-book': 'cashbook.view',
    forecasts: 'forecasts.view', repasses: 'repasses.view', investments: 'investments.view',
    'investment-evolution': 'evolution.view', closing: 'closings.view', reports: 'reports.view',
    'report-history': 'reports.view', 'report-emission': 'reports.generate', 'report-comparison': 'reports.generate',
    users: 'users.view', rbac: 'rbac.view',
  };
  const pageAccessAllowed = !requiredPermission[activePage] || authUser.permissions.includes(requiredPermission[activePage]!);

  async function logout() {
    const supportSessionId = sessionStorage.getItem('fllatech-platform-support-id');
    if (supportSessionId) {
      try { await fetch(`/api/platform/support-sessions/${supportSessionId}/end`, { method: 'POST', credentials: 'include' }); } catch { /* Server expiry still limits the session to 15 minutes. */ }
      sessionStorage.removeItem('fllatech-platform-support');
      sessionStorage.removeItem('fllatech-platform-support-token');
      sessionStorage.removeItem('fllatech-platform-support-id');
    }
    await authClient.signOut();
    try {
      for (const key of Object.keys(localStorage)) {
        if (key.startsWith('fllatech-money-') && key !== 'fllatech-money-theme') localStorage.removeItem(key);
      }
    } catch { /* Session revocation still works if local storage is unavailable. */ }
  }

  useEffect(() => {
    try {
      localStorage.setItem(profileStorageKey, JSON.stringify(profile));
    } catch {
      // The page still works for this session if browser storage is unavailable.
    }
  }, [profile]);

  useEffect(() => {
    try {
      localStorage.setItem(lastPageStorageKey, activePage);
    } catch { /* The URL still preserves the current page. */ }
  }, [activePage]);

  useEffect(() => {
    function syncPageWithLocation() {
      setActivePage(pageFromPath(window.location.pathname));
      setSidebarOpen(false);
    }
    window.addEventListener('popstate', syncPageWithLocation);
    return () => window.removeEventListener('popstate', syncPageWithLocation);
  }, []);

  function navigate(page: PageKey) {
    if (window.location.pathname !== pageRoutes[page])
      window.history.pushState({}, '', pageRoutes[page]);
    setActivePage(page);
    setSidebarOpen(false);
  }

  function editClosingMonth(period: string) {
    try {
      setTenantStorageItem('fllatech-money-cash-book-month', period);
    } catch { /* The cash book still opens if browser storage is unavailable. */ }
    setMonth(period);
    navigate('cash-book');
  }

  function openCreateDrawer() {
    setDrawer({ mode: 'create', transaction: null });
  }

  function openEditDrawer(transaction: Transaction) {
    setDrawer({ mode: 'edit', transaction });
  }

  function openViewDrawer(transaction: Transaction) {
    setDrawer({ mode: 'view', transaction });
  }

  function saveTransaction(input: TransactionInput) {
    if (drawer?.mode === 'edit' && drawer.transaction) {
      const { id } = drawer.transaction;
      setTransactions((current) =>
        current.map((item) => (item.id === id ? { ...input, id } : item)),
      );
    } else {
      setTransactions((current) => [
        { ...input, id: `tx-${crypto.randomUUID()}` },
        ...current,
      ]);
    }
    setDrawer(null);
  }

  function deleteTransaction() {
    if (pendingDelete)
      setTransactions((current) =>
        current.filter((item) => item.id !== pendingDelete.id),
      );
    setPendingDelete(null);
  }

  function confirmTransaction(transaction: Transaction) {
    setTransactions((current) =>
      current.map((item) =>
        item.id === transaction.id ? { ...item, status: 'Confirmado' } : item,
      ),
    );
  }

  if (window.location.pathname.startsWith('/platform/')) {
    if (window.location.pathname === '/platform/subscriptions') return <PlatformBillingPage operator={{ id: authUser.id, name: authUser.name, email: authUser.email }} />;
    return <PlatformTenantsPage operator={{ id: authUser.id, name: authUser.name, email: authUser.email }} />;
  }

  return (
    <div className={`app-root theme-${theme}`}>
      <Sidebar
        activePage={activePage}
        isOpen={sidebarOpen}
        onNavigate={navigate}
        profile={profile}
        permissions={authUser.permissions}
        onLogout={logout}
      />
      <div className="app-main">
        <TopHeader
          activePage={activePage}
          month={month}
          theme={theme}
          onMonthChange={setMonth}
          onThemeChange={setTheme}
          onNewTransaction={openCreateDrawer}
          onToggleSidebar={() => setSidebarOpen((open) => !open)}
        />
        {authUser.supportReadOnly && <div className="support-readonly-banner"><span><Icon name="eye" size={16} /> Modo de suporte somente leitura · as alterações estão bloqueadas pelo servidor.</span><button type="button" onClick={async () => { const id = sessionStorage.getItem('fllatech-platform-support-id'); if (id) await fetch(`/api/platform/support-sessions/${id}/end`, { method: 'POST', credentials: 'include' }); sessionStorage.removeItem('fllatech-platform-support'); sessionStorage.removeItem('fllatech-platform-support-token'); sessionStorage.removeItem('fllatech-platform-support-id'); window.location.assign('/platform/tenants'); }}>Encerrar acesso</button></div>}

        {!pageAccessAllowed ? <main className="page-content"><section className="panel" style={{ padding: 20 }}><h2>Acesso não autorizado</h2><p>Seu perfil não tem permissão para abrir esta área.</p></section></main> : <>
        {activePage === 'dashboard' && (
          <DashboardPage
            onOpenCashBook={() => navigate('cash-book')}
            onOpenClosing={() => navigate('closing')}
            onOpenInvestments={() => navigate('investment-evolution')}
          />
        )}
        {activePage === 'cash-flow' && (
          <CashFlowPage
            transactions={transactions}
            onEdit={openEditDrawer}
            onDelete={setPendingDelete}
            onView={openViewDrawer}
            onConfirm={confirmTransaction}
          />
        )}
        {activePage === 'cash-book' && <CashBookPage />}
        {activePage === 'forecasts' && <ForecastsPage month={month} onManageRepasses={() => navigate('repasses')} />}
        {activePage === 'repasses' && <RepassesPage month={month} onMonthChange={setMonth} />}
        {activePage === 'investments' && <InvestmentsPage month={month} />}
        {activePage === 'investment-evolution' && <InvestmentEvolutionPage />}
        {activePage === 'closing' && <FinancialClosingsPage responsible={profile.name} onEditMonth={editClosingMonth} />}
        {activePage === 'reports' && <ReportsPage onCreateReport={() => navigate('report-emission')} onCompare={() => navigate('report-comparison')} onViewAll={() => { setHistoryEntryId(null); navigate('report-history'); }} onOpenComparison={id => { setHistoryEntryId(id); navigate('report-history'); }} />}
        {activePage === 'report-history' && <ReportsHistoryPage initialId={historyEntryId} onBack={() => navigate('reports')} />}
        {activePage === 'report-emission' && <ReportEmissionPage onBack={() => navigate('reports')} />}
        {activePage === 'report-comparison' && <ComparisonCreatePage onBack={() => navigate('reports')} />}
        {activePage === 'profile' && (
          <ProfilePage profile={profile} onSave={setProfile} onLogout={logout} />
        )}
        {activePage === 'users' && <UsersPage currentUserId={authUser.id} canManage={authUser.permissions.includes('users.manage')} />}
        {activePage === 'rbac' && <RbacPage canManage={authUser.permissions.includes('rbac.manage')} />}
        {![
          'dashboard',
          'cash-flow',
          'cash-book',
          'forecasts',
          'repasses',
          'investments',
          'investment-evolution',
          'closing',
          'reports',
          'report-emission',
          'report-history',
          'users',
          'rbac',
          'profile',
        ].includes(activePage) && <PlaceholderPage page={activePage} />}
        </>}
      </div>

      {drawer && (
        <LaunchDrawer
          key={`${drawer.mode}-${drawer.transaction?.id ?? 'new'}`}
          mode={drawer.mode}
          transaction={drawer.transaction}
          onClose={() => setDrawer(null)}
          onSave={saveTransaction}
        />
      )}
      {pendingDelete && (
        <DeleteConfirmation
          transaction={pendingDelete}
          onCancel={() => setPendingDelete(null)}
          onConfirm={deleteTransaction}
        />
      )}
      <Toaster position="top-right" theme={theme} richColors closeButton />
    </div>
  );
}

export default App;
