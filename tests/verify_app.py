"""End-to-end Playwright + API verification script for the NOVATEK e-commerce app.

Starts Flask on a dedicated test port (default 5055) backed by an isolated
temporary SQLite database so the live `eticaret.db` remains untouched.
"""

from __future__ import annotations

import argparse
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.request
from pathlib import Path

from playwright.sync_api import Page, expect, sync_playwright

PROJECT_ROOT = Path(__file__).resolve().parent.parent
APP_PATH = PROJECT_ROOT / "app.py"
SCREENSHOTS_DIR = PROJECT_ROOT / "screenshots"
TEST_PORT = int(os.environ.get("TEST_PORT", "5055"))
BASE_URL = f"http://127.0.0.1:{TEST_PORT}"


def wait_for_server(url: str, timeout_s: float = 20.0) -> None:
    """Poll the server until /api/categories responds with HTTP 200."""
    deadline = time.time() + timeout_s
    last_err: Exception | None = None
    while time.time() < deadline:
        try:
            with urllib.request.urlopen(f"{url}/api/categories", timeout=2.0) as resp:
                if resp.status == 200:
                    return
        except Exception as exc:  # noqa: BLE001
            last_err = exc
        time.sleep(0.25)
    raise RuntimeError(f"Test server did not start within {timeout_s}s: {last_err}")


def api_json(url: str, method: str = "GET", payload: dict | None = None) -> tuple[int, dict]:
    """Perform a simple HTTP JSON request using urllib and return (status, parsed_body)."""
    data = None
    headers = {"Accept": "application/json"}
    if payload is not None:
        data = json.dumps(payload).encode("utf-8")
        headers["Content-Type"] = "application/json"
    req = urllib.request.Request(url, data=data, headers=headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=5.0) as resp:
            return resp.status, json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as err:
        raw = err.read().decode("utf-8", errors="replace")
        try:
            parsed = json.loads(raw)
        except ValueError:
            parsed = {"raw": raw}
        return err.code, parsed


def parse_try_price(text: str) -> float:
    """Parse formatted Turkish price like '64.999 ₺' into float 64999.0."""
    cleaned = re.sub(r"[^\d,\.]", "", text or "")
    cleaned = cleaned.replace(".", "").replace(",", ".")
    return float(cleaned)


def assert_all_images_loaded(page: Page, expected_min_products: int = 12) -> None:
    """Verify hero-tech.png and visible product images loaded cleanly."""
    result = page.evaluate(
        """() => {
            const hero = document.getElementById('hero-image');
            const imgs = Array.from(document.querySelectorAll('#product-grid img.product-card__img'));
            const report = {
                heroOk: Boolean(hero && hero.complete && hero.naturalWidth > 0),
                heroSrc: hero ? hero.getAttribute('src') : null,
                heroWidth: hero ? hero.naturalWidth : 0,
                productCount: imgs.length,
                brokenProducts: imgs
                    .filter(img => !(img.complete && img.naturalWidth > 0))
                    .map(img => ({ src: img.getAttribute('src'), complete: img.complete, nw: img.naturalWidth })),
            };
            return report;
        }"""
    )
    assert result["heroOk"], f"Hero image failed to load: {result}"
    assert result["productCount"] >= expected_min_products, (
        f"Expected at least {expected_min_products} product images, got {result['productCount']}"
    )
    assert not result["brokenProducts"], f"Broken product images: {result['brokenProducts']}"


def dismiss_toasts(page: Page) -> None:
    """Close any active toast notifications so screenshots show unobstructed UI."""
    page.evaluate(
        "() => document.querySelectorAll('#toast-container .toast__close').forEach(btn => btn.click())"
    )
    page.wait_for_timeout(120)


def assert_no_horizontal_overflow(page: Page, label: str) -> None:
    """Ensure page has no horizontal scroll overflow."""
    metrics = page.evaluate(
        """() => ({
            scrollWidth: document.documentElement.scrollWidth,
            innerWidth: window.innerWidth
        })"""
    )
    assert metrics["scrollWidth"] <= metrics["innerWidth"] + 1, (
        f"Horizontal overflow on {label}: scrollWidth={metrics['scrollWidth']} > innerWidth={metrics['innerWidth']}"
    )


