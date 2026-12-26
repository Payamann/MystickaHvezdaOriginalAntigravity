(() => {
    const form = document.getElementById('reading-form');
    const button = document.getElementById('checkout-button');
    const error = document.getElementById('form-error');
    const params = new URLSearchParams(location.search);
    const rawSource = params.get('source') || '';
    const source = /^[a-z0-9_:-]{1,80}$/i.test(rawSource) ? rawSource : 'relationship_tarot_page';
    let enabled = false;
    let csrfPromise;
    const draftKey = 'mh_relationship_draft';
    const handoffKey = 'mh_relationship_question';
    const flowKey = 'mh_relationship_flow_id';
    const validFlowId = value => typeof value === 'string' && /^[a-z0-9_-]{16,80}$/i.test(value);
    const createFlowId = () => {
        if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
        const bytes = new Uint8Array(16);
        globalThis.crypto?.getRandomValues?.(bytes);
        if (bytes.some(Boolean)) return `mh_${Array.from(bytes, value => value.toString(16).padStart(2, '0')).join('')}`;
        return `mh_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 18)}`;
    };
    let flowId = createFlowId();
    let continuation = null;
    try {
        const storedDraftKey = sessionStorage.getItem(handoffKey) ? handoffKey : draftKey;
        const raw = sessionStorage.getItem(storedDraftKey);
        let draft = null;
        if (raw) {
            try {
                draft = JSON.parse(raw);
            } catch {
                // Discard unreadable data below, while retaining the independent payment flow.
            }
        }
        const draftAge = Number.isFinite(draft?.at) ? Date.now() - draft.at : null;
        if (draftAge !== null && draftAge >= 0 && draftAge < 30 * 60 * 1000) {
            form.question.value = typeof draft.question === 'string' ? draft.question.slice(0, 1000) : '';
            form.email.value = typeof draft.email === 'string' ? draft.email.slice(0, 254) : '';
            flowId = validFlowId(draft.flowId) ? draft.flowId : flowId;
            continuation = {
                flowId,
                question: form.question.value,
                cardName: typeof draft.cardName === 'string' ? draft.cardName.slice(0, 80) : '',
                answerLabel: typeof draft.answerLabel === 'string' ? draft.answerLabel.slice(0, 40) : '',
                cardImage: typeof draft.cardImage === 'string' && /^\/img\/(?:tarot|tarot-v2)\/[a-z0-9_]+\.webp$/i.test(draft.cardImage) ? draft.cardImage : ''
            };
        } else if (raw) {
            sessionStorage.removeItem(storedDraftKey);
        }
        const storedFlowId = sessionStorage.getItem(flowKey);
        if (!validFlowId(continuation?.flowId) && validFlowId(storedFlowId)) flowId = storedFlowId;
        sessionStorage.setItem(flowKey, flowId);
        sessionStorage.removeItem(handoffKey);
    } catch { /* Storage may be unavailable. */ }
    function renderContinuation() {
        if (!continuation?.question || source !== 'tarot_yes_no_result') return;
        const context = document.getElementById('continuation-context');
        const question = document.getElementById('continuation-question');
        const result = document.getElementById('continuation-result');
        const image = document.getElementById('continuation-card-image');
        const compactQuestion = continuation.question.length > 180 ? `${continuation.question.slice(0, 177).trim()}…` : continuation.question;
        question.textContent = `„${compactQuestion}“`;
        if (continuation.cardName && continuation.answerLabel) {
            result.textContent = `Karta ${continuation.cardName} ukázala odpověď ${continuation.answerLabel}. Tři nové karty rozvinou, co potřebuješ, co si zaslouží pozornost a jaký krok můžeš udělat.`;
        } else {
            result.textContent = 'Jedna karta ukázala směr. Tři nové karty rozvinou, co potřebuješ, co si zaslouží pozornost a jaký krok můžeš udělat.';
        }
        if (continuation.cardImage) {
            image.src = continuation.cardImage;
            image.alt = continuation.cardName ? `Tvoje vytažená karta ${continuation.cardName}` : 'Tvoje vytažená tarotová karta';
            image.hidden = false;
        }
        document.querySelectorAll('[data-reading-cta-label]').forEach(label => { label.textContent = 'Rozvinout mou otázku'; });
        context.hidden = false;
    }
    renderContinuation();
    const questionContext = document.getElementById('question-context');
    function validateQuestion() {
        // Native minlength alone skips values restored from a free reading or draft.
        const field = form.question;
        const short = field.value.length > 0 && field.value.trim().length < field.minLength;
        questionContext.hidden = !short;
        field.setCustomValidity(short ? 'Doplň otázku alespoň na 20 znaků. Mezery na začátku a na konci se nepočítají.' : '');
    }
    validateQuestion();
    form.question.addEventListener('input', () => {
        validateQuestion();
        if (!continuation || form.question.value === continuation.question) return;
        continuation = null;
        const context = document.getElementById('continuation-context');
        const image = document.getElementById('continuation-card-image');
        context.hidden = true;
        image.hidden = true;
        image.removeAttribute('src');
        image.alt = '';
        document.querySelectorAll('[data-reading-cta-label]').forEach(label => { label.textContent = 'Chci svůj výklad'; });
    });
    function csrf() {
        if (!csrfPromise) {
            const controller = new AbortController();
            const timer = setTimeout(() => controller.abort(), 20000);
            csrfPromise = fetch('/api/csrf-token', { credentials: 'same-origin', signal: controller.signal }).then(async response => {
                if (!response.ok) throw new Error('csrf');
                const token = (await response.json())?.csrfToken;
                if (typeof token !== 'string' || !token.trim()) throw new Error('csrf');
                return token;
            }).catch(error => {
                csrfPromise = null;
                if (error.name === 'AbortError') throw new Error('csrf_timeout');
                throw new Error('csrf');
            }).finally(() => clearTimeout(timer));
        }
        return csrfPromise;
    }
    function consentedAcquisition() {
        try {
            const raw = localStorage.getItem('mh_cookie_prefs');
            const allowed = raw ? JSON.parse(raw)?.analytics === true : localStorage.getItem('cookieConsent') === 'accepted';
            if (!allowed) return {};
            const meta = window.MH_ANALYTICS?.getAttributionContext?.()?.metadata;
            if (!meta) return {};
            const origin = String(meta.referrer_host || meta.first_source || '').toLowerCase();
            let channel = 'direct_or_unknown';
            if (/^(?:www\.)?google\.(?:com|cz|sk)$/.test(origin) || origin === 'google') channel = 'google';
            else if (/(?:^|\.)seznam\.cz$/.test(origin) || origin === 'seznam') channel = 'seznam';
            else if (/(?:^|\.)bing\.com$/.test(origin) || origin === 'bing') channel = 'bing';
            else if (/(?:^|\.)(?:facebook\.com|instagram\.com|tiktok\.com)$/.test(origin) || /^(?:facebook|instagram|tiktok)$/.test(origin)) channel = 'social';
            else if (origin) channel = 'other';
            return { acquisition_channel: channel };
        } catch { return {}; }
    }
    function track(eventName, details = {}, { skipServer = false } = {}) {
        const metadata = { product_id: 'relationship_tarot', price: 149, currency: 'CZK', flow_id: flowId, ...details, ...consentedAcquisition() };
        try { window.MH_ANALYTICS?.trackEvent?.(eventName, { source, ...metadata }); } catch { /* non-blocking */ }
        if (skipServer) return;
        void csrf().then(token => fetch('/api/payment/funnel-event', { method: 'POST', keepalive: true, credentials: 'same-origin', headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': token }, body: JSON.stringify({ eventName, source, feature: 'relationship_tarot', planType: 'relationship_tarot', metadata }) })).catch(() => {});
    }
    // Finish the entry-click receipt after navigation so the event cannot be lost on unload.
    try {
        const receiptKey = 'mh_relationship_entry_click';
        const receipt = JSON.parse(sessionStorage.getItem(receiptKey) || 'null');
        sessionStorage.removeItem(receiptKey);
        if (receipt?.source === source && source === 'partner_match_result'
            && receipt.flowId === flowId && receipt.placement === 'synastry_result_next_step'
            && Number.isFinite(receipt.at) && Date.now() >= receipt.at && Date.now() - receipt.at < 5 * 60 * 1000) {
            track('one_time_product_cta_clicked', { funnel_step: 'entry_offer', placement: receipt.placement });
        }
    } catch { /* Optional analytics must never block the order page. */ }
    const returnStatus = params.get('status');
    if (returnStatus !== 'success' && returnStatus !== 'cancel') {
        track('one_time_product_viewed', { funnel_step: 'product_page' });
    }
    form.addEventListener('input', () => track('one_time_form_started', { funnel_step: 'form_start' }), { once: true });
    document.querySelectorAll('[data-reading-cta]').forEach(link => link.addEventListener('click', () => track('one_time_product_cta_clicked', { funnel_step: 'product_to_form', placement: link.dataset.readingCta || 'unknown' })));
    const availability = document.getElementById('availability');
    const retryAvailability = document.getElementById('retry-availability');
    async function checkAvailability() {
        if (returnStatus === 'success' || retryAvailability.disabled || enabled) return;
        retryAvailability.disabled = true;
        availability.textContent = 'Ověřujeme dostupnost výkladu…';
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 10000);
        try {
            const response = await fetch('/api/vztahovy-vyklad/product', { cache: 'no-store', signal: controller.signal });
            if (!response.ok) throw new Error('product');
            const product = await response.json();
            if (product?.enabled === false) {
                availability.textContent = 'Objednávky jsou teď pozastavené. Ukázku si můžeš přečíst kdykoliv.';
            } else {
                if (product?.enabled !== true || product.amount !== 14900 || product.currency !== 'czk') {
                    throw new Error('product');
                }
                enabled = true;
                button.disabled = false;
                availability.textContent = 'Tři karty, jedna otázka. Výklad dostaneš do e-mailu.';
            }
            retryAvailability.hidden = true;
        } catch {
            availability.textContent = 'Dostupnost se nepodařilo ověřit. Zkus to znovu, rozepsaná otázka tu zůstane.';
            retryAvailability.hidden = false;
        } finally {
            clearTimeout(timer);
            retryAvailability.disabled = false;
        }
    }
    retryAvailability.addEventListener('click', () => {
        if (!retryAvailability.hidden) void checkAvailability();
    });
    if (returnStatus !== 'success') void checkAvailability();
    form.addEventListener('submit', async event => {
        event.preventDefault();
        validateQuestion();
        if (!enabled || button.disabled || !form.reportValidity()) return;
        const checkoutPayload = {
            email: form.email.value.trim(),
            question: form.question.value.trim(),
            consent: document.getElementById('consent').checked,
            source,
            flowId
        };
        const controls = Array.from(form.querySelectorAll('input, textarea, select, button'));
        const previousDisabledStates = controls.map(control => control.disabled);
        button.disabled = true;
        controls.forEach(control => { control.disabled = true; });
        error.textContent = '';
        track('one_time_form_submitted', { funnel_step: 'form_submit' });
        let checkoutTimer;
        let checkoutTimedOut = false;
        let csrfAcquired = false;
        try {
            const token = await csrf();
            csrfAcquired = true;
            const controller = new AbortController();
            checkoutTimer = setTimeout(() => { checkoutTimedOut = true; controller.abort(); }, 20000);
            const response = await fetch('/api/vztahovy-vyklad/checkout', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': token },
                body: JSON.stringify(checkoutPayload), signal: controller.signal });
            if (response.status === 403) csrfPromise = null;
            const result = await response.json().catch(() => null);
            if (!response.ok) {
                const failure = new Error('checkout_rejected');
                failure.userMessage = typeof result?.error === 'string' && result.error.trim()
                    ? result.error : 'Platbu se nepodařilo otevřít. Zkus to za chvíli.';
                failure.code = result?.code;
                throw failure;
            }
            let url;
            try { url = new URL(result?.url); } catch { throw new Error('checkout_url'); }
            if (url.protocol !== 'https:' || url.hostname !== 'checkout.stripe.com') throw new Error('checkout_url');
            try {
                sessionStorage.setItem(draftKey, JSON.stringify({
                    ...continuation,
                    question: checkoutPayload.question,
                    email: checkoutPayload.email,
                    flowId,
                    at: Date.now()
                }));
            } catch { /* Checkout is still available without draft recovery. */ }
            location.assign(url.href);
        } catch (failure) {
            if (checkoutTimedOut || failure.message === 'csrf_timeout') {
                error.textContent = 'Příprava platby trvá příliš dlouho. Zkus to znovu se stejnými údaji. Pokud už jsi zaplatil(a), neplať znovu a kontaktuj podporu.';
            } else if (failure.message === 'csrf') {
                error.textContent = 'Platbu se nepodařilo připravit. Zkontroluj připojení a zkus to znovu.';
            } else if (failure.message === 'checkout_url') {
                error.textContent = 'Platební odkaz se nepodařilo ověřit. Zkus to prosím za chvíli.';
            } else {
                error.textContent = failure.userMessage || 'Spojení se přerušilo. Zkontroluj připojení a zkus to znovu se stejnými údaji. Pokud už platba proběhla, kontaktuj podporu.';
            }
            controls.forEach((control, index) => { control.disabled = previousDisabledStates[index]; });
            if (failure.code === 'checkout_session_expired') {
                flowId = createFlowId();
                try {
                    sessionStorage.setItem(flowKey, flowId);
                    sessionStorage.removeItem(draftKey);
                } catch { /* The visible form remains available for a fresh attempt. */ }
            } else if (['checkout_already_completed', 'checkout_payment_pending', 'checkout_session_unavailable', 'checkout_flow_conflict'].includes(failure.code)) {
                button.disabled = true;
            }
            track('one_time_checkout_failed', { funnel_step: 'checkout_create', flow_id: checkoutPayload.flowId }, { skipServer: !csrfAcquired });
        } finally {
            clearTimeout(checkoutTimer);
        }
    });
    let paymentTracked = false;
    let lastPaidResult = null;
    let deliveryPollTimer = null;
    let deliveryPollsRemaining = 4;
    const deliveryMessages = {
        preparing: 'Platba je potvrzená. Výklad se připravuje.',
        provider_accepted: 'Platba je potvrzená. E-mail s výkladem byl předán k odeslání; doručení zatím není potvrzené.',
        delivered: 'Platba je potvrzená a doručení výkladu do e-mailu bylo potvrzeno.',
        delivery_delayed: 'Platba je potvrzená. Doručení e-mailu má zpoždění. Další objednávku nevytvářej.',
        failed: 'Platba je potvrzená, ale doručení výkladu selhalo. Kontaktuj podporu a další objednávku nevytvářej.',
        unavailable: 'Platba je potvrzená. Stav doručení teď nemůžeme ověřit; další objednávku nevytvářej.'
    };
    function scheduleDeliveryCheck(deliveryState) {
        clearTimeout(deliveryPollTimer);
        if (!['preparing', 'provider_accepted', 'delivery_delayed', 'unavailable'].includes(deliveryState) || deliveryPollsRemaining <= 0) return;
        deliveryPollsRemaining -= 1;
        deliveryPollTimer = setTimeout(() => void checkPayment({ automatic: true }), 5000);
    }
    function renderPaidDelivery(result, message, retry) {
        const deliveryState = Object.hasOwn(deliveryMessages, result.deliveryState) ? result.deliveryState : 'unavailable';
        const orderRef = typeof result.orderRef === 'string' && /^[a-z0-9_-]{1,80}$/i.test(result.orderRef) ? result.orderRef : '';
        message.textContent = `${deliveryMessages[deliveryState]}${orderRef ? ` Reference objednávky: ${orderRef}.` : ''}`;
        retry.textContent = 'Zkontrolovat stav znovu';
        retry.hidden = deliveryState === 'delivered';
        scheduleDeliveryCheck(deliveryState);
        lastPaidResult = { status: 'paid', deliveryState, ...(orderRef ? { orderRef } : {}) };
    }
    async function checkPayment({ automatic = false } = {}) {
        const message = document.getElementById('payment-message');
        const retry = document.getElementById('retry-payment');
        clearTimeout(deliveryPollTimer);
        if (!automatic) deliveryPollsRemaining = 4;
        document.getElementById('payment-result').hidden = false;
        document.getElementById('objednavka').hidden = true;
        if (!automatic) message.textContent = 'Ověřujeme platbu. Samotný návrat ze Stripe ji ještě nepotvrzuje.';
        retry.disabled = true;
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 15000);
        try {
            const response = await fetch(`/api/vztahovy-vyklad/checkout-result?session_id=${encodeURIComponent(params.get('session_id') || '')}`, { credentials: 'same-origin', cache: 'no-store', signal: controller.signal });
            if (!response.ok) throw Object.assign(new Error('verify'), { status: response.status });
            const result = await response.json();
            if (result.status === 'paid' && !paymentTracked) {
                const transactionId = params.get('session_id') || '';
                try {
                    window.MH_ANALYTICS?.trackPaymentResult?.('paid', {
                        verified: true,
                        transaction_id: transactionId,
                        product_id: 'relationship_tarot',
                        product_type: 'relationship_tarot',
                        source,
                        feature: 'relationship_tarot'
                    });
                    window.MH_ANALYTICS?.trackPurchaseCompleted?.('relationship_tarot', 149, 'CZK', {
                        verified: true,
                        transaction_id: transactionId,
                        product_type: 'relationship_tarot',
                        source,
                        feature: 'relationship_tarot'
                    });
                } catch { /* Analytics must not affect delivery status. */ }
                try { sessionStorage.removeItem(draftKey); sessionStorage.removeItem(flowKey); } catch { /* optional */ }
                paymentTracked = true;
            }
            if (result.status === 'paid') {
                renderPaidDelivery(result, message, retry);
            } else {
                message.textContent = 'Platba zatím není potvrzená. Ověř stav znovu za chvíli; další objednávku nevytvářej.';
                retry.textContent = 'Ověřit platbu znovu';
                retry.hidden = false;
                scheduleDeliveryCheck('preparing');
            }
        } catch (verificationError) {
            if (lastPaidResult) {
                renderPaidDelivery({ ...lastPaidResult, deliveryState: 'unavailable' }, message, retry);
            } else {
                message.textContent = 'Platbu teď nemůžeme ověřit. To neznamená, že neproběhla. Zkus ověření znovu nebo kontaktuj podporu; zatím neplať podruhé.';
                retry.hidden = false;
                retry.textContent = 'Ověřit platbu znovu';
                if (!verificationError?.status || verificationError.status >= 500) scheduleDeliveryCheck('unavailable');
            }
        }
        finally { clearTimeout(timer); retry.disabled = false; }
    }
    document.getElementById('retry-payment').addEventListener('click', checkPayment);
    if (returnStatus === 'success') {
        document.querySelectorAll('[data-reading-cta]').forEach(link => { link.hidden = true; });
        void checkPayment();
        document.getElementById('payment-result').scrollIntoView();
    }
    if (returnStatus === 'cancel') { error.textContent = 'Platba nebyla dokončená. K otázce se můžeš vrátit, až budeš chtít.'; form.scrollIntoView(); }
})();
