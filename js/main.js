/**
 * Kotonoha Trip — Application entrypoint.
 */

import { createSoundEngine } from './sound.js';
import { createWikiClient, formatDisplayWord } from './wiki.js';
import { createCanvasStage } from './canvas.js';
import { createUIController } from './ui.js';
import {
    detectInitialLang,
    saveLangPreference,
    getMessages,
    applyStaticTranslations
} from './i18n.js';

const canvas = document.getElementById('trip-canvas');
const searchInput = document.getElementById('word-search');
const searchClear = document.getElementById('search-clear');
const searchButton = document.getElementById('search-button');
const randomBtn = document.getElementById('random-btn');
const shareBtn = document.getElementById('share-btn');
const langBtn = document.getElementById('lang-btn');
const soundBtn = document.getElementById('sound-btn');

const SOUND_STORAGE_KEY = 'kotonoha_sound';
let currentLang = detectInitialLang();

const sound = createSoundEngine();
const wiki = createWikiClient(currentLang);
const stage = createCanvasStage(canvas);
const ui = createUIController({
    getLang: () => currentLang,
    onSelectHistory: (title, idx) => diveTo(title, { historyIndex: idx }),
    onSelectSuggestion: (item) => {
        searchInput.value = '';
        searchClear.classList.add('hidden');
        ui.renderSuggestions([]);
        searchInput.blur();
        diveTo(item.title, { isNewSearch: true });
    }
});

let diveSeq = 0;
let activeDiveController = null;
let activeSuggestController = null;
let suggestTimer = null;
let prefetchTimer = null;
let longPressTimer = null;
let suppressNextClick = false;
let touchStartPos = null;

function syncSoundUI(enabled) {
    sound.setEnabled(enabled);
    soundBtn.classList.toggle('active', enabled);
    soundBtn.setAttribute('aria-pressed', String(enabled));
    soundBtn.querySelector('.icon-sound-on').classList.toggle('hidden', !enabled);
    soundBtn.querySelector('.icon-sound-off').classList.toggle('hidden', enabled);
}

function loadSoundPreference() {
    try {
        const saved = localStorage.getItem(SOUND_STORAGE_KEY);
        if (saved === 'off') return false;
        if (saved === 'on') return true;
    } catch { /* ignore storage errors */ }
    return true;
}

function saveSoundPreference(enabled) {
    try {
        localStorage.setItem(SOUND_STORAGE_KEY, enabled ? 'on' : 'off');
    } catch { /* ignore storage errors */ }
}

function syncUrl(title, { replace = false } = {}) {
    try {
        const url = new URL(window.location.href);
        url.searchParams.set('w', title);
        // Always carry the language so shared links open in the sender's language
        url.searchParams.set('lang', currentLang);
        const state = { title, lang: currentLang };
        if (replace) {
            window.history.replaceState(state, '', url.toString());
        } else {
            window.history.pushState(state, '', url.toString());
        }
    } catch { /* ignore history API errors in restricted contexts */ }
}

function setLanguage(nextLang, { diveRandom = true } = {}) {
    currentLang = nextLang === 'en' ? 'en' : 'ja';
    saveLangPreference(currentLang);
    wiki.setLang(currentLang);
    applyStaticTranslations(currentLang);
    wiki.refillRandomPool(currentLang);
    if (diveRandom) {
        diveTo(wiki.pickRandomWord(), { isNewSearch: true });
    }
}

function getUrlLang() {
    try {
        const params = new URLSearchParams(window.location.search);
        const l = (params.get('lang') || '').toLowerCase();
        return (l === 'ja' || l === 'en') ? l : null;
    } catch {
        return null;
    }
}

function getInitialWordFromUrl() {
    try {
        const params = new URLSearchParams(window.location.search);
        const w = (params.get('w') || '').trim();
        return w || null;
    } catch {
        return null;
    }
}

