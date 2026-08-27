const STORAGE_KEYS = {
  sales: 'trufagestao-sales',
  auth: 'trufagestao-auth'
};
const APP_STATE_KEY = 'trufagestao-app-state';

let currentUser = null;
let supabaseClient = null;
let sales = [];
let stockItems = [
  { name: 'Morango', quantity: 18 },
  { name: 'Ninho', quantity: 12 },
  { name: 'Brigadeiro', quantity: 9 }
];
let debtItems = [
  { id: 1, client: 'Maria Silva', value: 24.5, dueDate: '10/08/2026' },
  { id: 2, client: 'João Pereira', value: 18, dueDate: '12/08/2026' }
];
let clientItems = [
  { id: 1, name: 'Maria Silva', phone: '(11) 99999-1111' },
  { id: 2, name: 'Clara Mendes', phone: '(11) 98888-2222' }
];
let flavorItems = [
  { id: 1, name: 'Morango' },
  { id: 2, name: 'Ninho' },
  { id: 3, name: 'Brigadeiro' }
];
let productionItems = [
  { id: 1, name: 'Morango', quantity: 24 },
  { id: 2, name: 'Ninho', quantity: 16 }
];
let expenseItems = [
  { id: 1, name: 'Leite condensado', value: 38.9 },
  { id: 2, name: 'Chocolate', value: 52.4 }
];
// Local user accounts (managed by owner)
let userAccounts = [];

function saveUserAccounts() {
  localStorage.setItem('trufagestao-users', JSON.stringify(userAccounts));
  persistApplicationState();
}

function loadUserAccounts() {
  const stored = localStorage.getItem('trufagestao-users');
  if (stored) {
    try {
      const parsed = JSON.parse(stored);
      userAccounts = Array.isArray(parsed) ? parsed : [];
    } catch (e) {
      userAccounts = [];
    }
  } else {
    userAccounts = [];
  }

  const defaultOwnerEmail = 'emanuel@admin';
  const defaultOwnerPassword = 'Trufa123';
  const defaultOwnerName = 'Admin Emanuel';

  let ownerAccount = userAccounts.find((u) => u.role === 'owner');
  if (!ownerAccount) {
    ownerAccount = userAccounts.find((u) => u.email?.toLowerCase() === defaultOwnerEmail);
  }

  if (ownerAccount) {
    ownerAccount.name = defaultOwnerName;
    ownerAccount.password = defaultOwnerPassword;
    ownerAccount.role = 'owner';
    saveUserAccounts();
    return;
  }

  userAccounts.unshift({
    id: Date.now(),
    name: defaultOwnerName,
    email: defaultOwnerEmail,
    password: defaultOwnerPassword,
    role: 'owner'
  });
  saveUserAccounts();
}

function renderUserAccounts() {
  const list = document.getElementById('ownerUsersList');
  if (!list) return;

  if (!userAccounts.length) {
    list.innerHTML = '<li>Nenhum usuário cadastrado.</li>';
    return;
  }

  list.innerHTML = userAccounts.map((u) => `
    <li>
      <div>
        <strong>${u.name}</strong>
        <div class="debt-meta">${u.email} • ${u.role}</div>
      </div>
      <button class="action-btn delete" data-action="delete-user" data-id="${u.id}">Excluir</button>
    </li>
  `).join('');
}

function formatCurrency(value) {
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL'
  }).format(Number(value || 0));
}

function sanitizeNumericInput(input) {
  const allowsDecimal = input.classList.contains('decimal-input');
  let value = input.value.replace(',', '.').replace(/[^0-9.]/g, '');

  if (allowsDecimal) {
    const separatorIndex = value.indexOf('.');
    if (separatorIndex !== -1) {
      value = `${value.slice(0, separatorIndex)}.${value.slice(separatorIndex + 1).replace(/\./g, '')}`;
    }
    const [integerPart, decimalPart = ''] = value.split('.');
    value = decimalPart ? `${integerPart}.${decimalPart.slice(0, 2)}` : integerPart;
  } else {
    value = value.replace(/\./g, '');
  }

  input.value = value;
}

function setupNumericInputs() {
  document.addEventListener('input', (event) => {
    const input = event.target.closest('.numeric-input');
    if (input) sanitizeNumericInput(input);
  });
}

function setStatus(elementId, message, isError = false) {
  const element = document.getElementById(elementId);
  if (!element) return;
  element.textContent = message;
  element.style.color = isError ? '#ff7a7a' : '#32d4a4';
}

