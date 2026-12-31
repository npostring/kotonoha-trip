/**
 * UI controller (breadcrumb FLIP transitions, suggestions, tooltips, caption, share modal, toasts).
 */

import { getWikiArticleUrl } from './config.js';
import { getMessages } from './i18n.js';

export function createUIController({ getLang, onSelectHistory, onSelectSuggestion }) {
    const historyBar = document.getElementById('history-bar');
    const historyChain = document.getElementById('history-chain');
    const focalCaption = document.getElementById('focal-caption');
    const focalCaptionLink = document.getElementById('focal-caption-link');
    const focalCaptionWord = document.getElementById('focal-caption-word');
    const focalCaptionDef = document.getElementById('focal-caption-def');
    const tooltipEl = document.getElementById('tooltip');
    const tooltipWordEl = document.getElementById('tooltip-word');
    const tooltipBadgeEl = document.getElementById('tooltip-badge');
    const tooltipDefEl = document.getElementById('tooltip-def');
    const toastEl = document.getElementById('toast');
    const suggestionsEl = document.getElementById('search-suggestions');
    const loadingOverlay = document.getElementById('loading-overlay');
    const loadingStatus = document.getElementById('loading-status');
    const loadingBarFill = document.getElementById('loading-bar-fill');
    const shareModal = document.getElementById('share-modal');
    const shareBackdrop = document.getElementById('share-backdrop');
    const shareCloseBtn = document.getElementById('share-close-btn');
    const shareTrailText = document.getElementById('share-trail-text');
    const shareUrlText = document.getElementById('share-url-text');
    const shareXBtn = document.getElementById('share-x-btn');
    const shareCopyTrailBtn = document.getElementById('share-copy-trail-btn');
    const shareCopyUrlBtn = document.getElementById('share-copy-url-btn');

    let journeyHistory = [];
    let toastTimer = null;
    let currentSuggestions = [];
    let selectedSuggestionIdx = -1;
    let lastFocusedBeforeModal = null;

    function updateFocalCaption(word, meaning, wikiTitle = word) {
        if (!meaning) {
            focalCaption.classList.add('hidden');
            return;
        }
        const lang = getLang();
        const t = getMessages(lang);
        focalCaptionWord.textContent = word;
        focalCaptionLink.href = getWikiArticleUrl(lang, wikiTitle || word);
        focalCaptionLink.title = t.wikiLinkTitle(word);
        focalCaptionDef.textContent = meaning;
        focalCaption.classList.remove('hidden');
    }

    function createHistoryEntry(displayWord) {
        const entry = document.createElement('span');
        entry.className = 'history-entry';

        const sep = document.createElement('span');
        sep.className = 'history-sep';
        sep.textContent = '›';

        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'history-item';
        btn.textContent = displayWord;

        entry.appendChild(sep);
        entry.appendChild(btn);
        return entry;
    }

    function syncHistoryInteractivity() {
        const t = getMessages(getLang());
        const entries = Array.from(historyChain.children);
        entries.forEach((entry, idx) => {
            const btn = entry.querySelector('.history-item');
            const isLast = idx === entries.length - 1;
            const item = journeyHistory[idx];
            if (!item) return;
            btn.classList.toggle('active', isLast);
            btn.title = isLast ? '' : t.backTo(item.display);
            btn.onclick = isLast ? null : () => onSelectHistory(item.title, idx);
        });
    }

    function updateHistoryOverflowMask() {
        const hasOverflow = historyChain.scrollWidth > historyChain.clientWidth + 2;
        historyChain.classList.toggle('has-overflow', hasOverflow);
    }

    function animateHistoryFlip(beforePositions) {
        const entries = Array.from(historyChain.children);
        entries.forEach(entry => {
            const prevLeft = beforePositions.get(entry);
            if (prevLeft === undefined) return;
            entry.classList.remove('entering');
            const newLeft = entry.getBoundingClientRect().left;
            const dx = prevLeft - newLeft;
            if (Math.abs(dx) < 0.5) return;

            entry.style.transition = 'none';
            entry.style.transform = `translateX(${dx}px)`;
            entry.getBoundingClientRect();
            entry.style.transition = 'transform 0.56s cubic-bezier(0.22, 1, 0.36, 1)';
            entry.style.transform = 'translateX(0)';
            entry.addEventListener('transitionend', () => {
                entry.style.transition = '';
                entry.style.transform = '';
            }, { once: true });
        });
    }

    function updateHistory(entryObj, { isNewSearch = false, historyIndex = null } = {}) {
        const beforePositions = new Map();
        Array.from(historyChain.children).forEach(entry => {
            entry.classList.remove('entering');
            beforePositions.set(entry, entry.getBoundingClientRect().left);
        });

        let mode = 'append';
        if (historyIndex !== null && historyIndex >= 0 && historyIndex < journeyHistory.length) {
            journeyHistory = journeyHistory.slice(0, historyIndex + 1);
            mode = 'rewind';
        } else if (isNewSearch) {
            journeyHistory = [entryObj];
            mode = 'reset';
        } else if (journeyHistory.length > 0 && journeyHistory[journeyHistory.length - 1].title === entryObj.title) {
            return;
        } else {
            journeyHistory.push(entryObj);
            if (journeyHistory.length > 30) {
                journeyHistory.shift();
                if (historyChain.firstElementChild) {
                    historyChain.removeChild(historyChain.firstElementChild);
                }
            }
            mode = 'append';
        }

        if (journeyHistory.length === 0) {
            historyBar.classList.add('empty');
            return;
        }
        historyBar.classList.remove('empty');

        if (mode === 'reset') {
            historyChain.innerHTML = '';
            const entry = createHistoryEntry(entryObj.display);
            entry.classList.add('entering');
            historyChain.appendChild(entry);
            entry.addEventListener('animationend', () => {
                entry.classList.remove('entering');
            }, { once: true });
        } else if (mode === 'rewind') {
            while (historyChain.children.length > journeyHistory.length) {
                historyChain.removeChild(historyChain.lastElementChild);
            }
        } else {
            const entry = createHistoryEntry(entryObj.display);
            entry.classList.add('entering');
            historyChain.appendChild(entry);
            entry.addEventListener('animationend', () => {
                entry.classList.remove('entering');
            }, { once: true });
        }

        syncHistoryInteractivity();

        if (mode !== 'reset') {
            animateHistoryFlip(beforePositions);
        }

        requestAnimationFrame(() => {
            updateHistoryOverflowMask();
            historyChain.scrollTo({ left: historyChain.scrollWidth, behavior: 'smooth' });
        });
    }

    function updateLastHistoryItem(title, display) {
        if (journeyHistory.length === 0) return;
        const last = journeyHistory[journeyHistory.length - 1];
        if (last.title === title && last.display === display) return;
        last.title = title;
        last.display = display;
        const lastEntry = historyChain.lastElementChild;
        const lastBtn = lastEntry && lastEntry.querySelector('.history-item');
        if (lastBtn) lastBtn.textContent = display;
    }

    function restoreHistory(savedHistory) {
        journeyHistory = savedHistory.map(item => ({ ...item }));
        historyChain.innerHTML = '';
        if (journeyHistory.length === 0) {
            historyBar.classList.add('empty');
            return;
        }
        historyBar.classList.remove('empty');
        journeyHistory.forEach(item => {
            historyChain.appendChild(createHistoryEntry(item.display));
        });
        syncHistoryInteractivity();
        requestAnimationFrame(() => {
            updateHistoryOverflowMask();
            historyChain.scrollTo({ left: historyChain.scrollWidth, behavior: 'auto' });
        });
    }

    function showTooltip(node, clientX, clientY, viewportWidth, viewportHeight) {
        const t = getMessages(getLang());
        const relLabel = (node.rel && t.relations[node.rel]) || '';
        tooltipWordEl.textContent = node.word;
        if (relLabel) {
            tooltipBadgeEl.textContent = relLabel;
            tooltipBadgeEl.style.color = node.meta.color;
            tooltipBadgeEl.style.borderColor = `rgba(${node.meta.rgb}, 0.45)`;
            tooltipBadgeEl.classList.remove('hidden');
        } else {
            tooltipBadgeEl.textContent = '';
            tooltipBadgeEl.classList.add('hidden');
        }
        tooltipDefEl.textContent = node.meaning || t.clickToMove;

        tooltipEl.classList.add('visible');

        const rect = tooltipEl.getBoundingClientRect();
        const pad = 16;
        let left = clientX + 18;
        let top = clientY + 18;

        if (left + rect.width > viewportWidth - pad) left = clientX - rect.width - 18;
        if (top + rect.height > viewportHeight - pad) top = clientY - rect.height - 18;
        tooltipEl.style.left = `${Math.max(pad, left)}px`;
        tooltipEl.style.top = `${Math.max(pad, top)}px`;
    }

    function updateTooltipDef(text) {
        tooltipDefEl.textContent = text;
    }

    function hideTooltip() {
        tooltipEl.classList.remove('visible');
    }

    function showToast(message) {
        toastEl.textContent = message;
        toastEl.classList.add('visible');
        clearTimeout(toastTimer);
        toastTimer = setTimeout(() => {
            toastEl.classList.remove('visible');
        }, 3200);
    }

    function renderSuggestions(items) {
        currentSuggestions = items;
        selectedSuggestionIdx = -1;
        if (!items.length) {
            suggestionsEl.classList.add('hidden');
            suggestionsEl.innerHTML = '';
            return;
        }
        suggestionsEl.innerHTML = '';
        items.forEach((item, idx) => {
            const li = document.createElement('li');
            li.className = 'suggestion-item';
            li.setAttribute('role', 'option');

            const wSpan = document.createElement('span');
            wSpan.className = 'suggestion-word';
            wSpan.textContent = item.word;
            li.appendChild(wSpan);

            if (item.meaning) {
                const dSpan = document.createElement('span');
                dSpan.className = 'suggestion-def';
                dSpan.textContent = item.meaning;
                li.appendChild(dSpan);
            }

            li.addEventListener('mousedown', (e) => {
                e.preventDefault();
                onSelectSuggestion(item);
            });
            suggestionsEl.appendChild(li);
        });
        suggestionsEl.classList.remove('hidden');
    }

    function moveSuggestionSelection(delta) {
        if (suggestionsEl.classList.contains('hidden') || !currentSuggestions.length) return false;
        selectedSuggestionIdx = (selectedSuggestionIdx + delta + currentSuggestions.length) % currentSuggestions.length;
        const items = suggestionsEl.querySelectorAll('.suggestion-item');
        items.forEach((el, i) => el.classList.toggle('selected', i === selectedSuggestionIdx));
        return true;
    }

    function getSelectedSuggestion() {
        if (suggestionsEl.classList.contains('hidden') || selectedSuggestionIdx < 0) return null;
        return currentSuggestions[selectedSuggestionIdx] || null;
    }

    function setLoadingProgress(percent, text) {
        if (text) loadingStatus.textContent = text;
        loadingBarFill.style.width = `${percent}%`;
    }

    function hideLoadingOverlay() {
        loadingOverlay.classList.add('fade-out');
    }

    async function copyToClipboard(text, successMsg) {
        try {
            await navigator.clipboard.writeText(text);
            showToast(successMsg);
        } catch {
            // Clipboard fallback for environments without navigator.clipboard
            const ta = document.createElement('textarea');
            ta.value = text;
            ta.style.position = 'fixed';
            ta.style.opacity = '0';
            document.body.appendChild(ta);
            ta.select();
            try {
                document.execCommand('copy');
                showToast(successMsg);
            } catch {
                showToast(getMessages(getLang()).copyFailed);
            }
            document.body.removeChild(ta);
        }
    }

    function openShareModal() {
        if (!journeyHistory.length) return;
        const t = getMessages(getLang());
        const trail = journeyHistory.map(h => h.display).join(' › ');
        const url = window.location.href;
        const postText = `${trail}\n${t.hashtag}`;

        shareTrailText.textContent = trail;
        shareUrlText.textContent = url;
        shareXBtn.href = `https://twitter.com/intent/tweet?text=${encodeURIComponent(postText)}&url=${encodeURIComponent(url)}`;

        shareCopyTrailBtn.onclick = () => {
            copyToClipboard(`${postText}\n${url}`, t.copiedTrail);
            closeShareModal();
        };
        shareCopyUrlBtn.onclick = () => {
            copyToClipboard(url, t.copiedUrl);
            closeShareModal();
        };

        lastFocusedBeforeModal = document.activeElement instanceof HTMLElement ? document.activeElement : null;
        shareModal.classList.remove('hidden');
        shareCloseBtn.focus();
    }

    function closeShareModal() {
        shareModal.classList.add('hidden');
        if (lastFocusedBeforeModal && lastFocusedBeforeModal.isConnected) {
            lastFocusedBeforeModal.focus();
        }
        lastFocusedBeforeModal = null;
    }

    function isShareModalOpen() {
        return !shareModal.classList.contains('hidden');
    }

    shareBackdrop.addEventListener('click', closeShareModal);
    shareCloseBtn.addEventListener('click', closeShareModal);

    return {
        updateFocalCaption,
        updateHistory,
        updateLastHistoryItem,
        updateHistoryOverflowMask,
        getHistorySnapshot: () => journeyHistory.map(item => ({ ...item })),
        getHistoryLength: () => journeyHistory.length,
        restoreHistory,
        showTooltip,
        updateTooltipDef,
        hideTooltip,
        showToast,
        renderSuggestions,
        moveSuggestionSelection,
        getSelectedSuggestion,
        setLoadingProgress,
        hideLoadingOverlay,
        openShareModal,
        closeShareModal,
        isShareModalOpen
    };
}
