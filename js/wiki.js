/**
 * Wikipedia API client and word-association selector (JA / EN).
 * Follows Wikimedia API etiquette: batched requests, bounded caches, deduplication, and 429 handling.
 */

import { getWikiApi, LANG_CONFIG } from './config.js';

const PAGE_CACHE_LIMIT = 150;
const SUMMARY_CACHE_LIMIT = 400;
const SEARCH_CACHE_LIMIT = 100;

function setBounded(map, key, value, limit) {
    if (map.has(key)) map.delete(key);
    map.set(key, value);
    if (map.size > limit) {
        const oldestKey = map.keys().next().value;
        map.delete(oldestKey);
    }
}

export function formatDisplayWord(title) {
    return title.replace(/\s*\([^)]*\)$/, '').trim() || title;
}

export function cleanExtract(text, lang = 'ja', maxLen = null) {
    if (!text) return '';
    const limit = maxLen || (lang === 'en' ? 140 : 88);
    let s = text.replace(/\s+/g, ' ').trim();
    if (lang === 'ja') {
        s = s.replace(/（[^）]{1,40}）/g, (m) => (m.length > 18 ? '' : m)).trim();
        const firstPeriod = s.indexOf('。');
        if (firstPeriod > 10 && firstPeriod <= limit) {
            return s.slice(0, firstPeriod + 1);
        }
    } else {
        s = s.replace(/\([^)]{1,60}\)/g, (m) => (m.length > 24 ? '' : m)).replace(/\s+/g, ' ').trim();
        const firstPeriod = s.indexOf('. ');
        if (firstPeriod > 20 && firstPeriod <= limit) {
            return s.slice(0, firstPeriod + 1);
        }
    }
    return s.length > limit ? s.slice(0, limit - 1) + '…' : s;
}