function showAppShell() {
  const authSection = document.getElementById('authSection');
  const appShell = document.getElementById('appShell');
  if (authSection) authSection.classList.add('hidden');
  if (appShell) appShell.classList.remove('hidden');
}

function showAuthShell() {
  const authSection = document.getElementById('authSection');
  const appShell = document.getElementById('appShell');
  if (authSection) authSection.classList.remove('hidden');
  if (appShell) appShell.classList.add('hidden');
}

function loadSales() {
  const storedSales = JSON.parse(localStorage.getItem(STORAGE_KEYS.sales) || '[]');
  sales = Array.isArray(storedSales) ? storedSales : [];
  // ensure each sale has a date (for charting). backfill missing dates with now
  sales = sales.map((s) => (s.date ? s : { ...s, date: new Date().toISOString() }));
  renderSales();
  renderMetrics();
}

function getSupabaseClient() {
  if (supabaseClient) return supabaseClient;

  const url = window.__SUPABASE_URL__ || '';
  const key = window.__SUPABASE_ANON_KEY__ || '';

  if (!url || !key || url.includes('seu-projeto') || key.includes('sua-chave')) {
    return null;
  }

  if (window.supabase?.createClient) {
    supabaseClient = window.supabase.createClient(url, key);
  }

  return supabaseClient;
}

function persistApplicationState() {
  const payload = {
    sales,
    stockItems,
    debtItems,
    clientItems,
    flavorItems,
    productionItems,
    expenseItems
  };

  localStorage.setItem(APP_STATE_KEY, JSON.stringify(payload));
  localStorage.setItem(STORAGE_KEYS.sales, JSON.stringify(sales));

  const client = getSupabaseClient();
  if (!client) return;

  client.from('trufagestao_state')
    .upsert({ id: 'main', payload }, { onConflict: 'id' })
    .then(() => {
      if (currentUser) {
        setStatus('authStatus', 'Sincronização com Supabase ativo.');
      }
    })
    .catch((error) => {
      console.warn('Falha ao sincronizar com Supabase:', error);
    });
}

function applySavedState(payload) {
  if (!payload) return;

  if (Array.isArray(payload.sales)) sales = payload.sales;
  if (Array.isArray(payload.stockItems)) stockItems = payload.stockItems;
  if (Array.isArray(payload.debtItems)) debtItems = payload.debtItems;
  if (Array.isArray(payload.clientItems)) clientItems = payload.clientItems;
  if (Array.isArray(payload.flavorItems)) flavorItems = payload.flavorItems;
  if (Array.isArray(payload.productionItems)) productionItems = payload.productionItems;
  if (Array.isArray(payload.expenseItems)) expenseItems = payload.expenseItems;
}

async function loadApplicationState() {
  const stored = localStorage.getItem(APP_STATE_KEY);
  if (stored) {
    try {
      applySavedState(JSON.parse(stored));
    } catch (error) {
      console.warn('Falha ao ler estado salvo localmente:', error);
    }
  }

  const client = getSupabaseClient();
  if (!client) return;

  try {
    const { data, error } = await client
      .from('trufagestao_state')
      .select('payload')
      .eq('id', 'main')
      .maybeSingle();

    if (!error && data?.payload) {
      applySavedState(data.payload);
      localStorage.setItem(APP_STATE_KEY, JSON.stringify(data.payload));
      localStorage.setItem(STORAGE_KEYS.sales, JSON.stringify(sales));
    }
  } catch (error) {
    console.warn('Falha ao carregar estado do Supabase:', error);
  }
}

function saveSales() {
  localStorage.setItem(STORAGE_KEYS.sales, JSON.stringify(sales));
  persistApplicationState();
}

function clearSales() {
  if (currentUser?.role !== 'owner') return;
  if (!sales.length) {
    setStatus('authStatus', 'Não há vendas para limpar.');
    return;
  }

  const confirmed = window.confirm('Tem certeza que deseja apagar todas as vendas?');
  if (!confirmed) return;

  sales = [];
  saveSales();
  renderSales();
  renderMetrics();
  setStatus('authStatus', 'Todas as vendas foram removidas.');
}

function renderProfile() {
  const userName = document.getElementById('userName');
  const roleBadge = document.getElementById('roleBadge');
  const accessNote = document.getElementById('accessNote');

  if (!currentUser) return;
  if (userName) userName.textContent = currentUser.name || currentUser.email || 'Usuário';
  if (roleBadge) roleBadge.textContent = currentUser.role || 'SELLER';
  if (accessNote) accessNote.textContent = currentUser.role === 'owner'
    ? 'Acesso total para vendas, produção, equipe e estoque.'
    : 'Acesso limitado ao local autorizado e às vendas próprias.';

  const isOwner = currentUser.role === 'owner';
  document.querySelectorAll('.owner-only').forEach((element) => {
    element.classList.toggle('hidden', !isOwner);
  });
}

