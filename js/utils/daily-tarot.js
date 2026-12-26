import practices from '../../data/generated/tarot-daily-practice.js';
import descriptions from '../../data/generated/tarot-card-hub.js';
import { getPragueDateKey } from './prague-date.js';

export { getPragueDateKey };

export function getDailyCardIndex(cardCount, date = new Date()) {
    const key = getPragueDateKey(date);
    let hash = 0;
    for (let i = 0; i < key.length; i++) hash = ((hash << 5) - hash + key.charCodeAt(i)) | 0;
    return Math.abs(hash) % cardCount;
}

export function getDailyCardPractice(name) {
    const practice = practices[name];
    if (!practice || !descriptions[name]) throw new Error('Daily card practice unavailable');
    const { image, meaning, interpretation } = descriptions[name];
    return { question: practice[0], action: practice[1], observation: interpretation, meaning, image };
}

// Keep the generated deck order identical to tarot-cards.json so dates stay stable.
export function getDailyCard(date = new Date()) {
    const names = Object.keys(descriptions);
    const name = names[getDailyCardIndex(names.length, date)];
    const practice = getDailyCardPractice(name);
    return { name, practice, image: practice.image, meaning: practice.meaning, dateKey: getPragueDateKey(date) };
}
