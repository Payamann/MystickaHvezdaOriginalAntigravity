/**
 * E2E testy — Tarot (tarot.html)
 *
 * Testuje: načtení stránky, spread karty (Jedna karta / Tři karty / Keltský kříž),
 * kliknutelnost spread triggerů, SEO, přístupnost.
 *
 * Poznámka: testy NEVOLAJÍ reálné AI API — testují UI vrstvu.
 * Kliknutí na spread trigger může zobrazit loading, premium gate nebo error —
 * všechny stavy jsou akceptovatelné (stránka musí zůstat funkční).
 */

import { test, expect } from '@playwright/test';
import { waitForPageReady, assertBasicSEO, MOBILE_VIEWPORT } from './helpers.js';

test.describe('Tarot', () => {

    test.beforeEach(async ({ page }) => {
        await page.goto('/tarot.html');
        await waitForPageReady(page);
    });

    // ── Načtení ─────────────────────────────────────────────────────────────

    test('stránka vrátí 200', async ({ page }) => {
        const res = await page.request.get('/tarot.html');
        expect(res.status()).toBe(200);
    });

    test('title obsahuje "Tarot"', async ({ page }) => {
        await assertBasicSEO(page, { titleContains: 'Tarot' });
    });

    test('SEO snippet cílí na tarot online a 78 karet', async ({ page }) => {
        await expect(page).toHaveTitle('Tarot online: výklad z 78 karet | Mystická Hvězda');
        await expect(page.locator('meta[name="description"]')).toHaveAttribute('content', /jedna karta zdarma/);
        await expect(page.locator('meta[name="description"]')).toHaveAttribute('content', /78 karet/);
        await expect(page.locator('meta[property="og:title"]')).toHaveAttribute('content', 'Tarot online: výklad z 78 karet | Mystická Hvězda');
    });

    test('h1 je viditelný', async ({ page }) => {
        const h1 = page.locator('h1').first();
        await expect(h1).toBeVisible();
    });

    test('crosslink vede na tarot kartu dne s kampanovým kontextem', async ({ page }) => {
        const link = page.locator('a[href*="tarot-karta-dne.html?source=tarot_crosslink"]').first();
        await expect(link).toBeVisible();
        await expect(link).toHaveAttribute('href', /intent=daily_card/);
        await expect(link).toContainText('Tarot karta dne');
    });

    // ── Spread výběr ─────────────────────────────────────────────────────────

    test('zobrazí 3 spread možnosti', async ({ page }) => {
        const spreads = page.locator('.t-spread-card');
        await expect(spreads).toHaveCount(3);
    });

    test('spread "Jedna karta" je přítomný', async ({ page }) => {
        const spread = page.locator('[data-spread-type="Jedna karta"]');
        await expect(spread).toBeAttached();
    });

    test('spread "Tři karty" je přítomný', async ({ page }) => {
        const spread = page.locator('[data-spread-type="Tři karty"]');
        await expect(spread).toBeAttached();
    });

    test('spread "Celtic Cross" je přítomný', async ({ page }) => {
        const spread = page.locator('[data-spread-type="Celtic Cross"]');
        await expect(spread).toBeAttached();
    });

    test('navazující tříkartový výklad zachová původní otázku i na mobilu', async ({ page }) => {
        await page.addInitScript(() => {
            localStorage.setItem('mh_tarot_yes_no_upgrade_context', JSON.stringify({
                question: 'Mám se dnes ozvat?',
                answerLabel: 'ANO',
                answerKey: 'ano',
                resultText: 'Směr je otevřený.',
                cardName: 'Hvězda',
                locale: 'cs',
                source: 'tarot_yes_no_result',
                createdAt: Date.now()
            }));
        });

        await page.goto('/tarot.html?source=profile_payment_return&feature=tarot_multi_card&resume=tarot_yes_no');
        await waitForPageReady(page);

        const context = page.locator('#tarot-yes-no-resume-context');
        await expect(context).toBeVisible();
        await expect(context).toContainText('Mám se dnes ozvat?');
        await expect(context).toContainText('Rychlá odpověď: ANO');
        await expect(page.locator('.t-spread-card.featured')).toContainText('Tři karty');
        await expect(page.locator('[data-spread-type="Tři karty"]')).toContainText('Navázat třemi kartami');

        await page.setViewportSize(MOBILE_VIEWPORT);
        await expect(context).toBeVisible();
        const mobileLayout = await page.evaluate(() => ({
            hasHorizontalScroll: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
            selectedTop: Math.round(document.querySelector('.t-spread-card.featured')?.getBoundingClientRect().top || 9999),
            viewportHeight: window.innerHeight
        }));
        expect(mobileLayout.hasHorizontalScroll).toBe(false);
        expect(mobileLayout.selectedTop).toBeLessThan(mobileLayout.viewportHeight);
    });

    test('landing intent predvybere odpovidajici tarotovy rozklad', async ({ page }) => {
        await page.goto('/tarot.html?source=e2e_three_card_landing&feature=tarot_multi_card&intent=three_cards&spread=three_cards');
        await waitForPageReady(page);

        const threeCard = page.locator('.t-spread-card', { has: page.locator('[data-spread-type="Tři karty"]') });
        await expect(threeCard).toHaveClass(/featured/);

        await page.goto('/tarot.html?source=e2e_celtic_landing&feature=tarot_celtic_cross&intent=celtic_cross&spread=celtic_cross');
        await waitForPageReady(page);

        const celtic = page.locator('.t-spread-card', { has: page.locator('[data-spread-type="Celtic Cross"]') });
        await expect(celtic).toHaveClass(/featured/);
    });

    test('otázka se zpřístupní po obnovení členského stavu účtu', async ({ page }) => {
        await page.evaluate(() => {
            window.Auth = { user: { id: 'member-test' }, isLoggedIn: () => true, isPremium: () => false };
            document.dispatchEvent(new Event('auth:changed'));
        });
        await expect(page.locator('#tarot-question-wrap')).toBeHidden();
        await page.evaluate(() => {
            window.Auth.isPremium = () => true;
            document.dispatchEvent(new Event('auth:refreshed'));
        });
        await expect(page.getByLabel('Tvoje otázka')).toBeVisible();
    });

    test('člen dostane a uloží souhrn tří karet při běžném vstupu', async ({ page }, testInfo) => {
        await page.evaluate(() => {
            window.__summaryCalls = 0;
            window.__savedTarot = null;
            window.Auth = {
                user: { id: 'member-test' },
                isLoggedIn: () => true,
                isPremium: () => true,
                saveReading: async (type, data, owner) => {
                    window.__savedTarot = { type, data, owner };
                    return { id: 'saved-reading' };
                }
            };
            document.dispatchEvent(new Event('auth:changed'));
            window.getCSRFToken = async () => 'test';
            const originalFetch = window.fetch.bind(window);
            window.fetch = async (input, init) => {
                const url = typeof input === 'string' ? input : input.url;
                if (url.includes('/api/tarot-summary')) {
                    window.__summaryCalls += 1;
                    window.__summaryRequest = JSON.parse(init.body);
                    return new Response(JSON.stringify({ success: true, response: 'Souhrn tří karet pro zamyšlení.', fallback: false }), { status: 200, headers: { 'Content-Type': 'application/json' } });
                }
                return originalFetch(input, init);
            };
        });
        await page.getByLabel('Tvoje otázka').fill('Jak si ujasnit další krok?');
        await page.locator('#tarot-question-wrap').scrollIntoViewIfNeeded();
        await page.screenshot({ path: testInfo.outputPath('tarot-question.png') });
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1)).toBe(true);
        await page.locator('[data-spread-type="Tři karty"]').first().click();
        await expect(page.locator('#ethereal-tarot-summary')).toContainText('Souhrn tří karet pro zamyšlení.', { timeout: 18000 });
        await expect.poll(() => page.evaluate(() => window.__savedTarot)).toMatchObject({ type: 'tarot', owner: 'member-test', data: { question: 'Jak si ujasnit další krok?' } });
        expect(await page.evaluate(() => window.__summaryCalls)).toBe(1);
        expect(await page.evaluate(() => window.__summaryRequest.question)).toBe('Jak si ujasnit další krok?');
        expect(page.url()).not.toContain('Jak');
    });

    test('synchronní chyba analytiky při použití kontextu karty nezastaví skutečný výklad', async ({ page }) => {
        await page.goto('/tarot.html?card=Hvězda&source=e2e_analytics_failure');
        await waitForPageReady(page);
        await page.evaluate(() => {
            const analytics = window.MH_ANALYTICS;
            const originalTrackAction = analytics.trackAction.bind(analytics);
            window.__thrownTarotAnalyticsEvents = [];
            analytics.trackAction = (name, context) => {
                if (name === 'tarot_card_context_used') {
                    window.__thrownTarotAnalyticsEvents.push(name);
                    throw new Error('synchronous analytics failure');
                }
                return originalTrackAction(name, context);
            };
        });

        await page.locator('[data-spread-type="Jedna karta"]').first().click();

        await expect(page.locator('#tarot-results')).toBeVisible({ timeout: 9000 });
        await expect(page.locator('#tarot-results .tarot-flip-card')).toHaveCount(1);
        await expect(page.locator('#tarot-results .tarot-card-image')).toHaveAttribute('alt', /Hvězda/, { timeout: 9000 });
        await expect(page.locator('#interpretations-container')).toContainText('Hvězda', { timeout: 9000 });
        await expect(page.locator('.tarot-practical-advice')).toBeVisible();
        expect(await page.evaluate(() => window.__thrownTarotAnalyticsEvents)).toEqual(['tarot_card_context_used']);
    });

    test('synchronní chyba analytiky při zobrazení soft gate nezastaví bezplatnou ukázku', async ({ page }) => {
        await page.evaluate(() => {
            localStorage.removeItem('tarot_free_usage');
            window.Auth = {
                user: { id: 'free-user' },
                isLoggedIn: () => true,
                isPremium: () => false,
                showToast: () => {},
                saveReading: async () => ({ id: 'teaser-reading' }),
                startPlanCheckout: (plan, options) => { window.__tarotCheckout = { plan, options }; }
            };
            document.dispatchEvent(new Event('auth:changed'));

            const analytics = window.MH_ANALYTICS;
            const originalTrackAction = analytics.trackAction.bind(analytics);
            window.__thrownTarotAnalyticsEvents = [];
            analytics.trackAction = (name, context) => {
                if (name === 'tarot_soft_gate_viewed') {
                    window.__thrownTarotAnalyticsEvents.push(name);
                    throw new Error('synchronous analytics failure');
                }
                return originalTrackAction(name, context);
            };
        });

        await page.locator('[data-spread-type="Tři karty"]').first().click();

        await expect(page.locator('#tarot-results')).toBeVisible({ timeout: 9000 });
        await expect(page.locator('#tarot-results .tarot-flip-card')).toHaveCount(3);
        await expect(page.locator('#tarot-results .locked-card')).toHaveCount(2);
        await expect(page.locator('.tarot-soft-gate')).toContainText('Odemkněte celý tříkartový výklad');
        await expect(page.locator('#tarot-results .tarot-flip-card').first()).toHaveClass(/flipped/, { timeout: 12000 });
        await expect(page.locator('#interpretations-container')).not.toBeEmpty({ timeout: 12000 });
        await page.locator('.tarot-soft-gate .tarot-upgrade-btn').click();
        await expect.poll(() => page.evaluate(() => window.__tarotCheckout)).toMatchObject({ plan: 'pruvodce', options: { source: 'tarot_teaser_banner' } });
        expect(await page.evaluate(() => JSON.parse(localStorage.getItem('tarot_free_usage')).count)).toBe(1);
        expect(await page.evaluate(() => window.__thrownTarotAnalyticsEvents)).toEqual(['tarot_soft_gate_viewed']);
    });

    test('synchronní chyba analytiky při dokončení pokračování ponechá členský souhrn a uložení', async ({ page }) => {
        await page.goto('/tarot.html?source=e2e_resume&feature=tarot_multi_card&resume=tarot_yes_no');
        await waitForPageReady(page);
        await page.evaluate(() => {
            window.__summaryCalls = 0;
            window.__savedTarot = null;
            window.Auth = {
                user: { id: 'member-resume-test' },
                isLoggedIn: () => true,
                isPremium: () => true,
                saveReading: async (type, data, owner) => {
                    window.__savedTarot = { type, data, owner };
                    return { id: 'saved-resumed-reading' };
                }
            };
            document.dispatchEvent(new Event('auth:changed'));
            localStorage.setItem('mh_tarot_yes_no_upgrade_context', JSON.stringify({ question: 'Mám dnes udělat první krok?', answerLabel: 'ANO', answerKey: 'ano', resultText: 'Směr je otevřený.', cardName: 'Hvězda', locale: 'cs', source: 'tarot_yes_no_result', createdAt: Date.now() }));
            window.getCSRFToken = async () => 'test';
            const originalFetch = window.fetch.bind(window);
            window.fetch = async (input, init) => {
                const url = typeof input === 'string' ? input : input.url;
                if (url.includes('/api/tarot-summary')) {
                    window.__summaryCalls += 1;
                    window.__summaryRequest = JSON.parse(init.body);
                    return new Response(JSON.stringify({ success: true, response: 'Souhrn navazujícího výkladu.', fallback: false }), {
                        status: 200,
                        headers: { 'Content-Type': 'application/json' }
                    });
                }
                return originalFetch(input, init);
            };

            const analytics = window.MH_ANALYTICS;
            const originalTrackAction = analytics.trackAction.bind(analytics);
            window.__thrownTarotAnalyticsEvents = [];
            analytics.trackAction = (name, context) => {
                if (name === 'tarot_yes_no_continuation_completed') {
                    window.__thrownTarotAnalyticsEvents.push(name);
                    throw new Error('synchronous analytics failure');
                }
                return originalTrackAction(name, context);
            };
        });

        await page.locator('[data-spread-type="Tři karty"]').first().click();

        await expect(page.locator('#tarot-results')).toBeVisible({ timeout: 9000 });
        await expect(page.locator('#ethereal-tarot-summary')).toContainText('Souhrn navazujícího výkladu.', { timeout: 18000 });
        await expect.poll(() => page.evaluate(() => window.__savedTarot)).toMatchObject({
            type: 'tarot',
            owner: 'member-resume-test',
            data: { question: 'Mám dnes udělat první krok?' }
        });
        expect(await page.evaluate(() => window.__summaryCalls)).toBe(1);
        expect(await page.evaluate(() => window.__summaryRequest.question)).toBe('Mám dnes udělat první krok?');
        expect(await page.evaluate(() => window.__thrownTarotAnalyticsEvents)).toEqual(['tarot_yes_no_continuation_completed']);
    });

    test('změna účtu během souhrnu zruší starý výklad i při návratu na původní účet', async ({ page }) => {
        await page.evaluate(() => {
            window.__savedTarot = null;
            window.Auth = {
                user: { id: 'member-a' },
                isLoggedIn: () => true,
                isPremium: () => true,
                saveReading: async (...args) => { window.__savedTarot = args; return { id: 'saved-reading' }; }
            };
            document.dispatchEvent(new Event('auth:changed'));
            window.getCSRFToken = async () => 'test';
            const originalFetch = window.fetch.bind(window);
            window.fetch = async (input, init) => {
                const url = typeof input === 'string' ? input : input.url;
                if (url.includes('/api/tarot-summary')) {
                    return new Promise(resolve => {
                        window.__resolveTarot = () => resolve(new Response(JSON.stringify({ success: true, response: 'Starý výklad.', fallback: false }), { status: 200, headers: { 'Content-Type': 'application/json' } }));
                    });
                }
                return originalFetch(input, init);
            };
        });
        await page.getByLabel('Tvoje otázka').fill('Moje soukromá otázka');
        await page.locator('[data-spread-type="Tři karty"]').first().click();
        await expect.poll(() => page.evaluate(() => typeof window.__resolveTarot), { timeout: 18000 }).toBe('function');
        await page.evaluate(() => {
            window.Auth.user = { id: 'member-b' };
            document.dispatchEvent(new Event('auth:changed'));
            window.Auth.user = { id: 'member-a' };
            document.dispatchEvent(new Event('auth:changed'));
            window.__resolveTarot();
        });
        await expect(page.locator('#tarot-results')).toBeHidden();
        await expect(page.locator('#tarot-question')).toHaveValue('');
        expect(await page.evaluate(() => window.__savedTarot)).toBeNull();
    });

    test('změna účtu během míchání nevykreslí ani neuloží původní výklad', async ({ page }) => {
        await page.evaluate(() => {
            window.__savedTarot = null;
            window.Auth = {
                user: { id: 'member-a' },
                isLoggedIn: () => true,
                isPremium: () => true,
                saveReading: async (...args) => { window.__savedTarot = args; return { id: 'saved-reading' }; }
            };
            document.dispatchEvent(new Event('auth:changed'));
        });
        await page.locator('[data-spread-type="Jedna karta"]').first().click();
        await expect(page.locator('.tarot-deck')).toHaveClass(/shaking/);
        await page.evaluate(() => {
            window.Auth.user = { id: 'member-b' };
            document.dispatchEvent(new Event('auth:changed'));
        });
        await page.waitForTimeout(5000);
        await expect(page.locator('#tarot-results')).toBeHidden();
        expect(await page.evaluate(() => window.__savedTarot)).toBeNull();
    });

    test('opakované kliknutí při míchání nespotřebuje druhou bezplatnou ukázku', async ({ page }) => {
        await page.evaluate(() => {
            localStorage.removeItem('tarot_free_usage');
            window.Auth = {
                user: { id: 'free-user' },
                isLoggedIn: () => true,
                isPremium: () => false,
                showToast: () => {},
                saveReading: async () => ({ id: 'saved-reading' })
            };
            document.dispatchEvent(new Event('auth:changed'));
            const button = document.querySelector('[data-spread-type="Tři karty"]');
            button.click();
            button.click();
        });
        await expect(page.locator('.tarot-soft-gate')).toBeVisible({ timeout: 10000 });
        expect(await page.evaluate(() => JSON.parse(localStorage.getItem('tarot_free_usage')).count)).toBe(1);
    });

    test('denní ukázka je znovu dostupná po pražské půlnoci', async ({ page }) => {
        await page.clock.setFixedTime(new Date('2026-11-15T23:05:00Z'));
        await page.evaluate(() => {
            localStorage.setItem('tarot_free_usage', JSON.stringify({ date: '2026-11-15', count: 1 }));
            window.__tarotPreviewUpgrades = 0;
            window.Auth = {
                user: { id: 'mock-free-preview-user' },
                isLoggedIn: () => true,
                isPremium: () => false,
                showToast: () => {},
                saveReading: async () => ({ id: 'simulated-reading' }),
                startPlanCheckout: () => { window.__tarotPreviewUpgrades++; }
            };
            document.dispatchEvent(new Event('auth:changed'));
        });

        await page.locator('[data-spread-type="Tři karty"]').click();
        await expect(page.locator('.tarot-soft-gate')).toBeVisible({ timeout: 10000 });
        expect(await page.evaluate(() => JSON.parse(localStorage.getItem('tarot_free_usage'))))
            .toEqual({ date: '2026-11-16', count: 1 });
        expect(await page.evaluate(() => window.__tarotPreviewUpgrades)).toBe(0);
    });

    test('spread trigger tlačítka jsou klikatelná', async ({ page }) => {
        const triggers = page.locator('.spread-trigger');
        const count = await triggers.count();
        expect(count).toBeGreaterThanOrEqual(3);

        // Každé tlačítko by mělo mít text
        for (let i = 0; i < count; i++) {
            const text = await triggers.nth(i).innerText();
            expect(text.trim().length).toBeGreaterThan(0);
        }
    });

    test('kliknutí na "Vyložit kartu" nestrhne stránku (UI zůstane funkční)', async ({ page }) => {
        const trigger = page.locator('[data-spread-type="Jedna karta"]').first();
        await expect(trigger).toBeVisible();
        await trigger.click();

        // Stránka stále funkční — bez ohledu na výsledek API volání
        await expect(page.locator('body')).toBeVisible();
        // H1 zůstává
        const h1 = page.locator('h1').first();
        await expect(h1).toBeVisible();
    });

    test('jedna karta zobrazí konkrétní interpretaci', async ({ page }) => {
        const trigger = page.locator('[data-spread-type="Jedna karta"]').first();
        await expect(trigger).toBeVisible();
        await trigger.click();

        await expect(page.locator('#tarot-results')).toBeVisible({ timeout: 9000 });
        await expect(page.locator('#tarot-results .tarot-flip-card')).toHaveCount(1);
        await expect(page.locator('#interpretations-container')).toContainText('INTERPRETACE', { timeout: 9000 });
        await expect(page.locator('.tarot-practical-advice')).toBeVisible();
    });

    test('card parametr použije konkrétní kartu pro výklad jedné karty', async ({ page }) => {
        await page.goto('/tarot.html?card=Hvězda&source=e2e');
        await waitForPageReady(page);

        await expect(page.locator('#tarot-card-context')).toContainText('Hvězda');
        await page.locator('[data-spread-type="Jedna karta"]').first().click();

        await expect(page.locator('#tarot-results')).toBeVisible({ timeout: 9000 });
        await expect(page.locator('#tarot-results .tarot-card-image')).toHaveAttribute('alt', /Hvězda/, { timeout: 9000 });
        await expect(page.locator('#interpretations-container')).toContainText('Hvězda', { timeout: 9000 });
    });

    test('free teaser pro tři karty ukáže zamčené karty a pošle funnel event', async ({ page }) => {
        await page.goto('/tarot.html?card=Hvězda&source=tarot_card_detail&utm_source=pinterest&utm_campaign=tarot_card_hvezda&utm_content=pin_01');
        await waitForPageReady(page);

        await page.evaluate(() => {
            localStorage.removeItem('tarot_free_usage');
            window.Auth = {
                user: { id: 'free-user' },
                isLoggedIn: () => true,
                isPremium: () => false,
                showToast: () => {},
                saveReading: async () => ({ id: 'test-reading' })
            };
            document.dispatchEvent(new Event('auth:changed'));
            window.getCSRFToken = async () => 'test-csrf-token';
            window.__tarotFunnelEvents = [];

            const originalFetch = window.fetch.bind(window);
            window.fetch = async (input, init = {}) => {
                const url = typeof input === 'string' ? input : input?.url;
                if (url && url.includes('/api/payment/funnel-event')) {
                    window.__tarotFunnelEvents.push(JSON.parse(init.body || '{}'));
                    localStorage.setItem('mh_e2e_tarot_funnel_events', JSON.stringify(window.__tarotFunnelEvents));
                    return new Response(JSON.stringify({ success: true }), {
                        status: 200,
                        headers: { 'Content-Type': 'application/json' }
                    });
                }
                return originalFetch(input, init);
            };
        });

        await expect(page.locator('#tarot-question-wrap')).toBeHidden();
        await page.evaluate(() => { document.getElementById('tarot-question').value = 'Soukromá otázka bezplatné ukázky'; });
        await page.locator('[data-spread-type="Tři karty"]').first().click();

        await expect(page.locator('#tarot-results')).toBeVisible({ timeout: 9000 });
        await expect(page.locator('#tarot-results .tarot-flip-card')).toHaveCount(3);
        await expect(page.locator('#tarot-results .locked-card')).toHaveCount(2);
        await expect(page.locator('.tarot-soft-gate')).toContainText('Odemkněte celý tříkartový výklad');
        await expect(page.locator('.tarot-soft-gate .tarot-upgrade-btn')).toContainText('Odemknout celý tarotový výklad');
        await expect(page.locator('.tarot-soft-gate')).toContainText('7 dní za 0 Kč, potom automaticky 199 Kč/měsíc, pokud nezrušíš. K aktivaci je potřeba karta. Zrušení v profilu.');
        await expect(page.locator('.tarot-soft-gate')).not.toContainText('Získat Premium');
        await expect(page.locator('.tarot-soft-gate')).not.toContainText('7 dní zdarma');
        const upgradeHref = await page.locator('.tarot-soft-gate .tarot-upgrade-btn').getAttribute('href');
        const upgradeUrl = new URL(upgradeHref, page.url());
        expect(upgradeUrl.searchParams.get('source')).toBe('tarot_teaser_banner');
        expect(upgradeUrl.searchParams.get('entry_source')).toBe('tarot_card_detail');
        expect(upgradeUrl.searchParams.get('utm_source')).toBe('pinterest');
        expect(upgradeUrl.searchParams.get('utm_campaign')).toBe('tarot_card_hvezda');
        expect(upgradeUrl.searchParams.get('card')).toBe('Hvězda');

        await expect.poll(() => page.evaluate(() => window.__tarotFunnelEvents.length)).toBeGreaterThan(0);
        const events = await page.evaluate(() => window.__tarotFunnelEvents);
        expect(JSON.stringify(events)).not.toContain('Soukromá otázka bezplatné ukázky');
        expect(events).toContainEqual(expect.objectContaining({
            eventName: 'paywall_viewed',
            source: 'tarot_teaser_banner',
            feature: 'tarot_multi_card',
            planId: 'pruvodce'
        }));
        const paywallEvent = events.find((event) => event.eventName === 'paywall_viewed' && event.source === 'tarot_teaser_banner');
        expect(paywallEvent).toBeTruthy();
        expect(paywallEvent.metadata).toMatchObject({
            entry_source: 'tarot_card_detail',
            utm_source: 'pinterest',
            utm_campaign: 'tarot_card_hvezda',
            utm_content: 'pin_01',
            requested_card: 'Hvězda'
        });
    });

    test('klik na balicek respektuje vybrany placeny rozklad a neobejde gate', async ({ page }) => {
        await page.goto('/tarot.html?source=e2e_deck_click_gate&feature=tarot_multi_card');
        await waitForPageReady(page);

        await page.evaluate(() => {
            localStorage.removeItem('tarot_free_usage');
            window.Auth = {
                user: { id: 'free-user' },
                isLoggedIn: () => true,
                isPremium: () => false,
                showToast: () => {},
                saveReading: async () => ({ id: 'test-reading' })
            };
            document.dispatchEvent(new Event('auth:changed'));
            window.getCSRFToken = async () => 'test-csrf-token';
            window.__tarotFunnelEvents = [];

            const originalFetch = window.fetch.bind(window);
            window.fetch = async (input, init = {}) => {
                const url = typeof input === 'string' ? input : input?.url;
                if (url && url.includes('/api/payment/funnel-event')) {
                    window.__tarotFunnelEvents.push(JSON.parse(init.body || '{}'));
                    localStorage.setItem('mh_e2e_tarot_funnel_events', JSON.stringify(window.__tarotFunnelEvents));
                    return new Response(JSON.stringify({ success: true }), {
                        status: 200,
                        headers: { 'Content-Type': 'application/json' }
                    });
                }
                return originalFetch(input, init);
            };
        });

        await page.locator('.t-spread-card').nth(1).click();
        await expect(page.locator('.t-spread-card').nth(1)).toHaveClass(/featured/);
        await page.locator('.tarot-deck .tarot-card').first().click();

        await expect(page.locator('#tarot-results')).toBeVisible({ timeout: 9000 });
        await expect(page.locator('#tarot-results .tarot-flip-card')).toHaveCount(3);
        await expect(page.locator('#tarot-results .locked-card')).toHaveCount(2);
        await expect(page.locator('.tarot-soft-gate')).toBeVisible();

        const events = await page.evaluate(() => window.__tarotFunnelEvents);
        expect(events).toContainEqual(expect.objectContaining({
            eventName: 'paywall_viewed',
            source: 'tarot_teaser_banner',
            feature: 'tarot_multi_card',
            planId: 'pruvodce'
        }));
    });

    // ── Freemium banner ──────────────────────────────────────────────────────

    test('#freemium-banner existuje v DOM', async ({ page }) => {
        await expect(page.locator('#freemium-banner')).toBeAttached();
    });

    // ── Přístupnost ──────────────────────────────────────────────────────────

    test('skip-link existuje', async ({ page }) => {
        const skipLink = page.locator('.skip-link, a[href="#main-content"]').first();
        await expect(skipLink).toBeAttached();
    });

    test('main#main-content existuje', async ({ page }) => {
        await expect(page.locator('#main-content')).toBeAttached();
    });

    // ── SEO ──────────────────────────────────────────────────────────────────

    test('canonical link je nastaven', async ({ page }) => {
        const canonical = await page.getAttribute('link[rel="canonical"]', 'href');
        expect(canonical).toContain('tarot');
    });

    test('stránka obsahuje JSON-LD strukturovaná data', async ({ page }) => {
        const ldJson = page.locator('script[type="application/ld+json"]');
        expect(await ldJson.count()).toBeGreaterThanOrEqual(1);
    });

    // ── Mobilní responsivita ─────────────────────────────────────────────────

    test('spread karty jsou viditelné na mobilním viewportu', async ({ page }) => {
        await page.setViewportSize(MOBILE_VIEWPORT);
        await page.goto('/tarot.html');
        await waitForPageReady(page);

        // Aspoň jeden spread trigger musí být viditelný
        const trigger = page.locator('.spread-trigger').first();
        await expect(trigger).toBeVisible();
    });

    test('žádný horizontální scroll na mobilním viewportu', async ({ page }) => {
        await page.setViewportSize(MOBILE_VIEWPORT);
        await page.goto('/tarot.html');
        await waitForPageReady(page);

        const hasHorizontalScroll = await page.evaluate(() =>
            document.documentElement.scrollWidth > document.documentElement.clientWidth
        );
        expect(hasHorizontalScroll).toBe(false);
    });

    test('mobilni cookie lista neprekryva prvni tarot CTA', async ({ page }) => {
        await page.setViewportSize(MOBILE_VIEWPORT);
        await page.addInitScript(() => {
            localStorage.removeItem('mh_cookie_prefs');
            localStorage.removeItem('cookieConsent');
        });
        await page.goto('/tarot.html?source=e2e_tarot_cookie');
        await waitForPageReady(page);

        const trigger = page.locator('[data-spread-type="Jedna karta"]').first();
        await expect(page.locator('#cookie-banner')).toBeVisible();
        await expect(page.locator('#cookie-banner')).toHaveClass(/visible/, { timeout: 5000 });
        await page.waitForFunction(() => document.body.classList.contains('cookie-banner-active'));
        await expect(trigger).toBeVisible();

        const metrics = await page.evaluate(() => {
            const cta = document.querySelector('[data-spread-type="Jedna karta"]')?.getBoundingClientRect();
            const cookie = document.getElementById('cookie-banner')?.getBoundingClientRect();
            const overlapsCookie = !!(cta && cookie && !(
                cookie.right < cta.left
                || cookie.left > cta.right
                || cookie.bottom < cta.top
                || cookie.top > cta.bottom
            ));
            const overlappedVisibleCtas = [...document.querySelectorAll('a.btn, button.btn, button[type="submit"], [data-cta-location]')]
                .filter((element) => !element.closest('#cookie-banner'))
                .map((element) => {
                    const rect = element.getBoundingClientRect();
                    const style = getComputedStyle(element);
                    const visible = rect.width > 0
                        && rect.height > 0
                        && rect.bottom >= 0
                        && rect.top <= window.innerHeight
                        && style.visibility !== 'hidden'
                        && style.display !== 'none';
                    const overlaps = !!(cookie && visible && !(
                        cookie.right < rect.left
                        || cookie.left > rect.right
                        || cookie.bottom < rect.top
                        || cookie.top > rect.bottom
                    ));
                    return overlaps ? (element.textContent || '').trim().replace(/\s+/g, ' ') : null;
                })
                .filter(Boolean);

            return {
                ctaBottom: Math.round(cta?.bottom || 9999),
                cookieTop: Math.round(cookie?.top || window.innerHeight),
                overlappedVisibleCtas,
                overlapsCookie,
                overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth
            };
        });

        expect(metrics.overflow).toBe(false);
        expect(metrics.overlapsCookie).toBe(false);
        expect(metrics.overlappedVisibleCtas).toEqual([]);
        expect(metrics.ctaBottom).toBeLessThanOrEqual(metrics.cookieTop);
    });

    test('tarot ano/ne na mobilu ukaze otazku a karty nad foldem', async ({ page }) => {
        await page.setViewportSize(MOBILE_VIEWPORT);
        await page.goto('/tarot-ano-ne.html?source=e2e_mobile_layout');
        await waitForPageReady(page);

        await expect(page.locator('#question-input')).toBeVisible();
        await expect(page.locator('#cards-area .tarot-card').first()).toBeVisible();

        const metrics = await page.evaluate(() => {
            const input = document.getElementById('question-input')?.getBoundingClientRect();
            const cards = document.getElementById('cards-area')?.getBoundingClientRect();
            const firstCard = document.querySelector('#cards-area .tarot-card')?.getBoundingClientRect();
            return {
                cardsTop: Math.round(cards?.top || 9999),
                firstCardWidth: Math.round(firstCard?.width || 0),
                inputBottom: Math.round(input?.bottom || 9999),
                overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth,
                viewportHeight: window.innerHeight
            };
        });

        expect(metrics.overflow).toBe(false);
        expect(metrics.firstCardWidth).toBeGreaterThanOrEqual(60);
        expect(metrics.inputBottom).toBeLessThan(metrics.viewportHeight);
        expect(metrics.cardsTop).toBeLessThan(metrics.viewportHeight);
    });

    test('tarot zdarma na mobilu drzi primarni CTA v prvnim viewportu', async ({ page }) => {
        await page.setViewportSize(MOBILE_VIEWPORT);
        await page.goto('/tarot-zdarma.html?source=e2e_mobile_layout');
        await waitForPageReady(page);

        const primaryCta = page.locator('#free-draw .demo-card').last();
        await expect(primaryCta).toBeVisible();

        const metrics = await page.evaluate(() => {
            const cta = document.querySelector('#free-draw .card-row')?.getBoundingClientRect();
            return {
                ctaBottom: Math.round(cta?.bottom || 9999),
                overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth,
                viewportHeight: window.innerHeight
            };
        });

        expect(metrics.overflow).toBe(false);
        expect(metrics.ctaBottom).toBeLessThan(metrics.viewportHeight);
    });
});