function renderMetrics() {
  const totalRevenue = sales.reduce((sum, item) => sum + Number(item.amount || 0), 0);
  const totalExpenses = expenseItems.reduce((sum, item) => sum + Number(item.value || 0), 0);
  const totalProfit = totalRevenue - totalExpenses;
  const totalSales = sales.length;

  const revenueValue = document.getElementById('revenueValue');
  const salesCount = document.getElementById('salesCount');
  const profitValue = document.getElementById('profitValue');
  const totalExpenseValue = document.getElementById('totalExpenseValue');
  const salesMeta = document.getElementById('salesMeta');

  if (revenueValue) revenueValue.textContent = formatCurrency(totalRevenue);
  if (salesCount) salesCount.textContent = totalSales;
  if (profitValue) profitValue.textContent = formatCurrency(totalProfit);
  if (totalExpenseValue) totalExpenseValue.textContent = formatCurrency(totalExpenses);
  if (salesMeta) salesMeta.textContent = currentUser?.role === 'owner' ? 'Visão geral da equipe' : 'Somente suas vendas';

  renderPerformanceChart();
}

function getWeekStart(date) {
  const start = new Date(date);
  const day = start.getDay();
  const diff = (day + 6) % 7;
  start.setDate(start.getDate() - diff);
  start.setHours(0, 0, 0, 0);
  return start;
}

function renderPerformanceChart() {
  const weekStart = getWeekStart(new Date());
  const totals = [0, 0, 0, 0, 0, 0, 0];

  sales.forEach((sale) => {
    const saleDate = sale.date ? new Date(sale.date) : new Date();
    if (Number.isNaN(saleDate.getTime())) return;
    if (saleDate < weekStart) return;

    const dayIndex = saleDate.getDay();
    const normalizedIndex = dayIndex === 0 ? 6 : dayIndex - 1;
    if (normalizedIndex >= 0 && normalizedIndex < 7) {
      totals[normalizedIndex] += Number(sale.amount || 0);
    }
  });

  const maxValue = Math.max(...totals, 1);

  totals.forEach((value, index) => {
    const bar = document.querySelector(`.bar-fill[data-day="${index + 1}"]`);
    if (!bar) return;
    const height = value > 0 ? Math.max(12, Math.round((value / maxValue) * 100)) : 12;
    bar.style.height = `${height}%`;
    bar.title = formatCurrency(value);
  });
}

function renderSales() {
  const tableBody = document.getElementById('salesTableBody');
  if (!tableBody) return;

  tableBody.innerHTML = '';

  if (!sales.length) {
    tableBody.innerHTML = '<tr><td colspan="4">Nenhuma venda registrada ainda.</td></tr>';
    return;
  }

  sales.slice(0, 8).forEach((sale) => {
    const row = document.createElement('tr');
    row.innerHTML = `
      <td>${sale.client_name || '-'}</td>
      <td>${sale.product_name || '-'}</td>
      <td>${formatCurrency(sale.amount)}</td>
      <td>${sale.location || '-'}</td>
    `;
    tableBody.appendChild(row);
  });
}

function saveStock() {
  localStorage.setItem('trufagestao-stock', JSON.stringify(stockItems));
  persistApplicationState();
}

function loadStock() {
  const stored = localStorage.getItem('trufagestao-stock');
  if (stored) {
    try {
      stockItems = JSON.parse(stored);
    } catch (error) {
      stockItems = [
        { name: 'Morango', quantity: 18 },
        { name: 'Ninho', quantity: 12 },
        { name: 'Brigadeiro', quantity: 9 }
      ];
    }
  }
}

function saveDebts() {
  localStorage.setItem('trufagestao-debts', JSON.stringify(debtItems));
  persistApplicationState();
}

function loadDebts() {
  const stored = localStorage.getItem('trufagestao-debts');
  if (stored) {
    try {
      debtItems = JSON.parse(stored);
    } catch (error) {
      debtItems = [
        { id: 1, client: 'Maria Silva', value: 24.5, dueDate: '10/08/2026' },
        { id: 2, client: 'João Pereira', value: 18, dueDate: '12/08/2026' }
      ];
    }
  }
}

function saveClients() {
  localStorage.setItem('trufagestao-clients', JSON.stringify(clientItems));
  persistApplicationState();
}

