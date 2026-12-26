import deck from '../data/generated/tarot-card-hub.js';
import { getDailyCardPractice } from './utils/daily-tarot.js';

const draw = document.getElementById('free-draw');
const names = Object.keys(deck);

if (draw && names.length) {
    const choices = draw.querySelector('.card-row');
    const hint = draw.querySelector('.free-draw-hint');
    const result = document.getElementById('free-result');
    const picture = document.getElementById('free-card-image');
    const detail = document.getElementById('free-card-detail');
    let lastChoice;

    function showReading(event) {
        const button = event.target.closest('button');
        if (!button || choices.hidden) return;
        lastChoice = button;
        const name = names[Math.floor(Math.random() * names.length)];
        const card = getDailyCardPractice(name);
        const slug = name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-');

        picture.hidden = false;
        picture.src = card.image.replace(/\.webp$/, '-360.webp');
        document.getElementById('free-card-name').textContent = name;
        document.getElementById('free-meaning').textContent = card.observation;
        document.getElementById('free-reflection').textContent = card.question;
        document.getElementById('free-action').textContent = card.action;
        detail.href = '/tarot-vyznam/' + slug + '.html';
        detail.textContent = name + ' – podrobný význam';
        choices.hidden = true;
        hint.hidden = true;
        result.hidden = false;
        result.focus({ preventScroll: true });
        result.scrollIntoView({ block: 'nearest' });
        try {
            window.MH_ANALYTICS?.trackFirstValueCompleted?.('tarot', {
                source: 'tarot_free_landing', spread: 'single_card'
            });
        } catch { /* The reading works independently of analytics. */ }
    }

    picture.addEventListener('error', () => { picture.hidden = true; });
    choices.addEventListener('click', showReading);
    document.getElementById('free-reset').addEventListener('click', () => {
        result.hidden = true;
        choices.hidden = false;
        hint.hidden = false;
        lastChoice.focus();
    });
    draw.hidden = false;
    document.getElementById('free-fallback').hidden = true;
}
