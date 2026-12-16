/* ==========================================================================
   NOVATEK — Admin Panel (KPIs, Products CRUD, Orders Status Management)
   ========================================================================== */

(function (global) {
  'use strict';

  const API = global.NovatekAPI;
  const UI = global.NovatekUI;

  const ORDER_STATUSES = ['Hazırlanıyor', 'Kargoda', 'Teslim Edildi', 'İptal Edildi'];

  const adminState = {
    stats: null,
    products: [],
    orders: [],
    images: [],
    pendingDeleteId: null,
  };

  function getState() {
    return global.NovatekState;
  }

  function getStore() {
    return global.NovatekStore;
  }

  function renderKPIs(stats) {
    if (!stats) return;
    document.getElementById('kpi-revenue').textContent = UI.formatTRY(stats.total_revenue || 0);
    document.getElementById('kpi-orders').textContent = String(stats.total_orders ?? 0);
    document.getElementById('kpi-products').textContent = String(stats.total_products ?? 0);
    document.getElementById('kpi-users').textContent = String(stats.total_users ?? 0);

    const lowBox = document.getElementById('admin-low-stock');
    const lowList = Array.isArray(stats.low_stock_products) ? stats.low_stock_products : [];
    if (lowList.length === 0) {
      lowBox.innerHTML = `<strong style="color:var(--success);">Stok Durumu:</strong> Tüm ürünlerde yeterli stok bulunuyor.`;
      lowBox.style.background = 'var(--success-soft)';
      lowBox.style.borderColor = '#A7F3D0';
      lowBox.style.color = '#065F46';
    } else {
      lowBox.style.background = '';
      lowBox.style.borderColor = '';
      lowBox.style.color = '';
      lowBox.innerHTML = `
        <strong>Kritik Stok Uyarısı (${lowList.length} ürün):</strong>
        <div class="admin-low-stock__list">
          ${lowList
            .map(
              (p) =>
                `<span class="low-stock-chip">${UI.escapeHtml(p.name)} — <strong>${Number(
                  p.stock
                )} adet</strong></span>`
            )
            .join('')}
        </div>
      `;
    }
  }

  function renderCategorySelect() {
    const select = document.getElementById('admin-prod-category');
    if (!select) return;
    const cats = getState().categories || [];
    select.innerHTML = cats
      .map((c) => `<option value="${c.id}">${UI.escapeHtml(c.name)}</option>`)
      .join('');
  }

  function renderImageSelect(selectedUrl = '') {
    const select = document.getElementById('admin-prod-image');
    const preview = document.getElementById('admin-prod-image-preview');
    if (!select) return;

    const list =
      adminState.images.length > 0
        ? adminState.images.map((u) => UI.resolveAssetUrl(u))
        : ['static/images/products/laptop-pro.png'];

    select.innerHTML = list
      .map((url) => {
        const label = url.split('/').pop() || url;
        return `<option value="${UI.escapeHtml(url)}">${UI.escapeHtml(label)}</option>`;
      })
      .join('');

    const normalizedSelected = UI.resolveAssetUrl(selectedUrl);
    const target = normalizedSelected && list.includes(normalizedSelected) ? normalizedSelected : list[0];
    select.value = target;
    if (preview) preview.src = UI.resolveAssetUrl(target);
  }

  function addSpecRow(key = '', val = '') {
    const wrap = document.getElementById('admin-specs-rows');
    if (!wrap) return;
    const row = document.createElement('div');
    row.className = 'spec-edit-row';
    row.innerHTML = `
      <input type="text" class="spec-key-input" placeholder="Özellik (ör. İşlemci)" value="${UI.escapeHtml(key)}" />
      <input type="text" class="spec-val-input" placeholder="Değer (ör. Apple M4 Pro)" value="${UI.escapeHtml(val)}" />
      <button type="button" class="btn btn-outline btn-xs spec-remove-btn" aria-label="Satırı sil">Sil</button>
    `;
    row.querySelector('.spec-remove-btn').addEventListener('click', () => {
      if (row.parentNode) row.parentNode.removeChild(row);
    });
    wrap.appendChild(row);
  }

  function setSpecRows(specsObj) {
    const wrap = document.getElementById('admin-specs-rows');
    if (!wrap) return;
    wrap.innerHTML = '';
    const entries = specsObj && typeof specsObj === 'object' ? Object.entries(specsObj) : [];
    if (entries.length === 0) {
      addSpecRow('', '');
    } else {
      entries.forEach(([k, v]) => addSpecRow(k, String(v)));
    }
  }

  function readSpecRows() {
    const specs = {};
    document.querySelectorAll('#admin-specs-rows .spec-edit-row').forEach((row) => {
      const k = row.querySelector('.spec-key-input').value.trim();
      const v = row.querySelector('.spec-val-input').value.trim();
      if (k && v) {
        specs[k] = v;
      }
    });
    return specs;
  }

  function openProductForm(product = null) {
    const form = document.getElementById('admin-product-form');
    const title = document.getElementById('admin-form-title');
    renderCategorySelect();

    if (product) {
      title.textContent = `Ürünü Düzenle: ${product.name}`;
      document.getElementById('admin-prod-id').value = String(product.id);
      document.getElementById('admin-prod-name').value = product.name || '';
      document.getElementById('admin-prod-brand').value = product.brand || '';
      document.getElementById('admin-prod-category').value = String(product.category_id || '');
      document.getElementById('admin-prod-price').value = String(product.price ?? '');
      document.getElementById('admin-prod-old-price').value =
        product.old_price !== null && product.old_price !== undefined ? String(product.old_price) : '';
      document.getElementById('admin-prod-stock').value = String(product.stock ?? 0);
      document.getElementById('admin-prod-featured').checked = Boolean(product.is_featured);
      document.getElementById('admin-prod-description').value = product.description || '';
      renderImageSelect(product.image_url || '');

      let specsObj = product.specs;
      if (!specsObj && product.specs_json) {
        try {
          specsObj =
            typeof product.specs_json === 'string'
              ? JSON.parse(product.specs_json)
              : product.specs_json;
        } catch (_err) {
          specsObj = {};
        }
      }
      setSpecRows(specsObj);
    } else {
      title.textContent = 'Yeni Ürün Ekle';
      document.getElementById('admin-prod-id').value = '';
      document.getElementById('admin-prod-name').value = '';
      document.getElementById('admin-prod-brand').value = '';
      document.getElementById('admin-prod-price').value = '';
      document.getElementById('admin-prod-old-price').value = '';
      document.getElementById('admin-prod-stock').value = '10';
      document.getElementById('admin-prod-featured').checked = false;
      document.getElementById('admin-prod-description').value = '';
      renderImageSelect('');
      setSpecRows({ Garanti: '2 Yıl Resmi NOVATEK' });
    }

    form.classList.remove('hidden');
    form.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  function closeProductForm() {
    document.getElementById('admin-product-form').classList.add('hidden');
  }

  function renderAdminProducts() {
    const tbody = document.getElementById('admin-products-tbody');
    if (!tbody) return;

    if (adminState.products.length === 0) {
      tbody.innerHTML = `<tr><td colspan="6" style="text-align:center;padding:24px;color:var(--ink-muted);">Kayıtlı ürün bulunamadı.</td></tr>`;
      return;
    }

    tbody.innerHTML = adminState.products
      .map((p) => {
        const stock = Number(p.stock) || 0;
        const stockCls = stock <= 0 ? 'badge--stock-out' : stock <= 5 ? 'badge--stock-low' : 'badge--stock-ok';
        return `
          <tr data-testid="admin-product-row-${p.id}">
            <td>
              <div class="admin-prod-cell">
                <img src="${UI.escapeHtml(UI.resolveAssetUrl(p.image_url))}" alt="${UI.escapeHtml(p.name)}" />
                <div>
                  <div style="font-weight:700;">${UI.escapeHtml(p.name)}</div>
                  <div style="font-size:12px;color:var(--ink-muted);">${UI.escapeHtml(p.brand)}</div>
                </div>
              </div>
            </td>
            <td>${UI.escapeHtml(p.category_name || '-')}</td>
            <td style="font-weight:700;font-variant-numeric:tabular-nums;">${UI.formatTRY(p.price)}</td>
            <td><span class="badge ${stockCls}">${stock} adet</span></td>
            <td>${p.is_featured ? '<span class="badge badge--discount">Öne Çıkan</span>' : 'Standart'}</td>
            <td class="text-right">
              <div style="display:inline-flex;gap:6px;">
                <button type="button" class="btn btn-outline btn-xs" data-admin-edit="${p.id}" data-testid="admin-edit-product-${p.id}">Düzenle</button>
                <button type="button" class="btn btn-danger btn-xs" data-admin-delete="${p.id}" data-testid="admin-delete-product-${p.id}">Sil</button>
              </div>
            </td>
          </tr>
        `;
      })
      .join('');
  }

  function renderAdminOrders() {
    const tbody = document.getElementById('admin-orders-tbody');
    if (!tbody) return;

    if (adminState.orders.length === 0) {
      tbody.innerHTML = `<tr><td colspan="6" style="text-align:center;padding:24px;color:var(--ink-muted);">Henüz sipariş bulunmuyor.</td></tr>`;
      return;
    }

    tbody.innerHTML = adminState.orders
      .map((o) => {
        const items = Array.isArray(o.items) ? o.items : [];
        const itemsText = items
          .map((it) => `${UI.escapeHtml(it.product_name)} ×${Number(it.quantity)}`)
          .join(', ');
        return `
          <tr data-testid="admin-order-row-${o.id}">
            <td><span class="order-code">${UI.escapeHtml(o.order_code)}</span></td>
            <td>
              <div style="font-weight:600;">${UI.escapeHtml(o.customer_name)}</div>
              <div style="font-size:12px;color:var(--ink-muted);">${UI.escapeHtml(o.city || '')} · ${UI.escapeHtml(o.email || '')}</div>
            </td>
            <td style="max-width:260px;font-size:12.5px;color:var(--ink-secondary);">${itemsText || '-'}</td>
            <td style="font-weight:700;font-variant-numeric:tabular-nums;">${UI.formatTRY(o.total)}</td>
            <td style="font-size:12.5px;color:var(--ink-muted);white-space:nowrap;">${UI.formatDateTR(o.created_at)}</td>
            <td>
              <select class="admin-status-select" data-order-status-id="${o.id}" data-testid="admin-order-status-${o.id}" aria-label="Sipariş durumu">
                ${ORDER_STATUSES.map(
                  (st) =>
                    `<option value="${UI.escapeHtml(st)}" ${
                      o.status === st ? 'selected' : ''
                    }>${UI.escapeHtml(st)}</option>`
                ).join('')}
              </select>
            </td>
          </tr>
        `;
      })
      .join('');
  }

  async function loadAdminData() {
    try {
      const [statsRes, prodsRes, ordersRes, imgsRes] = await Promise.all([
        API.adminGetStats(),
        API.getProducts({ sort: 'newest' }),
        API.adminGetOrders(),
        API.adminGetImages(),
      ]);

      adminState.stats = statsRes;
      adminState.products = Array.isArray(prodsRes.products) ? prodsRes.products : [];
      adminState.orders = Array.isArray(ordersRes.orders) ? ordersRes.orders : [];
      adminState.images = Array.isArray(imgsRes.images) ? imgsRes.images : [];

      renderKPIs(adminState.stats);
      renderAdminProducts();
      renderAdminOrders();
    } catch (err) {
      UI.showToast(err.message || 'Admin verileri yüklenemedi.', 'error');
    }
  }

  function switchAdminTab(tab) {
    const isProducts = tab === 'products';
    document.getElementById('admin-tab-products').classList.toggle('is-active', isProducts);
    document.getElementById('admin-tab-orders').classList.toggle('is-active', !isProducts);
    document.getElementById('admin-products-pane').classList.toggle('hidden', !isProducts);
    document.getElementById('admin-orders-pane').classList.toggle('hidden', isProducts);
  }

  async function openAdminModal() {
    const user = getState().user;
    if (!user || user.role !== 'admin') {
      UI.showToast('Bu alana erişmek için admin yetkisi gerekir.', 'error');
      return;
    }
    switchAdminTab('products');
    closeProductForm();
    UI.openModal('admin-modal');
    await loadAdminData();
  }

  function bindEvents() {
    document.getElementById('btn-admin').addEventListener('click', openAdminModal);
    document.getElementById('close-admin-modal').addEventListener('click', () =>
      UI.closeModal('admin-modal')
    );
    document.getElementById('admin-refresh-btn').addEventListener('click', loadAdminData);

    document.getElementById('admin-tab-products').addEventListener('click', () =>
      switchAdminTab('products')
    );
    document.getElementById('admin-tab-orders').addEventListener('click', () =>
      switchAdminTab('orders')
    );

    document.getElementById('admin-new-product-btn').addEventListener('click', () =>
      openProductForm(null)
    );
    document.getElementById('admin-form-cancel-btn').addEventListener('click', closeProductForm);
    document.getElementById('admin-add-spec-btn').addEventListener('click', () => addSpecRow('', ''));

    document.getElementById('admin-prod-image').addEventListener('change', (e) => {
      document.getElementById('admin-prod-image-preview').src = UI.resolveAssetUrl(e.target.value);
    });

    // Save (Create or Update) Product
    document.getElementById('admin-product-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const idVal = document.getElementById('admin-prod-id').value.trim();
      const name = document.getElementById('admin-prod-name').value.trim();
      const brand = document.getElementById('admin-prod-brand').value.trim();
      const category_id = Number(document.getElementById('admin-prod-category').value);
      const price = Number(document.getElementById('admin-prod-price').value);
      const oldPriceRaw = document.getElementById('admin-prod-old-price').value.trim();
      const old_price = oldPriceRaw ? Number(oldPriceRaw) : null;
      const stock = Number(document.getElementById('admin-prod-stock').value);
      const image_url = document.getElementById('admin-prod-image').value;
      const is_featured = document.getElementById('admin-prod-featured').checked;
      const description = document.getElementById('admin-prod-description').value.trim();
      const specs = readSpecRows();

      if (!name || !brand || !category_id || !(price > 0) || stock < 0 || !description) {
        UI.showToast('Lütfen tüm zorunlu ürün alanlarını geçerli değerlerle doldurun.', 'error');
        return;
      }

      const payload = {
        name,
        brand,
        category_id,
        price,
        old_price,
        stock,
        image_url,
        is_featured,
        description,
        specs,
      };

      const submitBtn = document.getElementById('admin-prod-submit-btn');
      submitBtn.disabled = true;

      try {
        if (idVal) {
          await API.adminUpdateProduct(idVal, payload);
          UI.showToast('Ürün güncellendi.', 'success');
        } else {
          await API.adminCreateProduct(payload);
          UI.showToast('Yeni ürün kataloğa eklendi.', 'success');
        }
        closeProductForm();
        await Promise.all([
          loadAdminData(),
          getStore().refreshCatalog(),
          getStore().refreshCategories(),
        ]);
      } catch (err) {
        UI.showToast(err.message || 'Ürün kaydedilemedi.', 'error');
      } finally {
        submitBtn.disabled = false;
      }
    });

    // Edit & Delete clicks in Products Table
    document.getElementById('admin-products-tbody').addEventListener('click', async (e) => {
      const editBtn = e.target.closest('[data-admin-edit]');
      if (editBtn) {
        const pid = Number(editBtn.getAttribute('data-admin-edit'));
        const prod = adminState.products.find((p) => Number(p.id) === pid);
        if (prod) {
          // Fetch full detail to ensure specs object is loaded
          try {
            const detail = await API.getProductDetail(pid);
            openProductForm(detail.product || prod);
          } catch (_err) {
            openProductForm(prod);
          }
        }
        return;
      }

      const delBtn = e.target.closest('[data-admin-delete]');
      if (delBtn) {
        const pid = Number(delBtn.getAttribute('data-admin-delete'));
        const prod = adminState.products.find((p) => Number(p.id) === pid);
        adminState.pendingDeleteId = pid;
        document.getElementById('confirm-dialog-message').textContent = prod
          ? `"${prod.name}" ürününü katalogdan silmek istediğinize emin misiniz?`
          : 'Bu ürünü silmek istediğinize emin misiniz?';
        UI.openModal('confirm-dialog');
      }
    });

    // Custom Confirm Dialog for Delete
    document.getElementById('confirm-dialog-cancel').addEventListener('click', () => {
      adminState.pendingDeleteId = null;
      UI.closeModal('confirm-dialog');
    });

    document.getElementById('confirm-dialog-ok').addEventListener('click', async () => {
      const pid = adminState.pendingDeleteId;
      if (!pid) return;
      const okBtn = document.getElementById('confirm-dialog-ok');
      okBtn.disabled = true;
      try {
        await API.adminDeleteProduct(pid);
        UI.closeModal('confirm-dialog');
        adminState.pendingDeleteId = null;
        UI.showToast('Ürün silindi.', 'success');
        await Promise.all([
          loadAdminData(),
          getStore().refreshCatalog(),
          getStore().refreshCategories(),
        ]);
      } catch (err) {
        UI.showToast(err.message || 'Ürün silinemedi.', 'error');
      } finally {
        okBtn.disabled = false;
      }
    });

    // Order Status Dropdown change
    document.getElementById('admin-orders-tbody').addEventListener('change', async (e) => {
      const select = e.target.closest('[data-order-status-id]');
      if (!select) return;
      const oid = Number(select.getAttribute('data-order-status-id'));
      const newStatus = select.value;
      select.disabled = true;
      try {
        await API.adminUpdateOrderStatus(oid, newStatus);
        UI.showToast(`Sipariş durumu "${newStatus}" olarak güncellendi.`, 'success');
        const statsRes = await API.adminGetStats();
        adminState.stats = statsRes;
        renderKPIs(statsRes);
      } catch (err) {
        UI.showToast(err.message || 'Sipariş durumu güncellenemedi.', 'error');
        await loadAdminData();
      } finally {
        select.disabled = false;
      }
    });
  }

  global.NovatekAdmin = {
    openAdminModal,
    loadAdminData,
  };

  document.addEventListener('DOMContentLoaded', bindEvents);
})(window);
