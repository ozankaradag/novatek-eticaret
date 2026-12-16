/* ==========================================================================
   NOVATEK — Slide-Over Cart Drawer & Simulated Checkout Flow
   ========================================================================== */

(function (global) {
  'use strict';

  const API = global.NovatekAPI;
  const UI = global.NovatekUI;

  function getState() {
    return global.NovatekState;
  }

  function getStore() {
    return global.NovatekStore;
  }

  function openCartDrawer() {
    renderCartDrawer();
    document.getElementById('cart-backdrop').classList.remove('hidden');
    document.getElementById('cart-drawer').classList.remove('hidden');
    UI.syncBodyModalState();
  }

  function closeCartDrawer() {
    document.getElementById('cart-backdrop').classList.add('hidden');
    document.getElementById('cart-drawer').classList.add('hidden');
    UI.syncBodyModalState();
  }

  function renderCartDrawer() {
    const state = getState();
    const store = getStore();
    if (!state || !store) return;

    const container = document.getElementById('cart-items-container');
    const footer = document.getElementById('cart-footer');
    const subtitle = document.getElementById('cart-drawer-subtitle');
    const totalCount = state.cart.reduce((s, it) => s + Number(it.quantity || 0), 0);

    if (subtitle) {
      subtitle.textContent = `${totalCount} ürün`;
    }

    if (state.cart.length === 0) {
      if (container) {
        container.innerHTML = `
          <div class="empty-state" style="padding:36px 16px;">
            <h3>Sepetiniz boş</h3>
            <p>Katalogdan teknoloji ürünlerini sepetinize ekleyebilirsiniz.</p>
          </div>
        `;
      }
      if (footer) footer.classList.add('hidden');
      return;
    }

    if (footer) footer.classList.remove('hidden');

    if (container) {
      container.innerHTML = state.cart
        .map(
          (item) => `
          <div class="cart-item" data-testid="cart-item-${item.product_id}">
            <img src="${UI.escapeHtml(UI.resolveAssetUrl(item.image_url))}" alt="${UI.escapeHtml(item.name)}" class="cart-item__img" />
            <div class="cart-item__info">
              <div class="cart-item__top">
                <span class="cart-item__name">${UI.escapeHtml(item.name)}</span>
                <button
                  type="button"
                  class="cart-item__remove"
                  data-cart-remove="${item.product_id}"
                  data-testid="cart-remove-${item.product_id}"
                  aria-label="Ürünü sepetten çıkar"
                >
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <path d="M3 6h18"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>
                  </svg>
                </button>
              </div>
              <span style="font-size:12px;color:var(--ink-muted);">${UI.escapeHtml(item.brand || '')}</span>
              <div class="cart-item__bottom">
                <div class="qty-stepper">
                  <button type="button" data-cart-dec="${item.product_id}" data-testid="cart-dec-${item.product_id}" aria-label="Azalt">-</button>
                  <span data-testid="cart-qty-${item.product_id}">${Number(item.quantity)}</span>
                  <button type="button" data-cart-inc="${item.product_id}" data-testid="cart-inc-${item.product_id}" aria-label="Artır">+</button>
                </div>
                <span class="cart-item__price">${UI.formatTRY(Number(item.price) * Number(item.quantity))}</span>
              </div>
            </div>
          </div>
        `
        )
        .join('');
    }

    const totals = store.getCartTotals();
    document.getElementById('cart-subtotal').textContent = UI.formatTRY(totals.subtotal);
    document.getElementById('cart-shipping').textContent =
      totals.shipping === 0 ? 'Ücretsiz' : UI.formatTRY(totals.shipping);

    const discountRow = document.getElementById('cart-discount-row');
    const feedbackEl = document.getElementById('coupon-feedback');
    const couponInput = document.getElementById('coupon-input');

    if (state.coupon && state.coupon.valid && totals.discount > 0) {
      discountRow.classList.remove('hidden');
      document.getElementById('cart-discount-code').textContent = state.coupon.code;
      document.getElementById('cart-discount').textContent = `-${UI.formatTRY(totals.discount)}`;
      if (couponInput && !couponInput.value) {
        couponInput.value = state.coupon.code;
      }
      if (feedbackEl) {
        feedbackEl.classList.remove('hidden', 'is-invalid');
        feedbackEl.classList.add('is-valid');
        feedbackEl.innerHTML = `
          <span>${UI.escapeHtml(state.coupon.description || `${state.coupon.code} uygulandı`)}</span>
          <button type="button" class="btn btn-ghost btn-xs" id="remove-coupon-btn">Kaldır</button>
        `;
      }
    } else {
      discountRow.classList.add('hidden');
      if (feedbackEl && !feedbackEl.classList.contains('is-invalid')) {
        feedbackEl.classList.add('hidden');
      }
    }

    document.getElementById('cart-total').textContent = UI.formatTRY(totals.total);
  }

  async function applyCoupon() {
    const state = getState();
    const store = getStore();
    const input = document.getElementById('coupon-input');
    const feedback = document.getElementById('coupon-feedback');
    const code = (input.value || '').trim().toUpperCase();

    if (!code) {
      UI.showToast('Lütfen bir kupon kodu girin.', 'error');
      return;
    }

    const { subtotal } = store.getCartTotals();
    try {
      const res = await API.validateCoupon({ code, subtotal });
      if (res.valid) {
        state.coupon = res;
        UI.showToast(`${res.code} kuponu uygulandı!`, 'success');
        renderCartDrawer();
      } else {
        state.coupon = null;
        if (feedback) {
          feedback.classList.remove('hidden', 'is-valid');
          feedback.classList.add('is-invalid');
          feedback.textContent = res.message || 'Geçersiz kupon kodu.';
        }
        renderCartDrawer();
      }
    } catch (err) {
      state.coupon = null;
      if (feedback) {
        feedback.classList.remove('hidden', 'is-valid');
        feedback.classList.add('is-invalid');
        feedback.textContent = err.message || 'Kupon doğrulanamadı.';
      }
      UI.showToast(err.message || 'Kupon uygulanamadı.', 'error');
    }
  }

  function updateCreditCardPreview() {
    const numEl = document.getElementById('checkout-card-number');
    const nameEl = document.getElementById('checkout-name');
    const expEl = document.getElementById('checkout-card-expiry');
    const cvvEl = document.getElementById('checkout-card-cvv');

    const previewNum = document.getElementById('cc-preview-number');
    const previewName = document.getElementById('cc-preview-name');
    const previewExp = document.getElementById('cc-preview-expiry');
    const previewCvv = document.getElementById('cc-preview-cvv');

    if (previewNum) previewNum.textContent = (numEl && numEl.value.trim()) || '•••• •••• •••• ••••';
    if (previewName) previewName.textContent = (nameEl && nameEl.value.trim().toUpperCase()) || 'AD SOYAD';
    if (previewExp) previewExp.textContent = (expEl && expEl.value.trim()) || 'MM/YY';
    if (previewCvv) {
      const len = cvvEl ? cvvEl.value.trim().length : 0;
      previewCvv.textContent = len > 0 ? cvvEl.value.trim() : '•••';
    }
  }

  function renderCheckoutSummary() {
    const state = getState();
    const store = getStore();
    const listEl = document.getElementById('checkout-items-list');
    if (listEl) {
      listEl.innerHTML = state.cart
        .map(
          (item) => `
          <div class="checkout-mini-item">
            <div>
              <div class="checkout-mini-item__name">${UI.escapeHtml(item.name)}</div>
              <div class="checkout-mini-item__qty">${Number(item.quantity)} adet × ${UI.formatTRY(item.price)}</div>
            </div>
            <strong>${UI.formatTRY(Number(item.price) * Number(item.quantity))}</strong>
          </div>
        `
        )
        .join('');
    }

    const totals = store.getCartTotals();
    document.getElementById('checkout-subtotal').textContent = UI.formatTRY(totals.subtotal);
    document.getElementById('checkout-shipping').textContent =
      totals.shipping === 0 ? 'Ücretsiz' : UI.formatTRY(totals.shipping);

    const discRow = document.getElementById('checkout-discount-row');
    if (totals.discount > 0) {
      discRow.classList.remove('hidden');
      document.getElementById('checkout-discount').textContent = `-${UI.formatTRY(totals.discount)}`;
    } else {
      discRow.classList.add('hidden');
    }

    document.getElementById('checkout-total').textContent = UI.formatTRY(totals.total);
  }

  function openCheckoutModal() {
    const state = getState();
    if (!state.cart || state.cart.length === 0) {
      UI.showToast('Ödemeye geçmek için sepetinize ürün ekleyin.', 'info');
      return;
    }

    closeCartDrawer();

    document.getElementById('checkout-form-view').classList.remove('hidden');
    document.getElementById('order-confirmation-view').classList.add('hidden');

    // Pre-fill user details if logged in and empty
    const nameInput = document.getElementById('checkout-name');
    const emailInput = document.getElementById('checkout-email');
    if (state.user) {
      if (!nameInput.value.trim()) nameInput.value = state.user.full_name || '';
      if (!emailInput.value.trim()) emailInput.value = state.user.email || '';
    }

    renderCheckoutSummary();
    updateCreditCardPreview();
    UI.openModal('checkout-modal');
  }

  function bindEvents() {
    document.getElementById('btn-cart').addEventListener('click', openCartDrawer);
    document.getElementById('close-cart-btn').addEventListener('click', closeCartDrawer);
    document.getElementById('cart-backdrop').addEventListener('click', closeCartDrawer);

    document.getElementById('cart-items-container').addEventListener('click', (e) => {
      const store = getStore();
      const decBtn = e.target.closest('[data-cart-dec]');
      if (decBtn) {
        store.updateCartQty(Number(decBtn.getAttribute('data-cart-dec')), -1);
        return;
      }
      const incBtn = e.target.closest('[data-cart-inc]');
      if (incBtn) {
        store.updateCartQty(Number(incBtn.getAttribute('data-cart-inc')), 1);
        return;
      }
      const remBtn = e.target.closest('[data-cart-remove]');
      if (remBtn) {
        store.removeFromCart(Number(remBtn.getAttribute('data-cart-remove')));
      }
    });

    document.getElementById('apply-coupon-btn').addEventListener('click', applyCoupon);
    document.getElementById('coupon-input').addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        applyCoupon();
      }
    });

    document.getElementById('coupon-feedback').addEventListener('click', (e) => {
      if (e.target.id === 'remove-coupon-btn') {
        const state = getState();
        state.coupon = null;
        document.getElementById('coupon-input').value = '';
        document.getElementById('coupon-feedback').classList.add('hidden');
        document.getElementById('coupon-feedback').classList.remove('is-invalid', 'is-valid');
        renderCartDrawer();
      }
    });

    document.getElementById('btn-checkout').addEventListener('click', openCheckoutModal);
    document.getElementById('close-checkout-modal').addEventListener('click', () =>
      UI.closeModal('checkout-modal')
    );

    // Live credit card formatting & preview
    const cardNumEl = document.getElementById('checkout-card-number');
    const cardExpEl = document.getElementById('checkout-card-expiry');
    const cardCvvEl = document.getElementById('checkout-card-cvv');
    const custNameEl = document.getElementById('checkout-name');

    cardNumEl.addEventListener('input', () => {
      const digits = cardNumEl.value.replace(/\D/g, '').slice(0, 16);
      cardNumEl.value = digits.replace(/(\d{4})(?=\d)/g, '$1 ');
      updateCreditCardPreview();
    });

    cardExpEl.addEventListener('input', () => {
      const digits = cardExpEl.value.replace(/\D/g, '').slice(0, 4);
      cardExpEl.value = digits.length > 2 ? `${digits.slice(0, 2)}/${digits.slice(2)}` : digits;
      updateCreditCardPreview();
    });

    cardCvvEl.addEventListener('input', () => {
      cardCvvEl.value = cardCvvEl.value.replace(/\D/g, '').slice(0, 4);
      updateCreditCardPreview();
    });

    custNameEl.addEventListener('input', updateCreditCardPreview);

    document.getElementById('fill-test-card-btn').addEventListener('click', () => {
      cardNumEl.value = '4543 6000 1234 5678';
      cardExpEl.value = '12/28';
      cardCvvEl.value = '123';
      updateCreditCardPreview();
    });

    // Checkout submission
    document.getElementById('checkout-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const state = getState();
      const store = getStore();

      const customer_name = document.getElementById('checkout-name').value.trim();
      const email = document.getElementById('checkout-email').value.trim();
      const phone = document.getElementById('checkout-phone').value.trim();
      const city = document.getElementById('checkout-city').value.trim();
      const address = document.getElementById('checkout-address').value.trim();
      const card_number = cardNumEl.value.replace(/\s+/g, '');
      const card_expiry = cardExpEl.value.trim();
      const card_cvv = cardCvvEl.value.trim();

      if (!customer_name || !email || !phone || !city || !address) {
        UI.showToast('Lütfen tüm teslimat alanlarını doldurun.', 'error');
        return;
      }
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
        UI.showToast('Geçerli bir e-posta adresi giriniz.', 'error');
        return;
      }
      if (!/^\d{16}$/.test(card_number)) {
        UI.showToast('Kart numarası 16 haneli olmalıdır.', 'error');
        return;
      }
      if (!/^(0[1-9]|1[0-2])\/\d{2}$/.test(card_expiry)) {
        UI.showToast('Son kullanma tarihi AA/YY formatında olmalıdır.', 'error');
        return;
      }
      if (!/^\d{3,4}$/.test(card_cvv)) {
        UI.showToast('CVV 3 veya 4 haneli olmalıdır.', 'error');
        return;
      }

      const submitBtn = document.getElementById('checkout-submit-btn');
      submitBtn.disabled = true;
      submitBtn.textContent = 'Sipariş İşleniyor...';

      try {
        const payload = {
          customer_name,
          email,
          phone,
          city,
          address,
          card_number,
          card_expiry,
          card_cvv,
          coupon_code: state.coupon && state.coupon.valid ? state.coupon.code : '',
          items: state.cart.map((it) => ({
            product_id: it.product_id,
            quantity: it.quantity,
          })),
        };

        const res = await API.createOrder(payload);
        const order = res.order;
        if (!order) throw new Error('Sipariş yanıtı alınamadı.');

        // Show confirmation
        document.getElementById('checkout-form-view').classList.add('hidden');
        document.getElementById('order-confirmation-view').classList.remove('hidden');
        document.getElementById('confirmed-order-code').textContent = order.order_code;

        const items = Array.isArray(order.items) ? order.items : [];
        document.getElementById('confirmed-order-details').innerHTML = `
          <div style="display:flex;justify-content:space-between;margin-bottom:8px;">
            <span>Alıcı:</span><strong>${UI.escapeHtml(order.customer_name)} (${UI.escapeHtml(order.city)})</strong>
          </div>
          <div style="display:flex;justify-content:space-between;margin-bottom:8px;">
            <span>Ödeme:</span><strong>Simülasyon Kart •••• ${UI.escapeHtml(order.payment_last4 || card_number.slice(-4))}</strong>
          </div>
          <div style="display:flex;justify-content:space-between;margin-bottom:10px;">
            <span>Toplam Tutar:</span><strong>${UI.formatTRY(order.total)}</strong>
          </div>
          <div style="border-top:1px solid var(--border-hairline);padding-top:8px;font-size:12.5px;color:var(--ink-secondary);">
            ${items
              .map(
                (it) =>
                  `<div>• ${UI.escapeHtml(it.product_name)} × ${Number(it.quantity)} (${UI.formatTRY(
                    Number(it.unit_price) * Number(it.quantity)
                  )})</div>`
              )
              .join('')}
          </div>
        `;

        store.clearCart();
        document.getElementById('coupon-input').value = '';
        await Promise.all([store.refreshCatalog(), store.refreshCategories()]);
        UI.showToast(`Siparişiniz alındı: ${order.order_code}`, 'success');
      } catch (err) {
        UI.showToast(err.message || 'Sipariş oluşturulamadı.', 'error');
      } finally {
        submitBtn.disabled = false;
        submitBtn.textContent = 'Siparişi Onayla';
      }
    });

    document.getElementById('confirm-view-orders-btn').addEventListener('click', () => {
      UI.closeModal('checkout-modal');
      getStore().openOrdersModal();
    });

    document.getElementById('confirm-continue-btn').addEventListener('click', () => {
      UI.closeModal('checkout-modal');
    });
  }

  global.NovatekCheckout = {
    openCartDrawer,
    closeCartDrawer,
    renderCartDrawer,
    openCheckoutModal,
  };

  document.addEventListener('DOMContentLoaded', bindEvents);
})(window);
