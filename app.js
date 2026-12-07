// --- 1. STATE & KONFIGURASI DATABASE PERMANEN ---
const DEFAULT_SHEET_URL = 'https://script.googleusercontent.com/macros/echo?user_content_key=AYwcFurTdsQGIgxb8GexqIwj7_2qtMHAXFF6bjaCOCFuInRXayZCsYq1Bp_qCwih5me1ou_yYR-u8QsvtoBk8COsIjEGEH6kYz0JmahQR1sOF86_Hfy4626_aSFZ2Q9atXvjnfeWPAQwVd-jo7RWBTDk48K6YqQItUXD3vugKe_bH6zDWNTn6FNAU81wCBBmnO5DXRrLHxOvqLXKGqNh5hxXA1LAb3RJSnWDBeejya7cbHkPDPPBC26eDEss2qM6JjnjuZfGdVi4Ek0DpYg9wAEY5oeHinkLng&lib=MCC83ApMlVhZS4yTU4DlAXY7sJKBrOox6';

let sheetApiUrl = localStorage.getItem('atelier_sheet_url') || DEFAULT_SHEET_URL;
let products = JSON.parse(localStorage.getItem('atelier_products')) || [];
let transactions = JSON.parse(localStorage.getItem('atelier_transactions')) || [];
let promoCodes = JSON.parse(localStorage.getItem('atelier_promos')) || [
  { code: 'HEMAT10', percent: 10 },
  { code: 'ATELIER15', percent: 15 }
];

let cart = [];
let selectedCategory = 'Semua';
let promoPercent = 0;
let promoCodeApplied = '';
let paymentMethod = 'Tunai';

let html5QrScanner = null;
let scannerMode = 'pos';

const formatRupiah = (num) => 'Rp ' + Math.round(num).toLocaleString('id-ID');

function saveState() {
  localStorage.setItem('atelier_sheet_url', sheetApiUrl);
  localStorage.setItem('atelier_products', JSON.stringify(products));
  localStorage.setItem('atelier_transactions', JSON.stringify(transactions));
  localStorage.setItem('atelier_promos', JSON.stringify(promoCodes));
}

function showToast(msg) {
  const toast = document.getElementById('toast');
  toast.textContent = msg;
  toast.classList.remove('opacity-0');
  setTimeout(() => toast.classList.add('opacity-0'), 2800);
}

function playBeepSound() {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(1050, ctx.currentTime);
    gain.gain.setValueAtTime(0.15, ctx.currentTime);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.12);
  } catch (e) {}
}

function normalizeImageUrl(url) {
  if (!url) return '';
  const cleanUrl = String(url).trim();
  const driveMatch = cleanUrl.match(/drive\.google\.com\/file\/d\/([^/]+)/);
  if (driveMatch && driveMatch[1]) {
    return `https://lh3.googleusercontent.com/d/${driveMatch[1]}=w600`;
  }
  return cleanUrl;
}

// --- 2. MANAJEMEN KODE PROMO ---
function openPromoModal() {
  renderPromoList();
  document.getElementById('promo-modal').classList.replace('hidden', 'flex');
}

function closePromoModal() {
  document.getElementById('promo-modal').classList.replace('flex', 'hidden');
}

function addPromoCode(e) {
  e.preventDefault();
  const codeInput = document.getElementById('new-promo-code');
  const percentInput = document.getElementById('new-promo-percent');
  const code = codeInput.value.trim().toUpperCase().replace(/\s+/g, '');
  const percent = Number(percentInput.value);

  if (!code || percent <= 0 || percent > 100) {
    showToast('Masukkan kode promo dan persentase diskon (1-100%)');
    return;
  }

  const existingIdx = promoCodes.findIndex((p) => p.code === code);
  if (existingIdx > -1) {
    promoCodes[existingIdx].percent = percent;
    showToast(`Kode promo ${code} diperbarui menjadi diskon ${percent}%`);
  } else {
    promoCodes.unshift({ code, percent });
    showToast(`Kode promo ${code} (${percent}%) berhasil ditambahkan!`);
  }

  saveState();
  renderPromoList();
  codeInput.value = '';
  percentInput.value = '';
}

function deletePromoCode(code) {
  promoCodes = promoCodes.filter((p) => p.code !== code);
  if (promoCodeApplied === code) {
    promoPercent = 0;
    promoCodeApplied = '';
    document.getElementById('promo-input').value = '';
    document.getElementById('promo-feedback').classList.add('hidden');
    renderCart();
  }
  saveState();
  renderPromoList();
  showToast(`Kode promo ${code} dihapus`);
}

