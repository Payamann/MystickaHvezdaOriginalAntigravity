import { getDailyCard, getPragueDateKey } from './utils/daily-tarot.js';

(() => {
    const SOURCE = 'tarot_daily_card_widget';
    const FEATURE = 'tarot';
    const PROFILE_SAVE_RETURN_SOURCE = 'tarot_daily_card_profile_save_return';
    const PROFILE_SAVE_INTENT = 'save_daily_card';
    const PROFILE_SAVE_PENDING_KEY = 'mh_pending_tarot_daily_profile_save';

    function slugify(value) {
        return String(value || '')
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '')
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '-')
            .replace(/^-+|-+$/g, '');
    }

    function buildToolUrl(cardName) {
        const url = new URL('/tarot.html', window.location.origin);
        url.searchParams.set('source', SOURCE);
        url.searchParams.set('feature', FEATURE);
        url.searchParams.set('intent', 'daily_card');
        url.searchParams.set('card', cardName);
        return `${url.pathname}${url.search}`;
    }

    function buildDetailUrl(cardName) {
        const url = new URL(`/tarot-vyznam/${slugify(cardName)}.html`, window.location.origin);
        url.searchParams.set('source', SOURCE);
        return `${url.pathname}${url.search}`;
    }

    function buildProfileSignupUrl(cardName) {
        const url = new URL('/prihlaseni.html', window.location.origin);
        const redirectUrl = new URL('/tarot-karta-dne.html', window.location.origin);
        redirectUrl.searchParams.set('source', PROFILE_SAVE_RETURN_SOURCE);
        redirectUrl.searchParams.set('intent', PROFILE_SAVE_INTENT);
        redirectUrl.hash = 'denni-karta';
        url.searchParams.set('mode', 'register');
        url.searchParams.set('redirect', `${redirectUrl.pathname}${redirectUrl.search}${redirectUrl.hash}`);
        url.searchParams.set('source', 'tarot_daily_card_profile_save');
        url.searchParams.set('feature', 'tarot_daily_card_profile_save');
        url.searchParams.set('intent', PROFILE_SAVE_INTENT);
        url.searchParams.set('card', cardName);
        return `${url.pathname}${url.search}`;
    }

    function trackDailyCard(eventName, cardName, extra = {}) {
        try {
            window.MH_ANALYTICS?.trackAction?.(eventName, {
                source: SOURCE,
                feature: FEATURE,
                card: cardName,
                date_key: getPragueDateKey(),
                ...extra
            });
        } catch {
            // Optional telemetry must never interrupt the card or its actions.
        }
    }

    async function trackFirstDailyValue() {
        const metadata = {
            source: SOURCE,
            feature: FEATURE,
            first_value_type: 'tarot_daily_card_result',
            seo_cluster: 'tarot',
            seo_page_type: 'free_tool',
            path: window.location.pathname
        };
        try {
            if (window.MH_ANALYTICS?.trackFirstValueCompleted) {
                window.MH_ANALYTICS.trackFirstValueCompleted(FEATURE, metadata);
            } else {
                window.MH_ANALYTICS?.trackEvent?.('first_value_completed', metadata);
            }
        } catch {
            // Keep the existing first-party funnel independent of GA availability.
        }
        try {
            const csrfToken = await window.getCSRFToken?.();
            if (!csrfToken) return;
            await fetch(`${window.API_CONFIG?.BASE_URL || '/api'}/payment/funnel-event`, {
                method: 'POST', credentials: 'include', keepalive: true,
                headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrfToken },
                body: JSON.stringify({ eventName: 'first_value_completed', source: SOURCE, feature: FEATURE, metadata })
            });
        } catch {
            // Best-effort measurement; never retry by blocking a visitor's action.
        }
    }

    function readPendingProfileSave() {
        try {
            return JSON.parse(sessionStorage.getItem(PROFILE_SAVE_PENDING_KEY) || 'null');
        } catch {
            return null;
        }
    }

    function rememberProfileSaveIntent(card) {
        try {
            sessionStorage.setItem(PROFILE_SAVE_PENDING_KEY, JSON.stringify({
                dateKey: card.dateKey,
                card: card.name
            }));
        } catch {
            // Session storage can be unavailable in strict browser modes.
        }
    }

    function clearProfileSaveIntent() {
        try {
            sessionStorage.removeItem(PROFILE_SAVE_PENDING_KEY);
        } catch {
            // Nothing to clear if storage is unavailable.
        }
    }

    function dailyAdvice(card) {
        return `Konkrétní krok: ${card.practice.action}`;
    }

    function isProfileSaveReturn() {
        const params = new URLSearchParams(window.location.search);
        return params.get('source') === PROFILE_SAVE_RETURN_SOURCE
            || params.get('intent') === PROFILE_SAVE_INTENT;
    }

    function shouldAutoSaveProfileReturn(card) {
        // A return URL can be bookmarked or refreshed after the original save.
        const pending = readPendingProfileSave();
        return pending?.dateKey === card.dateKey && pending.card === card.name;
    }

    function buildProfileReadingPayload(card) {
        return {
            spreadType: 'Tarot karta dne',
            source: SOURCE,
            dateKey: card.dateKey,
            cards: [{
                name: card.name,
                position: 'Karta dne',
                meaning: card.meaning || ''
            }],
            response: `${card.practice.observation}\n\n${card.practice.question}\n\n${dailyAdvice(card)}`
        };
    }

    function wrapCanvasText(ctx, text, maxWidth) {
        if (window.MH_SHARE_IMAGE?.wrapText) {
            return window.MH_SHARE_IMAGE.wrapText(ctx, text, maxWidth);
        }

        const words = String(text || '').split(/\s+/).filter(Boolean);
        const lines = [];
        let current = '';

        words.forEach((word) => {
            const test = current ? `${current} ${word}` : word;
            if (ctx.measureText(test).width <= maxWidth) {
                current = test;
            } else {
                if (current) lines.push(current);
                current = word;
            }
        });

        if (current) lines.push(current);
        return lines;
    }

    function drawCenteredLines(ctx, lines, x, y, lineHeight, maxLines = lines.length, maxWidth = Infinity) {
        if (window.MH_SHARE_IMAGE?.drawCenteredLines) {
            return window.MH_SHARE_IMAGE.drawCenteredLines(ctx, lines, x, y, lineHeight, maxLines, maxWidth);
        }

        lines.slice(0, maxLines).forEach((line, index) => {
            ctx.fillText(line, x, y + index * lineHeight);
        });
        return y + Math.min(lines.length, maxLines) * lineHeight;
    }

    function loadCanvasImage(src) {
        return new Promise((resolve, reject) => {
            const image = new Image();
            image.onload = () => resolve(image);
            image.onerror = () => reject(new Error(`Image failed: ${src}`));
            image.src = src;
        });
    }

    function drawImageContain(ctx, image, x, y, width, height) {
        const ratio = Math.min(width / image.naturalWidth, height / image.naturalHeight);
        const drawWidth = image.naturalWidth * ratio;
        const drawHeight = image.naturalHeight * ratio;
        const drawX = x + (width - drawWidth) / 2;
        const drawY = y + (height - drawHeight) / 2;
        ctx.drawImage(image, drawX, drawY, drawWidth, drawHeight);
    }

    async function drawDailyTarotResultCard(card) {
        const canvas = document.createElement('canvas');
        canvas.width = 1080;
        canvas.height = 1350;
        const ctx = canvas.getContext('2d');
        const centerX = canvas.width / 2;
        if (window.MH_SHARE_IMAGE?.drawBrandBackground) {
            await window.MH_SHARE_IMAGE.drawBrandBackground(ctx, canvas);
        } else {
            ctx.fillStyle = '#0b1929';
            ctx.fillRect(0, 0, canvas.width, canvas.height);
        }

        ctx.fillStyle = '#d0b17c';
        ctx.font = '700 48px Cinzel, Georgia, serif';
        ctx.fillText('TAROT KARTA DNE', centerX, 224);

        ctx.fillStyle = 'rgba(233,227,215,0.72)';
        ctx.font = '500 30px Inter, Arial, sans-serif';
        ctx.fillText(card.dateKey, centerX, 272);

        let cardImage = null;
        try {
            cardImage = await loadCanvasImage(card.image || 'img/tarot-v2/tarot_card_back.webp');
        } catch (error) {
            console.warn('[Tarot karta dne] Image export fallback:', error.message);
        }

        const cardBox = { x: 362, y: 310, width: 356, height: 460 };
        ctx.fillStyle = 'rgba(189,155,101,0.12)';
        ctx.fillRect(cardBox.x - 18, cardBox.y - 18, cardBox.width + 36, cardBox.height + 36);
        ctx.strokeStyle = 'rgba(189,155,101,0.58)';
        ctx.lineWidth = 3;
        ctx.strokeRect(cardBox.x - 18, cardBox.y - 18, cardBox.width + 36, cardBox.height + 36);
        if (cardImage) {
            drawImageContain(ctx, cardImage, cardBox.x, cardBox.y, cardBox.width, cardBox.height);
        } else {
            ctx.fillStyle = 'rgba(255,255,255,0.08)';
            ctx.fillRect(cardBox.x, cardBox.y, cardBox.width, cardBox.height);
        }

        ctx.fillStyle = '#e9e3d7';
        ctx.font = '700 54px Cinzel, Georgia, serif';
        ctx.fillText(String(card.name || ''), centerX, 838, 820);

        ctx.fillStyle = '#e9e3d7';
        ctx.font = '500 32px Inter, Arial, sans-serif';
        const meaning = card.meaning || 'Symbol pro dnešní energii.';
        const meaningBottomY = drawCenteredLines(ctx, wrapCanvasText(ctx, meaning, 820), centerX, 915, 40, 2, 820);

        ctx.fillStyle = 'rgba(189,155,101,0.88)';
        ctx.fillRect(180, meaningBottomY + 18, 720, 3);

        ctx.fillStyle = 'rgba(233,227,215,0.8)';
        ctx.font = '500 29px Inter, Arial, sans-serif';
        drawCenteredLines(ctx, wrapCanvasText(ctx, dailyAdvice(card), 820), centerX, meaningBottomY + 58, 36, 3, 820);

        ctx.fillStyle = 'rgba(233,227,215,0.78)';
        ctx.font = '500 30px Inter, Arial, sans-serif';
        ctx.fillText('mystickahvezda.cz/tarot-karta-dne.html', centerX, 1244);
        ctx.fillStyle = 'rgba(208,177,124,0.94)';
        ctx.font = '600 26px Inter, Arial, sans-serif';
        ctx.fillText('Ulož si dnešní symbol nebo ho pošli někomu, kdo ho potřebuje.', centerX, 1282);

        return canvas;
    }

    async function saveDailyCardImage(saveButton, card) {
        if (!card) return;

        const previousText = saveButton.textContent;
        saveButton.disabled = true;
        saveButton.textContent = 'Připravuji obrázek...';

        try {
            const canvas = await drawDailyTarotResultCard(card);
            const fileName = `tarot-karta-dne-${slugify(card.name)}-${card.dateKey}.png`;

            if (window.MH_SHARE_IMAGE?.shareOrDownload) {
                const outcome = await window.MH_SHARE_IMAGE.shareOrDownload({
                    canvas,
                    fileName,
                    shareTitle: `Tarot karta dne: ${card.name}`,
                    shareText: `Moje karta dne je ${card.name}. Podívej se na kartu dne na mystickahvezda.cz.`,
                    eventBase: 'tarot_daily_card_image',
                    metadata: {
                        source: SOURCE,
                        feature: FEATURE,
                        card: card.name,
                        date_key: card.dateKey
                    }
                });
                if (outcome === 'cancelled') {
                    saveButton.textContent = previousText;
                } else {
                    saveButton.textContent = outcome === 'shared' ? 'Sdíleno' : 'Obrázek uložen';
                }
            } else {
                const link = document.createElement('a');
                link.download = fileName;
                link.href = canvas.toDataURL('image/png');
                link.click();
                saveButton.textContent = 'Obrázek uložen';
                trackDailyCard('tarot_daily_card_image_saved', card.name, { format: 'png', date_key: card.dateKey });
            }
        } catch (error) {
            console.warn('[Tarot karta dne] Save image failed:', error.message);
            saveButton.textContent = 'Zkusit znovu';
        } finally {
            setTimeout(() => {
                saveButton.disabled = false;
                saveButton.textContent = previousText;
            }, 1400);
        }
    }


    function setupShareButton(shareButton, cardName, card) {
        if (!shareButton) return;

        const manual = document.getElementById('tarot-share-manual');
        if (manual) {
            manual.hidden = true;
            manual.value = '';
        }
        shareButton.hidden = false;
        shareButton.textContent = 'Sdílet kartu';
        shareButton.onclick = async () => {
            const text = `Moje karta dne je ${cardName}. ${card.practice.observation}`;
            const shareUrl = new URL('/tarot-karta-dne.html#denni-karta', window.location.origin);
            if (manual) manual.hidden = true;

            try {
                if (typeof navigator.share === 'function') {
                    await navigator.share({
                        title: `Tarot karta dne: ${cardName}`,
                        text,
                        url: shareUrl.toString()
                    });
                    trackDailyCard('tarot_daily_card_shared', cardName, { date_key: card.dateKey });
                    return;
                } else if (navigator.clipboard?.writeText) {
                    await navigator.clipboard.writeText(`${text} ${shareUrl}`);
                    trackDailyCard('tarot_daily_card_copied', cardName, { date_key: card.dateKey });
                    if (window.__lastTarotDailyShareResult !== card) return;
                    shareButton.textContent = 'Zkopírováno';
                    setTimeout(() => { shareButton.textContent = 'Sdílet kartu'; }, 1800);
                    return;
                }
            } catch (error) {
                if (error.name === 'AbortError') return;
            }
            if (manual && window.__lastTarotDailyShareResult === card) {
                manual.value = `${text} ${shareUrl}`;
                manual.hidden = false;
                manual.focus();
                manual.select();
                shareButton.textContent = 'Zkopíruj text níže';
            }
        };
    }

    function setupSaveImageButton(saveButton, card) {
        if (!saveButton) return;

        saveButton.hidden = false;
        saveButton.onclick = () => saveDailyCardImage(saveButton, card);
    }

    async function saveCardToProfile(profileButton, card, options = {}) {
        const isCurrent = () => window.__lastTarotDailyShareResult === card;
        if (!isCurrent()) return false;
        const auth = window.Auth;
        const isAutoSave = options.auto === true;

        if (!auth?.isLoggedIn?.()) {
            if (isAutoSave) {
                trackDailyCard('tarot_daily_card_profile_auto_save_waiting', card.name);
                return false;
            }

            rememberProfileSaveIntent(card);
            trackDailyCard('tarot_daily_card_profile_signup_clicked', card.name);
            window.location.href = buildProfileSignupUrl(card.name);
            return false;
        }

        if (typeof auth.saveReading !== 'function') {
            trackDailyCard('tarot_daily_card_profile_save_unavailable', card.name);
            if (!isAutoSave) window.location.href = '/profil.html';
            return false;
        }

        if (profileButton.dataset.saving === 'true' || profileButton.dataset.saved === 'true') {
            return false;
        }

        const previousText = profileButton.textContent;
        profileButton.dataset.saving = 'true';
        profileButton.disabled = true;
        profileButton.textContent = isAutoSave ? 'Dokončuji uložení...' : 'Ukládám...';

        try {
            const savedReading = await auth.saveReading('tarot', buildProfileReadingPayload(card));
            if (!isCurrent()) return false;
            if (!savedReading) {
                profileButton.textContent = 'Zkusit znovu';
                trackDailyCard('tarot_daily_card_profile_save_failed', card.name, {
                    save_trigger: isAutoSave ? 'post_signup_return' : 'manual'
                });
                return false;
            }

            clearProfileSaveIntent();
            window.__lastTarotDailySavedReading = savedReading;
            profileButton.dataset.saved = 'true';
            profileButton.textContent = 'Uloženo v profilu';
            auth.showToast?.(
                'Karta dne je uložená',
                'Najdete ji v profilu mezi svými výklady.',
                'success'
            );
            trackDailyCard('tarot_daily_card_profile_saved', card.name, {
                reading_id: savedReading.id || savedReading._id || null,
                save_trigger: isAutoSave ? 'post_signup_return' : 'manual'
            });
            return true;
        } catch (error) {
            console.warn('[Tarot karta dne] Profile save failed:', error.message);
            if (!isCurrent()) return false;
            profileButton.textContent = 'Zkusit znovu';
            trackDailyCard('tarot_daily_card_profile_save_failed', card.name, {
                save_trigger: isAutoSave ? 'post_signup_return' : 'manual'
            });
            return false;
        } finally {
            if (isCurrent()) delete profileButton.dataset.saving;
            setTimeout(() => {
                if (!isCurrent() || profileButton.dataset.saved === 'true') return;
                profileButton.disabled = false;
                if (profileButton.textContent !== 'Uloženo v profilu') {
                    profileButton.textContent = previousText || (isProfileSaveReturn() ? 'Dokončit uložení' : 'Uložit do profilu');
                }
            }, 1600);
        }
    }

    function setupProfileSaveButton(profileButton, card, options = {}) {
        if (!profileButton) return;

        const autoSave = options.autoSave && shouldAutoSaveProfileReturn(card);
        const defaultText = window.Auth?.isLoggedIn?.()
            ? (autoSave ? 'Dokončit uložení' : 'Uložit do profilu')
            : 'Uložit do profilu zdarma';
        profileButton.hidden = false;
        profileButton.textContent = defaultText;
        profileButton.onclick = () => saveCardToProfile(profileButton, card);

        if (autoSave) {
            window.setTimeout(() => {
                saveCardToProfile(profileButton, card, { auto: true });
            }, 0);
        }
    }

    function revealCard(card, elements, options = {}) {
        elements.result.dataset.state = 'revealed';
        const horoscopeBridge = document.querySelector('.mh-email-bridge[data-analytics-source="tarot_daily_card_result"]');
        if (horoscopeBridge) horoscopeBridge.hidden = false;
        elements.image.src = card.image || 'img/tarot-v2/tarot_card_back.webp';
        elements.image.alt = `Tarot karta dne: ${card.name}`;
        elements.date.textContent = `Karta pro ${card.dateKey}`;
        elements.name.textContent = card.name;
        elements.meaning.textContent = card.practice.observation;
        if (elements.question) {
            elements.question.textContent = card.practice.question;
            elements.question.hidden = false;
        }
        elements.advice.textContent = dailyAdvice(card);
        elements.fullReading.href = buildToolUrl(card.name);
        elements.detail.href = buildDetailUrl(card.name);
        elements.button.textContent = 'Zobrazit znovu dnešní kartu';
        window.__lastTarotDailyShareResult = card;
        setupProfileSaveButton(elements.profileSave, card, { autoSave: options.autoSave === true });
        setupSaveImageButton(elements.saveImage, card);
        setupShareButton(elements.share, card.name, card);
        trackDailyCard('tarot_daily_card_revealed', card.name, {
            reveal_reason: options.reason || 'manual'
        });
    }

    function initDailyTarotCard() {
        const elements = {
            button: document.getElementById('tarot-daily-reveal'),
            result: document.getElementById('tarot-daily-card-result'),
            image: document.getElementById('tarot-daily-card-image'),
            date: document.getElementById('tarot-daily-date'),
            name: document.getElementById('tarot-daily-card-name'),
            meaning: document.getElementById('tarot-daily-card-meaning'),
            question: document.getElementById('tarot-daily-card-question'),
            advice: document.getElementById('tarot-daily-card-advice'),
            fullReading: document.getElementById('tarot-daily-full-reading'),
            detail: document.getElementById('tarot-daily-card-detail'),
            profileSave: document.getElementById('tarot-daily-save-profile'),
            saveImage: document.getElementById('tarot-daily-save-image'),
            share: document.getElementById('tarot-daily-share')
        };

        if (!elements.button || !elements.result || !elements.image) return;

        const primary = document.querySelector('[data-analytics-cta="tarot_daily_card_landing_primary"]');
        let revealedDate = '';
        function reveal(reason) {
            const card = getDailyCard();
            if (revealedDate !== card.dateKey) {
                revealedDate = card.dateKey;
                if (elements.profileSave) {
                    delete elements.profileSave.dataset.saved;
                    delete elements.profileSave.dataset.saving;
                    elements.profileSave.disabled = false;
                }
                window.__lastTarotDailySavedReading = null;
                revealCard(card, elements, { reason, autoSave: reason === 'profile_save_return' });
                if (reason === 'manual') void trackFirstDailyValue();
            }
            // Let the browser finish activating the anchor before moving keyboard focus.
            requestAnimationFrame(() => {
                elements.result.focus({ preventScroll: true });
                elements.result.scrollIntoView({ block: 'start' });
            });
        }
        elements.button.addEventListener('click', () => void reveal('manual'));
        primary?.addEventListener('click', event => {
            if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || event.button > 0) return;
            event.preventDefault();
            reveal('manual');
        });
        if (isProfileSaveReturn()) void reveal('profile_save_return');
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', initDailyTarotCard);
    } else {
        initDailyTarotCard();
    }
})();
