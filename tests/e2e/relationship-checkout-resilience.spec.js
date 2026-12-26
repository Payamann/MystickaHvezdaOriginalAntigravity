import { test, expect } from '@playwright/test';

test('a stalled product response can be retried in place without submitting an order', async ({ page }) => {
    await page.clock.install();
    await page.addInitScript(() => {
        const original = window.fetch.bind(window);
        window.__productChecks = 0;
        window.fetch = (input, options = {}) => {
            if (!String(input).endsWith('/api/vztahovy-vyklad/product')) return original(input, options);
            window.__productChecks++;
            if (window.__productChecks === 1) return Promise.resolve({
                ok: true,
                json: () => new Promise((resolve, reject) => {
                    options.signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')), { once: true });
                })
            });
            return Promise.resolve(Response.json({ enabled: true, amount: 14900, currency: 'czk' }));
        };
    });
    let payments = 0;
    await page.route('**/api/vztahovy-vyklad/checkout', route => { payments++; return route.abort(); });
    await page.goto('/vztahovy-vyklad.html');
    const question = 'Co si ujasnit před rozhovorem o bydlení?';
    await page.locator('#question').fill(question);
    await page.locator('#email').fill('test@example.com');
    await page.clock.fastForward(15000);
    await expect(page.locator('#checkout-button')).toBeDisabled();
    await expect(page.locator('#retry-availability')).toBeVisible();
    await page.locator('#retry-availability').press('Enter');
    await expect(page.locator('#checkout-button')).toBeEnabled();
    await expect(page.locator('#retry-availability')).toBeHidden();
    await expect(page.locator('#question')).toHaveValue(question);
    await expect(page.locator('#email')).toHaveValue('test@example.com');
    expect(await page.evaluate(() => window.__productChecks)).toBe(2);
    expect(payments).toBe(0);
});

test('a different price or currency never enables a relationship payment', async ({ page }) => {
    let checks = 0;
    await page.route('**/api/vztahovy-vyklad/product', route => {
        checks++;
        return route.fulfill({ json: checks === 1
            ? { enabled: true, amount: 15000, currency: 'czk' }
            : { enabled: true, amount: 14900, currency: 'eur' } });
    });
    await page.goto('/vztahovy-vyklad.html');
    const retry = page.locator('#retry-availability');
    await expect(retry).toBeVisible();
    await expect(page.locator('#checkout-button')).toBeDisabled();
    await retry.click();
    await expect.poll(() => checks).toBe(2);
    await expect(retry).toBeEnabled();
    await expect(page.locator('#checkout-button')).toBeDisabled();
});

test('returning from Stripe does not count another product view', async ({ page }) => {
    const events = [];
    await page.route('**/api/payment/funnel-event', route => {
        events.push(route.request().postDataJSON().eventName);
        return route.fulfill({ json: { success: true } });
    });
    await page.route('**/api/vztahovy-vyklad/checkout-result?*', route =>
        route.fulfill({ json: { status: 'paid', deliveryState: 'delivered' } }));
    await page.route('**/api/vztahovy-vyklad/product', route =>
        route.fulfill({ json: { enabled: true, amount: 14900, currency: 'czk' } }));
    await page.goto('/vztahovy-vyklad.html?status=success&session_id=cs_test_return');
    await expect(page.locator('#payment-message')).toContainText('Platba je potvrzená');
    await expect(page.locator('#checkout-button')).toBeDisabled();
    await page.goto('/vztahovy-vyklad.html?status=cancel');
    await expect(page.locator('#checkout-button')).toBeEnabled();
    await page.locator('#question').fill('Otázka po návratu');
    await expect.poll(() => events.includes('one_time_form_started')).toBe(true);
    expect(events).not.toContain('one_time_product_viewed');
});