async function diveTo(rawWord, options = {}) {
    const {
        isNewSearch = false,
        fromNode = null,
        historyIndex = null,
        silent = false,
        replaceUrl = false,
        fromPopState = false
    } = options;

    const queryWord = rawWord.trim();
    if (!queryWord) return;

    clearTimeout(prefetchTimer);
    if (activeDiveController) activeDiveController.abort();
    activeDiveController = new AbortController();
    const signal = activeDiveController.signal;
    const seq = ++diveSeq;

    // Snapshot current state for rollback if the lookup fails
    const prevStage = stage.captureSnapshot();
    const prevHistory = ui.getHistorySnapshot();

    const initialDisplay = fromNode ? fromNode.word : formatDisplayWord(queryWord);
    const initialMeaning = (fromNode && fromNode.meaning) || wiki.getCachedSummary(queryWord) || '';

    // Start optimistic transition immediately (0ms perceived latency)
    stage.beginTransition({
        title: queryWord,
        word: initialDisplay,
        meaning: initialMeaning,
        fromNode
    });
    ui.hideTooltip();
    if (!silent) sound.playDive(ui.getHistoryLength() + 1);
    ui.updateFocalCaption(initialDisplay, initialMeaning, queryWord);
    ui.updateHistory({ title: queryWord, display: initialDisplay }, { isNewSearch, historyIndex });
    stage.setDepth(Math.max(0, ui.getHistoryLength() - 1));

    function rollback(message) {
        if (prevStage) {
            stage.restoreSnapshot(prevStage);
            ui.restoreHistory(prevHistory);
            stage.setDepth(Math.max(0, prevHistory.length - 1));
            ui.updateFocalCaption(prevStage.focal.word, prevStage.focal.meaning, prevStage.focal.title);
        } else {
            stage.setDiving(false);
        }
        ui.showToast(message);
    }

    try {
        const t = getMessages(currentLang);
        let pageData = await wiki.fetchPageData(queryWord, signal);

        if (!pageData) {
            const cands = await wiki.searchCandidates(queryWord, signal);
            if (cands && cands.length > 0) {
                pageData = await wiki.fetchPageData(cands[0].title, signal);
                if (pageData) {
                    ui.showToast(t.fallbackWord(queryWord, pageData.display));
                }
            }
        }

        if (seq !== diveSeq) return;

        if (!pageData) {
            rollback(t.notFound(queryWord));
            return false;
        }

        const items = wiki.pickBalancedNodes(pageData, stage.getTargetCount());
        if (items.length === 0) {
            rollback(t.noLinks(pageData.display));
            return false;
        }

        wiki.recordRecent(pageData.title);
        ui.updateLastHistoryItem(pageData.title, pageData.display);
        ui.updateFocalCaption(pageData.display, pageData.extract, pageData.title);
        if (!fromPopState) {
            syncUrl(pageData.title, { replace: replaceUrl });
        }

        const orbitNodes = stage.completeTransition({
            title: pageData.title,
            word: pageData.display,
            meaning: pageData.extract,
            items
        });

        // Hydrate summaries for surrounding nodes in a single batched request
        wiki.fetchSummariesBatch(orbitNodes.map(n => n.title), signal)
            .then((summaryMap) => {
                if (seq !== diveSeq) return;
                for (const n of orbitNodes) {
                    const summary = summaryMap.get(n.title);
                    if (summary) {
                        n.meaning = summary;
                        if (stage.getHoveredNode() === n) {
                            ui.updateTooltipDef(summary);
                        }
                    }
                }
            })
            .catch(() => { });
        return true;
    } catch (err) {
        if (err.name === 'AbortError') return false;
        if (seq !== diveSeq) return false;
        const t = getMessages(currentLang);
        if (err.code === 429) {
            rollback(t.rateLimit);
        } else {
            rollback(t.fetchFailed);
        }
        return false;
    }
}

async function reshuffleFocal() {
    const focal = stage.getFocalNode();
    if (!focal) return;

    if (activeDiveController) activeDiveController.abort();
    activeDiveController = new AbortController();
    const signal = activeDiveController.signal;
    const seq = ++diveSeq;
    try {
        const pageData = await wiki.fetchPageData(focal.title, signal);
        if (!pageData || seq !== diveSeq) return;

        const avoid = stage.getOrbitTitles();
        const items = wiki.pickBalancedNodes(pageData, stage.getTargetCount(), avoid);
        if (items.length === 0) return;

        const orbitNodes = stage.reshuffleOrbits(items);
        ui.hideTooltip();
        sound.playDive(ui.getHistoryLength());

        wiki.fetchSummariesBatch(orbitNodes.map(n => n.title), signal)
            .then((summaryMap) => {
                if (seq !== diveSeq) return;
                for (const n of orbitNodes) {
                    const summary = summaryMap.get(n.title);
                    if (summary) {
                        n.meaning = summary;
                        if (stage.getHoveredNode() === n) {
                            ui.updateTooltipDef(summary);
                        }
                    }
                }
            })
            .catch(() => {});
    } catch { /* ignore */ }
}