// ── Význam tarotových karet ─────────────────────────────────────────────────

test.describe('Tarot 3 karty landing', () => {
    test('tarot-tri-karty.html je indexovatelny vstup do vicekartoveho tarotu', async ({ page }) => {
        const res = await page.request.get('/tarot-tri-karty.html');
        expect(res.status()).toBe(200);

        await page.goto('/tarot-tri-karty.html');
        await waitForPageReady(page);

        await expect(page.locator('h1')).toContainText('Tarot 3 karty');
        const canonical = await page.getAttribute('link[rel="canonical"]', 'href');
        expect(canonical).toBe('https://www.mystickahvezda.cz/tarot-tri-karty.html');

        const primary = page.locator('[data-analytics-cta="tarot_three_card_landing_primary"]');
        await expect(primary).toBeVisible();
        const href = await primary.getAttribute('href');
        expect(href).toContain('tarot.html');
        expect(href).toContain('source=tarot_three_card_landing');
        expect(href).toContain('feature=tarot_multi_card');
        expect(href).toContain('intent=three_cards');
        expect(href).toContain('spread=three_cards');

        const faqTypes = await page.locator('script[type="application/ld+json"]').evaluateAll((scripts) => scripts.map((script) => {
            try {
                return JSON.parse(script.textContent || '{}')['@type'];
            } catch {
                return null;
            }
        }));
        expect(faqTypes).toContain('FAQPage');
    });

    test('tarot 3 karty landing nema na mobilu horizontalni scroll', async ({ page }) => {
        await page.setViewportSize(MOBILE_VIEWPORT);
        await page.goto('/tarot-tri-karty.html');
        await waitForPageReady(page);

        await expect(page.locator('.tarot-three-intent-card')).toHaveCount(4);
        await expect(page.locator('a[href*="tarot-ano-ne.html?source=tarot_three_card_faq"]')).toBeVisible();
        await expect(page.locator('a[href*="tarot-karta-dne.html?source=tarot_three_card_faq"]')).toBeVisible();
        const hasHorizontalScroll = await page.evaluate(() =>
            document.documentElement.scrollWidth > document.documentElement.clientWidth + 1
        );
        expect(hasHorizontalScroll).toBe(false);
    });
});