for (const stalledStep of ['csrf-token', 'checkout', 'checkout-body']) {
    test(`relationship checkout recovers when ${stalledStep} stalls`, async ({ page }) => {
        await page.clock.install();
        await page.addInitScript(step => {
            localStorage.setItem('mh_cookie_prefs', JSON.stringify({ analytics: false, marketing: false }));
            const original = window.fetch.bind(window);
            window.__relationshipRequests = [];
            window.__stallRelationshipRequest = true;
            window.fetch = (input, options = {}) => {
                const url = String(input);
                if (url.includes('/api/vztahovy-vyklad/checkout')) {
                    window.__relationshipRequests.push(JSON.parse(options.body));
                }
                if (window.__stallRelationshipRequest && step === 'checkout-body' && url.includes('/api/vztahovy-vyklad/checkout')) {
                    return Promise.resolve({ ok: true, json: () => new Promise((_resolve, reject) => {
                        options.signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')), { once: true });
                    }) });
                }
                if (window.__stallRelationshipRequest && url.includes(`/api/${step === 'checkout' ? 'vztahovy-vyklad/checkout' : step}`)) {
                    return new Promise((_resolve, reject) => {
                        options.signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')), { once: true });
                    });
                }
                if (url.includes('/api/vztahovy-vyklad/checkout')) {
                    return Promise.resolve(new Response(JSON.stringify({ error: 'Testovací odpověď.' }), {
                        status: 502, headers: { 'Content-Type': 'application/json' }
                    }));
                }
                return original(input, options);
            };
        }, stalledStep);
        await page.route('**/api/csrf-token', route => route.fulfill({ json: { csrfToken: 'test-token' } }));
        await page.route('**/api/vztahovy-vyklad/product', route => route.fulfill({ json: { enabled: true, amount: 14900, currency: 'czk' } }));
        await page.goto('/vztahovy-vyklad.html');
        await page.locator('#question').fill('Ve vztahu se opakují stejné hádky. Jak začít rozhovor?');
        await page.locator('#email').fill('test@example.com');
        await page.locator('#consent').check();
        await page.locator('#checkout-button').click();
        await expect(page.locator('#checkout-button')).toBeDisabled();
        if (stalledStep !== 'csrf-token') await expect.poll(() => page.evaluate(() => window.__relationshipRequests.length)).toBe(1);
        await page.clock.fastForward(30000);
        await expect(page.locator('#checkout-button')).toBeEnabled();
        await expect(page.locator('#form-error')).toContainText('příliš dlouho');
        await expect(page.locator('#question')).toHaveValue('Ve vztahu se opakují stejné hádky. Jak začít rozhovor?');

        await page.evaluate(() => { window.__stallRelationshipRequest = false; });
        await page.locator('#checkout-button').click();
        await expect(page.locator('#form-error')).toHaveText('Testovací odpověď.');
        const attempts = await page.evaluate(() => window.__relationshipRequests);
        expect(attempts).toHaveLength(stalledStep === 'csrf-token' ? 1 : 2);
        if (stalledStep !== 'csrf-token') expect(attempts[1]).toEqual(attempts[0]);
    });
}

test('relationship checkout continues when the server responds normally', async ({ page }) => {
    await page.addInitScript(() => {
        localStorage.setItem('mh_cookie_prefs', JSON.stringify({ analytics: false, marketing: false }));
    });
    await page.route('**/api/csrf-token', route => route.fulfill({ json: { csrfToken: 'test-token' } }));
    await page.route('**/api/vztahovy-vyklad/product', route => route.fulfill({ json: { enabled: true, amount: 14900, currency: 'czk' } }));
    await page.route('**/api/vztahovy-vyklad/checkout', route => route.fulfill({ json: { url: 'https://checkout.stripe.com/c/pay/mock' } }));
    await page.route('https://checkout.stripe.com/**', route => route.fulfill({ status: 200, contentType: 'text/html', body: '<p>Mock checkout</p>' }));
    await page.goto('/vztahovy-vyklad.html');
    await page.locator('#question').fill('Ve vztahu se opakují stejné hádky. Jak začít rozhovor?');
    await page.locator('#email').fill('test@example.com');
    await page.locator('#consent').check();
    await page.locator('#checkout-button').click();
    await expect(page).toHaveURL('https://checkout.stripe.com/c/pay/mock');
    await expect(page.locator('p')).toHaveText('Mock checkout');
});
test('relationship checkout keeps the same request after a disconnect and an invalid payment link', async ({ page }) => {
    const attempts = [];
    let tokenReady = false;
    await page.route('**/api/csrf-token', route => route.fulfill({ json: tokenReady ? { csrfToken: 'test-token' } : {} }));
    await page.route('**/api/payment/funnel-event', route => route.fulfill({ json: {} }));
    await page.route('**/api/vztahovy-vyklad/product', route => route.fulfill({ json: { enabled: true, amount: 14900, currency: 'czk' } }));
    await page.route('**/api/vztahovy-vyklad/checkout', route => {
        attempts.push(route.request().postDataJSON());
        return attempts.length === 1 ? route.abort() : route.fulfill({ json: { url: 'invalid' } });
    });
    await page.goto('/vztahovy-vyklad.html');
    const question = 'Ve vztahu se opakují stejné hádky. Jak začít rozhovor?';
    await page.locator('#question').fill(question);
    await page.locator('#email').fill('test@example.com');
    await page.locator('#consent').check();
    const submit = page.locator('#checkout-button');
    const error = page.locator('#form-error');
    await submit.click();
    await expect(error).toContainText('Platbu se nepodařilo připravit');
    expect(attempts).toHaveLength(0);
    tokenReady = true;
    await submit.click();
    await expect(error).toContainText('Spojení se přerušilo');
    await expect(page.locator('#question')).toHaveValue(question);
    await submit.click();
    await expect(error).toContainText('Platební odkaz se nepodařilo ověřit');
    await expect(submit).toBeEnabled();
    expect(attempts).toHaveLength(2);
    expect(attempts[1]).toEqual(attempts[0]);
});
