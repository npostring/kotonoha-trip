/**
 * Japanese / English dictionary and language detection.
 */

const LANG_STORAGE_KEY = 'kotonoha_lang';

export const MESSAGES = {
    ja: {
        appTitle: '言の葉トリップ',
        searchPlaceholder: '言葉を検索...',
        searchAria: '言葉を検索',
        searchClearAria: '入力をクリア',
        searchSubmitAria: '検索',
        randomLabel: 'ランダム',
        randomTitle: 'ランダムな言葉へ (Space)',
        shareLabel: '共有',
        shareTitle: '辿った言葉を共有',
        soundTitle: 'サウンド切替',
        langSwitchLabel: 'EN',
        langSwitchTitle: 'Switch to English',
        brandTitle: 'トップへ戻る',
        historyAria: '辿った言葉',
        closeAria: '閉じる',
        shareModalTitle: '辿った言葉を共有',
        shareX: 'X でポスト',
        shareCopyTrail: '辿った言葉と URL をコピー',
        shareCopyUrl: 'URL だけコピー',
        copiedTrail: '辿った言葉と URL をコピーしました',
        copiedUrl: 'URL をコピーしました',
        copyFailed: 'コピーに失敗しました',
        sharePrompt: '次はどの言葉へ？',
        hashtag: '#言の葉トリップ',
        loading: '読み込み中...',
        soundOn: 'サウンドをオンにしました',
        soundOff: 'サウンドをミュートにしました',
        rateLimit: '少し混み合っています。数秒おいてからお試しください',
        fetchFailed: 'データの取得に失敗しました',
        notFound: (w) => `「${w}」は見つかりませんでした`,
        noLinks: (w) => `「${w}」から繋がる言葉が見つかりませんでした`,
        fallbackWord: (q, alt) => `「${q}」に近い「${alt}」を表示しました`,
        clickToMove: 'クリックして移動',
        reshuffleHint: 'クリックすると別の候補を引き直します',
        backTo: (w) => `「${w}」へ戻る`,
        wikiLinkTitle: (w) => `Wikipediaで「${w}」を見る`,
        footerSourcePrefix: '出典:',
        wikiHome: 'https://ja.wikipedia.org/',
        ccUrl: 'https://creativecommons.org/licenses/by-sa/4.0/deed.ja',
        relations: {
            core: '密接',
            link: '関連',
            leap: '連想',
            cat: '分野'
        }
    },
    en: {
        appTitle: 'Kotonoha Trip',
        searchPlaceholder: 'Search a word...',
        searchAria: 'Search a word',
        searchClearAria: 'Clear input',
        searchSubmitAria: 'Search',
        randomLabel: 'Random',
        randomTitle: 'Random word (Space)',
        shareLabel: 'Share',
        shareTitle: 'Share your trail',
        soundTitle: 'Toggle sound',
        langSwitchLabel: 'JA',
        langSwitchTitle: '日本語に切り替え',
        brandTitle: 'Back to top',
        historyAria: 'Word trail',
        closeAria: 'Close',
        shareModalTitle: 'Share your trail',
        shareX: 'Post on X',
        shareCopyTrail: 'Copy trail & URL',
        shareCopyUrl: 'Copy URL only',
        copiedTrail: 'Copied trail & URL',
        copiedUrl: 'Copied URL',
        copyFailed: 'Failed to copy',
        sharePrompt: 'Which word next?',
        hashtag: '#KotonohaTrip',
        loading: 'Loading...',
        soundOn: 'Sound on',
        soundOff: 'Sound muted',
        rateLimit: 'Rate limited. Please wait a few seconds.',
        fetchFailed: 'Failed to fetch data',
        notFound: (w) => `"${w}" was not found`,
        noLinks: (w) => `No connected words found for "${w}"`,
        fallbackWord: (q, alt) => `Showing "${alt}" for "${q}"`,
        clickToMove: 'Click to explore',
        reshuffleHint: 'Click to shuffle related words',
        backTo: (w) => `Back to "${w}"`,
        wikiLinkTitle: (w) => `Read "${w}" on Wikipedia`,
        footerSourcePrefix: 'Source:',
        wikiHome: 'https://en.wikipedia.org/',
        ccUrl: 'https://creativecommons.org/licenses/by-sa/4.0/',
        relations: {
            core: 'Core',
            link: 'Related',
            leap: 'Leap',
            cat: 'Field'
        }
    }
};

export function detectInitialLang() {
    try {
        const params = new URLSearchParams(window.location.search);
        const paramLang = (params.get('lang') || '').toLowerCase();
        if (paramLang === 'ja' || paramLang === 'en') return paramLang;
    } catch { /* ignore */ }

    try {
        const saved = localStorage.getItem(LANG_STORAGE_KEY);
        if (saved === 'ja' || saved === 'en') return saved;
    } catch { /* ignore */ }

    const navLang = (typeof navigator !== 'undefined' && navigator.language)
        ? navigator.language.toLowerCase()
        : 'ja';
    return navLang.startsWith('ja') ? 'ja' : 'en';
}

export function saveLangPreference(lang) {
    try {
        localStorage.setItem(LANG_STORAGE_KEY, lang);
    } catch { /* ignore */ }
}

export function getMessages(lang) {
    return MESSAGES[lang] || MESSAGES.ja;
}

export function applyStaticTranslations(lang) {
    const t = getMessages(lang);
    document.documentElement.lang = lang;
    document.title = t.appTitle;

    const setText = (id, text) => {
        const el = document.getElementById(id);
        if (el) el.textContent = text;
    };
    const setAttr = (id, attr, val) => {
        const el = document.getElementById(id);
        if (el) el.setAttribute(attr, val);
    };

    setAttr('trip-canvas', 'lang', lang);
    setAttr('history-bar', 'aria-label', t.historyAria);
    setAttr('share-close-btn', 'aria-label', t.closeAria);

    setText('brand-title', t.appTitle);
    setAttr('brand-logo', 'title', t.brandTitle);
    setAttr('word-search', 'placeholder', t.searchPlaceholder);
    setAttr('word-search', 'aria-label', t.searchAria);
    setAttr('search-clear', 'aria-label', t.searchClearAria);
    setAttr('search-button', 'aria-label', t.searchSubmitAria);

    setText('random-label', t.randomLabel);
    setAttr('random-btn', 'title', t.randomTitle);
    setAttr('random-btn', 'aria-label', t.randomLabel);

    setText('share-label', t.shareLabel);
    setAttr('share-btn', 'title', t.shareTitle);
    setAttr('share-btn', 'aria-label', t.shareTitle);

    setAttr('sound-btn', 'title', t.soundTitle);
    setAttr('sound-btn', 'aria-label', t.soundTitle);

    setText('lang-btn', t.langSwitchLabel);
    setAttr('lang-btn', 'title', t.langSwitchTitle);
    setAttr('lang-btn', 'aria-label', t.langSwitchTitle);

    setText('share-modal-title', t.shareModalTitle);
    setText('share-x-label', t.shareX);
    setText('share-copy-trail-label', t.shareCopyTrail);
    setText('share-copy-url-label', t.shareCopyUrl);

    setText('loading-title', t.appTitle);
    setText('loading-status', t.loading);

    setText('footer-source-prefix', t.footerSourcePrefix);
    setAttr('footer-wiki-link', 'href', t.wikiHome);
    setAttr('footer-cc-link', 'href', t.ccUrl);
}