function shuffleArray(arr) {
    const copy = arr.slice();
    for (let i = copy.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
}

export function createWikiClient(initialLang = 'ja') {
    let lang = initialLang === 'en' ? 'en' : 'ja';

    const pageCache = new Map();
    const pendingPages = new Map();
    const summaryCache = new Map();
    const searchCache = new Map();
    const recentTitles = { ja: [], en: [] };
    const randomPools = { ja: [], en: [] };
    const refilling = { ja: false, en: false };

    const cfg = () => LANG_CONFIG[lang] || LANG_CONFIG.ja;
    const ck = (key) => `${lang}:${key}`;

    function isValidTitle(title, selfTitle, selfDisplay, targetLang = lang) {
        if (!title) return false;
        if (title.toLowerCase() === selfTitle.toLowerCase()) return false;
        const c = LANG_CONFIG[targetLang] || LANG_CONFIG.ja;
        if (c.stopTitles.has(title)) return false;
        if (c.noiseTitleRe.test(title)) return false;
        const display = formatDisplayWord(title);
        if (!display || display.toLowerCase() === selfDisplay.toLowerCase()) return false;
        if (c.stopTitles.has(display)) return false;
        if (display.length < 1 || display.length > c.maxDisplayLen) return false;
        if (/^[0-9０-９\-ー・\s]+$/.test(display)) return false;
        return true;
    }

    async function fetchWikiJson(params, signal, targetLang = lang) {
        const url = new URL(getWikiApi(targetLang));
        url.searchParams.set('format', 'json');
        url.searchParams.set('origin', '*');
        for (const [k, v] of Object.entries(params)) {
            url.searchParams.set(k, String(v));
        }
        const res = await fetch(url.toString(), { signal });
        if (res.status === 429) {
            const err = new Error('RATE_LIMIT');
            err.code = 429;
            throw err;
        }
        if (!res.ok) {
            throw new Error(`HTTP ${res.status}`);
        }
        return res.json();
    }

    async function refillRandomPool(targetLang = lang) {
        if (refilling[targetLang]) return;
        refilling[targetLang] = true;
        try {
            const c = LANG_CONFIG[targetLang] || LANG_CONFIG.ja;
            const data = await fetchWikiJson({
                action: 'query',
                list: 'random',
                rnnamespace: 0,
                rnlimit: 20
            }, undefined, targetLang);
            const list = Array.isArray(data?.query?.random) ? data.query.random : [];
            const pool = randomPools[targetLang];
            const recent = recentTitles[targetLang];
            for (const item of list) {
                const t = item.title;
                if (!t || t.length < c.minRandomLen || t.length > c.maxRandomLen) continue;
                if (c.stopTitles.has(t) || c.noiseTitleRe.test(t) || c.randomNoiseRe.test(t)) continue;
                if (recent.includes(t) || pool.includes(t)) continue;
                pool.push(t);
            }
        } catch {
            // Fall back to seed words on network/API failure
        } finally {
            refilling[targetLang] = false;
        }
    }

    function recordRecent(title) {
        const list = recentTitles[lang];
        list.push(title);
        if (list.length > 80) list.shift();
    }

    function scoreTitle(title) {
        const display = formatDisplayWord(title);
        let s = 10;
        if (lang === 'ja') {
            if (display.length >= 2 && display.length <= 5) s += 10;
            else if (display.length <= 7) s += 5;
            else s -= 4;
        } else {
            if (display.length >= 3 && display.length <= 12) s += 10;
            else if (display.length <= 16) s += 5;
            else s -= 4;
        }

        if (title !== display) s -= 4;

        const list = recentTitles[lang];
        const recentIdx = list.lastIndexOf(title);
        if (recentIdx !== -1) {
            const dist = list.length - recentIdx;
            if (dist <= 10) s -= 50;
            else if (dist <= 25) s -= 24;
        }

        s += Math.random() * 14;
        return s;
    }

    // Reject with AbortError when the caller's signal fires, without cancelling the shared request
    function withAbort(promise, signal) {
        if (!signal) return promise;
        return new Promise((resolve, reject) => {
            const abortError = () => new DOMException('Aborted', 'AbortError');
            if (signal.aborted) {
                reject(abortError());
                return;
            }
            const onAbort = () => reject(abortError());
            signal.addEventListener('abort', onAbort, { once: true });
            promise.then(
                (val) => {
                    signal.removeEventListener('abort', onAbort);
                    resolve(val);
                },
                (err) => {
                    signal.removeEventListener('abort', onAbort);
                    reject(err);
                }
            );
        });
    }

    async function fetchPageData(queryTitle, signal) {
        const cacheKey = ck(queryTitle);
        if (pageCache.has(cacheKey)) return pageCache.get(cacheKey);
        if (pendingPages.has(cacheKey)) return withAbort(pendingPages.get(cacheKey), signal);

        const reqLang = lang;
        const c = LANG_CONFIG[reqLang] || LANG_CONFIG.ja;

        // The request is shared by hover prefetch and navigation, so it is never tied to a single caller's signal
        const promise = (async () => {
            const data = await fetchWikiJson({
                action: 'query',
                redirects: 1,
                titles: queryTitle,
                prop: 'extracts|links|categories',
                exintro: 1,
                explaintext: 1,
                exchars: reqLang === 'en' ? 720 : 520,
                plnamespace: 0,
                pllimit: 300,
                clshow: '!hidden',
                cllimit: 12,
                list: 'search',
                srsearch: queryTitle,
                srnamespace: 0,
                srlimit: 32
            }, undefined, reqLang);

            const pages = data?.query?.pages;
            if (!pages) return null;
            const page = Object.values(pages)[0];
            if (!page || page.missing !== undefined) return null;

            const canonicalTitle = page.title;
            const display = formatDisplayWord(canonicalTitle);
            const rawExtract = page.extract || '';
            const rawLower = rawExtract.toLowerCase();
            const extract = cleanExtract(rawExtract, reqLang);

            if (extract) {
                setBounded(summaryCache, `${reqLang}:${canonicalTitle}`, extract, SUMMARY_CACHE_LIMIT);
            }

            const core = [];
            const links = [];
            const leaps = [];
            const cats = [];

            const pageLinkSet = new Set();
            if (Array.isArray(page.links)) {
                for (const item of page.links) {
                    const t = item.title;
                    if (!isValidTitle(t, canonicalTitle, display, reqLang)) continue;
                    pageLinkSet.add(t);
                    const d = formatDisplayWord(t);
                    const appearsInIntro = reqLang === 'en'
                        ? rawLower.includes(d.toLowerCase())
                        : rawExtract.includes(d);
                    if (rawExtract && appearsInIntro) {
                        core.push({ title: t, display: d, rel: 'core', rankBoost: 20 });
                    }
                }
            }

            const searchHits = Array.isArray(data?.query?.search) ? data.query.search : [];
            searchHits.forEach((hit, idx) => {
                const t = hit.title;
                if (!isValidTitle(t, canonicalTitle, display, reqLang)) return;
                const d = formatDisplayWord(t);
                const isDirectLink = pageLinkSet.has(t);

                if (idx < 14 || isDirectLink) {
                    const rankBoost = Math.max(0, 18 - idx) + (isDirectLink ? 10 : 0);
                    links.push({ title: t, display: d, rel: 'link', rankBoost });
                } else {
                    const rankBoost = Math.max(0, 12 - (idx - 14) * 0.5);
                    leaps.push({ title: t, display: d, rel: 'leap', rankBoost });
                }
            });

            if (links.length < 8 && pageLinkSet.size > 0) {
                for (const t of shuffleArray(Array.from(pageLinkSet)).slice(0, 20)) {
                    const d = formatDisplayWord(t);
                    const inIntro = reqLang === 'en' ? rawLower.includes(d.toLowerCase()) : rawExtract.includes(d);
                    if (!inIntro) {
                        links.push({ title: t, display: d, rel: 'link', rankBoost: 2 });
                    }
                }
            }

            if (Array.isArray(page.categories)) {
                for (const item of page.categories) {
                    const rawCat = (item.title || '').replace(/^Category:/i, '').trim();
                    if (!rawCat || c.noiseCatRe.test(rawCat)) continue;
                    if (!isValidTitle(rawCat, canonicalTitle, display, reqLang)) continue;
                    cats.push({ title: rawCat, display: formatDisplayWord(rawCat), rel: 'cat', rankBoost: 8 });
                }
            }

            const result = {
                lang: reqLang,
                title: canonicalTitle,
                display,
                extract,
                candidates: { core, links, leaps, cats }
            };

            setBounded(pageCache, `${reqLang}:${canonicalTitle}`, result, PAGE_CACHE_LIMIT);
            if (queryTitle !== canonicalTitle) {
                setBounded(pageCache, cacheKey, result, PAGE_CACHE_LIMIT);
            }
            return result;
        })();

        pendingPages.set(cacheKey, promise);
        const cleanup = () => pendingPages.delete(cacheKey);
        promise.then(cleanup, cleanup);
        return withAbort(promise, signal);
    }

    function pickBalancedNodes(pageData, targetCount, avoidTitles = null) {
        const { title, display, candidates } = pageData;
        const quotas = { core: 4, link: 6, leap: 4, cat: 2 };

        const scoreItem = c => {
            let s = scoreTitle(c.title) + (c.rankBoost || 0);
            if (avoidTitles && avoidTitles.has(c.title)) s -= 26;
            return { ...c, score: s };
        };
        const buckets = {
            core: candidates.core.map(scoreItem).sort((a, b) => b.score - a.score),
            link: candidates.links.map(scoreItem).sort((a, b) => b.score - a.score),
            leap: candidates.leaps.map(scoreItem).sort((a, b) => b.score - a.score),
            cat:  candidates.cats.map(scoreItem).sort((a, b) => b.score - a.score)
        };

        const picked = [];
        const usedTitles = new Set([title.toLowerCase()]);
        const usedDisplays = new Set([display.toLowerCase()]);

        function tryPick(item) {
            const tl = item.title.toLowerCase();
            const dl = item.display.toLowerCase();
            if (usedTitles.has(tl) || usedDisplays.has(dl)) return false;
            usedTitles.add(tl);
            usedDisplays.add(dl);
            picked.push({
                title: item.title,
                word: item.display,
                rel: item.rel,
                meaning: summaryCache.get(ck(item.title)) || ''
            });
            return true;
        }

        const relOrder = ['core', 'link', 'leap', 'cat'];
        const counts = { core: 0, link: 0, leap: 0, cat: 0 };
        let progressed = true;

        while (picked.length < targetCount && progressed) {
            progressed = false;
            for (const rel of relOrder) {
                if (picked.length >= targetCount) break;
                const list = buckets[rel];
                if (!list.length || counts[rel] >= quotas[rel]) continue;
                while (list.length) {
                    const cand = list.shift();
                    if (tryPick(cand)) {
                        counts[rel]++;
                        progressed = true;
                        break;
                    }
                }
            }
        }

        if (picked.length < targetCount) {
            const leftovers = shuffleArray([
                ...buckets.core,
                ...buckets.link,
                ...buckets.leap,
                ...buckets.cat
            ]).sort((a, b) => b.score - a.score);
            for (const cand of leftovers) {
                if (picked.length >= targetCount) break;
                tryPick(cand);
            }
        }

        return picked;
    }

    async function fetchSummariesBatch(titles, signal) {
        const reqLang = lang;
        const missing = titles.filter(t => !summaryCache.has(`${reqLang}:${t}`));
        if (missing.length === 0) return new Map();

        const data = await fetchWikiJson({
            action: 'query',
            redirects: 1,
            titles: missing.slice(0, 20).join('|'),
            prop: 'extracts',
            exintro: 1,
            explaintext: 1,
            exchars: reqLang === 'en' ? 160 : 110,
            exlimit: 20
        }, signal, reqLang);

        const redirectMap = new Map();
        if (Array.isArray(data?.query?.redirects)) {
            for (const r of data.query.redirects) {
                redirectMap.set(r.to, r.from);
            }
        }

        const updated = new Map();
        const pages = data?.query?.pages || {};
        for (const p of Object.values(pages)) {
            if (!p || p.missing !== undefined || !p.extract) continue;
            const clean = cleanExtract(p.extract, reqLang, reqLang === 'en' ? 120 : 78);
            if (!clean) continue;
            setBounded(summaryCache, `${reqLang}:${p.title}`, clean, SUMMARY_CACHE_LIMIT);
            updated.set(p.title, clean);
            const fromTitle = redirectMap.get(p.title);
            if (fromTitle) {
                setBounded(summaryCache, `${reqLang}:${fromTitle}`, clean, SUMMARY_CACHE_LIMIT);
                updated.set(fromTitle, clean);
            }
        }
        return updated;
    }

    async function searchCandidates(query, signal) {
        const q = query.trim();
        if (!q) return [];
        const reqLang = lang;
        const cacheKey = `${reqLang}:${q}`;
        if (searchCache.has(cacheKey)) return searchCache.get(cacheKey);

        try {
            const c = LANG_CONFIG[reqLang] || LANG_CONFIG.ja;
            const data = await fetchWikiJson({
                action: 'opensearch',
                search: q,
                limit: 6,
                namespace: 0
            }, signal, reqLang);

            const titles = Array.isArray(data?.[1]) ? data[1] : [];
            const descs = Array.isArray(data?.[2]) ? data[2] : [];
            const results = titles
                .filter(t => !c.noiseTitleRe.test(t))
                .map((title, i) => ({
                    title,
                    word: formatDisplayWord(title),
                    meaning: cleanExtract(descs[i] || summaryCache.get(`${reqLang}:${title}`) || '', reqLang, reqLang === 'en' ? 90 : 64)
                }));

            setBounded(searchCache, cacheKey, results, SEARCH_CACHE_LIMIT);
            return results;
        } catch (err) {
            if (err.name === 'AbortError') return null;
            return [];
        }
    }

    function pickRandomWord() {
        const pool = randomPools[lang];
        if (pool.length <= 3) {
            refillRandomPool(lang);
        }
        if (pool.length > 0 && Math.random() < 0.72) {
            return pool.shift();
        }
        const seeds = cfg().seedWords;
        const recent = recentTitles[lang].slice(-10);
        const available = seeds.filter(w => !recent.includes(w));
        const fallbackPool = available.length > 0 ? available : seeds;
        return fallbackPool[Math.floor(Math.random() * fallbackPool.length)];
    }

    return {
        getLang: () => lang,
        setLang: (nextLang) => { lang = nextLang === 'en' ? 'en' : 'ja'; },
        fetchPageData,
        pickBalancedNodes,
        fetchSummariesBatch,
        searchCandidates,
        pickRandomWord,
        refillRandomPool,
        recordRecent,
        hasCachedPage: (title) => pageCache.has(ck(title)) || pendingPages.has(ck(title)),
        getCachedSummary: (title) => summaryCache.get(ck(title)) || ''
    };
}