function usePromoFromModal(code) {
  document.getElementById('promo-input').value = code;
  closePromoModal();
  applyPromo();
}

function renderPromoList() {
  const container = document.getElementById('promo-list-container');
  if (promoCodes.length === 0) {
    container.innerHTML = `<div class="py-6 text-center text-xs text-slate-400">Belum ada kode promo. Tambahkan di atas.</div>`;
    return;
  }
  container.innerHTML = promoCodes
    .map(
      (p) => `
    <div class="py-2.5 flex items-center justify-between gap-2">
      <div class="flex items-center gap-2">
        <span class="px-2 py-0.5 bg-amber-100 text-amber-900 font-mono font-bold text-xs rounded">${p.code}</span>
        <span class="text-xs font-semibold text-emerald-600">Diskon ${p.percent}%</span>
      </div>
      <div class="flex items-center gap-1.5">
        <button type="button" onclick="usePromoFromModal('${p.code}')" class="px-2.5 py-1 bg-slate-900 hover:bg-slate-800 text-white rounded-lg text-[11px] font-bold">Pakai</button>
        <button type="button" onclick="deletePromoCode('${p.code}')" class="px-2 py-1 bg-rose-100 hover:bg-rose-200 text-rose-700 rounded-lg text-[11px] font-bold">Hapus</button>
      </div>
    </div>
  `
    )
    .join('');
}

function applyPromo() {
  const code = document.getElementById('promo-input').value.trim().toUpperCase();
  const fb = document.getElementById('promo-feedback');
  fb.classList.remove('hidden');

  if (!code) {
    promoPercent = 0;
    promoCodeApplied = '';
    fb.classList.add('hidden');
    renderCart();
    return;
  }

  const found = promoCodes.find((p) => p.code === code);
  if (found) {
    promoPercent = found.percent;
    promoCodeApplied = found.code;
    fb.className = 'text-xs text-emerald-600 font-semibold';
    fb.textContent = `Promo ${found.code} aktif (Diskon ${found.percent}%)`;
  } else {
    promoPercent = 0;
    promoCodeApplied = '';
    fb.className = 'text-xs text-rose-600 font-semibold';
    fb.textContent = 'Kode promo tidak ditemukan';
  }
  renderCart();
}

// --- 3. KOMUNIKASI 2-ARAH DENGAN GOOGLE SHEETS DATABASE ---
function openSheetModal() {
  document.getElementById('sheet-url-input').value = sheetApiUrl;
  document.getElementById('sheet-modal').classList.replace('hidden', 'flex');
}

function closeSheetModal() {
  document.getElementById('sheet-modal').classList.replace('flex', 'hidden');
}

function saveAndSyncSheet() {
  const url = document.getElementById('sheet-url-input').value.trim();
  if (!url) {
    showToast('Masukkan Web App URL Apps Script (/exec)');
    return;
  }
  sheetApiUrl = url;
  saveState();
  closeSheetModal();
  syncFromGoogleSheet();
}

function clearAllData() {
  sheetApiUrl = DEFAULT_SHEET_URL;
  products = [];
  transactions = [];
  cart = [];
  localStorage.clear();
  closeSheetModal();
  renderProducts();
  renderCart();
  renderInventoryTable();
  renderHistoryTable();
  syncFromGoogleSheet();
}

async function sendToDatabase(payload) {
  if (!sheetApiUrl) return false;
  try {
    await fetch(sheetApiUrl, {
      method: 'POST',
      mode: 'no-cors',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(payload)
    });
    return true;
  } catch (err) {
    console.error('Gagal kirim ke database:', err);
    return false;
  }
}