test.describe('Keltsky kriz tarot landing', () => {
    test('tarot-keltsky-kriz.html vede do členského tarot kontextu', async ({ page }) => {
        const res = await page.request.get('/tarot-keltsky-kriz.html');
        expect(res.status()).toBe(200);

        await page.goto('/tarot-keltsky-kriz.html');
        await waitForPageReady(page);

        await expect(page.locator('h1')).toContainText('Keltský kříž');
        const canonical = await page.getAttribute('link[rel="canonical"]', 'href');
        expect(canonical).toBe('https://www.mystickahvezda.cz/tarot-keltsky-kriz.html');

        const primary = page.locator('[data-analytics-cta="tarot_celtic_landing_primary"]');
        await expect(primary).toBeVisible();
        const href = await primary.getAttribute('href');
        expect(href).toContain('tarot.html');
        expect(href).toContain('source=tarot_celtic_cross_landing');
        expect(href).toContain('feature=tarot_celtic_cross');
        expect(href).toContain('intent=celtic_cross');
        expect(href).toContain('spread=celtic_cross');

        const pricing = page.locator('[data-analytics-cta="tarot_celtic_intent_pricing"]');
        await expect(pricing).toHaveAttribute('href', /plan=pruvodce/);
        await expect(pricing).toHaveAttribute('data-analytics-plan', 'pruvodce');
        await expect(pricing).toHaveAttribute('href', /feature=tarot_celtic_cross/);

        const faqTypes = await page.locator('script[type="application/ld+json"]').evaluateAll((scripts) => scripts.map((script) => {
            try {
                return JSON.parse(script.textContent || '{}')['@type'];
            } catch {
                return null;
            }
        }));
        expect(faqTypes).toContain('FAQPage');
    });

    test('keltsky kriz landing nema na mobilu horizontalni scroll', async ({ page }) => {
        await page.setViewportSize(MOBILE_VIEWPORT);
        await page.goto('/tarot-keltsky-kriz.html');
        await waitForPageReady(page);

        await expect(page.locator('.tarot-celtic-intent-card')).toHaveCount(4);
        const hasHorizontalScroll = await page.evaluate(() =>
            document.documentElement.scrollWidth > document.documentElement.clientWidth + 1
        );
        expect(hasHorizontalScroll).toBe(false);
    });
});

