/* ==========================================================================
   NOVATEK — API Client & Shared UI Helpers
   ========================================================================== */

(function (global) {
  'use strict';

  function resolveAssetUrl(url) {
    const s = String(url ?? '').trim();
    if (!s) return '';
    if (s.startsWith('/static/')) return s.slice(1);
    return s;
  }

  function normalizePayloadAssets(obj) {
    if (!obj || typeof obj !== 'object') return obj;
    if (Array.isArray(obj)) {
      return obj.map((item) =>
        typeof item === 'string' && item.startsWith('/static/')
          ? resolveAssetUrl(item)
          : normalizePayloadAssets(item)
      );
    }
    const copy = { ...obj };
    if (typeof copy.image_url === 'string') {
      copy.image_url = resolveAssetUrl(copy.image_url);
    }
    Object.keys(copy).forEach((k) => {
      if (copy[k] && typeof copy[k] === 'object') {
        copy[k] = normalizePayloadAssets(copy[k]);
      }
    });
    return copy;
  }

  function isStaticMode() {
    if (!global.NovatekLocalAPI) return false;
    const docEl = global.document && global.document.documentElement;
    if (docEl && docEl.getAttribute('data-novatek-mode') === 'static') {
      return true;
    }
    const loc = global.location;
    if (!loc) return false;
    const host = String(loc.hostname || '').toLowerCase();
    const proto = String(loc.protocol || '').toLowerCase();
    if (proto === 'file:' || host.endsWith('github.io')) {
      return true;
    }
    const isLocalServer =
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '::1' ||
      host === '[::1]';
    return !isLocalServer && Boolean(host);
  }

  async function request(url, options = {}) {
    const config = {
      credentials: 'same-origin',
      headers: {
        Accept: 'application/json',
        ...(options.body ? { 'Content-Type': 'application/json' } : {}),
        ...(options.headers || {}),
      },
      ...options,
    };

    const res = await fetch(url, config);
    let data = null;
    const text = await res.text();
    if (text) {
      try {
        data = JSON.parse(text);
      } catch (_err) {
        data = { raw: text };
      }
    }

    if (!res.ok) {
      const msg = (data && (data.error || data.message)) || `İstek başarısız (${res.status})`;
      const err = new Error(msg);
      err.status = res.status;
      err.data = data;
      throw err;
    }

    return normalizePayloadAssets(data || {});
  }

  const RemoteAPI = {
    getMe: () => request('/api/auth/me'),
    login: (payload) => request('/api/auth/login', { method: 'POST', body: JSON.stringify(payload) }),
    register: (payload) => request('/api/auth/register', { method: 'POST', body: JSON.stringify(payload) }),
    logout: () => request('/api/auth/logout', { method: 'POST' }),

    getCategories: () => request('/api/categories'),
    getProducts: (params = {}) => {
      const sp = new URLSearchParams();
      Object.entries(params).forEach(([k, v]) => {
        if (v !== undefined && v !== null && v !== '' && v !== false) {
          sp.set(k, String(v));
        }
      });
      const qs = sp.toString();
      return request('/api/products' + (qs ? `?${qs}` : ''));
    },
    getProductDetail: (id) => request(`/api/products/${encodeURIComponent(id)}`),
    postReview: (productId, payload) =>
      request(`/api/products/${encodeURIComponent(productId)}/reviews`, {
        method: 'POST',
        body: JSON.stringify(payload),
      }),

    validateCoupon: (payload) =>
      request('/api/coupons/validate', { method: 'POST', body: JSON.stringify(payload) }),
    createOrder: (payload) =>
      request('/api/orders', { method: 'POST', body: JSON.stringify(payload) }),
    getMyOrders: () => request('/api/orders/my'),

    // Admin
    adminGetStats: () => request('/api/admin/stats'),
    adminGetOrders: () => request('/api/admin/orders'),
    adminUpdateOrderStatus: (id, status) =>
      request(`/api/admin/orders/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      }),
    adminCreateProduct: (payload) =>
      request('/api/admin/products', { method: 'POST', body: JSON.stringify(payload) }),
    adminUpdateProduct: (id, payload) =>
      request(`/api/admin/products/${encodeURIComponent(id)}`, {
        method: 'PUT',
        body: JSON.stringify(payload),
      }),
    adminDeleteProduct: (id) =>
      request(`/api/admin/products/${encodeURIComponent(id)}`, { method: 'DELETE' }),
    adminGetImages: () => request('/api/admin/images'),
  };

  const API = {};
  Object.keys(RemoteAPI).forEach((method) => {
    API[method] = (...args) => {
      if (isStaticMode()) {
        return global.NovatekLocalAPI[method](...args);
      }
      return RemoteAPI[method](...args);
    };
  });

  function escapeHtml(val) {
    return String(val ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function formatTRY(amount) {
    const num = Number(amount) || 0;
    const hasFraction = Math.abs(num % 1) > 0.001;
    const formatted = new Intl.NumberFormat('tr-TR', {
      minimumFractionDigits: hasFraction ? 2 : 0,
      maximumFractionDigits: hasFraction ? 2 : 0,
    }).format(hasFraction ? num : Math.round(num));
    return `${formatted} ₺`;
  }

  function formatDateTR(isoStr) {
    if (!isoStr) return '-';
    const d = new Date(isoStr.replace(' ', 'T'));
    if (Number.isNaN(d.getTime())) return escapeHtml(isoStr);
    return new Intl.DateTimeFormat('tr-TR', {
      year: 'numeric',
      month: 'short',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    }).format(d);
  }

  function renderStars(rating, size = 14) {
    const score = Math.max(0, Math.min(5, Number(rating) || 0));
    let html = '<span class="stars" aria-hidden="true">';
    for (let i = 1; i <= 5; i += 1) {
      const filled = i <= Math.round(score);
      html += `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="${
        filled ? 'currentColor' : 'none'
      }" stroke="currentColor" stroke-width="1.8"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>`;
    }
    html += '</span>';
    return html;
  }

  function getStatusBadgeClass(status) {
    const s = String(status || '').toLowerCase();
    if (s.includes('teslim')) return 'status-badge--teslim';
    if (s.includes('kargo')) return 'status-badge--kargoda';
    if (s.includes('iptal')) return 'status-badge--iptal';
    return 'status-badge--hazirlaniyor';
  }

  function showToast(message, type = 'info', duration = 3400) {
    const container = document.getElementById('toast-container');
    if (!container) return;

    const toast = document.createElement('div');
    toast.className = `toast toast--${type}`;
    toast.setAttribute('role', 'status');
    toast.innerHTML = `
      <span class="toast__dot" aria-hidden="true"></span>
      <div class="toast__msg">${escapeHtml(message)}</div>
      <button type="button" class="toast__close" aria-label="Bildirimi kapat">&times;</button>
    `;

    const closeBtn = toast.querySelector('.toast__close');
    const removeToast = () => {
      if (toast.parentNode) toast.parentNode.removeChild(toast);
    };
    closeBtn.addEventListener('click', removeToast);
    container.appendChild(toast);

    if (duration > 0) {
      setTimeout(removeToast, duration);
    }
  }

  function syncBodyModalState() {
    const anyModalOpen = Array.from(document.querySelectorAll('.modal-overlay')).some(
      (el) => !el.classList.contains('hidden')
    );
    const drawer = document.getElementById('cart-drawer');
    const drawerOpen = drawer && !drawer.classList.contains('hidden');
    document.body.classList.toggle('modal-open', anyModalOpen || Boolean(drawerOpen));
  }

  function openModal(id) {
    const el = document.getElementById(id);
    if (!el) return;
    el.classList.remove('hidden');
    syncBodyModalState();
  }

  function closeModal(id) {
    const el = document.getElementById(id);
    if (!el) return;
    el.classList.add('hidden');
    syncBodyModalState();
  }

  function closeAllOverlays() {
    document.querySelectorAll('.modal-overlay').forEach((el) => el.classList.add('hidden'));
    const drawer = document.getElementById('cart-drawer');
    const backdrop = document.getElementById('cart-backdrop');
    if (drawer) drawer.classList.add('hidden');
    if (backdrop) backdrop.classList.add('hidden');
    syncBodyModalState();
  }

  global.NovatekAPI = API;
  global.NovatekUI = {
    resolveAssetUrl,
    isStaticMode,
    escapeHtml,
    formatTRY,
    formatDateTR,
    renderStars,
    getStatusBadgeClass,
    showToast,
    openModal,
    closeModal,
    closeAllOverlays,
    syncBodyModalState,
  };
})(window);