function setupEvents() {
    const handleResize = () => {
        stage.resize();
        ui.updateHistoryOverflowMask();
    };
    window.addEventListener('resize', handleResize);
    if (window.visualViewport) {
        window.visualViewport.addEventListener('resize', handleResize);
    }

    canvas.addEventListener('pointermove', (e) => {
        // Cancel touch long-press preview if finger moves significantly
        if (e.pointerType === 'touch' && touchStartPos && longPressTimer) {
            const dist = Math.hypot(e.clientX - touchStartPos.x, e.clientY - touchStartPos.y);
            if (dist > 12) {
                clearTimeout(longPressTimer);
                longPressTimer = null;
            }
            return;
        }
        if (e.pointerType && e.pointerType !== 'mouse') return;

        const rect = canvas.getBoundingClientRect();
        const x = e.clientX - rect.left;
        const y = e.clientY - rect.top;
        stage.setPointer(x, y);

        const orbitHit = stage.findOrbitNodeAt(x, y);
        const focalHit = orbitHit ? null : stage.findFocalNodeAt(x, y);
        const hit = orbitHit || focalHit;

        if (hit !== stage.getHoveredNode()) {
            stage.setHoveredNode(hit);
            clearTimeout(prefetchTimer);
            if (orbitHit) {
                sound.playHover();
                if (!wiki.hasCachedPage(orbitHit.title)) {
                    const targetTitle = orbitHit.title;
                    prefetchTimer = setTimeout(() => {
                        const current = stage.getHoveredNode();
                        if (current && current.title === targetTitle) {
                            wiki.fetchPageData(targetTitle).catch(() => {});
                        }
                    }, 220);
                }
            }
        }

        const { width, height } = stage.getViewportSize();
        if (orbitHit) {
            canvas.style.cursor = 'pointer';
            ui.showTooltip(orbitHit, e.clientX, e.clientY, width, height);
        } else if (focalHit) {
            const t = getMessages(currentLang);
            canvas.style.cursor = 'pointer';
            ui.showTooltip({
                word: focalHit.word,
                meaning: t.reshuffleHint
            }, e.clientX, e.clientY, width, height);
        } else {
            canvas.style.cursor = 'default';
            ui.hideTooltip();
        }
    });

    canvas.addEventListener('pointerdown', (e) => {
        if (e.pointerType !== 'touch') return;
        const rect = canvas.getBoundingClientRect();
        const x = e.clientX - rect.left;
        const y = e.clientY - rect.top;
        const orbitHit = stage.findOrbitNodeAt(x, y);
        if (!orbitHit) {
            stage.setHoveredNode(null);
            ui.hideTooltip();
            return;
        }
        touchStartPos = { x: e.clientX, y: e.clientY };
        clearTimeout(longPressTimer);
        longPressTimer = setTimeout(() => {
            longPressTimer = null;
            suppressNextClick = true;
            stage.setHoveredNode(orbitHit);
            const { width, height } = stage.getViewportSize();
            ui.showTooltip(orbitHit, e.clientX, e.clientY - 36, width, height);
            if (navigator.vibrate) navigator.vibrate(12);
        }, 380);
    });

    const cancelLongPress = () => {
        clearTimeout(longPressTimer);
        longPressTimer = null;
        touchStartPos = null;
    };
    canvas.addEventListener('pointerup', cancelLongPress);
    canvas.addEventListener('pointercancel', cancelLongPress);

    canvas.addEventListener('pointerleave', () => {
        cancelLongPress();
        stage.setHoveredNode(null);
        ui.hideTooltip();
    });

    canvas.addEventListener('click', (e) => {
        if (suppressNextClick) {
            suppressNextClick = false;
            return;
        }
        const rect = canvas.getBoundingClientRect();
        const x = e.clientX - rect.left;
        const y = e.clientY - rect.top;
        const orbitHit = stage.findOrbitNodeAt(x, y);
        if (orbitHit) {
            diveTo(orbitHit.title, { fromNode: orbitHit });
            return;
        }
        const focalHit = stage.findFocalNodeAt(x, y);
        if (focalHit) {
            reshuffleFocal();
            return;
        }
        stage.setHoveredNode(null);
        ui.hideTooltip();
        stage.spawnRipple(x, y, '126, 232, 255', 110);
    });

    searchInput.addEventListener('input', () => {
        clearTimeout(suggestTimer);
        const val = searchInput.value.trim();
        searchClear.classList.toggle('hidden', searchInput.value.length === 0);
        if (!val) {
            if (activeSuggestController) activeSuggestController.abort();
            ui.renderSuggestions([]);
            return;
        }
        suggestTimer = setTimeout(async () => {
            if (activeSuggestController) activeSuggestController.abort();
            activeSuggestController = new AbortController();
            const res = await wiki.searchCandidates(val, activeSuggestController.signal);
            if (res) ui.renderSuggestions(res);
        }, 350);
    });

    searchClear.addEventListener('click', () => {
        searchInput.value = '';
        searchClear.classList.add('hidden');
        if (activeSuggestController) activeSuggestController.abort();
        ui.renderSuggestions([]);
        searchInput.focus();
    });

    searchInput.addEventListener('keydown', (e) => {
        if (e.key === 'ArrowDown' && ui.moveSuggestionSelection(1)) {
            e.preventDefault();
            return;
        }
        if (e.key === 'ArrowUp' && ui.moveSuggestionSelection(-1)) {
            e.preventDefault();
            return;
        }
        if (e.key === 'Enter') {
            const selected = ui.getSelectedSuggestion();
            if (selected) {
                e.preventDefault();
                searchInput.value = '';
                searchClear.classList.add('hidden');
                ui.renderSuggestions([]);
                searchInput.blur();
                diveTo(selected.title, { isNewSearch: true });
                return;
            }
            if (searchInput.value.trim()) {
                const q = searchInput.value.trim();
                searchInput.value = '';
                searchClear.classList.add('hidden');
                ui.renderSuggestions([]);
                searchInput.blur();
                diveTo(q, { isNewSearch: true });
            }
        } else if (e.key === 'Escape') {
            ui.renderSuggestions([]);
            searchInput.blur();
        }
    });

    searchInput.addEventListener('blur', () => {
        setTimeout(() => ui.renderSuggestions([]), 150);
    });

    searchButton.addEventListener('click', () => {
        const q = searchInput.value.trim();
        if (q) {
            searchInput.value = '';
            searchClear.classList.add('hidden');
            ui.renderSuggestions([]);
            searchInput.blur();
            diveTo(q, { isNewSearch: true });
        } else {
            searchInput.focus();
        }
    });

    randomBtn.addEventListener('click', () => {
        diveTo(wiki.pickRandomWord(), { isNewSearch: true });
    });

    shareBtn.addEventListener('click', () => {
        ui.openShareModal();
    });

    langBtn.addEventListener('click', () => {
        setLanguage(currentLang === 'ja' ? 'en' : 'ja', { diveRandom: true });
    });

    soundBtn.addEventListener('click', () => {
        const next = !sound.isEnabled();
        syncSoundUI(next);
        saveSoundPreference(next);
        const t = getMessages(currentLang);
        ui.showToast(next ? t.soundOn : t.soundOff);
    });

    window.addEventListener('popstate', (e) => {
        const stateLang = (e.state && e.state.lang) || getUrlLang();
        let langChanged = false;
        if (stateLang && stateLang !== currentLang) {
            currentLang = stateLang;
            wiki.setLang(currentLang);
            applyStaticTranslations(currentLang);
            langChanged = true;
        }
        const target = (e.state && e.state.title) || getInitialWordFromUrl();
        if (!target) return;
        const history = ui.getHistorySnapshot();
        const existingIdx = langChanged ? -1 : history.findIndex(item => item.title === target);
        diveTo(target, {
            historyIndex: existingIdx >= 0 ? existingIdx : null,
            isNewSearch: existingIdx < 0,
            fromPopState: true
        });
    });

    window.addEventListener('keydown', (e) => {
        if (ui.isShareModalOpen()) {
            if (e.key === 'Escape') ui.closeShareModal();
            return;
        }
        if (e.ctrlKey || e.metaKey || e.altKey) return;
        if (document.activeElement === searchInput) return;
        // Let focused buttons / links keep their native Space activation
        const focusedTag = document.activeElement && document.activeElement.tagName;
        if (e.code === 'Space' && (focusedTag === 'BUTTON' || focusedTag === 'A')) return;
        if (e.key === '/') {
            e.preventDefault();
            searchInput.focus();
        } else if (e.code === 'Space') {
            e.preventDefault();
            diveTo(wiki.pickRandomWord(), { isNewSearch: true });
        } else if (e.key === 'Backspace') {
            const history = ui.getHistorySnapshot();
            if (history.length >= 2) {
                e.preventDefault();
                const prevIdx = history.length - 2;
                diveTo(history[prevIdx].title, { historyIndex: prevIdx });
            }
        }
    });
}

async function init() {
    const yearEl = document.getElementById('footer-year');
    if (yearEl) {
        const y = new Date().getFullYear();
        yearEl.textContent = y > 2026 ? `2026–${y}` : '2026';
    }
    applyStaticTranslations(currentLang);
    syncSoundUI(loadSoundPreference());
    stage.start();
    setupEvents();

    const t = getMessages(currentLang);
    const urlWord = getInitialWordFromUrl();
    const initialWord = urlWord || wiki.pickRandomWord();
    ui.setLoadingProgress(55, t.loading);
    const loaded = await diveTo(initialWord, { isNewSearch: true, silent: true, replaceUrl: true });
    // If a shared URL word could not be resolved, fall back to a random word so the stage is never empty
    if (!loaded && urlWord) {
        await diveTo(wiki.pickRandomWord(), { isNewSearch: true, silent: true, replaceUrl: true });
    }
    // Prefill random word pool in the background after initial load
    wiki.refillRandomPool(currentLang);
    ui.setLoadingProgress(100);
    setTimeout(() => ui.hideLoadingOverlay(), 180);
}

init();