function loadClients() {
  const stored = localStorage.getItem('trufagestao-clients');
  if (stored) {
    try {
      clientItems = JSON.parse(stored);
    } catch (error) {
      clientItems = [
        { id: 1, name: 'Maria Silva', phone: '(11) 99999-1111' },
        { id: 2, name: 'Clara Mendes', phone: '(11) 98888-2222' }
      ];
    }
  }
}

function saveProduction() {
  localStorage.setItem('trufagestao-production', JSON.stringify(productionItems));
  persistApplicationState();
}

function loadProduction() {
  const stored = localStorage.getItem('trufagestao-production');
  if (stored) {
    try {
      productionItems = JSON.parse(stored);
    } catch (error) {
      productionItems = [
        { id: 1, name: 'Morango', quantity: 24 },
        { id: 2, name: 'Ninho', quantity: 16 }
      ];
    }
  }
}

function saveExpenses() {
  localStorage.setItem('trufagestao-expenses', JSON.stringify(expenseItems));
  persistApplicationState();
}

function loadExpenses() {
  const stored = localStorage.getItem('trufagestao-expenses');
  if (stored) {
    try {
      expenseItems = JSON.parse(stored);
    } catch (error) {
      expenseItems = [
        { id: 1, name: 'Leite condensado', value: 38.9 },
        { id: 2, name: 'Chocolate', value: 52.4 }
      ];
    }
  }
}

function saveFlavors() {
  localStorage.setItem('trufagestao-flavors', JSON.stringify(flavorItems));
  persistApplicationState();
}

function loadFlavors() {
  const stored = localStorage.getItem('trufagestao-flavors');
  if (stored) {
    try {
      flavorItems = JSON.parse(stored);
    } catch (error) {
      flavorItems = [
        { id: 1, name: 'Morango' },
        { id: 2, name: 'Ninho' },
        { id: 3, name: 'Brigadeiro' }
      ];
    }
  }
}

function renderFlavors() {
  const flavorList = document.getElementById('flavorList');
  if (!flavorList) return;

  flavorList.innerHTML = flavorItems.map((item) => `
    <li>
      <span>${item.name}</span>
      <div>
        <button class="action-btn" data-action="edit" data-id="${item.id}">Editar</button>
        <button class="action-btn delete" data-action="delete" data-id="${item.id}">Excluir</button>
      </div>
    </li>
  `).join('');

  if (flavorItems.length === 0) {
    flavorList.innerHTML = '<li>Nenhum sabor cadastrado ainda.</li>';
  }
}

function renderExtras() {
  const stockList = document.getElementById('stockList');
  const debtList = document.getElementById('debtList');
  const clientList = document.getElementById('clientList');
  const productionList = document.getElementById('productionList');
  const expenseList = document.getElementById('expenseList');
  const clearSalesBtn = document.getElementById('clearSalesBtn');

  if (stockList) {
    stockList.innerHTML = stockItems.map((item) => `
      <li class="stock-item">
        <span>${item.name}</span>
        <strong>${item.quantity} unidades</strong>
      </li>
    `).join('');

    if (stockItems.length === 0) {
      stockList.innerHTML = '<li>Nenhum item em estoque.</li>';
    }
  }

  if (debtList) {
    debtList.innerHTML = debtItems.map((item) => `
      <li class="debt-item">
        <div>
          <strong>${item.client}</strong>
          <div class="debt-meta">${formatCurrency(item.value)} • vence ${item.dueDate}</div>
        </div>
        <div class="debt-actions">
          <button class="action-btn" data-action="edit-debt" data-id="${item.id}">Editar</button>
          <button class="action-btn delete" data-action="delete-debt" data-id="${item.id}">Excluir</button>
        </div>
      </li>
    `).join('');

    if (debtItems.length === 0) {
      debtList.innerHTML = '<li>Nenhum fiado cadastrado.</li>';
    }
  }

  if (clientList) {
    clientList.innerHTML = clientItems.map((item) => `
      <li class="debt-item">
        <div>
          <strong>${item.name}</strong>
          <div class="debt-meta">${item.phone}</div>
        </div>
        <div class="debt-actions">
          <button class="action-btn" data-action="edit-client" data-id="${item.id}">Editar</button>
          <button class="action-btn delete" data-action="delete-client" data-id="${item.id}">Excluir</button>
        </div>
      </li>
    `).join('');

    if (clientItems.length === 0) {
      clientList.innerHTML = '<li>Nenhum cliente cadastrado.</li>';
    }
  }

  if (productionList) {
    productionList.innerHTML = productionItems.map((item) => `
      <li class="debt-item">
        <div>
          <strong>${item.name}</strong>
          <div class="debt-meta">${item.quantity} unidades</div>
        </div>
        <div class="debt-actions">
          <button class="action-btn" data-action="edit-production" data-id="${item.id}">Editar</button>
          <button class="action-btn delete" data-action="delete-production" data-id="${item.id}">Excluir</button>
        </div>
      </li>
    `).join('');

    if (productionItems.length === 0) {
      productionList.innerHTML = '<li>Nenhuma produção cadastrada.</li>';
    }
  }

  if (expenseList) {
    expenseList.innerHTML = expenseItems.map((item) => `
      <li class="debt-item">
        <div>
          <strong>${item.name}</strong>
          <div class="debt-meta">${formatCurrency(item.value)}</div>
        </div>
        <div class="debt-actions">
          <button class="action-btn" data-action="edit-expense" data-id="${item.id}">Editar</button>
          <button class="action-btn delete" data-action="delete-expense" data-id="${item.id}">Excluir</button>
        </div>
      </li>
    `).join('');

    if (expenseItems.length === 0) {
      expenseList.innerHTML = '<li>Nenhuma despesa cadastrada.</li>';
    }
  }

  renderMetrics();
  renderFlavors();
}