def run_api_contract_checks() -> None:
    """Verify core API endpoints, Turkish search, coupons, and auth guards."""
    status, cats = api_json(f"{BASE_URL}/api/categories")
    assert status == 200 and len(cats.get("categories", [])) == 6, f"Categories mismatch: {status} {cats}"

    status, prods = api_json(f"{BASE_URL}/api/products")
    assert status == 200 and len(prods.get("products", [])) == 12, f"Products mismatch: {status} {prods}"

    # Unauthorized admin check (401/403)
    status, _ = api_json(f"{BASE_URL}/api/admin/stats")
    assert status in (401, 403), f"Expected 401/403 for unauthenticated admin stats, got {status}"

    # Coupon validation check
    status, c1 = api_json(
        f"{BASE_URL}/api/coupons/validate",
        method="POST",
        payload={"code": "NOVATEK10", "subtotal": 10000},
    )
    assert status == 200 and c1.get("valid") is True and c1.get("discount") == 1000.0, f"Coupon NOVATEK10 failed: {c1}"

    status, c2 = api_json(
        f"{BASE_URL}/api/coupons/validate",
        method="POST",
        payload={"code": "HOSGELDIN500", "subtotal": 6000},
    )
    assert status == 200 and c2.get("valid") is True and c2.get("discount") == 500.0, f"Coupon HOSGELDIN500 failed: {c2}"


