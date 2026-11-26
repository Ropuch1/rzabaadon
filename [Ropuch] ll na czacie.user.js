// ==UserScript==
// @name         [Ropuch] LL na czacie
// @namespace    http://tampermonkey.net/
// @version      7.5.2
// @description  Czat z Lootloga w grze: wiadomości czytane bezpośrednio z danych Lootloga (dokładny czas, postać autora, typ potwora, kolory z ustawień), /x tekst wysyła na czat Lootloga, szybki przycisk „idę” przy potworach.
// @author       KMWTW
// @match        http*://*.margonem.pl/*
// @match        http*://*.margonem.com/*
// @exclude      http*://margonem.*/*
// @exclude      http*://www.margonem.*/*
// @exclude      http*://forum.margonem.*/*
// @exclude      http*://commons.margonem.*/*
// @exclude      http*://dev-commons.margonem.*/*
// @exclude      http*://public-api.margonem.*/*
// @grant        none
// @run-at       document-start
// ==/UserScript==

(function () {
    'use strict';

    // Natychmiastowe ukrycie pływającego okna Lootloga (brak mignięcia na starcie i po relogu)
    try {
        const earlyStyle = document.createElement('style');
        earlyStyle.id = 'll-early-dock-protection';
        earlyStyle.textContent = `
            html:not(.ll-undocked) #ll-chat:not(.ll-docked-active),
            html:not(.ll-undocked) [data-ll-draggable-window="chat"]:not(.ll-docked-active),
            html:not(.ll-undocked) .ll-docked-offscreen {
                position: fixed !important;
                left: -9999px !important;
                top: -9999px !important;
                opacity: 0 !important;
                visibility: hidden !important;
                pointer-events: none !important;
                z-index: -100 !important;
            }
        `;
        (document.head || document.documentElement).appendChild(earlyStyle);
    } catch (e) {}

    // =========================================================================
    // 0. STAŁE I USTAWIENIA
    // =========================================================================
    const W = (typeof unsafeWindow !== 'undefined' && unsafeWindow) || window;

    const STORAGE_KEY = 'll_in_game_chat_settings_v59';
    const STORAGE_CHAT_KEY = 'll_chat_history_cache_v701';
    const CHANNEL_LL = 'LOOTLOG';
    const MAX_ENTRIES = 150;            // Limit wpisów w pamięci / na czacie gry
    const PERSIST_ENTRIES = 100;        // Ile wpisów zapisujemy na relog
    const PERSIST_MAX_AGE_MS = 2 * 3600 * 1000;
    const SCAN_DELAY_MS = 250;          // Debounce skanowania okna Lootloga
    const NPC_GROUP_WINDOW_MS = 60000;  // Jak w Lootlogu (fallback DOM)
    const NPC_CDN = 'https://micc.garmory-cdn.cloud/obrazki/npc/';

    // 1:1 z @lootlog/schema/npc-appearance (DEFAULT_NPC_TYPE_COLORS)
    const DEFAULT_NPC_COLORS = {
        ELITE: '#84CC16',
        ELITE2: '#DB5ABA',
        ELITE3: '#A855F7',
        HERO: '#F98948',
        EVENT_HERO: '#EAB308',
        COLOSSUS: '#218380',
        TITAN: '#194894',
        HERO_TRACKER: '#10B981'
    };
    const ELITE_TYPES = new Set(['ELITE', 'ELITE2', 'ELITE3', 'COMMON', 'NPC']);
    const TYPE_LABELS = [
        ['TITAN', 'Tytan'], ['COLOSSUS', 'Kolos'], ['HERO', 'Heros'], ['EVENT_HERO', 'Heros eventowy'],
        ['ELITE3', 'Elita III'], ['ELITE2', 'Elita II'], ['ELITE', 'Elita'], ['HERO_TRACKER', 'Tropiciel herosów']
    ];
    const HIGHLIGHT_MINUTES_OPTIONS = [1, 2, 3, 5, 10, 15, 30];
    const HL_STYLES = [['pulse', 'Pulsująca poświata'], ['frame', 'Stała ramka'], ['fill', 'Wypełnienie + ramka']];
    const HL_COLORS = [['type', 'kolor typu potwora'], ['#EF4444', 'czerwony'], ['#FACC15', 'żółty'], ['#22C55E', 'zielony'], ['#38BDF8', 'niebieski'], ['#FFFFFF', 'biały']];
    const HL_SPEEDS = [['slow', 'wolne', '2.4s'], ['normal', 'normalne', '1.4s'], ['fast', 'szybkie', '0.8s']];
    const HL_SCOPES = [['card', 'tylko karta potwora'], ['message', 'cała wiadomość']];

    const defaultSettings = {
        dockWindowInTab: true,       // Okno czatu Lootloga w zakładce [LL]
        mirrorToClan: true,          // Pokazuj na czacie Klanowym
        mirrorToGeneral: true,       // Pokazuj na czacie Ogólnym
        mirrorToLocal: true,         // Pokazuj na czacie Lokalnym
        defaultChannel: 'LAST',      // Domyślny kanał przy powrocie z [LL] (LAST = ostatni)
        redirectSlashFromLootlog: true, // Przekieruj komendy /... z okna Lootloga na czat gry
        filterCurrentWorld: true,    // Filtruj wiadomości po aktualnym świecie gry
        hiddenGuilds: [],            // Ukryte gildie / serwery Lootloga
        mirrorHeroes: true,          // Herosi, tytani, kolosi, tropiciele
        mirrorE2: true,              // Elity / E2 / E3
        mirrorLocations: true,       // Udostępnione lokacje
        mirrorConversations: true,   // Zwykłe wiadomości
        showCharacter: true,         // Pokazuj postać autora (nick + lvl/prof)
        highlightMentions: true,     // Wyróżniaj wiadomości z moją wzmianką (@nick / @rola)
        quickGoButton: true,         // Przycisk „idę” przy potworach
        quickGoText: 'ide',          // Treść szybkiej odpowiedzi
        highlightTypes: ['TITAN', 'COLOSSUS', 'HERO', 'EVENT_HERO'], // Podświetlane typy potworów
        highlightMinutes: 3,         // Jak długo podświetlać od zgłoszenia
        hlStyle: 'pulse',            // pulse | frame | fill
        hlColor: 'type',             // 'type' = kolor typu potwora albo #RRGGBB
        hlSpeed: 'normal',           // slow | normal | fast
        hlScope: 'card',             // card = tylko karta | message = cała wiadomość
        hlBlur: 10,                  // Rozmycie poświaty (px)
        hlSpread: 1,                 // Rozlanie poświaty (px)
        hlOpacity: 100,              // Siła poświaty / wypełnienia (%)
        hlBorder: 1,                 // Grubość ramki (px)
        hlGlowOut: false             // Poświata na zewnątrz karty
    };

    let settings = loadSettings();
    if (!settings.dockWindowInTab) {
        try { document.documentElement.classList.add('ll-undocked'); } catch (e) {}
    }

    function loadSettings() {
        try {
            const raw = localStorage.getItem(STORAGE_KEY);
            if (raw) return Object.assign({}, defaultSettings, JSON.parse(raw));
        } catch (e) {}
        return Object.assign({}, defaultSettings);
    }

    function saveSettings() {
        try { localStorage.setItem(STORAGE_KEY, JSON.stringify(settings)); } catch (e) {}
    }

    function getEng() {
        return W.Engine || (typeof W.getEngine === 'function' ? W.getEngine() : null);
    }

    function gameMessage(txt) {
        try { if (typeof W.message === 'function') W.message(txt); } catch (e) {}
    }

    function escapeHtml(s) {
        return String(s == null ? '' : s)
            .replace(/&/g, '&amp;').replace(/</g, '&lt;')
            .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    }

    function pad2(n) { return n < 10 ? '0' + n : String(n); }

    function hexToRgba(hex, alpha) {
        let c = String(hex || '').replace('#', '').trim();
        if (c.length === 3) c = c[0] + c[0] + c[1] + c[1] + c[2] + c[2];
        if (!/^[0-9a-f]{6}$/i.test(c)) return `rgba(255,255,255,${alpha})`;
        return `rgba(${parseInt(c.slice(0, 2), 16)},${parseInt(c.slice(2, 4), 16)},${parseInt(c.slice(4, 6), 16)},${alpha})`;
    }

    function normKey(s) {
        return String(s || '').toLowerCase().normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '').replace(/ł/g, 'l').replace(/[^a-z0-9]/g, '');
    }

    // =========================================================================
    // 1. STYLE
    // =========================================================================
    function injectStyles() {
        if (document.getElementById('ll-chat-integrator-styles')) return;
        const style = document.createElement('style');
        style.id = 'll-chat-integrator-styles';
        style.textContent = `
            .ll-options-popup { z-index: 99999 !important; }
            .new-chat-window { max-width: 100% !important; overflow: hidden !important; box-sizing: border-box !important; }
            .new-chat-window > .chat-message-wrapper { max-width: 100% !important; min-width: 0 !important; }
            .new-chat-window > .border { pointer-events: none !important; }

            .new-chat-window .chat-channel-card-wrapper.tabs-nav {
                display: flex !important; flex-direction: row !important; flex-wrap: nowrap !important;
                align-items: center !important; justify-content: space-between !important;
                width: 100% !important; max-width: 100% !important; height: 26px !important; min-height: 26px !important;
                box-sizing: border-box !important; overflow: visible !important; padding: 1px 2px !important; gap: 1px !important;
                background: #18181b !important; border-bottom: 1px solid #27272a !important;
                position: relative !important; z-index: 10000 !important;
            }
            .new-chat-window .chat-channel-card-wrapper.tabs-nav > .chat-channel-card.card {
                flex: 1 1 0px !important; width: auto !important; min-width: 0px !important;
                max-width: calc((100% - 8px) / 9) !important; height: 24px !important; margin: 0 !important; padding: 0 !important;
                box-sizing: border-box !important; display: flex !important; align-items: center !important; justify-content: center !important;
                position: relative !important; cursor: pointer !important; z-index: 10001 !important; pointer-events: auto !important;
            }
            .new-chat-window .chat-channel-card-wrapper.tabs-nav > .chat-channel-card.card > .chat-channel-card-icon {
                transform: scale(0.85) !important; transform-origin: center center !important; flex-shrink: 0 !important; pointer-events: none !important;
            }
            .chat-channel-card-wrapper .chat-channel-card.LOOTLOG-channel {
                cursor: pointer !important; user-select: none; background: #27272a !important; border: 1px solid #3f3f46 !important;
                border-radius: 2px !important; transition: background 0.15s ease, border-color 0.15s ease;
                position: relative !important; z-index: 10002 !important; pointer-events: auto !important;
            }
            .chat-channel-card.LOOTLOG-channel * { pointer-events: none !important; }
            .chat-channel-card.LOOTLOG-channel .chat-channel-not-read-counter { display: none !important; }
            .chat-channel-card-wrapper .chat-channel-card.LOOTLOG-channel:hover { background: #3f3f46 !important; border-color: #52525b !important; }
            .chat-channel-card-wrapper .chat-channel-card.LOOTLOG-channel.active { background: #52525b !important; border-color: #71717a !important; }
            .chat-channel-card.LOOTLOG-channel .ll-tab-label {
                font-family: inherit; font-size: 10px; font-weight: 700; color: #d4d4d8; text-shadow: 0 1px 1px #000; line-height: 1;
            }
            .chat-channel-card.LOOTLOG-channel.active .ll-tab-label { color: #fff; }

            .new-chat-window.ll-tab-mode-active > .chat-message-wrapper,
            .new-chat-window.ll-tab-mode-active > .chat-input-wrapper { visibility: hidden !important; pointer-events: none !important; }

            .ll-box-docked-style {
                border-radius: 0 !important; border: none !important; background: rgba(14,14,16,0.98) !important; box-shadow: none !important;
                width: 100% !important; height: 100% !important; max-height: 100% !important; box-sizing: border-box !important;
            }

            html:not(.ll-undocked) #ll-chat:not(.ll-docked-active),
            html:not(.ll-undocked) [data-ll-draggable-window="chat"]:not(.ll-docked-active),
            .ll-docked-offscreen {
                position: fixed !important; left: -9999px !important; top: -9999px !important; opacity: 0 !important;
                visibility: hidden !important; pointer-events: none !important; z-index: -100 !important;
            }
            .ll-root-passthru {
                z-index: auto !important;
            }
            .ll-docked-active {
                position: fixed !important; display: block !important; visibility: visible !important; opacity: 1 !important; pointer-events: auto !important;
                transform: none !important;
                left: var(--ll-dock-left, 0px) !important;
                top: var(--ll-dock-top, 0px) !important;
                width: var(--ll-dock-w, 260px) !important;
                height: var(--ll-dock-h, 300px) !important;
                min-width: 0px !important;
                max-width: var(--ll-dock-w, 260px) !important;
                max-height: var(--ll-dock-h, 300px) !important;
                z-index: var(--ll-dock-z, 1) !important;
            }

            .new-chat-message.ll-mirrored-message {
                display: block !important; margin-top: 2px !important; margin-bottom: 2px !important; margin-right: 4px !important; background: transparent !important;
                border: none !important; box-sizing: border-box !important; width: auto !important; max-width: calc(100% - 4px) !important; min-width: 0 !important;
                padding-right: 0 !important; color: #e4e4e7 !important; line-height: 1.3 !important;
                position: relative !important; font-family: inherit !important;
                contain: content;
            }
            .ll-msg-header-line { font-size: inherit; line-height: 1.25; margin-bottom: 2px; word-break: break-word; }
            .ll-msg-time { color: #d4d4d8 !important; font-weight: 600; margin-right: 3px; }
            .ll-msg-subtle-badge { color: #a1a1aa !important; font-size: inherit; font-weight: 700; margin-right: 4px; cursor: pointer; }
            .ll-msg-subtle-badge:hover { color: #e4e4e7 !important; }
            .ll-msg-author { font-weight: 700 !important; cursor: pointer; }
            .ll-msg-author:hover { text-decoration: underline; }
            .ll-msg-char { color: #a1a1aa !important; font-size: 10px; font-weight: 400; }
            .ll-msg-char b { color: #d4d4d8 !important; font-weight: 600; }
            .ll-msg-colon { margin-right: 4px; font-weight: 700; }
            .ll-msg-body-text { color: #f4f4f5 !important; font-size: inherit; word-break: break-word; }
            .ll-msg-notif { color: #f472b6 !important; font-weight: 700; }
            .ll-msg-mention { font-weight: 700; background: rgba(255,255,255,0.10); border-radius: 2px; padding: 0 2px; }
            .ll-msg-mention.ll-me { background: rgba(255,255,255,0.16); box-shadow: 0 0 0 1px rgba(255,255,255,0.25); }
            .new-chat-message.ll-mirrored-message.ll-mention-me { background: rgba(250,204,21,0.10) !important; box-shadow: inset 2px 0 0 #facc15 !important; }
            .ll-msg-guild { color: #a1a1aa !important; font-weight: 700; margin-right: 3px; }

            .ll-event-npc-strip {
                display: flex !important; align-items: center !important; gap: 6px !important;
                margin: 2px 0 3px 0 !important; padding: 5px 6px !important; border-radius: 6px !important; box-sizing: border-box !important;
                width: 100% !important; max-width: 100% !important; min-width: 0 !important; overflow: hidden !important;
                border: 1px solid transparent;
            }
            .ll-event-npc-strip img { width: 28px !important; height: 28px !important; border-radius: 4px !important; object-fit: contain !important; flex-shrink: 0 !important; }
            .ll-event-npc-details { flex: 1 !important; min-width: 0 !important; overflow: hidden !important; display: flex !important; flex-direction: column !important; gap: 1px !important; }
            .ll-event-npc-title-row { display: block !important; line-height: 1.25 !important; min-width: 0 !important; }
            .ll-nw { white-space: nowrap !important; }
            .ll-event-npc-title-row, .ll-event-npc-location { overflow-wrap: anywhere !important; }
            .ll-event-npc-strip.ll-hl {
                position: relative !important; outline: var(--ll-hl-bw, 1px) solid var(--ll-hl) !important;
                outline-offset: calc(-1 * var(--ll-hl-bw, 1px)) !important;
            }
            .ll-event-npc-strip.ll-hl::after {
                content: ''; position: absolute; inset: 0; border-radius: 6px; pointer-events: none;
                box-shadow: inset 0 0 var(--ll-hl-blur, 10px) var(--ll-hl-spread, 1px) var(--ll-hl);
                opacity: var(--ll-hl-op, 1);
            }
            .ll-event-npc-strip.ll-hl-pulse::after { will-change: opacity; animation: ll-hl-pulse var(--ll-hl-dur, 1.4s) ease-in-out infinite; }
            .ll-event-npc-strip.ll-hl-fill::after { background: var(--ll-hl-fillbg); }
            .ll-event-npc-strip.ll-hl-out::after { box-shadow: 0 0 var(--ll-hl-blur, 10px) var(--ll-hl-spread, 1px) var(--ll-hl); }
            .ll-event-npc-strip.ll-hl-out { overflow: visible !important; }
            .new-chat-message.ll-mirrored-message.ll-hl-outmsg { contain: none !important; }
            .new-chat-message.ll-mirrored-message.ll-hl-msg { background: var(--ll-hl-bg) !important; border-radius: 4px !important; }
            @keyframes ll-hl-pulse { 0%, 100% { opacity: calc(var(--ll-hl-op, 1) * 0.15); } 50% { opacity: var(--ll-hl-op, 1); } }
            .ll-event-npc-name { font-weight: 700 !important; font-size: 11.5px !important; word-break: normal !important; overflow-wrap: break-word !important; }
            .ll-event-npc-side { display: flex !important; flex-direction: column !important; align-items: flex-end !important; gap: 3px !important; flex-shrink: 0 !important; max-width: 56px !important; }
            .ll-event-npc-lvl { color: #9ca3af !important; font-size: 10.5px !important; white-space: nowrap !important; flex-shrink: 0 !important; }
            .ll-event-npc-location { color: #9ca3af !important; font-size: 10px !important; line-height: 1.25 !important; }
            .ll-event-npc-pill {
                background: #ef4444 !important; color: #fff !important; font-family: inherit !important; font-size: 9.5px !important;
                font-weight: 700 !important; padding: 1px 6px !important; border-radius: 9999px !important; line-height: 1.2 !important; flex-shrink: 0 !important;
            }
            .ll-go-btn {
                flex-shrink: 0 !important; cursor: pointer !important; font-family: inherit !important; font-size: 10px !important;
                font-weight: 700 !important; line-height: 1 !important; padding: 4px 6px !important; border-radius: 4px !important;
                color: #e4e4e7 !important; background: rgba(39,39,42,0.9) !important; border: 1px solid #52525b !important;
                user-select: none !important; pointer-events: auto !important;
                max-width: 56px !important; overflow: hidden !important; text-overflow: ellipsis !important; white-space: nowrap !important;
                box-sizing: border-box !important;
            }
            .ll-go-btn:hover { background: #3f3f46 !important; color: #fff !important; border-color: #71717a !important; }
            .ll-go-btn.ll-go-busy { opacity: 0.6 !important; cursor: wait !important; }
            .ll-go-btn.ll-go-ok { background: rgba(22,101,52,0.9) !important; border-color: #22c55e !important; color: #fff !important; }
            .ll-go-btn.ll-go-err { background: rgba(127,29,29,0.9) !important; border-color: #ef4444 !important; color: #fff !important; }
            #ll-char-tooltip {
                position: fixed; z-index: 99999; pointer-events: none; display: none; align-items: center; gap: 6px;
                background: #09090b; border: 1px solid #3f3f46; border-radius: 6px; padding: 4px 8px;
                box-shadow: 0 6px 18px rgba(0,0,0,0.75); color: #f4f4f5; font-family: inherit; font-size: 11px; font-weight: 700;
                white-space: nowrap; line-height: 1.2;
            }
            #ll-char-tooltip .ll-char-sprite {
                width: 20px; height: 20px; flex-shrink: 0; border-radius: 3px;
                background-size: 600% auto; background-position: -5px -2px; background-repeat: no-repeat;
                image-rendering: pixelated;
            }
        `;
        (document.head || document.documentElement).appendChild(style);
    }

    // =========================================================================
    // 2. MOST DO REACTA LOOTLOGA (dane wiadomości bez zgadywania z DOM)
    // =========================================================================
    let reactPropsKey = null;

    function getReactProps(el) {
        if (!el) return null;
        if (reactPropsKey && el[reactPropsKey]) return el[reactPropsKey];
        for (const k in el) {
            if (k.startsWith('__reactProps$')) {
                reactPropsKey = k;
                return el[k];
            }
        }
        return null;
    }

    function findElementInChildren(children, test, depth) {
        if (!children || depth > 6) return null;
        if (Array.isArray(children)) {
            for (let i = 0; i < children.length; i++) {
                const r = findElementInChildren(children[i], test, depth + 1);
                if (r) return r;
            }
            return null;
        }
        if (typeof children !== 'object' || !children.props) return null;
        if (test(children.props)) return children.props;
        return findElementInChildren(children.props.children, test, depth + 1);
    }

    const isMessageProps = p => p && p.message && typeof p.message === 'object' && typeof p.message.id === 'string' && p.message.timestamp;

    function readRowProps(row) {
        const props = getReactProps(row);
        if (!props) return null;
        return findElementInChildren(props.children, isMessageProps, 0);
    }

    // --- Klasyfikacja NPC: 1:1 z @lootlog/domain/npc-type (getNpcType) ---
    function normalizeNpcIcon(icon) {
        const rel = String(icon || '').replace(/^(?:(?:(?:[a-z][a-z\d+.-]*:)?\/\/[^/?#]*)?\/obrazki\/npc\/)+/i, '');
        return rel.startsWith('/') ? rel.slice(1) : rel;
    }

    function npcIconUrl(icon) {
        if (!icon) return '';
        if (/^(?:https?:)?\/\//i.test(icon)) return icon;
        return NPC_CDN + normalizeNpcIcon(icon);
    }

    function getNpcType(npc) {
        const wt = +npc.wt || 0;
        const type = npc.type;
        if (npc.name && /(?:^|\s)(?:Tropiciel Herosów|Hero Hunter)$/u.test(String(npc.name).trim())) return 'HERO_TRACKER';
        if (type === 0 && wt > 29 && wt < 80) return 'ELITE3';
        if ((type === 5 || type === 0) && !npc.prof) return 'NPC';
        if (wt > 99) return 'TITAN';
        if (wt > 89) return 'COLOSSUS';
        if (wt > 79 && wt < 90) {
            const ev = npc.isHeroFromEvent === true || (npc.icon && normalizeNpcIcon(npc.icon).startsWith('hev/'));
            return ev ? 'EVENT_HERO' : 'HERO';
        }
        if (wt > 29) return 'ELITE3';
        if (wt >= 20) return 'ELITE2';
        if (wt > 9) return 'ELITE';
        return 'COMMON';
    }

    let npcColors = Object.assign({}, DEFAULT_NPC_COLORS);
    let npcColorsSig = '';

    function absorbNpcColors(c) {
        if (!c || typeof c !== 'object') return false;
        const sig = Object.keys(DEFAULT_NPC_COLORS).map(k => c[k] || '').join('|');
        if (sig === npcColorsSig) return false;
        npcColorsSig = sig;
        const next = Object.assign({}, DEFAULT_NPC_COLORS);
        for (const k of Object.keys(DEFAULT_NPC_COLORS)) {
            if (typeof c[k] === 'string' && /^#[0-9a-f]{6}$/i.test(c[k])) next[k] = c[k].toUpperCase();
        }
        npcColors = next;
        return true;
    }

    function colorForType(t) {
        return npcColors[t] || DEFAULT_NPC_COLORS[t] || '#DB5ABA';
    }

    // =========================================================================
    // 3. MODEL WPISU
    // =========================================================================
    function timeFromEpoch(ms) {
        const d = new Date(ms);
        const h = d.getHours(), m = d.getMinutes(), s = d.getSeconds();
        return { timeStr: pad2(h) + ':' + pad2(m) + ':' + pad2(s), timeSec: h * 3600 + m * 60 + s };
    }

    const LOCATION_RE = /\(\s*\d+\s*,\s*\d+\s*\)/;

    const knownGuilds = new Map(); // guildName -> Set(worlds)

    function scanLootlogServers() {
        const ll = findLL();
        if (!ll || !ll.box) return;
        const imgs = ll.box.querySelectorAll('button img[alt], [role="tab"] img[alt], [role="button"] img[alt]');
        for (let i = 0; i < imgs.length; i++) {
            const alt = (imgs[i].getAttribute('alt') || '').trim();
            if (alt && !/^(wszystkie|all|\*)$/i.test(alt) && !knownGuilds.has(alt)) {
                knownGuilds.set(alt, new Set());
            }
        }
        const btns = ll.box.querySelectorAll('button, [role="tab"]');
        for (let i = 0; i < btns.length; i++) {
            const p = getReactProps(btns[i]);
            if (p) {
                const gName = (p.guild && p.guild.name) || p.guildName || '';
                if (gName && !knownGuilds.has(gName)) knownGuilds.set(gName, new Set());
            }
            const lbl = (btns[i].getAttribute('aria-label') || btns[i].getAttribute('title') || '').trim();
            if (lbl && btns[i].querySelector('img') && !/^(wszystkie|all|\*|czat|chat)$/i.test(lbl) && !knownGuilds.has(lbl)) {
                knownGuilds.set(lbl, new Set());
            }
        }
    }

    function getCurrentWorld() {
        try {
            const eng = getEng();
            const w = eng && eng.worldConfig && typeof eng.worldConfig.getWorldName === 'function'
                ? eng.worldConfig.getWorldName() : '';
            return String(w || '').trim().toLowerCase();
        } catch (e) { return ''; }
    }

    function entryFromReact(p) {
        const msg = p.message;
        const epochMs = Date.parse(msg.timestamp) || Date.now();
        const t = timeFromEpoch(epochMs);
        const cd = msg.characterData || null;
        const member = p.member || null;
        const author = (member && member.name) || (cd && cd.nick) || '?';
        const authorColor = member && member.color ? '#' + Number(member.color).toString(16).padStart(6, '0') : '#FFFFFF';
        const guildName = p.guildName || '';
        const world = String((cd && cd.world) || msg.world || p.world || '').trim().toLowerCase();

        if (guildName) {
            let ws = knownGuilds.get(guildName);
            if (!ws) { ws = new Set(); knownGuilds.set(guildName, ws); }
            if (world) ws.add(world);
        }

        if (p.npcTypeColors) absorbNpcColors(p.npcTypeColors);

        const e = {
            id: msg.id,
            epochMs,
            timeSec: t.timeSec,
            timeStr: t.timeStr,
            author,
            authorColor,
            guild: p.all ? guildName : '',
            guildName,
            guildId: msg.guildId || p.guildId || '',
            world,
            char: cd ? {
                nick: cd.nick,
                lvl: cd.lvl,
                prof: cd.prof,
                icon: cd.icon ? (/^(?:https?:)?\/\//i.test(cd.icon) ? cd.icon : 'https://micc.garmory-cdn.cloud/obrazki/postacie/' + String(cd.icon).replace(/^\/+/, '').replace(/^obrazki\/postacie\//i, '')) : ''
            } : null,
            text: '',
            notif: false,
            npc: null,
            count: 1,
            kind: 'text',
            src: 'react'
        };

        if (msg.type === 'NPC' && msg.npc) {
            const n = msg.npc;
            e.kind = 'npc';
            e.count = +p.count || 1;
            const coords = (n.x !== undefined && n.y !== undefined) ? `(${n.x}, ${n.y})` : '';
            e.npc = {
                name: n.name,
                lvl: n.lvl,
                prof: n.prof || '',
                loc: [String(n.location || '').trim(), coords].filter(Boolean).join(' '),
                type: getNpcType(n),
                icon: n.icon ? npcIconUrl(n.icon) : ''
            };
        } else {
            e.text = String(msg.message || '');
            e.notif = msg.type === 'NOTIFICATION';
            e.mentions = findMentions(e.text, p.mentionContext);
            e.mentionsMe = e.mentions.some(m => m.me);
            if (!e.notif && LOCATION_RE.test(e.text)) e.kind = 'location';
        }
        return e;
    }

    function computeEpochFromClock(hh, mm, ss) {
        const now = new Date();
        const d = new Date(now.getFullYear(), now.getMonth(), now.getDate(), hh, mm, ss || 0, 0);
        if (d.getTime() > now.getTime() + 120000) d.setDate(d.getDate() - 1);
        return d.getTime();
    }

    function guessTypeFromImg(src) {
        const s = String(src || '').toLowerCase();
        if (s.includes('/tyt/')) return 'TITAN';
        if (s.includes('/kol/')) return 'COLOSSUS';
        if (s.includes('/hev/')) return 'EVENT_HERO';
        if (s.includes('/her/')) return 'HERO';
        if (s.includes('/e3/')) return 'ELITE3';
        return 'ELITE2';
    }

    function entryFromDom(row) {
        const raw = (row.textContent || '').replace(/\s+/g, ' ').trim();
        const hm = raw.match(/^\[(\d{1,2}):(\d{2})(?::(\d{2}))?\]\s*(?:\[[^\]]+\]\s*)?([^:]{1,40}?):\s*([\s\S]*)$/);
        if (!hm) return null;
        const epochMs = computeEpochFromClock(+hm[1], +hm[2], hm[3] ? +hm[3] : 0);
        const t = timeFromEpoch(epochMs);
        const author = hm[4].trim();
        let rest = hm[5].trim();
        const img = row.querySelector('img');
        const e = {
            id: '', epochMs, timeSec: t.timeSec, timeStr: t.timeStr, author, authorColor: '#FFFFFF',
            guild: '', char: null, text: '', notif: false, npc: null, count: 1, kind: 'text', src: 'dom'
        };
        const colored = row.querySelector('[style*="color"]');
        if (colored && colored.style && colored.style.color) e.authorColor = colored.style.color;

        const badge = rest.match(/\bx(\d+)\b/i);
        if (badge) { e.count = +badge[1]; rest = rest.replace(badge[0], ' ').replace(/\s+/g, ' ').trim(); }

        const lvl = rest.match(/\(\s*(\d+)\s*([a-z]*)\s*\)/i);
        if (img && lvl) {
            e.kind = 'npc';
            e.npc = {
                name: rest.slice(0, lvl.index).trim(),
                lvl: +lvl[1],
                prof: lvl[2] || '',
                loc: rest.slice(lvl.index + lvl[0].length).trim(),
                type: guessTypeFromImg(img.src),
                icon: img.src
            };
        } else {
            e.text = rest;
            if (/^\[P\]/.test(rest)) { e.notif = true; e.text = rest.replace(/^\[P\]\s*/, ''); }
            else if (LOCATION_RE.test(rest)) e.kind = 'location';
        }
        e.id = 'dom:' + normKey(author) + ':' + Math.floor(epochMs / 60000) + ':' +
            (e.npc ? normKey(e.npc.name) + ':' + normKey(e.npc.loc) : normKey(e.text.slice(0, 40)));
        return e;
    }

    // =========================================================================
    // 4. RENDEROWANIE WPISÓW W CZACIE GRY
    // =========================================================================
    function formatCharacter(e) {
        if (!settings.showCharacter || !e.char || !e.char.nick) return '';
        const c = e.char;
        const lvlProf = (c.lvl ? String(c.lvl) : '') + (c.prof || '');
        const same = normKey(c.nick) === normKey(e.author);
        const title = `Postać: ${c.nick}${lvlProf ? ' (' + lvlProf + ')' : ''}`;
        const inner = same
            ? (lvlProf ? `(${escapeHtml(lvlProf)})` : '')
            : `(<b>${escapeHtml(c.nick)}</b>${lvlProf ? ' ' + escapeHtml(lvlProf) : ''})`;
        if (!inner) return '';
        return ` <span class="ll-msg-char" title="${escapeHtml(title)}">${inner}</span>`;
    }

    const MENTION_BOUNDARY = /[\s.,!?;:()[\]{}"'`<>/\\|]/;
    const isBoundary = c => c === undefined || MENTION_BOUNDARY.test(c);
    const normMention = v => String(v || '').trim().replace(/\s+/g, ' ').toLocaleLowerCase();
    const mentionEntityCache = new WeakMap();

    function mentionEntities(ctx) {
        if (!ctx || typeof ctx !== 'object') return [];
        const cached = mentionEntityCache.get(ctx);
        if (cached) return cached;
        const map = new Map();
        const add = (names, me, colors) => (Array.isArray(names) ? names : []).forEach(name => {
            const n = normMention(name);
            if (!n) return;
            const color = colors && colors[n] ? '#' + colors[n] : null;
            const ex = map.get(n);
            if (ex) { ex.me = ex.me || me; ex.color = ex.color || color; return; }
            map.set(n, { name: String(name), norm: n, me, color });
        });
        add(ctx.memberNames, false, ctx.memberColorsByName);
        add(ctx.roleNames, false, ctx.roleColorsByName);
        add(ctx.currentUserNames, true, ctx.memberColorsByName);
        add(ctx.currentUserRoleNames, true, ctx.roleColorsByName);
        const list = Array.from(map.values()).sort((a, b) => b.name.length - a.name.length);
        mentionEntityCache.set(ctx, list);
        return list;
    }

    function findMentions(text, ctx) {
        if (!text || text.indexOf('@') === -1) return [];
        const ents = mentionEntities(ctx);
        if (!ents.length) return [];
        const lower = text.toLocaleLowerCase();
        const out = [];
        let i = text.indexOf('@');
        while (i !== -1) {
            let next = i + 1;
            if (i === 0 || isBoundary(text[i - 1])) {
                for (const en of ents) {
                    const end = i + 1 + en.name.length;
                    if (lower.slice(i + 1, end) !== en.norm || !isBoundary(text[end])) continue;
                    out.push({ s: i, e: end, c: en.color, me: en.me });
                    next = end;
                    break;
                }
            }
            i = text.indexOf('@', next);
        }
        return out;
    }

    function formatText(txt, mentions) {
        if (!mentions || !mentions.length) return escapeHtml(txt);
        let html = '', cur = 0;
        for (const m of mentions) {
            if (m.s < cur) continue;
            html += escapeHtml(txt.slice(cur, m.s));
            const style = m.c ? ` style="color:${escapeHtml(m.c)} !important;"` : '';
            html += `<span class="ll-msg-mention${m.me ? ' ll-me' : ''}"${style}>${escapeHtml(txt.slice(m.s, m.e))}</span>`;
            cur = m.e;
        }
        return html + escapeHtml(txt.slice(cur));
    }

    function buildHtml(e) {
        const charTip = (e.char && e.char.nick)
            ? `${e.char.nick}${(e.char.lvl || e.char.prof) ? ' (' + (e.char.lvl || '') + (e.char.prof || '') + ')' : ''}`
            : '';
        const charIcon = (e.char && e.char.icon) ? e.char.icon : '';
        const head =
            `<span class="ll-msg-time">[${escapeHtml(e.timeStr)}]</span>` +
            `<span class="ll-msg-subtle-badge" data-ll-act="open" title="Otwórz czat Lootloga">[LL]</span>` +
            (e.guild ? `<span class="ll-msg-guild">[${escapeHtml(e.guild)}]</span>` : '') +
            `<span class="ll-msg-author" data-ll-act="open"${charTip ? ` data-ll-char="${escapeHtml(charTip)}"` : ''}${charIcon ? ` data-ll-char-icon="${escapeHtml(charIcon)}"` : ''} style="color:${escapeHtml(e.authorColor)} !important;">${escapeHtml(e.author)}</span>` +
            formatCharacter(e) +
            `<span class="ll-msg-colon" style="color:${escapeHtml(e.authorColor)} !important;">:</span>`;

        if (e.kind === 'npc' && e.npc) {
            const n = e.npc;
            const color = colorForType(n.type);
            const lvl = (n.lvl ? `(${escapeHtml(String(n.lvl) + (n.prof || ''))})` : '');
            const go = settings.quickGoButton
                ? `<span class="ll-go-btn" data-ll-act="go" title="Wyślij „${escapeHtml(settings.quickGoText)}” na czat Lootloga">${escapeHtml(settings.quickGoText)}</span>`
                : '';
            return `<div class="ll-msg-header-line">${head}</div>` +
                `<div class="ll-event-npc-strip" style="background:${hexToRgba(color, 0.14)} !important;border-color:${hexToRgba(color, 0.4)} !important;">` +
                (n.icon ? `<img src="${escapeHtml(n.icon)}" alt="" loading="lazy" decoding="async">` : '') +
                `<div class="ll-event-npc-details"><div class="ll-event-npc-title-row">` +
                nameWithLevel(n.name, lvl, color) +
                `</div>` +
                (n.loc ? `<span class="ll-event-npc-location">${escapeHtml(n.loc)}</span>` : '') +
                `</div>` +
                ((e.count > 1 || go) ? `<div class="ll-event-npc-side">` +
                    (e.count > 1 ? `<span class="ll-event-npc-pill">x${e.count}</span>` : '') + go + `</div>` : '') +
                `</div>`;
        }

        const body = (e.notif ? '<span class="ll-msg-notif">[P]</span> ' : '') + formatText(e.text, e.mentions);
        return `<div class="ll-msg-header-line">${head}<span class="ll-msg-body-text">${body}</span></div>`;
    }

    function nameWithLevel(name, lvlHtml, color) {
        const str = String(name || '');
        const i = str.lastIndexOf(' ');
        const head = i >= 0 ? str.slice(0, i + 1) : '';
        const last = i >= 0 ? str.slice(i + 1) : str;
        const style = `style="color:${color} !important;"`;
        return (head ? `<span class="ll-event-npc-name" ${style}>${escapeHtml(head)}</span>` : '') +
            `<span class="ll-nw"><span class="ll-event-npc-name" ${style}>${escapeHtml(last)}</span>` +
            (lvlHtml ? ` <span class="ll-event-npc-lvl">${lvlHtml}</span>` : '') + `</span>`;
    }

    const hlActive = new Map();
    let hlTimer = null;

    function highlightUntil(e) {
        if (!e || e.kind !== 'npc' || !e.npc) return 0;
        const types = Array.isArray(settings.highlightTypes) ? settings.highlightTypes : [];
        if (!types.includes(e.npc.type)) return 0;
        const until = e.epochMs + (+settings.highlightMinutes || 3) * 60000;
        return until > Date.now() ? until : 0;
    }

    function clearHighlight(el) {
        const strip = el.querySelector('.ll-event-npc-strip');
        if (strip) strip.classList.remove('ll-hl', 'll-hl-pulse', 'll-hl-frame', 'll-hl-fill', 'll-hl-out');
        el.classList.remove('ll-hl-msg', 'll-hl-outmsg');
        hlActive.delete(el);
    }

    function applyHighlight(el, e, forceUntil) {
        const strip = el.querySelector('.ll-event-npc-strip');
        if (!strip) return;
        const until = forceUntil || highlightUntil(e);
        clearHighlight(el);
        if (!until) return;

        const color = (settings.hlColor && settings.hlColor !== 'type') ? settings.hlColor : colorForType(e.npc.type);
        const style = HL_STYLES.some(x => x[0] === settings.hlStyle) ? settings.hlStyle : 'pulse';
        const speed = (HL_SPEEDS.find(x => x[0] === settings.hlSpeed) || HL_SPEEDS[1])[2];
        strip.classList.add('ll-hl', 'll-hl-' + style);
        const num = (v, d, lo, hi) => Math.max(lo, Math.min(hi, isFinite(+v) ? +v : d));
        const op = num(settings.hlOpacity, 100, 0, 100) / 100;
        strip.style.setProperty('--ll-hl', color);
        strip.style.setProperty('--ll-hl-dur', speed);
        strip.style.setProperty('--ll-hl-blur', num(settings.hlBlur, 10, 0, 40) + 'px');
        strip.style.setProperty('--ll-hl-spread', num(settings.hlSpread, 1, 0, 10) + 'px');
        strip.style.setProperty('--ll-hl-bw', num(settings.hlBorder, 1, 0, 4) + 'px');
        strip.style.setProperty('--ll-hl-op', String(op));
        strip.style.setProperty('--ll-hl-fillbg', hexToRgba(color, 0.3));
        if (settings.hlGlowOut) { strip.classList.add('ll-hl-out'); el.classList.add('ll-hl-outmsg'); }
        if (settings.hlScope === 'message') {
            el.classList.add('ll-hl-msg');
            el.style.setProperty('--ll-hl-bg', hexToRgba(color, 0.16));
        }
        hlActive.set(el, until);
        if (!hlTimer) hlTimer = setInterval(expireHighlights, 1000);
    }

    function expireHighlights() {
        const now = Date.now();
        for (const [el, until] of hlActive) {
            if (now >= until) clearHighlight(el);
        }
        if (!hlActive.size) { clearInterval(hlTimer); hlTimer = null; }
    }

    let previewUntil = 0;
    function previewActive() {
        if (Date.now() >= previewUntil) return false;
        previewHighlight(previewUntil);
        return true;
    }

    function previewHighlight(keepUntil) {
        const items = sortedItems().filter(i => i.e.kind === 'npc' && Object.keys(i.els).length);
        const item = items[items.length - 1];
        if (!item) { gameMessage('[LL] Brak potwora na czacie do podglądu.'); return; }
        const until = (typeof keepUntil === 'number' && keepUntil) || (Date.now() + 10000);
        previewUntil = until;
        for (const ch in item.els) applyHighlight(item.els[ch], item.e, until);
        refreshGameScroll();
    }

    function refreshHighlights() {
        for (const item of entries.values()) {
            for (const ch in item.els) applyHighlight(item.els[ch], item.e);
        }
    }

    function createMirrorEl(e) {
        const el = document.createElement('div');
        el.className = 'new-chat-message ll-mirrored-message' + (e.kind === 'npc' ? ' ll-mirrored-event' : '');
        el.dataset.llTimeSec = String(e.timeSec);
        el.dataset.llId = e.id;
        el._llHtml = buildHtml(e);
        el.innerHTML = el._llHtml;
        if (e.kind === 'npc') applyHighlight(el, e);
        el.classList.toggle('ll-mention-me', !!(e.mentionsMe && settings.highlightMentions));
        return el;
    }

    function updateMirrorEl(el, e) {
        const html = buildHtml(e);
        if (el._llHtml === html) return false;
        el._llHtml = html;
        el.innerHTML = html;
        el.dataset.llTimeSec = String(e.timeSec);
        if (e.kind === 'npc') applyHighlight(el, e);
        el.classList.toggle('ll-mention-me', !!(e.mentionsMe && settings.highlightMentions));
        return true;
    }

    let charTooltipEl = null;
    function getCharTooltip() {
        if (charTooltipEl && charTooltipEl.isConnected) return charTooltipEl;
        charTooltipEl = document.createElement('div');
        charTooltipEl.id = 'll-char-tooltip';
        document.body.appendChild(charTooltipEl);
        return charTooltipEl;
    }

    function onMirrorOver(ev) {
        const t = ev.target;
        const auth = t && t.closest ? t.closest('.ll-msg-author[data-ll-char]') : null;
        if (!auth) return;
        const tip = getCharTooltip();
        const txt = auth.getAttribute('data-ll-char') || '';
        const icon = auth.getAttribute('data-ll-char-icon') || '';
        tip.innerHTML = (icon ? `<span class="ll-char-sprite" style="background-image:url('${escapeHtml(icon)}')"></span>` : '') + `<span>${escapeHtml(txt)}</span>`;
        tip.style.display = 'flex';
        const r = auth.getBoundingClientRect();
        const top = Math.max(4, r.top - tip.offsetHeight - 6);
        const left = Math.max(4, Math.min(window.innerWidth - tip.offsetWidth - 8, r.left));
        tip.style.top = top + 'px';
        tip.style.left = left + 'px';
    }

    function onMirrorOut(ev) {
        const t = ev.target;
        const auth = t && t.closest ? t.closest('.ll-msg-author[data-ll-char]') : null;
        if (!auth) return;
        if (charTooltipEl) charTooltipEl.style.display = 'none';
    }

    function onMirrorClick(ev) {
        const t = ev.target;
        if (!t || !t.closest) return;
        const actEl = t.closest('[data-ll-act]');
        if (!actEl || !actEl.closest('.ll-mirrored-message')) return;
        const act = actEl.getAttribute('data-ll-act');
        ev.preventDefault();
        ev.stopPropagation();
        if (act === 'open') {
            activateLootlogTab();
        } else if (act === 'go') {
            quickGo(actEl);
        }
    }

    // =========================================================================
    // 5. WYSYŁANIE NA CZAT LOOTLOGA (/x tekst, przycisk „idę”)
    // =========================================================================
    const sendQueue = [];
    let sendBusy = false;

    const nextFrame = () => new Promise(r => requestAnimationFrame(() => r()));
    const sleep = ms => new Promise(r => setTimeout(r, ms));

    function getLootlogEditor() {
        const ll = findLL();
        const root = (ll && ll.floatingRoot) || document;
        return root.querySelector('[data-slot="chat-input"][contenteditable="true"]') ||
            document.querySelector('[data-ll-draggable-window="chat"] [data-slot="chat-input"]');
    }

    const isEditorProps = p => p && typeof p.onChange === 'function' && typeof p.onKeyDown === 'function' && typeof p.message === 'string';

    function getEditorProps(editorEl) {
        let el = editorEl;
        for (let i = 0; el && i < 10; i++, el = el.parentElement) {
            const props = getReactProps(el);
            if (!props) continue;
            if (isEditorProps(props)) return props;
            const found = findElementInChildren(props.children, isEditorProps, 0);
            if (found) return found;
        }
        return null;
    }

    function fakeEnter() {
        return {
            key: 'Enter', code: 'Enter', keyCode: 13, which: 13,
            shiftKey: false, ctrlKey: false, altKey: false, metaKey: false,
            nativeEvent: { isComposing: false },
            preventDefault() {}, stopPropagation() {}, isDefaultPrevented() { return true; }
        };
    }

    async function waitFor(fn, timeoutMs) {
        const end = Date.now() + timeoutMs;
        while (Date.now() < end) {
            const v = fn();
            if (v) return v;
            await sleep(30);
        }
        return fn();
    }

    async function ensureLootlogChatMounted() {
        if (getLootlogEditor()) return true;
        if (!findLL()) tryAutoOpenLootlogChat();
        return !!(await waitFor(() => getLootlogEditor(), 2500));
    }

    async function sendViaReact(text) {
        const editor = getLootlogEditor();
        if (!editor) return { ok: false, reason: 'Nie znaleziono okna czatu Lootloga (włącz Czat w Lootlogu).' };

        let props = getEditorProps(editor);
        if (!props) return null;

        if (props.disabled) {
            const ok = await waitFor(() => { const p = getEditorProps(editor); return p && !p.disabled; }, 3000);
            if (!ok) return { ok: false, reason: 'Czat Lootloga jest zajęty lub nie wybrano gildii.' };
            props = getEditorProps(editor);
        }

        const prevDraft = props.message || '';
        props.onChange(text, 0);

        const ready = await waitFor(() => {
            const p = getEditorProps(editor);
            return p && p.message === text ? p : null;
        }, 1500);
        if (!ready) return { ok: false, reason: 'Lootlog nie przyjął treści wiadomości.' };

        await nextFrame();
        const fresh = getEditorProps(editor) || ready;
        fresh.onKeyDown(fakeEnter());

        const sent = await waitFor(() => {
            const p = getEditorProps(editor);
            return p && p.message !== text && !p.disabled;
        }, 6000);

        if (sent && prevDraft && prevDraft !== text) {
            const p = getEditorProps(editor);
            if (p && !p.message) p.onChange(prevDraft, prevDraft.length);
        }
        return sent ? { ok: true } : { ok: false, reason: 'Lootlog nie potwierdził wysłania (sprawdź połączenie).' };
    }

    async function sendViaDom(text) {
        const editor = getLootlogEditor();
        if (!editor) return { ok: false, reason: 'Nie znaleziono pola czatu Lootloga.' };
        const active = document.activeElement;
        try {
            editor.focus();
            document.execCommand('selectAll', false, null);
            document.execCommand('insertText', false, text);
            await sleep(60);
            editor.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true, cancelable: true }));
            await sleep(400);
            const left = (editor.textContent || '').trim();
            return left ? { ok: false, reason: 'Nie udało się wysłać (fallback).' } : { ok: true };
        } finally {
            if (!isLLTabActive && active && active !== editor && typeof active.focus === 'function') {
                try { active.focus(); } catch (e) {}
            }
        }
    }

    function sendToLootlog(text) {
        text = String(text || '').trim();
        if (!text) return Promise.resolve({ ok: false, reason: 'Pusta wiadomość.' });
        return new Promise(resolve => {
            sendQueue.push({ text, resolve });
            pumpSendQueue();
        });
    }

    async function pumpSendQueue() {
        if (sendBusy) return;
        sendBusy = true;
        try {
            while (sendQueue.length) {
                const job = sendQueue.shift();
                let res;
                try {
                    if (!(await ensureLootlogChatMounted())) {
                        res = { ok: false, reason: 'Okno czatu Lootloga jest wyłączone — włącz je w Lootlogu.' };
                    } else {
                        res = (await sendViaReact(job.text)) || (await sendViaDom(job.text));
                    }
                } catch (err) {
                    res = { ok: false, reason: String(err && err.message || err) };
                }
                if (!res.ok) gameMessage('[LL] Nie wysłano: ' + res.reason);
                job.resolve(res);
                scheduleScan();
            }
        } finally {
            sendBusy = false;
        }
    }

    const goCooldown = new WeakMap();
    function quickGo(btn) {
        const now = Date.now();
        if (btn.classList.contains('ll-go-busy') || (goCooldown.get(btn) || 0) > now) return;
        goCooldown.set(btn, now + 3000);
        btn.classList.remove('ll-go-ok', 'll-go-err');
        btn.classList.add('ll-go-busy');
        sendToLootlog(settings.quickGoText).then(res => {
            btn.classList.remove('ll-go-busy');
            btn.classList.add(res.ok ? 'll-go-ok' : 'll-go-err');
            setTimeout(() => btn.classList.remove('ll-go-ok', 'll-go-err'), 2500);
        });
    }

    // =========================================================================
    // 6. WYSZUKIWANIE OKNA CZATU LOOTLOGA
    // =========================================================================
    let cachedLL = null;
    let isLLTabActive = false;
    let lastGameChannel = null;

    function findLL() {
        if (cachedLL && cachedLL.floatingRoot.isConnected && cachedLL.box.isConnected) return cachedLL;
        cachedLL = null;

        const floatingRoot = document.getElementById('ll-chat') || document.querySelector('[data-ll-draggable-window="chat"]');
        if (!floatingRoot) return null;
        const box = floatingRoot.firstElementChild || floatingRoot;
        const titleEl = document.getElementById('ll-chat-title') || floatingRoot.querySelector('[id$="-title"], h2') || box;

        if (settings.dockWindowInTab && !isLLTabActive && !floatingRoot.classList.contains('ll-docked-offscreen')) {
            floatingRoot.classList.add('ll-docked-offscreen');
            floatingRoot.classList.remove('ll-docked-active');
        }
        cachedLL = { titleEl, box, floatingRoot };
        return cachedLL;
    }

    function focusLootlogInput() {
        const ed = getLootlogEditor();
        if (ed) { try { ed.focus(); } catch (e) {} }
    }

    let storageInitDone = false;
    function ensureLootlogChatEnabledInStorage() {
        if (storageInitDone) return;
        storageInitDone = true;
        try {
            for (let i = 0; i < localStorage.length; i++) {
                const key = localStorage.key(i);
                if (!key || !/lootlog|ll[-_:]|windows/i.test(key)) continue;
                const val = localStorage.getItem(key);
                if (!val || val.length > 200000 || val.indexOf('chat') === -1) continue;
                try {
                    const parsed = JSON.parse(val);
                    let changed = false;
                    const walk = obj => {
                        if (!obj || typeof obj !== 'object') return;
                        if (obj.chat && typeof obj.chat === 'object') {
                            ['open', 'isOpen', 'visible'].forEach(k => {
                                if (obj.chat[k] === false) { obj.chat[k] = true; changed = true; }
                            });
                        }
                        if (obj.state) walk(obj.state);
                        if (obj.windows) walk(obj.windows);
                    };
                    walk(parsed);
                    if (changed) localStorage.setItem(key, JSON.stringify(parsed));
                } catch (e) {}
            }
        } catch (e) {}
    }

    function tryAutoOpenLootlogChat() {
        if (document.getElementById('ll-chat')) return true;
        ensureLootlogChatEnabledInStorage();
        const buttons = document.querySelectorAll('button, [role="button"]');
        for (let i = 0; i < buttons.length; i++) {
            const btn = buttons[i];
            if (btn.closest('.new-chat-window')) continue;
            const label = (btn.getAttribute('title') || btn.getAttribute('aria-label') || btn.textContent || '').trim();
            if (/^(czat|chat)$/i.test(label)) { btn.click(); return true; }
        }
        return false;
    }

    function interceptLootlogCloseButton(titleEl) {
        const header = titleEl && titleEl.parentElement;
        if (!header || header.dataset.llCloseHooked === '1') return;
        header.dataset.llCloseHooked = '1';
        const right = header.lastElementChild;
        if (!right) return;
        right.addEventListener('click', function (e) {
            if (!settings.dockWindowInTab) return;
            const btns = right.querySelectorAll('button, [role="button"]');
            const last = btns[btns.length - 1];
            if (last && last.contains(e.target)) {
                e.preventDefault();
                e.stopPropagation();
                e.stopImmediatePropagation();
                switchToLastGameChannel();
            }
        }, true);
    }

    // =========================================================================
    // 7. DOKOWANIE OKNA W ZAKŁADCE [LL]
    // =========================================================================
    function setImp(el, prop, val) { if (el && el.style) el.style.setProperty(prop, val, 'important'); }

    function bringRootToPeak(root) {
        let targetZ = 35;
        try {
            const eng = getEng();
            if (eng && typeof eng.windowMaxZIndex === 'number') {
                eng.windowMaxZIndex = Math.max(eng.windowMaxZIndex + 1, 35);
                targetZ = eng.windowMaxZIndex;
            }
        } catch (e) {}
        setImp(root, 'z-index', String(targetZ));
    }

    function protectLootlogEvents(root) {
        if (!root || root.dataset.llProtected === '1') return;
        root.dataset.llProtected = '1';
        root.addEventListener('wheel', e => e.stopPropagation(), { passive: true });
        root.addEventListener('mousedown', () => {
            if (!settings.dockWindowInTab) bringRootToPeak(root);
        }, true);
    }

    function getCssZ(el) {
        if (!el) return null;
        const z = getComputedStyle(el).zIndex;
        if (!z || z === 'auto') return null;
        const n = parseInt(z, 10);
        return isFinite(n) ? n : null;
    }

    function getDockedZIndex(chatWin) {
        const ifLayer = (chatWin && chatWin.closest('.interface-layer, .layer')) || document.querySelector('.interface-layer');
        const alertsLayer = document.querySelector('.alerts-layer');
        const ifZ = getCssZ(ifLayer);
        const alZ = getCssZ(alertsLayer);
        const chatZ = getCssZ(chatWin);
        let z = ifZ !== null ? ifZ : (chatZ !== null ? chatZ : 1);
        if (alZ !== null && z >= alZ) z = alZ - 1;
        return Math.max(0, z);
    }

    const lastLayout = { show: null, left: -1, top: -1, width: -1, height: -1, z: -1, docked: null };

    function updateLayout(force) {
        const chatWin = document.querySelector('.new-chat-window');
        const ll = findLL();
        if (!ll) return;
        const root = ll.floatingRoot;

        interceptLootlogCloseButton(ll.titleEl);
        protectLootlogEvents(root);

        if (!settings.dockWindowInTab) {
            if (lastLayout.docked === false && !force) return;
            lastLayout.docked = false;
            lastLayout.show = null;
            isLLTabActive = false;
            document.documentElement.classList.add('ll-undocked');
            ['--ll-dock-left', '--ll-dock-top', '--ll-dock-w', '--ll-dock-h', '--ll-dock-z'].forEach(p =>
                document.documentElement.style.removeProperty(p)
            );
            ll.box.classList.remove('ll-box-docked-style');
            root.classList.remove('ll-docked-offscreen', 'll-docked-active');
            if (root.parentElement) root.parentElement.classList.remove('ll-root-passthru');
            if (chatWin) chatWin.classList.remove('ll-tab-mode-active');
            return;
        }

        if (lastLayout.docked !== true) {
            lastLayout.docked = true;
            document.documentElement.classList.remove('ll-undocked');
        }
        if (!ll.box.classList.contains('ll-box-docked-style')) ll.box.classList.add('ll-box-docked-style');

        const eng = getEng();
        const chatVisible = chatWin && chatWin.offsetParent !== null &&
            !(eng && eng.interface && typeof eng.interface.isShowLeftColumn === 'function' && !eng.interface.isShowLeftColumn());
        const show = isLLTabActive && chatVisible;

        if (!show) {
            if (lastLayout.show === false && root.classList.contains('ll-docked-offscreen') && !force) return;
            lastLayout.show = false;
            if (chatWin) chatWin.classList.remove('ll-tab-mode-active');
            root.classList.remove('ll-docked-active');
            root.classList.add('ll-docked-offscreen');
            if (root.parentElement) root.parentElement.classList.remove('ll-root-passthru');
            return;
        }

        if (root.parentElement) root.parentElement.classList.add('ll-root-passthru');
        chatWin.classList.add('ll-tab-mode-active');
        root.classList.remove('ll-docked-offscreen');
        root.classList.add('ll-docked-active');

        const winRect = chatWin.getBoundingClientRect();
        const tabs = chatWin.querySelector('.chat-channel-card-wrapper');
        const boxRect = (tabs || chatWin.parentElement || chatWin).getBoundingClientRect();
        const tabsBottom = tabs ? tabs.getBoundingClientRect().bottom : winRect.top + 26;
        const left = Math.round(boxRect.left);
        const top = Math.ceil(tabsBottom) + 1;
        const width = Math.max(160, Math.round(boxRect.width));
        const height = Math.max(100, Math.round(winRect.bottom - top));
        const z = getDockedZIndex(chatWin);

        if (!force && lastLayout.show === true && lastLayout.left === left && lastLayout.top === top &&
            lastLayout.width === width && lastLayout.height === height && lastLayout.z === z) return;

        Object.assign(lastLayout, { show: true, left, top, width, height, z });
        const docStyle = document.documentElement.style;
        docStyle.setProperty('--ll-dock-left', left + 'px');
        docStyle.setProperty('--ll-dock-top', top + 'px');
        docStyle.setProperty('--ll-dock-w', width + 'px');
        docStyle.setProperty('--ll-dock-h', height + 'px');
        docStyle.setProperty('--ll-dock-z', String(z));
    }

    let layoutRafPending = false;
    function scheduleLayout() {
        if (layoutRafPending) return;
        layoutRafPending = true;
        requestAnimationFrame(() => {
            layoutRafPending = false;
            try { updateLayout(); } catch (e) {}
        });
    }

    let scrollRaf = null;
    function refreshGameScroll() {
        if (scrollRaf) return;
        scrollRaf = requestAnimationFrame(() => {
            scrollRaf = null;
            try {
                const w = getEng().chatController.getChatMessageWrapper();
                if (w && typeof w.updateScroll === 'function') w.updateScroll();
            } catch (e) {}
        });
    }

    // =========================================================================
    // 8. KOMENDY CZATU GRY
    // =========================================================================
    let swallowNextEnterKeyup = false;

    function clearGameInput() {
        try {
            const cw = getEng().chatController.getChatInputWrapper();
            if (cw) {
                if (typeof cw.setBlockNearOnEnterUp === 'function') cw.setBlockNearOnEnterUp();
                if (typeof cw.clearInput === 'function') cw.clearInput();
            }
        } catch (e) {}
    }

    function consumeGameEnter(e) {
        swallowNextEnterKeyup = true;
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
        clearGameInput();
        try { getEng().interface.closePopupMenu(); } catch (err) {}
    }

    function isLootlogSlashCommand(cmd) {
        const lower = String(cmd || '').toLowerCase();
        if (!lower || lower === 'grp') return true;
        const esc = lower.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const re = new RegExp('(?:^|\\s)/' + esc + '(?:\\s|$)');
        const popups = document.querySelectorAll('[data-radix-popper-content-wrapper], [role="listbox"], [role="menu"]');
        for (let i = 0; i < popups.length; i++) {
            const txt = (popups[i].textContent || '').toLowerCase();
            if (re.test(txt)) return true;
        }
        return false;
    }

    function redirectLootlogInputToGameChat(editor, rawText) {
        const props = getEditorProps(editor);
        if (props && typeof props.onChange === 'function') {
            props.onChange('', 0);
        } else {
            editor.textContent = '';
        }
        switchToLastGameChannel();
        try {
            const iw = getEng().chatController.getChatInputWrapper();
            if (iw) {
                iw.focus();
                iw.setInput('');
                const mi = document.querySelector('.new-chat-window .magic-input');
                if (mi) {
                    // Ustawiamy innerHTML bezpośrednio (bez iw.addToInput), żeby MagicInput3.isSameValue()
                    // było false i parser CHANNEL_INPUT_DATA na pewno zadziałał przy keyup.
                    mi.innerHTML = escapeHtml(rawText).replace(/ $/, '&nbsp;');
                    const sel = window.getSelection();
                    if (sel) {
                        const range = document.createRange();
                        range.selectNodeContents(mi);
                        range.collapse(false);
                        sel.removeAllRanges();
                        sel.addRange(range);
                    }
                    mi.dispatchEvent(new KeyboardEvent('keyup', { key: ' ', code: 'Space', keyCode: 32, which: 32, bubbles: true }));
                }
            }
        } catch (e) {}
    }

    function setupSlashCommands() {
        const checkLootlogSpaceRedirect = () => {
            const ae = document.activeElement;
            if (!ae) return;

            if (!isLLTabActive && ae.classList && ae.classList.contains('magic-input')) {
                const raw = (ae.textContent || '').replace(/[\u200b-\u200d\ufeff]/g, '').replace(/\u00a0/g, ' ').replace(/\r?\n/g, '');
                if (/^\/(?:x|xx|loot)\s$/i.test(raw)) {
                    clearGameInput();
                    try { getEng().interface.closePopupMenu(); } catch (err) {}
                    activateLootlogTab();
                }
                return;
            }

            if (!isLLTabActive || !settings.redirectSlashFromLootlog) return;
            const el = ae.closest ? ae.closest('[data-slot="chat-input"]') : null;
            if (!el) return;
            const raw = (el.textContent || '').replace(/[\u200b-\u200d\ufeff]/g, '').replace(/\u00a0/g, ' ').replace(/\r?\n/g, '');
            const m = raw.match(/^\/([a-z0-9_-]+)\s$/i);
            if (m && !isLootlogSlashCommand(m[1])) {
                redirectLootlogInputToGameChat(el, raw);
            }
        };

        window.addEventListener('input', checkLootlogSpaceRedirect, true);
        window.addEventListener('keyup', function (e) {
            if (e.key === ' ' || e.code === 'Space') checkLootlogSpaceRedirect();
        }, true);

        window.addEventListener('keydown', function (e) {
            if (e.key !== 'Enter' || e.shiftKey) return;
            const ae = document.activeElement;
            if (!ae) return;

            const llEl = ae.closest ? ae.closest('[data-slot="chat-input"]') : null;
            if (isLLTabActive && settings.redirectSlashFromLootlog && llEl) {
                const raw = (llEl.textContent || '').replace(/[\u200b-\u200d\ufeff]/g, '').replace(/\u00a0/g, ' ').trim();
                const m = raw.match(/^\/([a-z0-9_-]+)(?:\s|$)/i);
                if (m && !isLootlogSlashCommand(m[1])) {
                    swallowNextEnterKeyup = true;
                    e.preventDefault();
                    e.stopPropagation();
                    e.stopImmediatePropagation();
                    redirectLootlogInputToGameChat(llEl, raw.includes(' ') ? raw : raw + ' ');
                }
                return;
            }

            if (!ae.classList || !ae.classList.contains('magic-input')) return;
            const el = ae;

            const raw = (el.textContent || '').replace(/\u00a0/g, ' ').trim();
            if (raw.charCodeAt(0) !== 47) return;

            let m;
            if ((m = raw.match(/^\/(?:x|xx|loot)(?:\s+([\s\S]+))?$/i))) {
                consumeGameEnter(e);
                const text = (m[1] || '').trim();
                if (text) {
                    sendToLootlog(text);
                } else {
                    activateLootlogTab();
                }
                return;
            }

            if ((m = raw.match(/^\/lootlog\s+(?:ide|idę)(?:\s+([\s\S]+))?$/i))) {
                consumeGameEnter(e);
                const t = (m[1] || '').trim();
                if (t) {
                    settings.quickGoText = t.slice(0, 40);
                    saveSettings();
                    rebuildAllMirrors();
                }
                gameMessage('[LL] Tekst szybkiego przycisku: „' + settings.quickGoText + '” (zmień: /lootlog ide <tekst>)');
                return;
            }

            if ((m = raw.match(/^\/lootlog\s+(?:podswietl|podświetl|hl)(?:\s+(\d{1,3}))?$/i))) {
                consumeGameEnter(e);
                if (m[1]) {
                    settings.highlightMinutes = Math.max(1, Math.min(240, +m[1]));
                    saveSettings();
                    refreshHighlights();
                }
                const names = TYPE_LABELS.filter(([t]) => (settings.highlightTypes || []).includes(t)).map(x => x[1]).join(', ') || 'brak';
                gameMessage('[LL] Podświetlanie: ' + names + ' przez ' + settings.highlightMinutes + ' min (zmień: /lootlog podswietl <min>, typy: PPM na LL)');
                return;
            }

            if (/^\/lootlog\s+(czysc|clear|clean)$/i.test(raw)) {
                consumeGameEnter(e);
                clearHistory();
                return;
            }

            if (/^\/lootlog\s+(kolory|colors|kolory\s+reset|reset)$/i.test(raw)) {
                consumeGameEnter(e);
                npcColorsSig = '';
                scanLootlog(true);
                rebuildAllMirrors();
                gameMessage('[LL] Kolory potworów są pobierane automatycznie z ustawień Lootloga — odświeżono.');
                return;
            }

            if (/^\/lootlog\s+(debug|status)$/i.test(raw)) {
                consumeGameEnter(e);
                const reactRows = Array.from(entries.values()).filter(x => x.e.src === 'react').length;
                gameMessage(`[LL Debug] Wpisów: ${entries.size} (z danych Lootloga: ${reactRows}), most React: ${reactPropsKey ? 'OK' : 'brak'}`);
                console.log('[LL Debug]', { entries: Array.from(entries.values()).map(x => x.e), npcColors, settings });
                return;
            }

            if (/^\/lootlog$/i.test(raw) || /^\/lootlog\s+(ustawienia|opcje|settings)$/i.test(raw)) {
                consumeGameEnter(e);
                toggleSettingsWindow();
                return;
            }

            if (/^\/lootlog\b/i.test(raw)) {
                consumeGameEnter(e);
                gameMessage('[LL] Komendy: /x <tekst> — wyślij na Lootloga | /x — otwórz zakładkę | /lootlog ide <tekst> | /lootlog podswietl <min> | /lootlog czysc | /lootlog kolory | /lootlog debug');
            }
        }, true);

        window.addEventListener('keyup', function (e) {
            if (e.key === 'Enter' && swallowNextEnterKeyup) {
                swallowNextEnterKeyup = false;
                e.preventDefault();
                e.stopPropagation();
                e.stopImmediatePropagation();
            }
        }, true);
    }

    // =========================================================================
    // 9. ZAKŁADKA [LL]
    // =========================================================================
    function switchToLastGameChannel() {
        const eng = getEng();
        deactivateLootlogTab();
        try {
            const avail = eng.chatController.getChatChannelsAvailable();
            const pref = settings.defaultChannel && settings.defaultChannel !== 'LAST' ? settings.defaultChannel : null;
            let target = pref || lastGameChannel;
            if (!target || target === CHANNEL_LL || (avail && typeof avail.checkAvailable === 'function' && !avail.checkAvailable(target))) {
                target = (avail && typeof avail.checkAvailable === 'function' && avail.checkAvailable('CLAN')) ? 'CLAN' : 'GENERAL';
            }
            eng.chatController.getChatWindow().setChannel(target);
        } catch (e) {}
    }

    function activateLootlogTab() {
        const eng = getEng();
        if (!eng || !eng.chatController) return;

        if (!settings.dockWindowInTab) {
            if (!findLL()) tryAutoOpenLootlogChat();
            const ll = findLL();
            if (ll) {
                bringRootToPeak(ll.floatingRoot);
                focusLootlogInput();
            } else {
                gameMessage('[LL] Włącz okno Czatu w Lootlogu.');
            }
            return;
        }

        try {
            const cw = eng.chatController.getChatWindow();
            if (!cw.getChatSize()) cw.chatToggle();
        } catch (e) {}

        if (!findLL()) tryAutoOpenLootlogChat();
        isLLTabActive = true;

        try {
            const $cw = eng.chatController.getChatWindow().get$chatWindow();
            $cw.find('.chat-channel-card').removeClass('active');
            $cw.find('.LOOTLOG-channel').addClass('active');
        } catch (e) {}
        try {
            const cardWrap = eng.chatController.getChatChannelCardWrapper();
            if (cardWrap && typeof cardWrap.setChannelCard === 'function') cardWrap.setChannelCard(CHANNEL_LL);
        } catch (e) {}

        updateLayout(true);
        setTimeout(() => {
            updateLayout(true);
            if (!findLL()) gameMessage('[LL] Włącz okno Czatu w Lootlogu.');
            else focusLootlogInput();
        }, 40);
    }

    function deactivateLootlogTab() {
        if (!isLLTabActive) return;
        isLLTabActive = false;
        const card = document.querySelector('.new-chat-window .LOOTLOG-channel');
        if (card) card.classList.remove('active');
        updateLayout(true);
        try { reinsertAllMirrors(); } catch (e) {}
    }

    function openContextMenu(e) {
        e.preventDefault();
        e.stopPropagation();
        toggleSettingsWindow();
    }

    // =========================================================================
    // 9b. OKNO USTAWIEŃ
    // =========================================================================
    let settingsWin = null;

    function injectSettingsStyles() {
        if (document.getElementById('ll-settings-styles')) return;
        const st = document.createElement('style');
        st.id = 'll-settings-styles';
        st.textContent = `
            #ll-settings-window {
                position: fixed; z-index: 99998; width: 300px; max-height: 80vh; display: flex; flex-direction: column;
                background: rgba(18,18,20,0.98); border: 1px solid #3f3f46; border-radius: 8px;
                box-shadow: 0 8px 24px rgba(0,0,0,0.6); color: #e4e4e7; font: 12px Arial, sans-serif;
            }
            #ll-settings-window .lls-head {
                display: flex; align-items: center; justify-content: space-between; padding: 7px 10px;
                background: #27272a; border-bottom: 1px solid #3f3f46; border-radius: 8px 8px 0 0; cursor: move; user-select: none;
            }
            #ll-settings-window .lls-title { font-weight: 700; font-size: 12px; color: #fff; }
            #ll-settings-window .lls-close { cursor: pointer; color: #a1a1aa; font-size: 16px; line-height: 1; padding: 0 2px; }
            #ll-settings-window .lls-close:hover { color: #fff; }
            #ll-settings-window .lls-body { overflow-y: auto; padding: 6px 10px 10px; }
            #ll-settings-window .lls-sec { margin-top: 8px; padding-top: 6px; border-top: 1px solid #27272a; }
            #ll-settings-window .lls-sec:first-child { border-top: none; margin-top: 2px; }
            #ll-settings-window .lls-sec-title { font-size: 10px; font-weight: 700; color: #a1a1aa; text-transform: uppercase; letter-spacing: .5px; margin-bottom: 4px; }
            #ll-settings-window label.lls-row { display: flex; align-items: center; gap: 7px; padding: 3px 0; cursor: pointer; }
            #ll-settings-window label.lls-row:hover { color: #fff; }
            #ll-settings-window .lls-grid { display: grid; grid-template-columns: 1fr 1fr; column-gap: 8px; }
            #ll-settings-window .lls-field { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 3px 0; }
            #ll-settings-window input[type=checkbox] { margin: 0; accent-color: #a855f7; cursor: pointer; }
            #ll-settings-window input[type=text], #ll-settings-window input[type=number], #ll-settings-window select {
                background: #09090b; color: #e4e4e7; border: 1px solid #3f3f46; border-radius: 4px; padding: 3px 5px; font: 12px Arial, sans-serif;
            }
            #ll-settings-window input[type=text] { width: 110px; }
            #ll-settings-window input[type=number] { width: 52px; }
            #ll-settings-window select { max-width: 150px; }
            #ll-settings-window input[type=color] { width: 28px; height: 22px; padding: 0; border: 1px solid #3f3f46; border-radius: 4px; background: none; cursor: pointer; }
            #ll-settings-window .lls-btn {
                display: inline-block; margin-top: 6px; padding: 5px 10px; border-radius: 4px; cursor: pointer;
                background: #27272a; border: 1px solid #52525b; color: #e4e4e7; font-weight: 700; user-select: none;
            }
            #ll-settings-window .lls-btn:hover { background: #3f3f46; color: #fff; }
            #ll-settings-window .lls-rng { display: flex; align-items: center; gap: 6px; }
            #ll-settings-window input[type=range] { width: 110px; accent-color: #a855f7; cursor: pointer; margin: 0; }
            #ll-settings-window .lls-rng b { width: 34px; text-align: right; color: #d4d4d8; font-weight: 600; font-size: 11px; }
            #ll-settings-window .lls-hint { color: #71717a; font-size: 10px; margin-top: 6px; line-height: 1.35; }
        `;
        (document.head || document.documentElement).appendChild(st);
    }

    function settingsHtml() {
        const cb = (key, label) => `<label class="lls-row"><input type="checkbox" data-key="${key}"${settings[key] ? ' checked' : ''}>${label}</label>`;
        const sel = (key, list) => `<select data-key="${key}">` +
            list.map(([v, l]) => `<option value="${escapeHtml(v)}"${settings[key] === v ? ' selected' : ''}>${escapeHtml(l)}</option>`).join('') + `</select>`;
        const types = Array.isArray(settings.highlightTypes) ? settings.highlightTypes : [];
        const rng = (key, label, min, max, unit) =>
            `<div class="lls-field"><span>${label}</span><span class="lls-rng"><input type="range" data-key="${key}" min="${min}" max="${max}" step="1" value="${+settings[key]}">` +
            `<b data-val-for="${key}">${+settings[key]}${unit}</b></span></div>`;
        const customColor = settings.hlColor && settings.hlColor !== 'type';
        const hiddenGuilds = Array.isArray(settings.hiddenGuilds) ? settings.hiddenGuilds : [];
        const curWorld = getCurrentWorld();
        const guildRows = Array.from(knownGuilds.entries()).map(([gName, worlds]) => {
            const wList = Array.from(worlds).join(', ');
            const label = escapeHtml(gName) + (wList ? ` <span style="color:#71717a;font-size:10px;">(${escapeHtml(wList)})</span>` : '');
            return `<label class="lls-row"><input type="checkbox" data-guildname="${escapeHtml(gName)}"${hiddenGuilds.includes(gName) ? '' : ' checked'}>${label}</label>`;
        }).join('');
        const DEFAULT_CHANS = [
            ['LAST', 'Ostatnio używany'], ['CLAN', 'Klanowy'], ['GENERAL', 'Ogólny'],
            ['LOCAL', 'Lokalny'], ['GLOBAL', 'Globalny'], ['GROUP', 'Grupowy'], ['PRIVATE', 'Prywatny']
        ];
        return `
            <div class="lls-head"><span class="lls-title">Czat Lootloga [LL] — ustawienia</span><span class="lls-close" data-act="close" title="Zamknij (Esc)">✕</span></div>
            <div class="lls-body">
                <div class="lls-sec">
                    <div class="lls-sec-title">Okno i kanały</div>
                    ${cb('dockWindowInTab', 'Okno Lootloga w zakładce [LL]')}
                    ${cb('mirrorToClan', 'Pokazuj na czacie klanowym')}
                    ${cb('mirrorToGeneral', 'Pokazuj na czacie ogólnym')}
                    ${cb('mirrorToLocal', 'Pokazuj na czacie lokalnym')}
                    ${cb('redirectSlashFromLootlog', 'Przekieruj komendy /... z [LL] na czat gry')}
                    <div class="lls-field"><span>Domyślny czat (powrót z [LL])</span>${sel('defaultChannel', DEFAULT_CHANS)}</div>
                </div>
                <div class="lls-sec">
                    <div class="lls-sec-title">Filtr światów i gildii</div>
                    ${cb('filterCurrentWorld', 'Tylko z aktualnego świata' + (curWorld ? ' (' + escapeHtml(curWorld) + ')' : ''))}
                    ${guildRows || '<div class="lls-hint" style="margin-top:2px;">Brak wykrytych gildii (otwórz czat Lootloga).</div>'}
                </div>
                <div class="lls-sec">
                    <div class="lls-sec-title">Co pokazywać</div>
                    ${cb('mirrorHeroes', 'Herosi, tytani, kolosi')}
                    ${cb('mirrorE2', 'Elity (E1 / E2 / E3)')}
                    ${cb('mirrorConversations', 'Rozmowy')}
                    ${cb('mirrorLocations', 'Udostępnione lokacje')}
                    ${cb('showCharacter', 'Postać autora (nick + poziom)')}
                    ${cb('highlightMentions', 'Wyróżniaj wzmianki o mnie (@nick / @rola)')}
                </div>
                <div class="lls-sec">
                    <div class="lls-sec-title">Szybki przycisk</div>
                    ${cb('quickGoButton', 'Przycisk przy potworach')}
                    <div class="lls-field"><span>Tekst przycisku</span><input type="text" data-key="quickGoText" maxlength="40" value="${escapeHtml(settings.quickGoText)}"></div>
                </div>
                <div class="lls-sec">
                    <div class="lls-sec-title">Podświetlanie potworów</div>
                    <div class="lls-grid">
                        ${TYPE_LABELS.map(([t, l]) => `<label class="lls-row"><input type="checkbox" data-hltype="${t}"${types.includes(t) ? ' checked' : ''}><span style="color:${colorForType(t)}">${l}</span></label>`).join('')}
                    </div>
                    <div class="lls-field"><span>Czas od zgłoszenia (min)</span><input type="number" data-key="highlightMinutes" min="1" max="240" value="${+settings.highlightMinutes || 3}"></div>
                    <div class="lls-field"><span>Styl</span>${sel('hlStyle', HL_STYLES)}</div>
                    <div class="lls-field"><span>Pulsowanie</span>${sel('hlSpeed', HL_SPEEDS.map(x => [x[0], x[1]]))}</div>
                    ${rng('hlBlur', 'Rozmycie', 0, 40, 'px')}
                    ${rng('hlSpread', 'Rozlanie', 0, 10, 'px')}
                    ${rng('hlOpacity', 'Siła', 0, 100, '%')}
                    ${rng('hlBorder', 'Ramka', 0, 4, 'px')}
                    ${cb('hlGlowOut', 'Poświata na zewnątrz karty')}
                    <div class="lls-field"><span>Zakres</span>${sel('hlScope', HL_SCOPES)}</div>
                    <div class="lls-field"><span>Kolor</span><span>
                        <select data-act="colormode"><option value="type"${customColor ? '' : ' selected'}>kolor typu</option><option value="custom"${customColor ? ' selected' : ''}>własny</option></select>
                        <input type="color" data-act="color" value="${customColor ? escapeHtml(settings.hlColor) : '#EF4444'}"${customColor ? '' : ' style="display:none"'}>
                    </span></div>
                    <span class="lls-btn" data-act="preview">👁 Podgląd (10 s)</span>
                </div>
                <div class="lls-hint">/x tekst — wyślij na czat Lootloga · /x — otwórz zakładkę · /lootlog — to okno · /lootlog czysc — wyczyść historię</div>
            </div>`;
    }

    const SETTING_EFFECTS = {
        dockWindowInTab: () => updateLayout(true),
        highlightMinutes: () => { refreshHighlights(); },
        hlStyle: () => { refreshHighlights(); previewHighlight(); },
        hlSpeed: () => { refreshHighlights(); previewHighlight(); },
        hlScope: () => { refreshHighlights(); previewHighlight(); },
        hlColor: () => { refreshHighlights(); previewHighlight(); },
        hlGlowOut: () => { refreshHighlights(); previewHighlight(); }
    };
    ['hlBlur', 'hlSpread', 'hlOpacity', 'hlBorder'].forEach(k => {
        SETTING_EFFECTS[k] = () => { refreshHighlights(); if (!previewActive()) previewHighlight(); };
    });

    function applySetting(key, value) {
        settings[key] = value;
        saveSettings();
        (SETTING_EFFECTS[key] || rebuildAllMirrors)();
    }

    function onSettingsChange(ev) {
        const t = ev.target;
        if (t.dataset.guildname) {
            const set = new Set(settings.hiddenGuilds || []);
            if (t.checked) set.delete(t.dataset.guildname); else set.add(t.dataset.guildname);
            settings.hiddenGuilds = Array.from(set);
            saveSettings();
            rebuildAllMirrors();
            return;
        }
        if (t.dataset.hltype) {
            const set = new Set(settings.highlightTypes || []);
            if (t.checked) set.add(t.dataset.hltype); else set.delete(t.dataset.hltype);
            settings.highlightTypes = Array.from(set);
            saveSettings();
            refreshHighlights();
            return;
        }
        const act = t.dataset.act;
        if (act === 'colormode') {
            const picker = settingsWin.querySelector('input[data-act="color"]');
            picker.style.display = t.value === 'custom' ? '' : 'none';
            applySetting('hlColor', t.value === 'custom' ? picker.value.toUpperCase() : 'type');
            return;
        }
        if (act === 'color') { applySetting('hlColor', t.value.toUpperCase()); return; }

        const key = t.dataset.key;
        if (!key) return;
        if (t.type === 'checkbox') applySetting(key, t.checked);
        else if (t.type === 'range') {
            const v = parseInt(t.value, 10) || 0;
            const lbl = settingsWin.querySelector(`[data-val-for="${key}"]`);
            if (lbl) lbl.textContent = v + (key === 'hlOpacity' ? '%' : 'px');
            applySetting(key, v);
        }
        else if (t.type === 'number') {
            const v = Math.max(1, Math.min(240, parseInt(t.value, 10) || 3));
            t.value = v;
            applySetting(key, v);
        } else if (key === 'quickGoText') {
            const v = t.value.trim().slice(0, 40) || 'ide';
            t.value = v;
            applySetting(key, v);
        } else applySetting(key, t.value);
    }

    function makeDraggable(win, handle) {
        handle.addEventListener('mousedown', ev => {
            if (ev.button !== 0 || ev.target.closest('[data-act]')) return;
            ev.preventDefault();
            const r = win.getBoundingClientRect();
            const dx = ev.clientX - r.left, dy = ev.clientY - r.top;
            const move = m => {
                const x = Math.max(0, Math.min(window.innerWidth - 60, m.clientX - dx));
                const y = Math.max(0, Math.min(window.innerHeight - 30, m.clientY - dy));
                win.style.left = x + 'px';
                win.style.top = y + 'px';
            };
            const up = () => {
                document.removeEventListener('mousemove', move, true);
                document.removeEventListener('mouseup', up, true);
                settings.settingsPos = { x: parseInt(win.style.left, 10), y: parseInt(win.style.top, 10) };
                saveSettings();
            };
            document.addEventListener('mousemove', move, true);
            document.addEventListener('mouseup', up, true);
        });
    }

    function closeSettingsWindow() {
        if (settingsWin) { settingsWin.remove(); settingsWin = null; }
    }

    function toggleSettingsWindow() {
        if (settingsWin) { closeSettingsWindow(); return; }
        scanLootlogServers();
        injectSettingsStyles();
        const win = document.createElement('div');
        win.id = 'll-settings-window';
        win.innerHTML = settingsHtml();
        const pos = settings.settingsPos;
        const x = pos && pos.x >= 0 && pos.x < window.innerWidth - 60 ? pos.x : Math.round(window.innerWidth / 2 - 150);
        const y = pos && pos.y >= 0 && pos.y < window.innerHeight - 30 ? pos.y : Math.round(window.innerHeight * 0.15);
        win.style.left = x + 'px';
        win.style.top = y + 'px';

        win.addEventListener('change', onSettingsChange);
        win.addEventListener('input', ev => { if (ev.target.type === 'range') onSettingsChange(ev); });
        win.addEventListener('click', ev => {
            const a = ev.target.closest('[data-act]');
            if (!a) return;
            if (a.dataset.act === 'close') closeSettingsWindow();
            else if (a.dataset.act === 'preview') previewHighlight();
        });
        ['keydown', 'keyup', 'keypress'].forEach(type => win.addEventListener(type, ev => {
            if (type === 'keydown' && ev.key === 'Escape') { closeSettingsWindow(); return; }
            if (type === 'keydown' && ev.key === 'Enter' && ev.target.tagName === 'INPUT') ev.target.blur();
            ev.stopPropagation();
        }));
        ['mousedown', 'wheel', 'contextmenu'].forEach(type => win.addEventListener(type, ev => ev.stopPropagation()));

        document.body.appendChild(win);
        settingsWin = win;
        makeDraggable(win, win.querySelector('.lls-head'));
    }

    function onChannelCardClick(e) {
        const card = e.target.closest && e.target.closest('.chat-channel-card');
        if (!card) return;

        if (card.classList.contains('LOOTLOG-channel')) {
            e.preventDefault();
            e.stopPropagation();
            e.stopImmediatePropagation();
            if (isLLTabActive) switchToLastGameChannel(); else activateLootlogTab();
            return;
        }

        const m = (card.className || '').match(/([A-Z_]+)-channel/);
        if (m && m[1]) lastGameChannel = m[1];

        if (isLLTabActive) {
            deactivateLootlogTab();
            if (m && m[1]) {
                try {
                    const eng = getEng();
                    const cardWrap = eng.chatController.getChatChannelCardWrapper();
                    if (cardWrap) cardWrap.setChannelCard('RESET');
                    eng.chatController.getChatWindow().setChannel(m[1]);
                } catch (err) {}
            }
        }
    }

    let resizeObserver = null;

    function setupGameChat() {
        const eng = getEng();
        if (!eng || !eng.chatController) return false;
        const chatWindow = eng.chatController.getChatWindow && eng.chatController.getChatWindow();
        if (!chatWindow) return false;
        const $cw = chatWindow.get$chatWindow();
        if (!$cw || !$cw.length) return false;

        if (!lastGameChannel) {
            const activeCard = $cw[0].querySelector('.chat-channel-card.active:not(.LOOTLOG-channel)');
            const m = activeCard && (activeCard.className || '').match(/([A-Z_]+)-channel/);
            if (m && m[1]) lastGameChannel = m[1];
        }

        if (!chatWindow._llHooked) {
            const orig = chatWindow.setChannel;
            chatWindow.setChannel = function (channelName) {
                if (channelName === CHANNEL_LL) { activateLootlogTab(); return; }
                if (channelName) lastGameChannel = channelName;
                deactivateLootlogTab();
                return orig.apply(this, arguments);
            };
            chatWindow._llHooked = true;
        }

        if (!chatWindow._llHookedEnter && typeof chatWindow.manageChatWindowAfterEnter === 'function') {
            const origEnter = chatWindow.manageChatWindowAfterEnter;
            chatWindow.manageChatWindowAfterEnter = function () {
                if (isLLTabActive) {
                    const ae = document.activeElement;
                    if (ae && ae.closest && ae.closest('#ll-chat, [data-ll-draggable-window="chat"]')) return;
                    switchToLastGameChannel();
                }
                return origEnter.apply(this, arguments);
            };
            chatWindow._llHookedEnter = true;
        }

        const iw = eng.chatController.getChatInputWrapper && eng.chatController.getChatInputWrapper();
        if (iw && !iw._llHooked) {
            iw._llHooked = true;
            if (typeof iw.setPrivateMessageProcedure === 'function') {
                const origPm = iw.setPrivateMessageProcedure;
                iw.setPrivateMessageProcedure = function () {
                    if (isLLTabActive) switchToLastGameChannel();
                    return origPm.apply(this, arguments);
                };
            }
            if (typeof iw.addToInput === 'function') {
                const origAdd = iw.addToInput;
                iw.addToInput = function (val, pleaseFocus) {
                    if (isLLTabActive && pleaseFocus) switchToLastGameChannel();
                    return origAdd.apply(this, arguments);
                };
            }
        }

        if (!eng.chatController._llHookedRebuilt && typeof eng.chatController.rebuiltMessage === 'function') {
            const orig = eng.chatController.rebuiltMessage;
            eng.chatController.rebuiltMessage = function () {
                const r = orig.apply(this, arguments);
                try { reinsertAllMirrors(); } catch (e) {}
                return r;
            };
            eng.chatController._llHookedRebuilt = true;
        }

        const mw = eng.chatController.getChatMessageWrapper && eng.chatController.getChatMessageWrapper();
        if (mw && !mw._llHookedAppend && typeof mw.appendMessageToMessageWrapper === 'function') {
            const orig = mw.appendMessageToMessageWrapper;
            mw.appendMessageToMessageWrapper = function () {
                const r = orig.apply(this, arguments);
                try {
                    const targets = getTargetWrappers();
                    for (const ch in targets) fixTailOrder(targets[ch]);
                } catch (e) {}
                return r;
            };
            mw._llHookedAppend = true;
        }

        const tabsEl = $cw[0].querySelector('.chat-channel-card-wrapper');
        if (tabsEl && !tabsEl.querySelector('.LOOTLOG-channel')) {
            const card = document.createElement('div');
            card.className = 'chat-channel-card card LOOTLOG-channel';
            card.innerHTML = '<span class="ll-tab-label">LL</span>';
            card.setAttribute('title', 'Czat Lootloga [LL]\n• LPM: otwórz czat / wróć na ostatni kanał\n• PPM: ustawienia\n• /x tekst — wyślij na czat Lootloga\n• /lootlog ide <tekst> — zmień tekst szybkiego przycisku\n• /lootlog czysc | debug');
            card.addEventListener('contextmenu', openContextMenu, true);
            const clanEl = tabsEl.querySelector('.CLAN-channel');
            if (clanEl && clanEl.nextSibling) tabsEl.insertBefore(card, clanEl.nextSibling);
            else tabsEl.appendChild(card);
        }

        if (!$cw[0]._llClickBound) {
            $cw[0]._llClickBound = true;
            $cw[0].addEventListener('click', onMirrorClick, true);
            $cw[0].addEventListener('mouseover', onMirrorOver, true);
            $cw[0].addEventListener('mouseout', onMirrorOut, true);
        }

        if (!resizeObserver && W.ResizeObserver) {
            resizeObserver = new ResizeObserver(scheduleLayout);
            resizeObserver.observe($cw[0]);
            window.addEventListener('resize', scheduleLayout, { passive: true });
        } else if (resizeObserver && resizeObserver._llTarget !== $cw[0]) {
            try { resizeObserver.disconnect(); resizeObserver.observe($cw[0]); } catch (e) {}
        }
        if (resizeObserver) resizeObserver._llTarget = $cw[0];
        return true;
    }

    // =========================================================================
    // 10. CHRONOLOGIA W CZACIE GRY
    // =========================================================================
    function parseTimeToSeconds(str) {
        const m = String(str || '').match(/(\d{1,2}):(\d{2})(?::(\d{2}))?/);
        if (!m) return null;
        return (+m[1]) * 3600 + (+m[2]) * 60 + (m[3] !== undefined ? +m[3] : 0);
    }

    function elTime(el) {
        if (!el || el.nodeType !== 1) return null;
        const c = el.dataset.llTimeSec;
        if (c !== undefined) return c === '' ? null : +c;
        const ts = el.querySelector('.ts-section');
        const sec = ts ? parseTimeToSeconds(ts.textContent) : null;
        el.dataset.llTimeSec = sec === null ? '' : String(sec);
        return sec;
    }

    function isLater(a, b) {
        const d = a - b;
        if (d < -43200) return true;
        if (d > 43200) return false;
        return d > 0;
    }

    function insertChronologically(wrapper, el, sec) {
        const last = wrapper.lastElementChild;
        if (!last || last === el) { if (!last) wrapper.appendChild(el); return; }
        const lastSec = elTime(last);
        if (lastSec === null || !isLater(lastSec, sec)) { wrapper.appendChild(el); return; }

        let before = null;
        let steps = 0;
        for (let n = last; n && steps < 60; n = n.previousElementSibling, steps++) {
            if (n === el) continue;
            const t = elTime(n);
            if (t === null) continue;
            if (isLater(t, sec)) before = n; else break;
        }
        if (before) { if (el.nextElementSibling !== before) wrapper.insertBefore(el, before); }
        else if (wrapper.lastElementChild !== el) wrapper.appendChild(el);
    }

    function fixTailOrder(wrapper) {
        if (!wrapper) return;
        const last = wrapper.lastElementChild;
        if (!last || last.classList.contains('ll-mirrored-message')) return;
        const t = elTime(last);
        if (t === null) return;
        let before = null;
        let steps = 0;
        for (let n = last.previousElementSibling; n && steps < 60; n = n.previousElementSibling, steps++) {
            if (!n.classList.contains('ll-mirrored-message')) break;
            const nt = elTime(n);
            if (nt !== null && isLater(nt, t)) before = n; else break;
        }
        if (before) wrapper.insertBefore(last, before);
    }

    // =========================================================================
    // 11. MAGAZYN WPISÓW I LUSTRA
    // =========================================================================
    const entries = new Map();

    function entrySig(e) {
        return e.timeStr + '|' + e.author + '|' + e.authorColor + '|' + e.count + '|' + e.guild + '|' +
            (e.char ? e.char.nick + e.char.lvl + e.char.prof : '') + '|' +
            (e.npc ? e.npc.name + e.npc.loc + e.npc.type + e.npc.icon : e.text + e.notif + JSON.stringify(e.mentions || []));
    }

    let targetsCache = null;
    let targetsCacheAt = 0;

    function getTargetWrappers() {
        const now = Date.now();
        if (targetsCache && now - targetsCacheAt < 500) {
            let ok = true;
            for (const k in targetsCache) if (!targetsCache[k].isConnected) { ok = false; break; }
            if (ok) return targetsCache;
        }
        const res = {};
        try {
            const win = document.querySelector('.new-chat-window');
            if (win) {
                if (settings.mirrorToClan) {
                    const clan = win.querySelector('.CLAN-message-wrapper');
                    if (clan) res.CLAN = clan;
                }
                if (settings.mirrorToGeneral) {
                    const gen = win.querySelector('.GENERAL-message-wrapper');
                    if (gen) res.GENERAL = gen;
                }
                if (settings.mirrorToLocal) {
                    const local = win.querySelector('.LOCAL-message-wrapper');
                    if (local && local !== res.GENERAL) res.LOCAL = local;
                }
            }
        } catch (e) {}
        targetsCache = res;
        targetsCacheAt = now;
        return res;
    }

    function invalidateTargets() { targetsCache = null; }

    function shouldShow(e) {
        if (settings.filterCurrentWorld && e.world) {
            const curWorld = getCurrentWorld();
            if (curWorld && e.world !== curWorld) return false;
        }
        if (e.guildName && Array.isArray(settings.hiddenGuilds) && settings.hiddenGuilds.includes(e.guildName)) {
            return false;
        }
        if (e.kind === 'location') return !!settings.mirrorLocations;
        if (e.kind === 'text') return !!settings.mirrorConversations;
        if (e.npc && ELITE_TYPES.has(e.npc.type)) return !!settings.mirrorE2;
        return !!settings.mirrorHeroes;
    }

    function removeEls(item) {
        for (const ch in item.els) {
            const el = item.els[ch];
            if (el && el.parentNode) el.parentNode.removeChild(el);
        }
        item.els = {};
    }

    function placeItem(item, targets) {
        if (!shouldShow(item.e)) { removeEls(item); return false; }
        let changed = false;
        for (const ch in targets) {
            let el = item.els[ch];
            if (!el) { el = createMirrorEl(item.e); item.els[ch] = el; }
            if (el.parentNode !== targets[ch]) {
                insertChronologically(targets[ch], el, item.e.timeSec);
                changed = true;
            }
        }
        return changed;
    }

    function sortedItems() {
        return Array.from(entries.values()).sort((a, b) => a.e.epochMs - b.e.epochMs);
    }

    function reinsertAllMirrors() {
        invalidateTargets();
        const targets = getTargetWrappers();
        const chans = Object.keys(targets);
        if (!chans.length || !entries.size) return;
        const items = sortedItems();
        let changed = false;
        for (const ch of chans) {
            const wrapper = targets[ch];
            for (const item of items) {
                if (!shouldShow(item.e)) { removeEls(item); continue; }
                let el = item.els[ch];
                if (!el) { el = createMirrorEl(item.e); item.els[ch] = el; }
                if (el.parentNode !== wrapper) { insertChronologically(wrapper, el, item.e.timeSec); changed = true; }
            }
        }
        if (changed) refreshGameScroll();
    }

    function rebuildAllMirrors() {
        for (const item of entries.values()) removeEls(item);
        document.querySelectorAll('.ll-mirrored-message').forEach(el => el.remove());
        reinsertAllMirrors();
        refreshGameScroll();
    }

    let pruneFloor = 0;
    function pruneEntries() {
        if (entries.size <= MAX_ENTRIES) return false;
        const items = sortedItems();
        const drop = items.length - MAX_ENTRIES;
        for (let i = 0; i < drop; i++) {
            removeEls(items[i]);
            entries.delete(items[i].e.id);
        }
        pruneFloor = items[drop].e.epochMs;
        return true;
    }

    function findDomDuplicate(e) {
        if (e.src !== 'dom' || e.kind !== 'npc') return null;
        const nk = normKey(e.npc.name), lk = normKey(e.npc.loc);
        for (const item of entries.values()) {
            const o = item.e;
            if (o.kind !== 'npc' || Math.abs(o.epochMs - e.epochMs) > NPC_GROUP_WINDOW_MS) continue;
            if (normKey(o.npc.name) === nk && normKey(o.npc.loc) === lk) return item;
        }
        return null;
    }

    function clearHistory() {
        for (const item of entries.values()) removeEls(item);
        entries.clear();
        pruneFloor = 0;
        rowCache = new WeakMap();
        try { localStorage.removeItem(STORAGE_CHAT_KEY); } catch (e) {}
        gameMessage('[LL] Pamięć podręczna czatu została wyczyszczona!');
    }

    let saveTimer = null;
    function scheduleSave() {
        if (saveTimer) return;
        saveTimer = setTimeout(() => {
            saveTimer = null;
            try {
                const list = sortedItems().slice(-PERSIST_ENTRIES).map(i => i.e);
                localStorage.setItem(STORAGE_CHAT_KEY, JSON.stringify(list));
            } catch (e) {}
        }, 1500);
    }

    function loadPersisted() {
        try {
            ['ll_chat_history_cache_v700', 'll_chat_history_cache_v639', 'll_chat_history_cache_v636', 'll_chat_history_cache_v635', 'll_chat_history_cache_v634',
             'll_custom_npc_palette_cache_v635', 'll_author_colors_cache_v636'].forEach(k => localStorage.removeItem(k));
        } catch (e) {}
        try {
            const list = JSON.parse(localStorage.getItem(STORAGE_CHAT_KEY) || '[]');
            if (!Array.isArray(list)) return;
            const now = Date.now();
            for (const e of list) {
                if (!e || !e.id || !e.epochMs) continue;
                if (now - e.epochMs > PERSIST_MAX_AGE_MS || e.epochMs - now > 300000) continue;
                const t = timeFromEpoch(e.epochMs);
                e.timeStr = t.timeStr;
                e.timeSec = t.timeSec;
                if (!entries.has(e.id)) entries.set(e.id, { e, els: {}, sig: entrySig(e) });
            }
        } catch (e) {}
    }

    // =========================================================================
    // 12. SKANOWANIE OKNA LOOTLOGA
    // =========================================================================
    let rowCache = new WeakMap();

    function readRow(row) {
        const p = readRowProps(row);
        if (p) {
            const c = rowCache.get(row);
            if (c && c.msg === p.message && c.count === p.count && c.member === p.member &&
                c.all === p.all && c.colors === p.npcTypeColors && c.guild === p.guildName && c.mctx === p.mentionContext) {
                return c.entry;
            }
            if (!p.message.characterData) return null;
            const entry = entryFromReact(p);
            if (entry.npc) {
                const img = row.querySelector('img[src]');
                if (img && img.src && !img.src.startsWith('data:')) entry.npc.icon = img.src;
            }
            rowCache.set(row, { msg: p.message, count: p.count, member: p.member, all: p.all, colors: p.npcTypeColors, guild: p.guildName, mctx: p.mentionContext, entry });
            return entry;
        }
        const txt = row.textContent || '';
        const c = rowCache.get(row);
        if (c && c.txt === txt) return c.entry;
        const entry = entryFromDom(row);
        rowCache.set(row, { txt, entry });
        return entry;
    }

    function scanLootlog(force) {
        const ll = findLL();
        if (!ll) return;
        if (force || knownGuilds.size === 0) scanLootlogServers();
        const rows = ll.box.querySelectorAll('[role="listitem"]');
        if (!rows.length) return;

        const colorsBefore = npcColorsSig;
        const targets = getTargetWrappers();
        let changed = false;

        for (let i = Math.max(0, rows.length - MAX_ENTRIES); i < rows.length; i++) {
            const e = readRow(rows[i]);
            if (!e) continue;
            if (e.epochMs < pruneFloor && !entries.has(e.id)) continue;

            let item = entries.get(e.id);
            if (!item && e.src === 'dom') {
                const dup = findDomDuplicate(e);
                if (dup) item = dup;
            }

            if (item) {
                if (item.e === e && !force) continue;
                const sig = entrySig(e);
                if (item.sig === sig && !force) { item.e = Object.assign(e, { id: item.e.id }); continue; }
                item.e = Object.assign(e, { id: item.e.id });
                item.sig = sig;
                if (!shouldShow(e)) { removeEls(item); continue; }
                for (const ch in item.els) if (updateMirrorEl(item.els[ch], e)) changed = true;
                if (placeItem(item, targets)) changed = true;
                continue;
            }

            item = { e, els: {}, sig: entrySig(e) };
            entries.set(e.id, item);
            if (placeItem(item, targets)) changed = true;
        }

        if (pruneEntries()) changed = true;

        if (npcColorsSig !== colorsBefore) {
            for (const item of entries.values()) {
                if (item.e.kind !== 'npc') continue;
                for (const ch in item.els) if (updateMirrorEl(item.els[ch], item.e)) changed = true;
            }
        }

        if (changed) {
            refreshGameScroll();
            scheduleSave();
        }
    }

    let scanTimer = null;
    function scheduleScan() {
        if (scanTimer) return;
        scanTimer = setTimeout(() => {
            scanTimer = null;
            try { scanLootlog(false); } catch (e) {}
        }, SCAN_DELAY_MS);
    }

    let llObserver = null;
    let observedEl = null;

    function setupLootlogObserver() {
        const ll = findLL();
        if (!ll) return false;
        if (llObserver && observedEl === ll.box && ll.box.isConnected) return true;

        if (llObserver) llObserver.disconnect();
        observedEl = ll.box;
        llObserver = new MutationObserver(muts => {
            for (let i = 0; i < muts.length; i++) {
                const t = muts[i].target;
                const el = t.nodeType === 1 ? t : t.parentElement;
                if (el && el.closest && el.closest('[data-slot="chat-input"], form')) continue;
                scheduleScan();
                return;
            }
        });
        llObserver.observe(ll.box, { childList: true, subtree: true, characterData: true });
        scanLootlog(true);
        updateLayout(true);
        return true;
    }

    // =========================================================================
    // 13. PĘTLA I RELOG
    // =========================================================================
    let currentHeroId = null;
    let lastAutoOpenAttempt = 0;
    let tickCount = 0;
    let fastPollTimer = null;

    function onHeroRelog() {
        cachedLL = null;
        isLLTabActive = false;
        lastAutoOpenAttempt = 0;
        rowCache = new WeakMap();
        invalidateTargets();
        for (const item of entries.values()) item.els = {};
        setupGameChat();
        reinsertAllMirrors();
        startFastPolling();
    }

    function checkHeroRelog() {
        const eng = getEng();
        const hid = eng && eng.hero && eng.hero.d && eng.hero.d.id ? eng.hero.d.id : null;
        if (hid && hid !== currentHeroId) {
            const first = currentHeroId === null;
            currentHeroId = hid;
            if (!first) onHeroRelog();
        }
    }

    function startFastPolling() {
        if (fastPollTimer) clearInterval(fastPollTimer);
        let n = 0;
        fastPollTimer = setInterval(() => {
            tick();
            if (++n >= 15) { clearInterval(fastPollTimer); fastPollTimer = null; }
        }, 300);
    }

    function tick() {
        tickCount++;
        try { checkHeroRelog(); } catch (e) {}
        let chatReady = false;
        try { chatReady = setupGameChat(); } catch (e) {}
        let llReady = false;
        try { llReady = setupLootlogObserver(); } catch (e) {}

        if (chatReady && entries.size) {
            const targets = getTargetWrappers();
            const t = targets.CLAN || targets.GENERAL;
            if (t && !t.querySelector('.ll-mirrored-message')) {
                for (const item of entries.values()) item.els = {};
                reinsertAllMirrors();
            }
        }

        const now = Date.now();
        if (chatReady && !llReady && now - lastAutoOpenAttempt > 3000) {
            lastAutoOpenAttempt = now;
            try { tryAutoOpenLootlogChat(); llReady = setupLootlogObserver(); } catch (e) {}
        }

        if (chatReady && llReady && tickCount % 15 === 0) scheduleScan();
        if (settings.dockWindowInTab && isLLTabActive) scheduleLayout();
    }

    function init() {
        try { loadPersisted(); } catch (e) {}
        try { injectStyles(); } catch (e) {}
        try { setupSlashCommands(); } catch (e) {}
        document.addEventListener('click', onChannelCardClick, true);
        document.addEventListener('click', e => {
            const t = e.target;
            if (t && t.closest && (t.closest('[class*="relog"]') || t.closest('.character-box') || t.closest('[data-character-id]'))) {
                startFastPolling();
            }
        }, { passive: true, capture: true });
        try { tick(); } catch (e) {}
        setInterval(tick, 1000);
        startFastPolling();
    }

    // =========================================================================
    // 14. NARZĘDZIA KONSOLI (F12): llChat.help()
    // =========================================================================
    const debugApi = {
        help: () => {
            console.log('[LL Chat] llChat.getMessages(), llChat.getColors(), llChat.rebuild(), llChat.send("tekst"), llChat.clear()');
            return 'OK';
        },
        getMessages: () => { const l = sortedItems().map(i => i.e); console.table(l.map(e => ({ czas: e.timeStr, autor: e.author, postac: e.char && e.char.nick, typ: e.npc ? e.npc.type : e.kind, tresc: e.npc ? e.npc.name : e.text, x: e.count, zrodlo: e.src }))); return l; },
        getColors: () => Object.assign({}, npcColors),
        rebuild: () => { rebuildAllMirrors(); return true; },
        send: text => sendToLootlog(text),
        clear: clearHistory,
        layers: () => {
            const info = el => el ? { tag: el.tagName, id: el.id, cls: el.className, pos: getComputedStyle(el).position, z: getComputedStyle(el).zIndex } : null;
            const ll = findLL();
            const chain = [];
            for (let el = ll && ll.floatingRoot; el && el !== document.documentElement; el = el.parentElement) chain.push(info(el));
            const out = {
                gwp: info(document.querySelector('.game-window-positioner')),
                ifLayer: info(document.querySelector('.interface-layer')),
                alertsLayer: info(document.querySelector('.alerts-layer')),
                chatWin: info(document.querySelector('.new-chat-window')),
                llChain: chain
            };
            console.log('[LL Layers]\n' + JSON.stringify(out, null, 2));
            return out;
        }
    };
    try { W.llChat = debugApi; W.llDebug = debugApi; } catch (e) {}

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
    else init();
})();
