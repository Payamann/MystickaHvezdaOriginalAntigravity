import fs from 'node:fs';
import { getPragueDateKey, getDailyCardIndex, getDailyCardPractice, getDailyCard } from '../../js/utils/daily-tarot.js';
import descriptions from '../../data/generated/tarot-card-hub.js';

const cards = JSON.parse(fs.readFileSync('data/tarot-cards.json', 'utf8'));

test('bundled deck preserves every original image and the date-to-card mapping', () => {
    const names = Object.keys(cards);
    expect(Object.keys(descriptions)).toEqual(names);
    for (const name of names) {
        expect(getDailyCardPractice(name).image).toBe(cards[name].image);
    }
    for (const iso of ['2026-03-29T00:01Z', '2026-10-25T01:01Z', '2026-12-31T23:00Z']) {
        const date = new Date(iso);
        const name = names[getDailyCardIndex(names.length, date)];
        expect(getDailyCard(date)).toMatchObject({
            name, image: cards[name].image, dateKey: getPragueDateKey(date), meaning: descriptions[name].meaning
        });
    }
});

test('daily dates use Prague midnight, including winter and summer offsets', () => {
    expect(getPragueDateKey(new Date('2026-10-14T21:59:59Z'))).toBe('2026-10-14');
    expect(getPragueDateKey(new Date('2026-10-14T22:00:00Z'))).toBe('2026-10-15');
    expect(getPragueDateKey(new Date('2026-12-31T23:00:00Z'))).toBe('2027-01-01');
    expect(getDailyCardIndex(78, new Date('2026-10-14T22:00:00Z'))).toBe(getDailyCardIndex(78, new Date('2026-10-15T18:00:00Z')));
});

test('all 78 named cards have a distinct question and action plus a curated observation', () => {
    const names = Object.keys(cards);
    const practices = names.map(name => getDailyCardPractice(name));
    expect(names).toHaveLength(78);
    expect(new Set(practices.map(practice => practice.question)).size).toBe(78);
    expect(new Set(practices.map(practice => practice.action)).size).toBe(78);
    expect(practices.every(practice => practice.observation && practice.meaning && practice.action)).toBe(true);
});

test('every free draw links to an existing Czech meaning and a small card illustration', () => {
    for (const [name, card] of Object.entries(descriptions)) {
        const slug = name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-');
        expect(fs.existsSync('tarot-vyznam/' + slug + '.html')).toBe(true);
        expect(fs.existsSync(card.image.replace(/\.webp$/, '-360.webp'))).toBe(true);
    }
});
