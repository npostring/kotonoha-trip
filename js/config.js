/**
 * Shared constants, relation metadata, and JA/EN filtering configuration.
 */

export function getWikiApi(lang = 'ja') {
    return `https://${lang === 'en' ? 'en' : 'ja'}.wikipedia.org/w/api.php`;
}

export function getWikiArticleUrl(lang = 'ja', title = '') {
    return `https://${lang === 'en' ? 'en' : 'ja'}.wikipedia.org/wiki/${encodeURIComponent(title)}`;
}

export const FONT_SERIF = `'Noto Serif JP', 'Yu Mincho', 'Hiragino Mincho ProN', 'Noto Serif CJK JP', serif`;

// Display labels live in i18n.js (MESSAGES[lang].relations); this holds visual metadata only.
export const RELATION_META = {
    core: { color: '#f0f8ff', rgb: '240, 248, 255', ring: 0.72 },
    link: { color: '#38d9ff', rgb: '56, 217, 255',  ring: 0.94 },
    leap: { color: '#ff7eb6', rgb: '255, 126, 182', ring: 1.04 },
    cat:  { color: '#ffc857', rgb: '255, 200, 87',  ring: 0.88 }
};

export const LANG_CONFIG = {
    ja: {
        maxDisplayLen: 10,
        minRandomLen: 2,
        maxRandomLen: 7,
        stopTitles: new Set([
            '日本', 'アメリカ合衆国', 'アメリカ', '中華人民共和国', '中国', 'イギリス', 'フランス',
            'ドイツ', 'イタリア', 'ロシア', '東京都', '東京', '大阪府', '京都府', '北海道',
            '英語', '日本語', 'ラテン語', 'ギリシャ語', '古代ギリシャ語', 'フランス語', 'ドイツ語',
            '中国語', '漢語', '外来語', '世界', '地球', '人間', '人類', '歴史', '文化', '社会',
            '科学', '自然', '地理', '経済', '政治', '法律', '哲学', '宗教', '芸術', '技術',
            'ウィキペディア', 'Wikipedia', 'ISBN', 'ISSN', 'DOI', 'PMID', 'JSTOR', 'OCLC',
            '出典', '脚注', '外部リンク', '参考文献', '関連項目', '一覧', '曖昧さ回避',
            '国際標準図書番号', 'デジタルオブジェクト識別子', 'ウィキメディア・コモンズ',
            '国立国会図書館', '広辞苑', '大辞林', '国語辞典', '百科事典', '辞書'
        ]),
        noiseTitleRe:
            /(一覧|曖昧さ回避|テンプレート|ポータル|プロジェクト|ウィキペディア|スタブ|記事|年表|用語|人物|作品|の歴史|の人物|の地理)$|^(紀元前)?\d+(年|年代|世紀)|^\d+月\d+日|[:：/／]/,
        noiseCatRe:
            /(に関する記事|の曖昧さ回避|のスタブ|年|世紀|月|日|一覧|日本|アメリカ|語|人|団体|企業|組織|賞|作品|番組|映画|漫画|アニメ|ゲーム|楽曲|アルバム|書籍|人物|出身|生|没)/,
        randomNoiseRe:
            /(駅|村|町|市|郡|区|県|府|州|小学校|中学校|高等学校|高校|大学|専門学校|病院|神社|寺|城|公園|空港|港|線|道路|通り|インターチェンジ|ジャンクション|選手権|大会|リーグ|カップ|賞|事件|事故|裁判|条約|法案|選挙|内閣|株式会社|銀行|放送|テレビ|ラジオ|新聞|雑誌|アルバム|シングル|楽曲|曲|映画|ドラマ|漫画|アニメ|ゲーム|小説)$|\(|（|[0-9０-９]/,
        seedWords: [
            '海', '星', '風', '光', '夢', '月', '雨', '森', '音楽', '旅',
            '花', '空', '記憶', 'コーヒー', '猫', '夜', '雪', '夏', '時間', '手紙',
            '船', '図書館', '虹', '炎', '結晶', '映画', '詩', '時計', '珊瑚礁', 'オーロラ',
            '灯台', '砂漠', '珈琲', '望遠鏡', '蜃気楼', '銀河', 'ピアノ', '花火', '温泉', '列車',
            '美術館', '化石', '蝶', '深海', '星座', '古書', '写真', '香り', '季節', '水平線'
        ]
    },
    en: {
        maxDisplayLen: 22,
        minRandomLen: 3,
        maxRandomLen: 15,
        stopTitles: new Set([
            'United States', 'United Kingdom', 'England', 'France', 'Germany', 'Japan', 'China',
            'India', 'Europe', 'Asia', 'Africa', 'Earth', 'World', 'English language', 'Latin',
            'Greek language', 'Ancient Greek', 'French language', 'Wikipedia', 'ISBN', 'ISSN',
            'DOI', 'PMID', 'OCLC', 'JSTOR', 'Wayback Machine', 'Geographic coordinate system',
            'History', 'Culture', 'Society', 'Science', 'Nature', 'Human', 'Humans', 'Time'
        ]),
        noiseTitleRe:
            /^(List of |Outline of |Index of |Timeline of |History of |Category:|Template:|Portal:|Wikipedia:)|\((disambiguation|film|album|song|band|TV series)\)$|^\d{3,4}s?$|:|\//i,
        noiseCatRe:
            /(articles|stubs|disambiguation|wikidata|wikipedia|pages|redirects|births|deaths|century|people|films|albums|songs|establishments|in the United States|in England|in Japan)/i,
        randomNoiseRe:
            /(station|airport|county|district|municipality|village|township|school|university|college|hospital|church|league|championship|cup|election|album|song|film|series|novel|episode|fc|f\.c\.)$|\(|[0-9]/i,
        seedWords: [
            'Ocean', 'Star', 'Wind', 'Light', 'Dream', 'Moon', 'Rain', 'Forest', 'Music', 'Journey',
            'Flower', 'Sky', 'Memory', 'Coffee', 'Cat', 'Night', 'Snow', 'Summer', 'Clock', 'Letter',
            'Ship', 'Library', 'Rainbow', 'Fire', 'Crystal', 'Cinema', 'Poetry', 'Coral reef', 'Aurora',
            'Lighthouse', 'Desert', 'Telescope', 'Mirage', 'Galaxy', 'Piano', 'Fireworks', 'Train',
            'Museum', 'Fossil', 'Butterfly', 'Deep sea', 'Constellation', 'Photography', 'Horizon', 'Compass'
        ]
    }
};