function handleDebtSubmit(event) {
  event.preventDefault();
  const form = event.target;
  const client = form.clientName.value.trim();
  const value = Number(form.debtValue.value || 0);
  const dueDate = form.dueDate.value;

  if (!client || !value || !dueDate) return;

  const editingId = Number(form.dataset.editingId || 0);
  if (editingId) {
    debtItems = debtItems.map((item) => item.id === editingId ? { ...item, client, value, dueDate } : item);
  } else {
    debtItems.push({ id: Date.now(), client, value, dueDate });
  }

  saveDebts();
  form.reset();
  delete form.dataset.editingId;
  const submitBtn = form.querySelector('button[type="submit"]');
  if (submitBtn) submitBtn.textContent = 'Adicionar fiado';
  renderExtras();
}

function handleDebtListClick(event) {
  const button = event.target.closest('button[data-action]');
  if (!button) return;

  const id = Number(button.dataset.id);
  const action = button.dataset.action;
  const form = document.getElementById('debtForm');

  if (action === 'delete-debt') {
    debtItems = debtItems.filter((item) => item.id !== id);
    saveDebts();
    renderExtras();
    return;
  }

  if (action === 'edit-debt' && form) {
    const item = debtItems.find((entry) => entry.id === id);
    if (item) {
      form.clientName.value = item.client;
      form.debtValue.value = item.value;
      form.dueDate.value = item.dueDate;
      form.dataset.editingId = item.id;
      const submitBtn = form.querySelector('button[type="submit"]');
      if (submitBtn) submitBtn.textContent = 'Salvar edição';
      form.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }
}

function handleClientSubmit(event) {
  event.preventDefault();
  if (currentUser?.role !== 'owner') {
    setStatus('authStatus', 'Somente o proprietário pode alterar clientes.', true);
    return;
  }

  const form = event.target;
  const name = form.clientName.value.trim();
  const phone = form.clientPhone.value.trim();
  if (!name || !phone) return;

  const editingId = Number(form.dataset.editingId || 0);
  if (editingId) {
    clientItems = clientItems.map((item) => item.id === editingId ? { ...item, name, phone } : item);
  } else {
    clientItems.push({ id: Date.now(), name, phone });
  }

  saveClients();
  form.reset();
  delete form.dataset.editingId;
  const submitBtn = form.querySelector('button[type="submit"]');
  if (submitBtn) submitBtn.textContent = 'Adicionar cliente';
  renderExtras();
}

function handleClientListClick(event) {
  const button = event.target.closest('button[data-action]');
  if (!button) return;

  const id = Number(button.dataset.id);
  const action = button.dataset.action;
  const form = document.getElementById('clientForm');

  if (action === 'delete-client') {
    clientItems = clientItems.filter((item) => item.id !== id);
    saveClients();
    renderExtras();
    return;
  }

  if (action === 'edit-client' && form) {
    const item = clientItems.find((entry) => entry.id === id);
    if (item) {
      form.clientName.value = item.name;
      form.clientPhone.value = item.phone;
      form.dataset.editingId = item.id;
      const submitBtn = form.querySelector('button[type="submit"]');
      if (submitBtn) submitBtn.textContent = 'Salvar edição';
      form.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }
}

function adjustStockFromProduction(name, quantityChange) {
  const existing = stockItems.find((item) => item.name.toLowerCase() === name.toLowerCase());

  if (existing) {
    existing.quantity = Math.max(0, existing.quantity + quantityChange);
    return;
  }

  if (quantityChange > 0) {
    stockItems.push({ name, quantity: quantityChange });
  }
}

function handleProductionSubmit(event) {
  event.preventDefault();
  if (currentUser?.role !== 'owner') {
    setStatus('authStatus', 'Somente o proprietário pode alterar a produção.', true);
    return;
  }

  const form = event.target;
  const name = form.productionName.value.trim();
  const quantity = Number(form.productionQuantity.value || 0);
  if (!name || quantity < 0) return;

  const editingId = Number(form.dataset.editingId || 0);
  if (editingId) {
    const previousItem = productionItems.find((item) => item.id === editingId);
    if (previousItem) {
      adjustStockFromProduction(previousItem.name, -Number(previousItem.quantity || 0));
      adjustStockFromProduction(name, quantity);
    }
    productionItems = productionItems.map((item) => item.id === editingId ? { ...item, name, quantity } : item);
  } else {
    productionItems.push({ id: Date.now(), name, quantity });
    adjustStockFromProduction(name, quantity);
  }

  saveStock();
  saveProduction();
  form.reset();
  delete form.dataset.editingId;
  const submitBtn = form.querySelector('button[type="submit"]');
  if (submitBtn) submitBtn.textContent = 'Adicionar produção';
  renderExtras();
}

function handleProductionListClick(event) {
  const button = event.target.closest('button[data-action]');
  if (!button) return;

  const id = Number(button.dataset.id);
  const action = button.dataset.action;
  const form = document.getElementById('productionForm');

  if (action === 'delete-production') {
    const productionItem = productionItems.find((item) => item.id === id);
    if (productionItem) {
      adjustStockFromProduction(productionItem.name, -Number(productionItem.quantity || 0));
      saveStock();
    }
    productionItems = productionItems.filter((item) => item.id !== id);
    saveProduction();
    renderExtras();
    return;
  }

  if (action === 'edit-production' && form) {
    const item = productionItems.find((entry) => entry.id === id);
    if (item) {
      form.productionName.value = item.name;
      form.productionQuantity.value = item.quantity;
      form.dataset.editingId = item.id;
      const submitBtn = form.querySelector('button[type="submit"]');
      if (submitBtn) submitBtn.textContent = 'Salvar edição';
      form.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }
}

function handleExpenseSubmit(event) {
  event.preventDefault();
  if (currentUser?.role !== 'owner') {
    setStatus('authStatus', 'Somente o proprietário pode alterar despesas.', true);
    return;
  }

  const form = event.target;
  const name = form.expenseName.value.trim();
  const value = Number(form.expenseValue.value || 0);
  if (!name || value < 0) return;

  const editingId = Number(form.dataset.editingId || 0);
  if (editingId) {
    expenseItems = expenseItems.map((item) => item.id === editingId ? { ...item, name, value } : item);
  } else {
    expenseItems.push({ id: Date.now(), name, value });
  }

  saveExpenses();
  form.reset();
  delete form.dataset.editingId;
  const submitBtn = form.querySelector('button[type="submit"]');
  if (submitBtn) submitBtn.textContent = 'Adicionar despesa';
  renderExtras();
}

function handleExpenseListClick(event) {
  const button = event.target.closest('button[data-action]');
  if (!button) return;

  const id = Number(button.dataset.id);
  const action = button.dataset.action;
  const form = document.getElementById('expenseForm');

  if (action === 'delete-expense') {
    expenseItems = expenseItems.filter((item) => item.id !== id);
    saveExpenses();
    renderExtras();
    return;
  }

  if (action === 'edit-expense' && form) {
    const item = expenseItems.find((entry) => entry.id === id);
    if (item) {
      form.expenseName.value = item.name;
      form.expenseValue.value = item.value;
      form.dataset.editingId = item.id;
      const submitBtn = form.querySelector('button[type="submit"]');
      if (submitBtn) submitBtn.textContent = 'Salvar edição';
      form.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }
}

function handleFlavorSubmit(event) {
  event.preventDefault();
  if (currentUser?.role !== 'owner') {
    setStatus('authStatus', 'Somente o proprietário pode alterar sabores.', true);
    return;
  }

  const input = document.getElementById('flavorName');
  const name = input.value.trim();
  if (!name) return;

  const editingId = Number(input.dataset.editingId || 0);
  if (editingId) {
    flavorItems = flavorItems.map((item) => item.id === editingId ? { ...item, name } : item);
  } else {
    flavorItems.push({ id: Date.now(), name });
  }

  saveFlavors();
  input.value = '';
  delete input.dataset.editingId;
  renderExtras();
}

function handleFlavorListClick(event) {
  if (currentUser?.role !== 'owner') return;

  const button = event.target.closest('button[data-action]');
  if (!button) return;

  const id = Number(button.dataset.id);
  const action = button.dataset.action;

  if (action === 'delete') {
    flavorItems = flavorItems.filter((item) => item.id !== id);
    saveFlavors();
    renderExtras();
    return;
  }

  if (action === 'edit') {
    const item = flavorItems.find((entry) => entry.id === id);
    const input = document.getElementById('flavorName');
    if (item && input) {
      input.value = item.name;
      input.dataset.editingId = item.id;
      input.focus();
    }
  }
}

function handleLogin(event) {
  event.preventDefault();
  const email = document.getElementById('loginEmail').value.trim();
  const password = document.getElementById('loginPassword').value;

  if (!email || !password) {
    setStatus('authStatus', 'Informe e-mail e senha para entrar.', true);
    return;
  }

  // validate against local user accounts
  const matched = userAccounts.find((u) => u.email.toLowerCase() === email.toLowerCase() && u.password === password);

  if (!matched) {
    const defaultOwnerEmail = 'emanuel@admin';
    const defaultOwnerPassword = 'Trufa123';

    if (email.toLowerCase() === defaultOwnerEmail && password === defaultOwnerPassword) {
      let ownerAccount = userAccounts.find((u) => u.email?.toLowerCase() === defaultOwnerEmail);
      if (!ownerAccount) {
        ownerAccount = {
          id: Date.now(),
          name: 'Admin Emanuel',
          email: defaultOwnerEmail,
          password: defaultOwnerPassword,
          role: 'owner'
        };
        userAccounts.unshift(ownerAccount);
      } else {
        ownerAccount.name = 'Admin Emanuel';
        ownerAccount.password = defaultOwnerPassword;
        ownerAccount.role = 'owner';
      }
      saveUserAccounts();
      renderUserAccounts();
      currentUser = { email: ownerAccount.email, name: ownerAccount.name, role: ownerAccount.role };
      localStorage.setItem(STORAGE_KEYS.auth, JSON.stringify(currentUser));
      renderProfile();
      loadSales();
      showAppShell();
      setStatus('authStatus', 'Login do proprietário restaurado com sucesso.');
      return;
    }

    setStatus('authStatus', 'Credenciais inválidas. Peça ao proprietário para cadastrar sua conta.', true);
    return;
  }

  currentUser = { email: matched.email, name: matched.name, role: matched.role };
  localStorage.setItem(STORAGE_KEYS.auth, JSON.stringify(currentUser));
  renderProfile();
  loadSales();
  showAppShell();
  setStatus('authStatus', 'Login realizado com sucesso.');
}

function handleSignup(event) {
  event.preventDefault();
  // Public signup disabled — accounts must be created by the owner/admin
  setStatus('authStatus', 'Criação de contas desabilitada. Peça ao proprietário para cadastrar sua conta.', true);
}

function handleLogout() {
  currentUser = null;
  localStorage.removeItem(STORAGE_KEYS.auth);
  showAuthShell();
  setStatus('authStatus', 'Você saiu da plataforma.');
}

function decreaseStockForSale(flavorName, quantity) {
  const stockItem = stockItems.find((item) => item.name.toLowerCase() === flavorName.toLowerCase());
  if (!stockItem) {
    return { success: false, message: `O sabor ${flavorName} não está cadastrado no estoque.` };
  }

  if (stockItem.quantity < quantity) {
    return { success: false, message: `Estoque insuficiente para ${flavorName}. Disponível: ${stockItem.quantity}.` };
  }

  stockItem.quantity -= quantity;
  return { success: true };
}

function handleSaleSubmit(event) {
  event.preventDefault();

  if (!currentUser) {
    setStatus('saleStatus', 'Faça login antes de registrar vendas.', true);
    return;
  }

  const form = event.target;
  const flavorName = form.product.value.trim();
  const quantity = Number(form.quantity.value || 0);

  if (!flavorName || !Number.isInteger(quantity) || quantity < 1) {
    setStatus('saleStatus', 'Informe uma quantidade inteira maior que zero.', true);
    return;
  }

  const stockResult = decreaseStockForSale(flavorName, quantity);

  if (!stockResult.success) {
    setStatus('saleStatus', stockResult.message, true);
    return;
  }

  const newSale = {
    id: Date.now(),
    client_name: form.client.value.trim(),
    product_name: flavorName,
    quantity,
    amount: Number(form.amount.value || 0),
    payment_method: form.paymentMethod.value,
    location: 'Geral',
    status: form.status.value,
    date: new Date().toISOString()
  };

  sales.unshift(newSale);
  saveStock();
  saveSales();
  renderSales();
  renderMetrics();
  setStatus('saleStatus', 'Venda registrada com sucesso.');
  form.reset();
}

async function initialize() {
  setupNumericInputs();
  await loadApplicationState();
  renderExtras();

  const savedUser = JSON.parse(localStorage.getItem(STORAGE_KEYS.auth) || 'null');
  if (savedUser) {
    currentUser = savedUser;
    renderProfile();
    loadSales();
    showAppShell();
  } else {
    showAuthShell();
  }

  const loginForm = document.getElementById('loginForm');
  const signupForm = document.getElementById('signupForm');
  const saleForm = document.getElementById('saleForm');
  const logoutBtn = document.getElementById('logoutBtn');
  const flavorForm = document.getElementById('flavorForm');
  const flavorList = document.getElementById('flavorList');
  const stockList = document.getElementById('stockList');
  const debtForm = document.getElementById('debtForm');
  const debtList = document.getElementById('debtList');
  const clientForm = document.getElementById('clientForm');
  const clientList = document.getElementById('clientList');
  const productionForm = document.getElementById('productionForm');
  const productionList = document.getElementById('productionList');
  const expenseForm = document.getElementById('expenseForm');
  const expenseList = document.getElementById('expenseList');
  const ownerUserForm = document.getElementById('ownerUserForm');
  const ownerUsersList = document.getElementById('ownerUsersList');

  if (loginForm) loginForm.addEventListener('submit', handleLogin);
  if (signupForm) signupForm.addEventListener('submit', handleSignup);
  if (saleForm) saleForm.addEventListener('submit', handleSaleSubmit);
  if (logoutBtn) logoutBtn.addEventListener('click', handleLogout);
  if (flavorForm) flavorForm.addEventListener('submit', handleFlavorSubmit);
  if (flavorList) flavorList.addEventListener('click', handleFlavorListClick);
  if (ownerUsersList) ownerUsersList.addEventListener('click', (event) => {
    const button = event.target.closest('button[data-action]');
    if (!button) return;
    const action = button.dataset.action;
    const id = Number(button.dataset.id);
    if (action === 'delete-user') {
      userAccounts = userAccounts.filter((u) => u.id !== id);
      saveUserAccounts();
      renderUserAccounts();
    }
  });
  if (debtForm) debtForm.addEventListener('submit', handleDebtSubmit);
  if (debtList) debtList.addEventListener('click', handleDebtListClick);
  if (clientForm) clientForm.addEventListener('submit', handleClientSubmit);
  if (clientList) clientList.addEventListener('click', handleClientListClick);
  if (productionForm) productionForm.addEventListener('submit', handleProductionSubmit);
  if (productionList) productionList.addEventListener('click', handleProductionListClick);
  if (expenseForm) expenseForm.addEventListener('submit', handleExpenseSubmit);
  if (expenseList) expenseList.addEventListener('click', handleExpenseListClick);
  if (clearSalesBtn) clearSalesBtn.addEventListener('click', clearSales);

  if (ownerUserForm) {
    ownerUserForm.addEventListener('submit', (event) => {
      event.preventDefault();
      if (currentUser?.role !== 'owner') {
        setStatus('authStatus', 'Somente o proprietário pode cadastrar usuários.', true);
        return;
      }
      const form = event.target;
      const name = form.ownerUserName.value.trim();
      const email = form.ownerUserEmail.value.trim();
      const password = form.ownerUserPassword.value;
      const role = form.ownerUserRole.value;
      if (!name || !email || !password) return;
      userAccounts.push({ id: Date.now(), name, email, password, role });
      saveUserAccounts();
      renderUserAccounts();
      form.reset();
      setStatus('authStatus', 'Usuário cadastrado com sucesso.');
    });
  }

  // load user accounts for login
  loadUserAccounts();
  renderUserAccounts();
}

document.addEventListener('DOMContentLoaded', () => {
  void initialize();

  document.querySelectorAll('.nav-links a').forEach((link) => {
    link.addEventListener('click', (event) => {
      const targetId = link.getAttribute('href')?.replace('#', '');
      if (!targetId) return;
      const targetElement = document.getElementById(targetId);
      if (targetElement) {
        event.preventDefault();
        targetElement.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    });
  });
});