async function syncFromGoogleSheet(silent = false) {
  if (!sheetApiUrl) {
    if (!silent) openSheetModal();
    return;
  }
  if (!silent) showToast('Menyinkronkan produk & riwayat transaksi...');
  try {
    const fetchUrl = sheetApiUrl + (sheetApiUrl.includes('?') ? '&' : '?') + 't=' + Date.now();
    const res = await fetch(fetchUrl);
    if (!res.ok) throw new Error('Gagal terhubung ke Web App URL');
    const json = await res.json();

    if (json.status !== 'ok') throw new Error('Format respon database tidak valid');

    const rawList = Array.isArray(json.products) ? json.products : [];
    products = rawList.map((row, idx) => ({
      id: idx + 1,
      sku: String(row.sku || `PRD-${idx + 1}`).replace(/^'/, '').trim().toUpperCase(),
      name: row.name || 'Produk Tanpa Nama',
      category: row.category || 'Atasan',
      price: Number(String(row.price).replace(/[^0-9]/g, '')) || 0,
      color: row.color || '#0F172A',
      image: normalizeImageUrl(row.image || ''),
      stocks: {
        S: Number(row.s) || 0,
        M: Number(row.m) || 0,
        L: Number(row.l) || 0,
        XL: Number(row.xl) || 0,
      }
    }));

    if (Array.isArray(json.transactions)) {
      const serverInvoices = new Set(json.transactions.map((t) => t.invoice));
      const localOnly = transactions.filter((t) => !serverInvoices.has(t.invoice));
      transactions = [...localOnly, ...json.transactions];
    }

    saveState();
    renderProducts();
    renderInventoryTable();
    renderHistoryTable();

    if (!silent) {
      showToast(`Tersinkron: ${products.length} produk & ${transactions.length} riwayat transaksi!`);
    }
  } catch (err) {
    if (!silent) showToast('Error: Pastikan memakai URL Web App (/exec) dari Apps Script');
  }
}

// --- 4. KAMERA BARCODE SCANNER ---
function openScanner(mode) {
  scannerMode = mode;
  document.getElementById('scanner-title').textContent =
    mode === 'add-product' ? 'Scan Barcode Label Produk Baru' : 'Scan Barcode Pembelian';
  document.getElementById('scanner-subtitle').textContent =
    mode === 'add-product'
      ? 'Kode barcode akan otomatis mengisi kolom SKU produk baru'
      : 'Arahkan kamera ke barcode pakaian untuk dimasukkan ke keranjang';

  document.getElementById('scanner-modal').classList.replace('hidden', 'flex');

  html5QrScanner = new Html5Qrcode('qr-reader');
  html5QrScanner
    .start(
      { facingMode: 'environment' },
      { fps: 12, qrbox: { width: 260, height: 150 } },
      (decodedText) => {
        playBeepSound();
        const scannedCode = decodedText.trim().toUpperCase();
        closeScanner();

        if (scannerMode === 'add-product') {
          document.getElementById('new-sku').value = scannedCode;
          showToast(`Barcode terdeteksi: ${scannedCode}`);
        } else {
          processScannedCodeForPos(scannedCode);
        }
      },
      () => {}
    )
    .catch(() => {
      showToast('Kamera tidak dapat diakses. Pastikan izin kamera aktif.');
      closeScanner();
    });
}

function closeScanner() {
  document.getElementById('scanner-modal').classList.replace('flex', 'hidden');
  if (html5QrScanner) {
    html5QrScanner.stop().then(() => html5QrScanner.clear()).catch(() => {});
    html5QrScanner = null;
  }
}

function processScannedCodeForPos(code) {
  const product = products.find((p) => p.sku === code);
  if (!product) {
    showToast(`Barcode "${code}" belum terdaftar di database!`);
    return;
  }
  const availableSizes = ['S', 'M', 'L', 'XL'].filter((s) => getAvailableStock(product, s) > 0);
  if (availableSizes.length === 0) {
    showToast(`Stok ${product.name} semua ukuran habis!`);
    return;
  }
  if (availableSizes.length === 1) {
    addToCart(product.id, availableSizes[0]);
    showToast(`+1 ${product.name} (${availableSizes[0]})`);
    return;
  }
  openScanSizeModal(product);
}

function openScanSizeModal(product) {
  document.getElementById('scan-size-sku').textContent = product.sku;
  document.getElementById('scan-size-name').textContent = product.name;
  document.getElementById('scan-size-price').textContent = formatRupiah(product.price);

  const imgEl = document.getElementById('scan-size-img');
  if (product.image) {
    imgEl.src = product.image;
    imgEl.classList.remove('hidden');
  } else {
    imgEl.classList.add('hidden');
  }

  document.getElementById('scan-size-options').innerHTML = ['S', 'M', 'L', 'XL']
    .map((size) => {
      const avail = getAvailableStock(product, size);
      return `
        <button onclick="addToCart(${product.id}, '${size}'); closeScanSizeModal(); showToast('+1 ${product.name} (${size})');"
          ${avail <= 0 ? 'disabled' : ''}
          class="py-3 rounded-xl border text-center transition ${
            avail > 0
              ? 'border-slate-300 hover:bg-slate-950 hover:text-white bg-slate-50 font-bold cursor-pointer'
              : 'border-slate-100 bg-slate-100 text-slate-300 cursor-not-allowed line-through'
          }">
          <div class="text-sm font-extrabold">${size}</div>
          <div class="text-[10px]">Stok: ${avail}</div>
        </button>
      `;
    })
    .join('');

  document.getElementById('scan-size-modal').classList.replace('hidden', 'flex');
}

function closeScanSizeModal() {
  document.getElementById('scan-size-modal').classList.replace('flex', 'hidden');
}

// --- 5. TAMBAH & HAPUS PRODUK ---
function openAddProductModal() {
  document.getElementById('add-product-modal').classList.replace('hidden', 'flex');
}

function closeAddProductModal() {
  document.getElementById('add-product-modal').classList.replace('flex', 'hidden');
}

async function saveNewProduct(e) {
  e.preventDefault();
  const skuVal = document.getElementById('new-sku').value.trim().toUpperCase();
  if (products.some((p) => p.sku === skuVal)) {
    showToast(`Kode barcode ${skuVal} sudah ada di katalog!`);
    return;
  }

  const newProd = {
    id: Date.now(),
    sku: skuVal,
    name: document.getElementById('new-name').value.trim(),
    category: document.getElementById('new-cat').value,
    price: Number(document.getElementById('new-price').value),
    color: '#0F172A',
    image: normalizeImageUrl(document.getElementById('new-image').value),
    stocks: {
      S: Number(document.getElementById('stock-S').value),
      M: Number(document.getElementById('stock-M').value),
      L: Number(document.getElementById('stock-L').value),
      XL: Number(document.getElementById('stock-XL').value),
    }
  };

  products.unshift(newProd);
  saveState();
  closeAddProductModal();
  renderInventoryTable();
  renderProducts();
  e.target.reset();

  if (sheetApiUrl) {
    showToast('Menyimpan produk ke Google Sheets...');
    await sendToDatabase({ action: 'add_product', product: newProd });
    showToast('Produk tersimpan di aplikasi & Google Sheets!');
  } else {
    showToast('Tersimpan lokal');
  }
}

async function deleteProduct(id) {
  const target = products.find((p) => p.id === id);
  products = products.filter((p) => p.id !== id);
  cart = cart.filter((c) => c.productId !== id);
  saveState();
  renderInventoryTable();
  renderProducts();
  renderCart();

  if (target && sheetApiUrl) {
    await sendToDatabase({ action: 'delete_product', sku: target.sku });
    showToast('Produk dihapus dari aplikasi & Google Sheets');
  } else {
    showToast('Produk dihapus');
  }
}

// --- 6. NAVIGASI & RENDER KATALOG ---
function switchView(view) {
  ['pos', 'inventory', 'history'].forEach((v) => {
    document.getElementById(`view-${v}`).classList.toggle('hidden', v !== view);
    const btn = document.getElementById(`nav-${v}`);
    btn.className =
      v === view
        ? 'px-3.5 py-1.5 rounded-lg text-xs sm:text-sm font-semibold transition flex items-center gap-1.5 bg-amber-500 text-slate-950'
        : 'px-3.5 py-1.5 rounded-lg text-xs sm:text-sm font-semibold text-slate-300 hover:text-white transition flex items-center gap-1.5';
  });
  if (view === 'inventory') renderInventoryTable();
  if (view === 'history') {
    renderHistoryTable();
    if (sheetApiUrl) syncFromGoogleSheet(true);
  }
}

function renderCategoryTabs() {
  const cats = ['Semua', 'Atasan', 'Bawahan', 'Outerwear', 'Aksesoris'];
  const container = document.getElementById('category-tabs');
  container.innerHTML = cats
    .map(
      (cat) => `
    <button onclick="selectedCategory='${cat}'; renderCategoryTabs(); renderProducts();"
      class="px-3.5 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition ${
        selectedCategory === cat ? 'bg-slate-950 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
      }">${cat}</button>
  `
    )
    .join('');
}

function getAvailableStock(product, size) {
  const inCart = cart.find((item) => item.productId === product.id && item.size === size);
  return product.stocks[size] - (inCart ? inCart.qty : 0);
}

function renderProducts() {
  const keyword = document.getElementById('search-input').value.toLowerCase();
  const grid = document.getElementById('product-grid');

  const filtered = products.filter((p) => {
    const matchCat = selectedCategory === 'Semua' || p.category === selectedCategory;
    const matchText = p.name.toLowerCase().includes(keyword) || p.sku.toLowerCase().includes(keyword);
    return matchCat && matchText;
  });

  if (filtered.length === 0) {
    grid.innerHTML = `
      <div class="col-span-full bg-white rounded-2xl border border-dashed border-slate-300 p-12 text-center space-y-3">
        <p class="font-bold text-slate-800 text-base">Belum Ada Data Produk</p>
        <p class="text-xs text-slate-500 max-w-md mx-auto">Hubungkan URL Web App Google Sheets Anda atau tambah produk baru dengan scan barcode.</p>
        <div class="flex flex-wrap justify-center gap-2">
          <button onclick="openSheetModal()"
            class="px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-xl inline-flex items-center gap-1.5">
            Hubungkan Database Sheets
          </button>
          <button onclick="switchView('inventory'); openAddProductModal();"
            class="px-4 py-2.5 bg-slate-950 hover:bg-slate-800 text-white text-xs font-bold rounded-xl inline-flex items-center gap-1.5">
            + Tambah Produk (Scan)
          </button>
        </div>
      </div>
    `;
    return;
  }

  grid.innerHTML = filtered
    .map((p) => {
      const sizesHtml = ['S', 'M', 'L', 'XL']
        .map((size) => {
          const avail = getAvailableStock(p, size);
          return `
        <button onclick="addToCart(${p.id}, '${size}')" ${avail <= 0 ? 'disabled' : ''}
          class="py-1.5 px-1 rounded-lg border text-center transition ${
            avail > 0
              ? 'border-slate-200 hover:border-slate-950 hover:bg-slate-950 hover:text-white bg-slate-50 cursor-pointer'
              : 'border-slate-100 bg-slate-100/60 text-slate-300 cursor-not-allowed line-through'
          }">
          <div class="text-xs font-extrabold">${size}</div>
          <div class="text-[10px] ${avail > 0 ? 'text-slate-500' : 'text-slate-300'}">${avail > 0 ? avail : 'Habis'}</div>
        </button>
      `;
        })
        .join('');

      const initials = p.name.split(' ').slice(0, 2).map((w) => w[0]).join('').toUpperCase();
      const imageBlock = p.image
        ? `<img src="${p.image}" alt="${p.name}" loading="lazy"
           onerror="this.style.display='none'; this.nextElementSibling.style.display='flex';"
           class="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300">
         <div style="display:none" class="w-full h-full items-center justify-center bg-slate-100 text-slate-400 font-extrabold text-xl tracking-wider">${initials}</div>`
        : `<div class="w-full h-full flex items-center justify-center bg-slate-100 text-slate-400 font-extrabold text-xl tracking-wider">${initials}</div>`;

      return `
      <div class="group bg-white rounded-2xl border border-slate-200/80 overflow-hidden shadow-sm hover:shadow-md transition flex flex-col justify-between">
        <div>
          <div class="relative h-44 w-full bg-slate-100 overflow-hidden border-b border-slate-100">
            ${imageBlock}
            <span class="absolute top-2.5 left-2.5 text-[11px] font-mono font-bold px-2 py-0.5 rounded-md bg-slate-950/80 text-white backdrop-blur-xs">${p.sku}</span>
            <span class="absolute top-2.5 right-2.5 text-[11px] font-semibold px-2 py-0.5 rounded-md bg-white/90 text-slate-700 shadow-xs">${p.category}</span>
          </div>
          <div class="p-4 pb-2">
            <div class="flex items-center gap-2">
              <span class="w-3.5 h-3.5 rounded-full border border-slate-300 shrink-0" style="background:${p.color}"></span>
              <h3 class="font-bold text-slate-900 text-sm leading-snug line-clamp-1">${p.name}</h3>
            </div>
            <p class="font-extrabold text-base text-slate-950 mt-1.5">${formatRupiah(p.price)}</p>
          </div>
        </div>
        <div class="px-4 pb-4 pt-1">
          <p class="text-[10px] font-semibold uppercase tracking-wider text-slate-400 mb-1.5">Pilih Ukuran:</p>
          <div class="grid grid-cols-4 gap-1.5">${sizesHtml}</div>
        </div>
      </div>
    `;
    })
    .join('');
}

// --- 7. KERANJANG & PEMBAYARAN (TANPA PPN) ---
function addToCart(productId, size) {
  const product = products.find((p) => p.id === productId);
  if (!product || getAvailableStock(product, size) <= 0) return;

  const existing = cart.find((item) => item.productId === productId && item.size === size);
  if (existing) {
    existing.qty += 1;
  } else {
    cart.push({ productId