test.describe('Tarot význam karet', () => {
    test('katalog bez JavaScriptu ponechá všech 78 odkazů použitelných', async ({ browser }) => {
        const context = await browser.newContext({ javaScriptEnabled: false });
        try {
            const noJsPage = await context.newPage();
            await noJsPage.goto('/tarot-vyznam-karet.html', { waitUntil: 'domcontentloaded' });
            const cards = noJsPage.locator('.tarot-meaning-card');
            await expect(cards).toHaveCount(78);
            await expect(cards.last().getByRole('link', { name: 'Význam karty' })).toBeVisible();
            await expect(noJsPage.locator('[data-tarot-meaning-controls]')).toBeHidden();
            await expect(noJsPage.locator('[data-tarot-load-more]')).toBeHidden();
        } finally {
            await context.close();
        }
    });

    test('katalog při chybě dat ponechá všech 78 statických karet a zobrazí upozornění', async ({ page }) => {
        await page.route('**/data/tarot-cards.json**', (route) => route.fulfill({
            status: 503,
            contentType: 'application/json',
            body: '{"error":"temporarily unavailable"}'
        }));
        await page.goto('/tarot-vyznam-karet.html', { waitUntil: 'domcontentloaded' });

        const cards = page.locator('.tarot-meaning-card');
        await expect(page.locator('[data-tarot-meaning-error]')).toBeVisible();
        await expect(cards).toHaveCount(78);
        await expect(cards.last().getByRole('link', { name: 'Význam karty' })).toBeVisible();
        await expect(page.locator('[data-tarot-meaning-controls]')).toBeHidden();
        await expect(page.locator('[data-tarot-load-more]')).toBeHidden();
    });

    test('hub postupně zobrazí všech 78 karet a hledá i filtruje celý katalog', async ({ page }) => {
        await page.goto('/tarot-vyznam-karet.html');
        await waitForPageReady(page);

        await expect(page.locator('h1')).toContainText('Význam tarotových karet');

        const canonical = await page.getAttribute('link[rel="canonical"]', 'href');
        expect(canonical).toContain('tarot-vyznam-karet.html');

        const cards = page.locator('.tarot-meaning-card');
        const loadMore = page.locator('[data-tarot-load-more]');
        await expect(cards).toHaveCount(12, { timeout: 9000 });
        await expect(page.locator('#tarot-card-count')).toHaveText('Zobrazeno 12 z 78 karet');
        expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBeLessThan(30000);

        const source = await page.request.get('/tarot-vyznam-karet.html').then((response) => response.text());
        const staticNames = Array.from(source.matchAll(/data-card="([^"]+)"/g), (match) => match[1]);
        expect(new Set(staticNames).size).toBe(78);

        for (let shown = 12; shown < 78;) {
            const expected = Math.min(shown + 12, 78);
            await loadMore.click();
            await expect(cards).toHaveCount(expected);
            shown = expected;
        }
        await expect(loadMore).toBeHidden();

        await page.locator('#tarot-card-search').fill('Hvězda');
        await expect(page.locator('.tarot-meaning-card h3')).toContainText('Hvězda');
        const searchCount = await cards.count();
        expect(searchCount).toBeGreaterThanOrEqual(1);
        expect(searchCount).toBeLessThan(78);

        await page.locator('#tarot-card-search').fill('');
        await page.locator('[data-tarot-filter="cups"]').click();
        await expect(cards).toHaveCount(12);
        await loadMore.click();
        await expect(cards).toHaveCount(14);

        const hasHorizontalScroll = await page.evaluate(() =>
            document.documentElement.scrollWidth > document.documentElement.clientWidth
        );
        expect(hasHorizontalScroll).toBe(false);

        await page.setViewportSize(MOBILE_VIEWPORT);
        await page.goto('/tarot-vyznam-karet.html');
        await waitForPageReady(page);

        await expect(cards).toHaveCount(12, { timeout: 9000 });
        await page.locator('#tarot-card-search').fill('Hvězda');
        await expect(page.locator('a[href="tarot-vyznam/hvezda.html"]').first()).toBeVisible();
        const hasMobileHorizontalScroll = await page.evaluate(() =>
            document.documentElement.scrollWidth > document.documentElement.clientWidth
        );
        expect(hasMobileHorizontalScroll).toBe(false);
    });

    test('detail konkretni tarotove karty je indexovatelny a vede do vykladu', async ({ page }) => {
        const res = await page.request.get('/tarot-vyznam/hvezda.html');
        expect(res.status()).toBe(200);

        await page.goto('/tarot-vyznam/hvezda.html');
        await waitForPageReady(page);

        await expect(page.locator('h1')).toContainText('Hv');
        await expect(page.locator('h1')).toContainText('tarot');
        const canonical = await page.getAttribute('link[rel="canonical"]', 'href');
        expect(canonical).toBe('https://www.mystickahvezda.cz/tarot-vyznam/hvezda.html');

        await expect(page.locator('script[type="application/ld+json"]')).toHaveCount(1);
        await expect(page.locator('meta[name="twitter:image"]')).toHaveAttribute('content', /img\/search-preview\/tarot-cards\/hvezda\.webp$/);
        await expect(page.locator('meta[property="og:image:alt"]')).toHaveAttribute('content', /Hvězda tarot karta/);
        await expect(page.locator('.tarot-card-detail-panel')).toContainText('Hlavní téma');
        await expect(page.locator('.tarot-card-detail-next-step')).toContainText('Co udělat');
        await expect(page.locator('a[href*="tarot-karta-dne.html?source=tarot_card_detail_next_step"]')).toHaveAttribute('href', /card=Hv%C4%9Bzda/);
        await expect(page.locator('a[href*="tarot-karta-dne.html?source=tarot_card_detail_next_step"]')).toHaveClass(/btn--ghost/);
        await expect(page.locator('.tarot-card-detail-next-step a[href*="/tarot.html"]')).toHaveCount(0);
        await expect(page.locator('.tarot-card-detail-panel a[href*="/tarot.html"]')).toHaveCount(0);
        await expect(page.locator('a[data-analytics-cta="tarot_card_detail_next_profile"]')).toHaveAttribute('href', /feature=tarot_daily_card_profile_save/);
        await expect(page.locator('.tarot-related-card')).toHaveCount(3);
        await expect(page.locator('.tarot-related-card').first()).toHaveAttribute('href', /\/tarot-vyznam\/.+\.html/);
        const tarotReadingLinks = page.locator('a[href*="/tarot.html?source=tarot_card_detail"]');
        await expect(tarotReadingLinks).toHaveCount(2);
        await expect(tarotReadingLinks.first()).toHaveAttribute('href', /card=Hv%C4%9Bzda/);

        const hasHorizontalScroll = await page.evaluate(() =>
            document.documentElement.scrollWidth > document.documentElement.clientWidth
        );
        expect(hasHorizontalScroll).toBe(false);
    });

    test('prioritní karta má unikátní praktický výklad a shodné FAQ schema', async ({ page }) => {
        await page.goto('/tarot-vyznam/kralovna-poharu.html');
        await waitForPageReady(page);

        await expect(page.locator('.tarot-card-detail-content')).toContainText('empatii');
        await expect(page.locator('.tarot-card-detail-content')).toContainText('Královna pohárů obráceně');
        await expect(page.locator('.tarot-card-detail-content')).toContainText('Příklad výkladu karty Královna pohárů');
        await expect(page.locator('.tarot-card-detail-panel')).toContainText('empatii s pevnou hranicí');
        await expect(page.locator('.faq-item', { hasText: 'Co znamená Královna pohárů obráceně?' })).toBeVisible();

        const structuredData = await page.locator('script[type="application/ld+json"]').evaluate((script) =>
            JSON.parse(script.textContent || '[]')
        );
        const faq = structuredData.find((entry) => entry['@type'] === 'FAQPage');
        expect(faq.mainEntity.some((item) => item.name === 'Co znamená Královna pohárů obráceně?')).toBe(true);
    });

});