def run_verification(live_url: str | None = None) -> None:
    """Execute full Playwright + API checks against local Flask or a live URL."""
    temp_dir = tempfile.mkdtemp(prefix="novatek_qa_")
    is_live_mode = bool(live_url)
    target_url = live_url.rstrip("/") if live_url else BASE_URL
    out_screenshots_dir = (
        Path(temp_dir) / "screenshots" if is_live_mode else SCREENSHOTS_DIR
    )
    out_screenshots_dir.mkdir(parents=True, exist_ok=True)

    server_proc: subprocess.Popen[str] | None = None
    server_log_file = None

    if not is_live_mode:
        temp_db = os.path.join(temp_dir, "test_eticaret.db")
        env = os.environ.copy()
        env["DB_PATH"] = temp_db
        env["PORT"] = str(TEST_PORT)
        env["PYTHONUNBUFFERED"] = "1"

        server_log_path = os.path.join(temp_dir, "server.log")
        server_log_file = open(server_log_path, "w", encoding="utf-8")

        server_proc = subprocess.Popen(
            [sys.executable, str(APP_PATH)],
            cwd=str(PROJECT_ROOT),
            env=env,
            stdout=server_log_file,
            stderr=subprocess.STDOUT,
            text=True,
        )

    console_errors: list[str] = []
    page_errors: list[str] = []
    http_errors: list[str] = []

    try:
        if not is_live_mode:
            wait_for_server(target_url, timeout_s=20.0)
            run_api_contract_checks()

        with sync_playwright() as p:
            browser = p.chromium.launch(headless=True)
            context = browser.new_context(viewport={"width": 1440, "height": 900})
            page = context.new_page()

            page.on(
                "console",
                lambda msg: console_errors.append(msg.text)
                if msg.type == "error"
                else None,
            )
            page.on("pageerror", lambda err: page_errors.append(str(err)))
            page.on(
                "response",
                lambda resp: http_errors.append(f"{resp.status} {resp.url}")
                if resp.status >= 400 and "favicon.ico" not in resp.url
                else None,
            )

            # 1. Load Homepage & verify all 13 images + layout
            page.goto(target_url, wait_until="networkidle")
            expect(page.locator("#product-grid .product-card")).to_have_count(12)
            expect(page.get_by_test_id("catalog-count-label")).to_contain_text("12 ürün")
            assert_all_images_loaded(page, expected_min_products=12)
            assert_no_horizontal_overflow(page, "desktop_home")
            page.screenshot(path=str(out_screenshots_dir / "01_ana_sayfa.png"), full_page=False)

            # 2. Storefront flows: category filter, search, price sort
            page.get_by_test_id("cat-pill-laptoplar").click()
            expect(page.locator("#product-grid .product-card")).to_have_count(2)

            page.get_by_test_id("cat-pill-all").click()
            expect(page.locator("#product-grid .product-card")).to_have_count(12)

            # Search query
            page.get_by_test_id("search-input").fill("Pro")
            page.wait_for_timeout(450)
            pro_count = page.locator("#product-grid .product-card").count()
            assert 1 <= pro_count < 12, f"Expected filtered results for 'Pro', got {pro_count}"
            page.locator("#catalog-section").scroll_into_view_if_needed()
            page.wait_for_timeout(200)
            page.screenshot(path=str(out_screenshots_dir / "02_filtre_arama.png"), full_page=False)

            # Reset filters & test price sort ascending / descending
            page.get_by_test_id("btn-reset-filters").click()
            expect(page.locator("#product-grid .product-card")).to_have_count(12)

            page.get_by_test_id("sort-select").select_option("price_asc")
            page.wait_for_timeout(300)
            asc_prices = [
                parse_try_price(t)
                for t in page.locator("#product-grid .price-current").all_inner_texts()
            ]
            assert asc_prices == sorted(asc_prices), f"Price ascending sort failed: {asc_prices}"

            page.get_by_test_id("sort-select").select_option("price_desc")
            page.wait_for_timeout(300)
            desc_prices = [
                parse_try_price(t)
                for t in page.locator("#product-grid .price-current").all_inner_texts()
            ]
            assert desc_prices == sorted(desc_prices, reverse=True), (
                f"Price descending sort failed: {desc_prices}"
            )
            page.get_by_test_id("btn-reset-filters").click()
            expect(page.locator("#product-grid .product-card")).to_have_count(12)

            # 3. Product detail modal + specs + reviews
            first_card = page.locator("#product-grid .product-card").first
            target_product_id = int(first_card.get_attribute("data-product-id") or "1")
            target_product_name = first_card.locator(".product-card__title").inner_text()
            stock_before_text = first_card.locator(".badge--stock-ok, .badge--stock-low").inner_text()
            stock_match = re.search(r"(\d+)", stock_before_text)
            assert stock_match, f"Could not parse initial stock from badge: {stock_before_text}"
            initial_stock = int(stock_match.group(1))

            first_card.click()
            expect(page.get_by_test_id("product-modal")).to_be_visible()
            expect(page.get_by_test_id("detail-title")).to_have_text(target_product_name)
            spec_rows = page.get_by_test_id("detail-specs-table").locator("tr").count()
            assert spec_rows >= 3, f"Expected >= 3 technical specs rows, got {spec_rows}"
            initial_reviews_count = page.get_by_test_id("detail-reviews-list").locator(
                '[data-testid="review-item"]'
            ).count()
            assert initial_reviews_count >= 1, "Expected seeded reviews in detail modal"
            page.screenshot(path=str(out_screenshots_dir / "03_urun_detay.png"), full_page=False)
            page.get_by_test_id("close-product-modal").click()
            expect(page.get_by_test_id("product-modal")).to_be_hidden()

            # 4. Auth + Review flow (Customer)
            page.get_by_test_id("btn-auth").click()
            expect(page.get_by_test_id("auth-modal")).to_be_visible()
            page.get_by_test_id("fill-demo-customer").click()
            expect(page.get_by_test_id("login-email")).to_have_value("musteri@novatek.com")
            page.get_by_test_id("login-submit").click()
            expect(page.get_by_test_id("auth-modal")).to_be_hidden()
            expect(page.get_by_test_id("user-display-name")).to_contain_text("Ahmet")
            expect(page.get_by_test_id("btn-orders")).to_be_visible()

            # Open product detail again and post a review
            page.get_by_test_id(f"product-card-{target_product_id}").click()
            expect(page.get_by_test_id("review-form")).to_be_visible()
            page.get_by_test_id("review-star-5").click()
            review_text = "QA doğrulaması: kasa kalitesi ve performansı mükemmel."
            page.get_by_test_id("review-comment").fill(review_text)
            page.get_by_test_id("review-submit").click()

            expect(
                page.get_by_test_id("detail-reviews-list").locator('[data-testid="review-item"]')
            ).to_have_count(initial_reviews_count + 1)
            expect(page.get_by_test_id("detail-reviews-list")).to_contain_text(review_text)
            expect(page.get_by_test_id("detail-rating")).to_contain_text(
                f"({initial_reviews_count + 1} değerlendirme)"
            )
            page.get_by_test_id("close-product-modal").click()

            # 5. Cart & Checkout Flow (with NOVATEK10 coupon + stock decrement + Siparişlerim)
            page.get_by_test_id(f"add-to-cart-{target_product_id}").click()
            expect(page.get_by_test_id("cart-count")).to_have_text("1")

            page.get_by_test_id("btn-cart").click()
            expect(page.get_by_test_id("cart-drawer")).to_be_visible()
            expect(page.get_by_test_id(f"cart-item-{target_product_id}")).to_be_visible()

            page.get_by_test_id("coupon-input").fill("NOVATEK10")
            page.get_by_test_id("apply-coupon").click()
            expect(page.get_by_test_id("coupon-feedback")).to_be_visible()
            expect(page.get_by_test_id("cart-discount")).to_contain_text("-")
            subtotal_val = parse_try_price(page.get_by_test_id("cart-subtotal").inner_text())
            discount_val = parse_try_price(page.get_by_test_id("cart-discount").inner_text())
            total_val = parse_try_price(page.get_by_test_id("cart-total").inner_text())
            assert abs(discount_val - round(subtotal_val * 0.10, 2)) < 0.05, (
                f"Expected 10% discount on {subtotal_val}, got {discount_val}"
            )
            assert abs(total_val - (subtotal_val - discount_val)) < 0.05, (
                f"Cart total mismatch: {total_val} vs {subtotal_val - discount_val}"
            )
            dismiss_toasts(page)
            page.screenshot(path=str(out_screenshots_dir / "04_sepet.png"), full_page=False)

            # Proceed to Simulated Checkout
            page.get_by_test_id("btn-checkout").click()
            expect(page.get_by_test_id("checkout-modal")).to_be_visible()
            page.get_by_test_id("checkout-phone").fill("0532 555 12 34")
            page.get_by_test_id("checkout-city").fill("İstanbul")
            page.get_by_test_id("checkout-address").fill("Maslak Mah. Büyükdere Cad. No:128 Sarıyer")
            page.get_by_test_id("fill-test-card-btn").click()
            expect(page.get_by_test_id("checkout-card-number")).to_have_value("4543 6000 1234 5678")
            page.wait_for_timeout(150)
            page.screenshot(path=str(out_screenshots_dir / "05_odeme_simulasyon.png"), full_page=False)

            page.get_by_test_id("checkout-submit").click()
            expect(page.get_by_test_id("order-confirmation")).to_be_visible()
            new_order_code = page.get_by_test_id("confirmed-order-code").inner_text().strip()
            assert new_order_code.startswith("NVT-"), f"Invalid order_code: {new_order_code}"
            expect(page.get_by_test_id("cart-count")).to_have_text("0")

            # Verify new order appears in Siparişlerim
            page.get_by_test_id("confirm-view-orders").click()
            expect(page.get_by_test_id("orders-modal")).to_be_visible()
            expect(page.get_by_test_id(f"my-order-card-{new_order_code}")).to_be_visible()
            expect(page.get_by_test_id(f"my-order-card-{new_order_code}")).to_contain_text(
                target_product_name
            )
            page.wait_for_timeout(150)
            page.screenshot(
                path=str(out_screenshots_dir / "06_siparis_onay_ve_siparislerim.png"),
                full_page=False,
            )
            page.get_by_test_id("close-orders-modal").click()

            # Verify stock decremented on storefront
            updated_badge = (
                page.get_by_test_id(f"product-card-{target_product_id}")
                .locator(".badge--stock-ok, .badge--stock-low")
                .inner_text()
            )
            updated_match = re.search(r"(\d+)", updated_badge)
            assert updated_match and int(updated_match.group(1)) == initial_stock - 1, (
                f"Expected stock {initial_stock - 1}, got badge '{updated_badge}'"
            )

            # 6. Admin Panel Flow
            page.get_by_test_id("btn-logout").click()
            expect(page.get_by_test_id("btn-auth")).to_be_visible()

            page.get_by_test_id("btn-auth").click()
            page.get_by_test_id("fill-demo-admin").click()
            expect(page.get_by_test_id("login-email")).to_have_value("admin@novatek.com")
            page.get_by_test_id("login-submit").click()
            expect(page.get_by_test_id("btn-admin")).to_be_visible()

            page.get_by_test_id("btn-admin").click()
            expect(page.get_by_test_id("admin-modal")).to_be_visible()
            expect(page.get_by_test_id("kpi-orders")).to_have_text("3")
            expect(page.get_by_test_id("kpi-products")).to_have_text("12")
            expect(page.get_by_test_id("kpi-users")).to_have_text("2")
            dismiss_toasts(page)
            page.screenshot(path=str(out_screenshots_dir / "07_admin_panel.png"), full_page=False)

            # Create temporary test product via Admin UI
            temp_prod_name = "QA Test Laptop X1"
            page.get_by_test_id("admin-new-product-btn").click()
            expect(page.get_by_test_id("admin-product-form")).to_be_visible()
            page.get_by_test_id("admin-prod-name").fill(temp_prod_name)
            page.get_by_test_id("admin-prod-brand").fill("NOVATEK")
            page.get_by_test_id("admin-prod-price").fill("29999")
            page.get_by_test_id("admin-prod-old-price").fill("32999")
            page.get_by_test_id("admin-prod-stock").fill("7")
            page.get_by_test_id("admin-prod-description").fill(
                "Otomatik QA doğrulaması için oluşturulmuş geçici test ürünü."
            )
            page.get_by_test_id("admin-prod-submit").click()

            expect(page.get_by_test_id("admin-products-table")).to_contain_text(temp_prod_name)
            expect(page.get_by_test_id("kpi-products")).to_have_text("13")
            expect(page.locator("#product-grid")).to_contain_text(temp_prod_name)

            # Update newly created order status to Kargoda
            page.get_by_test_id("admin-tab-orders").click()
            expect(page.get_by_test_id("admin-orders-pane")).to_be_visible()
            new_order_row = page.locator(
                f'#admin-orders-tbody tr:has-text("{new_order_code}")'
            )
            expect(new_order_row).to_be_visible()
            status_select = new_order_row.locator("select.admin-status-select")
            status_select.select_option("Kargoda")
            page.wait_for_timeout(300)
            expect(status_select).to_have_value("Kargoda")

            # Switch back to products and delete temporary test product cleanly
            page.get_by_test_id("admin-tab-products").click()
            temp_row = page.locator(
                f'#admin-products-tbody tr:has-text("{temp_prod_name}")'
            )
            expect(temp_row).to_be_visible()
            temp_row.locator("[data-admin-delete]").click()
            expect(page.get_by_test_id("confirm-dialog")).to_be_visible()
            page.get_by_test_id("confirm-dialog-ok").click()
            expect(page.get_by_test_id("confirm-dialog")).to_be_hidden()

            expect(page.get_by_test_id("kpi-products")).to_have_text("12")
            expect(page.locator("#product-grid .product-card")).to_have_count(12)
            page.get_by_test_id("close-admin-modal").click()

            # 7. Mobile viewport verification (390x844)
            mobile_context = browser.new_context(viewport={"width": 390, "height": 844})
            mobile_page = mobile_context.new_page()
            mobile_page.on(
                "console",
                lambda msg: console_errors.append(f"[mobile] {msg.text}")
                if msg.type == "error"
                else None,
            )
            mobile_page.on("pageerror", lambda err: page_errors.append(f"[mobile] {err}"))
            mobile_page.on(
                "response",
                lambda resp: http_errors.append(f"[mobile] {resp.status} {resp.url}")
                if resp.status >= 400 and "favicon.ico" not in resp.url
                else None,
            )
            mobile_page.goto(target_url, wait_until="networkidle")
            expect(mobile_page.locator("#product-grid .product-card")).to_have_count(12)
            assert_all_images_loaded(mobile_page, expected_min_products=12)
            assert_no_horizontal_overflow(mobile_page, "mobile_home_390x844")
            mobile_page.screenshot(
                path=str(out_screenshots_dir / "08_mobil_gorunum.png"),
                full_page=False,
            )
            mobile_context.close()
            context.close()
            browser.close()

        assert not console_errors, f"Browser console errors detected: {console_errors}"
        assert not page_errors, f"Uncaught page errors detected: {page_errors}"
        assert not http_errors, f"Unexpected HTTP >=400 responses detected: {http_errors}"

        mode_label = f"LIVE STATIC ({target_url})" if is_live_mode else f"LOCAL FLASK ({target_url})"
        print(
            f"ALL QA VERIFICATION CHECKS PASSED [{mode_label}] "
            "(Playwright Desktop 1440x900 + Mobile 390x844)"
        )
    finally:
        if server_proc is not None:
            server_proc.terminate()
            try:
                server_proc.wait(timeout=5.0)
            except subprocess.TimeoutExpired:
                server_proc.kill()
        if server_log_file is not None:
            server_log_file.close()
        shutil.rmtree(temp_dir, ignore_errors=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Verify NOVATEK e-commerce app")
    parser.add_argument(
        "--url",
        default=None,
        help="Optional live URL (e.g. GitHub Pages) to verify instead of starting local Flask",
    )
    args = parser.parse_args()
    run_verification(live_url=args.url)