// ── Tarot Ano/Ne stránka ─────────────────────────────────────────────────────

test.describe('Tarot Ano/Ne', () => {
    test.beforeEach(async ({ page }) => {
        // This suite exercises the membership fallback; the personal offer has its own suite.
        await page.route('**/api/vztahovy-vyklad/product', route => route.fulfill({
            json: { enabled: false, amount: 14900, currency: 'czk' }
        }));
    });

    test('tarot-ano-ne.html vrátí 200', async ({ page }) => {
        const res = await page.request.get('/tarot-ano-ne.html');
        expect(res.status()).toBe(200);
    });

    test('stránka se načte bez JS erroru', async ({ page }) => {
        const errors = [];
        page.on('pageerror', err => errors.push(err.message));

        await page.goto('/tarot-ano-ne.html');
        await waitForPageReady(page);

        // Kritické JS errory (jako SyntaxError) by stránku rozbily
        const criticalErrors = errors.filter(e =>
            e.includes('SyntaxError') || e.includes('is not defined') && !e.includes('gtag')
        );
        expect(criticalErrors).toHaveLength(0);
    });

    test('h1 na tarot ano/ne stránce existuje', async ({ page }) => {
        await page.goto('/tarot-ano-ne.html');
        await waitForPageReady(page);

        const h1 = page.locator('h1').first();
        await expect(h1).toBeAttached();
    });

    test('po výběru karty ukáže další kroky a nabídku uložení zdarma', async ({ page }) => {
        let deckRequests = 0;
        await page.route('**/data/tarot-cards.json*', route => { deckRequests++; return route.abort(); });
        await page.goto('/tarot-ano-ne.html');
        await waitForPageReady(page);

        await page.fill('#question-input', 'Mám dnes udělat první krok?');
        await page.locator('.tarot-card').first().click();

        await expect(page.locator('#result-panel')).toHaveClass(/show/, { timeout: 2500 });
        expect(deckRequests).toBe(0);
        await expect(page.locator('.tarot-card.flipped img').last()).toHaveAttribute('src', /tarot-v2\/tarot_(?!card_back)/);
        const saveButton = page.getByRole('button', { name: 'Uložit do deníku zdarma', exact: true });
        await expect(saveButton).toBeVisible();
        await expect(page.locator('[data-tarot-yes-no-register]')).toHaveCount(0);

        // Další bezplatná otázka je dostupná přímo, bez odbočení na jinou stránku.
        await expect(page.locator('#btn-reset')).toBeVisible();

        await page.evaluate(() => { window.getCSRFToken = () => new Promise(() => {}); });
        await Promise.all([
            page.waitForURL(url => url.pathname === '/prihlaseni.html', { timeout: 10000, waitUntil: 'domcontentloaded' }),
            saveButton.click()
        ]);
        const authUrl = new URL(page.url());
        expect(authUrl.searchParams.get('mode')).toBe('register');
        expect(authUrl.searchParams.get('feature')).toBe('tarot_yes_no');
        expect(authUrl.searchParams.get('redirect')).toBe('/profil.html');
        expect(authUrl.searchParams.get('plan')).toBeNull();
        const pendingReading = await page.evaluate(() => JSON.parse(localStorage.getItem('mh_pending_reading') || 'null'));
        expect(pendingReading).toEqual(expect.objectContaining({
            type: 'tarot',
            source: 'tarot_yes_no_save_journal',
            feature: 'tarot_yes_no'
        }));
        expect(pendingReading.data).toEqual(expect.objectContaining({
            question: 'Mám dnes udělat první krok?',
            result_label: expect.any(String)
        }));
    });

    test('vztahové pokračování přežije výpadek analytiky i úložiště otázky', async ({ page }) => {
        const events = [];
        await page.route('**/api/vztahovy-vyklad/product', route => route.fulfill({
            json: { enabled: true, amount: 14900, currency: 'czk' }
        }));
        await page.route('**/api/payment/funnel-event', async route => {
            events.push(JSON.parse(route.request().postData() || '{}'));
            await route.fulfill({ json: { success: true } });
        });
        await page.goto('/tarot-ano-ne.html?intent=relationship_yes_no');
        await waitForPageReady(page);
        await page.fill('#question-input', 'Jak mám otevřít rozhovor s partnerem?');
        await page.locator('.tarot-card').first().click();
        await expect(page.locator('#result-panel')).toHaveClass(/show/);
        const offer = page.locator('[data-relationship-offer="tarot_yes_no_result"]');
        await expect(offer).toBeVisible();
        await page.evaluate(() => {
            window.MH_ANALYTICS.trackEvent = () => { throw new Error('analytics offline'); };
            const original = Storage.prototype.setItem;
            Storage.prototype.setItem = function (key, value) {
                if (key === 'mh_relationship_question') throw new Error('storage unavailable');
                return original.call(this, key, value);
            };
        });
        await offer.locator('a').click();
        await expect(page).toHaveURL(/vztahovy-vyklad\.html\?source=tarot_yes_no_result$/);
        await expect(page.locator('#question')).toHaveValue('');
        await expect(page.locator('#checkout-button')).toBeEnabled();
        await expect.poll(() => events.some(event => event.eventName === 'one_time_product_cta_clicked')).toBe(true);
        expect(JSON.stringify(events)).not.toContain('Jak mám otevřít rozhovor s partnerem?');
    });

    // Současnou jednorázovou nabídku včetně ceny, předání otázky a měření
    // ověřuje relationship-tarot.spec.js (yes/no free result leads...).

    test('slovenský výsledek má jednu jasnou placenou cestu a nehlásí falešný paywall', async ({ page }) => {
        const funnelEvents = [];
        await page.route('**/api/payment/funnel-event', async (route) => {
            funnelEvents.push(JSON.parse(route.request().postData() || '{}'));
            await route.fulfill({
                status: 200,
                contentType: 'application/json',
                body: JSON.stringify({ success: true })
            });
        });

        await page.goto('/sk/tarot-ano-nie.html');
        await waitForPageReady(page);
        await page.evaluate(() => {
            window.getCSRFToken = async () => 'e2e-tarot-sk-token';
            window.__tarotSkUpgradeFlow = null;
            window.Auth = window.Auth || {};
            window.Auth.isLoggedIn = () => false;
            window.Auth.isPremium = () => false;
            window.Auth.startPlanCheckout = (planId, options) => {
                window.__tarotSkUpgradeFlow = { planId, options };
            };
        });

        await page.fill('#question-input', 'Mám dnes urobiť prvý krok?');
        await page.locator('.tarot-card').first().click();
        await expect(page.locator('#result-panel')).toHaveClass(/show/, { timeout: 2500 });

        const bridge = page.locator('#result-panel .tarot-result-upgrade-bridge');
        await expect(bridge).toBeVisible();
        await expect(bridge).toContainText('7 dní za 0 Kč, potom 199 Kč mesačne');
        await expect(bridge).toContainText('Na aktiváciu je potrebná karta');
        await expect(bridge.locator('.tarot-result-upgrade-bridge__benefits li')).toHaveCount(3);

        const nextStep = page.locator('#tarot-yes-no-next-step');
        await expect(nextStep).toBeVisible();
        await expect(nextStep.locator('.tarot-yes-no-next-card')).toHaveCount(1);
        await expect(nextStep.locator('[data-tarot-yes-no-register]')).toBeVisible();
        await expect(nextStep.locator('.tarot-yes-no-next-cta')).toContainText('zadarmo');
        await expect(nextStep.locator('.tarot-yes-no-next-alt a')).toHaveCount(2);
        expect(funnelEvents.some((event) => event.eventName === 'paywall_viewed')).toBe(false);

        const desktopHasHorizontalScroll = await page.evaluate(() =>
            document.documentElement.scrollWidth > document.documentElement.clientWidth + 1
        );
        expect(desktopHasHorizontalScroll).toBe(false);

        await page.setViewportSize({ width: 393, height: 851 });
        await expect(nextStep).toBeVisible();
        const mobileHasHorizontalScroll = await page.evaluate(() =>
            document.documentElement.scrollWidth > document.documentElement.clientWidth + 1
        );
        expect(mobileHasHorizontalScroll).toBe(false);

        await bridge.locator('[data-tarot-yes-no-upgrade]').click();
        await expect.poll(() => page.evaluate(() => window.__tarotSkUpgradeFlow)).toEqual(expect.objectContaining({
            planId: 'pruvodce',
            options: expect.objectContaining({
                source: 'tarot_yes_no_result_sk',
                feature: 'tarot_multi_card',
                redirect: '/cenik.html'
            })
        }));
        await expect.poll(() => funnelEvents.some((event) =>
            event.eventName === 'paywall_cta_clicked'
            && event.source === 'tarot_yes_no_result_sk'
            && event.feature === 'tarot_multi_card'
            && event.planId === 'pruvodce'
        )).toBe(true);
    });

    test('slovenské uložení výkladu otevře registraci i při čekání na měření', async ({ page }) => {
        const question = 'Mám dnes urobiť prvý krok?';
        await page.goto('/sk/tarot-ano-nie.html');
        await waitForPageReady(page);
        await page.evaluate(() => {
            window.Auth.isLoggedIn = () => false;
            window.getCSRFToken = () => new Promise(() => {});
        });

        await page.fill('#question-input', question);
        await page.locator('.tarot-card').first().click();
        await page.locator('#btn-save-reading').click();

        await expect(page).toHaveURL(/prihlaseni\.html\?mode=register&source=tarot_yes_no_save_journal_sk/, { timeout: 4000 });
        const savedQuestion = await page.evaluate(() => {
            const pending = JSON.parse(localStorage.getItem('mh_pending_reading') || 'null');
            return pending?.data?.question;
        });
        expect(savedQuestion).toBe(question);
    });

    test('výsledek ukazuje skutečnou taženou kartu, otázku a další krok', async ({ page }) => {
        const missingResponsiveCardImages = [];
        page.on('response', response => {
            if (/\/img\/tarot-v2\/tarot_[^/]+-(?:240|360)\.webp(?:[?#]|$)/.test(response.url()) && response.status() >= 400) {
                missingResponsiveCardImages.push(response.url());
            }
        });
        await page.goto('/tarot-ano-ne.html');
        await waitForPageReady(page);

        await page.fill('#question-input', 'Mám dnes udělat první krok?');
        await page.locator('.tarot-card').first().click();

        await expect(page.locator('#result-panel')).toHaveClass(/show/, { timeout: 2500 });

        // Skutečná karta (obrázek + jméno), ne jen emoji.
        const resultImage = page.locator('#result-card-image');
        await expect(resultImage).toBeVisible();
        const imageSrc = await resultImage.getAttribute('src');
        expect(imageSrc).toMatch(/img\/tarot-v2\/tarot_[a-z0-9_-]+\.webp$/);
        await expect.poll(() => resultImage.evaluate(image => image.naturalWidth)).toBeGreaterThan(0);
        expect(await resultImage.evaluate(image => new URL(image.currentSrc).pathname))
            .toBe(new URL(imageSrc, 'http://localhost/').pathname);
        expect(missingResponsiveCardImages).toEqual([]);
        await expect(page.locator('#result-card-name')).not.toBeEmpty();

        // Verdikt je jeden ze tří možných.
        const title = await page.locator('#result-title').textContent();
        expect(['ANO', 'NE', 'NEJASNÉ']).toContain(title.trim());

        // Otázka uživatele je zopakovaná ve výsledku.
        await expect(page.locator('#result-question')).toContainText('Mám dnes udělat první krok?');

        // Vysvětlení (proč) a konkrétní další krok jsou vyplněné.
        await expect(page.locator('#result-text')).not.toBeEmpty();
        await expect(page.locator('#result-next-step-text')).not.toBeEmpty();

        // Malá karta v balíčku má taky obrázek a jméno karty, ne jen emoji.
        const flippedCard = page.locator('.tarot-card.flipped').first();
        await expect(flippedCard.locator('.card-front-image')).toBeVisible();
        await expect.poll(() => flippedCard.locator('.card-front-image').evaluate(image => image.naturalWidth)).toBeGreaterThan(0);
        await expect(flippedCard.locator('.card-front-name')).not.toBeEmpty();
    });

    test('obecný výsledek nabízí uložení a novou otázku bez vztahové nabídky', async ({ page }) => {
        await page.goto('/tarot-ano-ne.html?intent=yes_no');
        await waitForPageReady(page);
        await page.fill('#question-input', 'Mám dnes udělat první krok?');
        await page.locator('.tarot-card').first().click();
        await expect(page.locator('#result-panel')).toHaveClass(/show/, { timeout: 2500 });
        await expect(page.locator('#result-text')).not.toBeEmpty();
        await expect(page.locator('#btn-save-reading')).toBeVisible();
        await expect(page.locator('#btn-reset')).toBeVisible();
        await expect(page.locator('#btn-save-result-image')).toBeVisible();
        await expect(page.locator('[data-relationship-offer="tarot_yes_no_result"]')).toBeHidden();
        await expect(page.locator('[data-tarot-member-continuation]')).toBeHidden();
        await expect(page.locator('.mh-email-bridge')).toHaveCount(0);
    });

    test('stránka výsledku už nenačítá konkurenční e-mailový most', async ({ page }) => {
        await page.goto('/tarot-ano-ne.html');
        await waitForPageReady(page);
        await expect(page.locator('script[src*="horoscope-subscribe.js"]')).toHaveCount(0);
        await expect(page.locator('.mh-email-bridge')).toHaveCount(0);
    });

    test('SEO landing a prvni odpoved se propisi do analytics a funnelu', async ({ page }) => {
        const funnelEvents = [];
        await page.route('**/api/payment/funnel-event', async (route) => {
            funnelEvents.push(JSON.parse(route.request().postData() || '{}'));
            await route.fulfill({
                status: 200,
                contentType: 'application/json',
                body: JSON.stringify({ success: true })
            });
        });
        // Události necháme ve frontě, abychom mohli ověřit jejich atribuci.
        await page.route('**/api/analytics/batch', async (route) => {
            await route.fulfill({ status: 503, contentType: 'application/json', body: '{}' });
        });

        await page.addInitScript(() => {
            localStorage.removeItem('mh_attribution_first_touch');
            sessionStorage.removeItem('mh_attribution_last_touch');
            localStorage.setItem('mh_cookie_prefs', JSON.stringify({ analytics: true }));
        });
        await page.goto('/tarot-ano-ne.html?utm_source=google&utm_medium=organic&utm_campaign=tarot_ano_ne');
        await waitForPageReady(page);

        await page.evaluate(() => {
            window.getCSRFToken = async () => 'e2e-tarot-seo-token';
        });

        const seoLanding = await page.evaluate(() => window.MH_ANALYTICS_QUEUE.find((event) => event.name === 'seo_landing_viewed'));
        expect(seoLanding).toEqual(expect.objectContaining({
            source: 'seo_tarot_yes_no',
            feature: 'tarot',
            seo_cluster: 'tarot',
            first_source: 'google',
            first_medium: 'organic',
            first_campaign: 'tarot_ano_ne'
        }));

        await page.fill('#question-input', 'Mam dnes udelat prvni krok?');
        await page.locator('.tarot-card').first().click();
        await expect(page.locator('#result-panel')).toHaveClass(/show/, { timeout: 2500 });
        await expect.poll(() => funnelEvents.some((event) => event.eventName === 'first_value_completed')).toBe(true);

        const events = await page.evaluate(() => ({
            firstValue: window.MH_ANALYTICS_QUEUE.find((event) => event.name === 'first_value_completed' && event.first_value_type === 'tarot_yes_no_result')
        }));

        expect(events.firstValue).toEqual(expect.objectContaining({
            source: 'tarot_yes_no_result',
            feature: 'tarot_yes_no',
            first_value_type: 'tarot_yes_no_result',
            first_source: 'google',
            first_medium: 'organic',
            first_campaign: 'tarot_ano_ne'
        }));
        expect(funnelEvents).toContainEqual(expect.objectContaining({
            eventName: 'first_value_completed',
            source: 'tarot_yes_no_result',
            feature: 'tarot_yes_no'
        }));
        expect(JSON.stringify(funnelEvents)).not.toContain('Mam dnes udelat prvni krok?');

        await page.locator('#btn-save-reading').click();
        await expect(page).toHaveURL(/prihlaseni\.html\?mode=register/);
        const authUrl = new URL(page.url());
        expect(authUrl.searchParams.get('redirect')).toBe('/profil.html');
        expect(authUrl.searchParams.get('source')).toBe('tarot_yes_no_save_journal');
        expect(authUrl.searchParams.get('feature')).toBe('tarot_yes_no');
        await expect.poll(() => funnelEvents.some((event) => event.eventName === 'reading_save_clicked')).toBe(true);

        const pendingReading = await page.evaluate(() => JSON.parse(localStorage.getItem('mh_pending_reading') || 'null'));
        expect(pendingReading).toEqual(expect.objectContaining({
            type: 'tarot',
            source: 'tarot_yes_no_save_journal',
            feature: 'tarot_yes_no'
        }));
        expect(pendingReading.data).toEqual(expect.objectContaining({
            tool: 'tarot_yes_no',
            source: 'tarot_yes_no_result',
            question: 'Mam dnes udelat prvni krok?',
            result_label: expect.any(String),
            result_key: expect.any(String),
            result_text: expect.any(String)
        }));
    });

    test('výsledek tarot ano/ne lze uložit jako sdílitelný obrázek', async ({ page }) => {
        await page.goto('/tarot-ano-ne.html');
        await waitForPageReady(page);

        await page.fill('#question-input', 'Mám dnes udělat první krok?');
        await page.locator('.tarot-card').first().click();

        await expect(page.locator('#result-panel')).toHaveClass(/show/, { timeout: 2500 });
        await expect(page.locator('#btn-save-result-image')).toBeVisible();
        await expect.poll(() => page.evaluate(() => Boolean(window.__lastTarotYesNoShareResult))).toBe(true);

        const downloadPromise = page.waitForEvent('download');
        await page.locator('#btn-save-result-image').click();
        const download = await downloadPromise;
        expect(download.suggestedFilename()).toMatch(/^tarot-ano-ne-.+\.png$/);
    });

    test('obsahuje trust strip, FAQ blok a FAQ schema markup', async ({ page }) => {
        await page.goto('/tarot-ano-ne.html');
        await waitForPageReady(page);

        await expect(page).toHaveTitle('Tarot ano/ne zdarma – výklad jedné karty bez registrace');
        await expect(page.locator('main .section__text').first()).toContainText('Polož jednu otázku a otoč kartu. Uvidíš odpověď ano, ne nebo nejasné');
        await expect(page.locator('.tarot-yes-no-trust-item')).toHaveCount(3);
        await expect(page.locator('.tarot-yes-no-answer-card')).toHaveCount(3);
        await expect(page.locator('.tarot-yes-no-answer-guide')).toContainText('Co znamená ano, ne a nejasné');
        await expect(page.locator('.tarot-yes-no-answer-guide__note')).toContainText('nenahrazuje odbornou zdravotní, právní ani finanční radu');
        await expect(page.locator('.tarot-yes-no-faq-item')).toHaveCount(5);
        await expect(page.locator('.tarot-yes-no-intent-guide')).toContainText('Nejlepší otázka je konkrétní');
        await expect(page.locator('a[href*="tarot_yes_no_related"]')).toHaveCount(3);
        await expect(page.locator('.tarot-yes-no-faq-item').first()).not.toHaveAttribute('open');
        await page.locator('.tarot-yes-no-faq-item').first().locator('summary').click();
        await expect(page.locator('a[href*="tarot-zdarma.html?source=tarot_yes_no_faq"]')).toBeVisible();

        const ldTypes = await page.locator('script[type="application/ld+json"]').evaluateAll((scripts) => scripts.map((script) => {
            try {
                return JSON.parse(script.textContent || '{}')['@type'];
            } catch {
                return null;
            }
        }));

        expect(ldTypes).toContain('FAQPage');
    });

    test('výsledek a další kroky nerozbíjí mobilní layout', async ({ page }) => {
        await page.setViewportSize(MOBILE_VIEWPORT);
        await page.goto('/tarot-ano-ne.html');
        await waitForPageReady(page);

        await page.fill('#question-input', 'Mám tomu dát ještě šanci?');
        await page.locator('.tarot-card').first().click();

        await expect(page.locator('#btn-save-reading')).toBeVisible({ timeout: 2500 });

        const hasHorizontalScroll = await page.evaluate(() =>
            document.documentElement.scrollWidth > document.documentElement.clientWidth + 1
        );
        expect(hasHorizontalScroll).toBe(false);
    });

    test('mobilní cookie lišta nepřekrývá akce výsledku', async ({ page }) => {
        await page.setViewportSize({ width: 393, height: 851 });
        await page.addInitScript(() => {
            localStorage.removeItem('mh_cookie_prefs');
            localStorage.removeItem('cookieConsent');
        });
        await page.goto('/tarot-ano-ne.html');
        await waitForPageReady(page);

        await page.fill('#question-input', 'Mám tomu dát ještě šanci?');
        await page.locator('.tarot-card').first().click();

        await expect(page.locator('#result-panel')).toHaveClass(/show/, { timeout: 2500 });
        await expect(page.locator('#cookie-banner')).toBeVisible({ timeout: 4500 });
        await expect(page.locator('#cookie-banner')).toHaveClass(/visible/, { timeout: 5000 });
        // Reading starts at the answer. Secondary actions remain reachable by scrolling.
        await expect(page.locator('#result-title')).toBeInViewport();
        await page.locator('#btn-reset').scrollIntoViewIfNeeded();
        await page.waitForTimeout(700);

        const metrics = await page.evaluate(() => {
            const bannerRect = document.getElementById('cookie-banner').getBoundingClientRect();
            const resetRect = document.getElementById('btn-reset').getBoundingClientRect();
            return {
                bannerHeight: bannerRect.height,
                bannerTop: bannerRect.top,
                resetBottom: resetRect.bottom,
                viewportHeight: window.innerHeight
            };
        });

        expect(metrics.bannerHeight).toBeLessThan(180);
        expect(metrics.resetBottom).toBeLessThanOrEqual(metrics.bannerTop - 8);
        expect(metrics.bannerTop).toBeLessThan(metrics.viewportHeight);
    });
});
