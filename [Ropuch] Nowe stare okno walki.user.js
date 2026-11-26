// ==UserScript==
// @name         [Ropuch] Nowe stare okno walki
// @namespace    http://tampermonkey.net/
// @version      3.3.1
// @description  Podmienia okno walki NI (.battle-controller) na układ ze starego silnika Margonem w 100% natywnym stylu gry (drewniana belka .divide-wood, lista skilli w stylu menu walki NI, natywne tooltipy, kropki combo w jednej linii, pasek HP celu, tryb kompaktowy dla małego okna size=2).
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
// @run-at       document-idle
// ==/UserScript==

(function () {
    'use strict';

    const CFG_KEY = 'margo_retro_battle_ni_cfg_v3';
    let cfg = loadCfg();

    let parsedSkills = {};
    let currentTurnId = null;
    let turnTimeLeft = 0;
    let turnInterval = null;
    let battleActive = false;
    let battleEnded = false;
    let renderScheduled = false;

    let $panel = null;
    let $manaVal = null;
    let $enrgVal = null;
    let $turnBanner = null;
    let $btnAttack = null;
    let $btnMove = null;
    let $btnTarget = null;
    let $btnModeToggle = null;
    let $skillsList = null;

    function loadCfg() {
        try {
            const raw = localStorage.getItem(CFG_KEY);
            return Object.assign({ retroMode: true }, raw ? JSON.parse(raw) : {});
        } catch (e) {
            return { retroMode: true };
        }
    }

    function saveCfg() {
        try {
            localStorage.setItem(CFG_KEY, JSON.stringify(cfg));
        } catch (e) { /* ignore */ }
    }

    function injectStyles() {
        if (document.getElementById('mrbw-ni-styles')) return;
        const style = document.createElement('style');
        style.id = 'mrbw-ni-styles';
        style.textContent = `
            /* Przesunięcie natywnej drewnianej belki .divide-wood równo na granicę kolumn (działa z każdym natywnym rozmiarem NI) */
            .battle-controller.mrbw-active:not([size="1"]):not([size="0"]) .graphics .divide-wood {
                left: auto !important;
                right: 214px !important;
                top: 26px !important;
                bottom: 50px !important;
                height: auto !important;
                z-index: 62 !important;
                pointer-events: none !important;
            }
            .battle-controller.mrbw-active .graphics .column-separator {
                display: none !important;
            }

            /* Lewa kolumna (natywny log walki) dopasowana do nowej pozycji belki .divide-wood */
            .battle-controller.mrbw-active:not([size="1"]):not([size="0"]) .left-column {
                left: 10px !important;
                right: auto !important;
                width: 300px !important;
                top: 26px !important;
                bottom: 50px !important;
                height: auto !important;
            }
            .battle-controller.mrbw-active:not([size="1"]):not([size="0"]) .left-column .scroll-wrapper {
                height: 100% !important;
            }

            /* Ukrycie domyślnej kolejki tur i warstwy końca walki w prawej kolumnie */
            .battle-controller.mrbw-active .right-column > .scroll-wrapper,
            .battle-controller.mrbw-active .right-column > .battle-end-layer {
                display: none !important;
            }

            /* Prawa kolumna - pełne krycie tła i równe osadzenie między .divide-wood a prawą ramką */
            .battle-controller.mrbw-active:not([size="1"]):not([size="0"]) .right-column {
                position: absolute !important;
                top: 26px !important;
                right: 10px !important;
                bottom: 50px !important;
                left: auto !important;
                width: 204px !important;
                min-width: 204px !important;
                height: auto !important;
                max-height: none !important;
                overflow: hidden !important;
                display: flex !important;
                flex-direction: column !important;
                padding: 5px 5px 4px 6px !important;
                box-sizing: border-box !important;
                background: #141517 !important;
                z-index: 60 !important;
                pointer-events: auto !important;
            }
            .battle-controller.mrbw-active[size="1"] .mrbw-ni-panel,
            .battle-controller.mrbw-active[size="0"] .mrbw-ni-panel {
                display: none !important;
            }

            /* Wnętrze panelu w stylu starego silnika */
            .mrbw-ni-panel {
                display: none;
                flex-direction: column;
                gap: 4px;
                width: 100%;
                height: 100%;
                min-height: 0;
                font-size: 11px;
                color: #e6e2d3;
                position: relative;
                z-index: 65;
                pointer-events: auto !important;
            }
            .battle-controller.mrbw-active .mrbw-ni-panel {
                display: flex;
            }
            .mrbw-ni-panel * {
                pointer-events: auto !important;
            }

            /* Pasek MANA / ENRG */
            .mrbw-ni-top-row {
                display: flex;
                align-items: center;
                justify-content: space-between;
                gap: 4px;
                background: linear-gradient(180deg, #1d1f23 0%, #111215 100%);
                border: 1px solid #3c3426;
                box-shadow: inset 0 1px 0 rgba(255, 224, 150, 0.08);
                border-radius: 3px;
                padding: 3px 7px;
                font-weight: 700;
                font-size: 11px;
                flex-shrink: 0;
            }
            .mrbw-ni-mana { color: #67b7ff; }
            .mrbw-ni-enrg { color: #ffd84d; }

            /* Baner statusu tury */
            .mrbw-ni-turn {
                text-align: center;
                font-weight: 700;
                font-size: 11px;
                padding: 3px 5px;
                border-radius: 3px;
                border: 1px solid #4b4335;
                background: #232426;
                color: #ccc;
                text-shadow: 0 1px 1px #000;
                flex-shrink: 0;
            }
            .mrbw-ni-turn.my-turn {
                background: linear-gradient(180deg, #276429 0%, #174019 100%);
                border-color: #54b958;
                color: #e9ffe9;
            }
            .mrbw-ni-turn.other-turn {
                background: linear-gradient(180deg, #682323 0%, #401414 100%);
                border-color: #b54545;
                color: #ffd8d8;
            }
            .mrbw-ni-turn.ended {
                background: linear-gradient(180deg, #25406b 0%, #162742 100%);
                border-color: #568ad6;
                color: #dcebff;
            }

            /* Przyciski akcji i skilli (.button.green z gry) */
            .mrbw-ni-actions {
                display: flex;
                flex-direction: column;
                gap: 3px;
                flex-shrink: 0;
            }
            .mrbw-ni-actions .button,
            .mrbw-ni-skills .button {
                width: 100% !important;
                box-sizing: border-box !important;
                margin: 0 !important;
                display: flex !important;
                align-items: center !important;
                justify-content: center !important;
                position: relative !important;
                min-height: 21px !important;
                height: auto !important;
                padding: 2px 5px !important;
                cursor: pointer !important;
                user-select: none !important;
            }
            .mrbw-ni-actions .button.mrbw-dimmed,
            .mrbw-ni-skills .button.mrbw-dimmed {
                filter: grayscale(0.75) brightness(0.68);
                opacity: 0.85;
            }
            .mrbw-ni-actions .button .label,
            .mrbw-ni-skills .button .label {
                position: static !important;
                transform: none !important;
                line-height: 15px !important;
                font-size: 11px !important;
                white-space: nowrap;
                overflow: hidden;
                text-overflow: ellipsis;
                display: flex !important;
                align-items: center;
                justify-content: center;
                gap: 4px;
                width: 100%;
            }
            .mrbw-ni-actions-row {
                display: grid;
                grid-template-columns: 1fr 1fr;
                gap: 3px;
            }

            /* Lista skilli na cel w stylu natywnego menu walki (.skill-popup-menu) */
            .mrbw-ni-skills {
                flex: 1;
                min-height: 50px;
                overflow-y: auto;
                display: flex;
                flex-direction: column;
                gap: 2px;
                padding: 2px;
                background: #141517;
                border: 1px solid #4d4537;
                border-radius: 3px;
                box-shadow: inset 0 1px 3px rgba(0, 0, 0, 0.75);
            }
            .mrbw-ni-skills::-webkit-scrollbar {
                width: 5px;
            }
            .mrbw-ni-skills::-webkit-scrollbar-track {
                background: #141517;
            }
            .mrbw-ni-skills::-webkit-scrollbar-thumb {
                background: #6c5d41;
                border-radius: 3px;
            }
            .mrbw-ni-skill-item {
                flex-shrink: 0;
                display: flex;
                align-items: center;
                justify-content: center;
                gap: 4px;
                min-height: 20px;
                padding: 2px 6px;
                box-sizing: border-box;
                background: linear-gradient(180deg, #274f1e 0%, #1c3a15 100%);
                border: 1px solid #447835;
                border-radius: 2px;
                color: #f3f4f6;
                font-size: 11px;
                font-weight: 600;
                text-shadow: 0 1px 1px rgba(0, 0, 0, 0.85);
                cursor: pointer !important;
                user-select: none !important;
                transition: background 0.1s, border-color 0.1s;
            }
            .mrbw-ni-skill-item:hover {
                background: linear-gradient(180deg, #346928 0%, #244b1b 100%);
                border-color: #65ab50;
                color: #ffffff;
            }
            .mrbw-ni-skill-item:active {
                background: linear-gradient(180deg, #1b3814 0%, #244b1b 100%);
            }
            .mrbw-ni-skill-item.mrbw-dimmed {
                background: linear-gradient(180deg, #242628 0%, #1a1c1e 100%);
                border-color: #3c3f42;
                color: #8a8e94;
            }
            .mrbw-ni-skill-item.mrbw-dimmed:hover {
                background: linear-gradient(180deg, #2c2f32 0%, #202225 100%);
                border-color: #4d5155;
            }
            .mrbw-ni-skill-line {
                display: flex;
                align-items: center;
                justify-content: center;
                gap: 2px;
                min-width: 0;
                max-width: 100%;
            }
            .mrbw-ni-skill-name {
                overflow: hidden;
                text-overflow: ellipsis;
                white-space: nowrap;
            }
            .mrbw-ni-skill-cost {
                color: #f3f4f6;
                font-size: 11px;
                flex-shrink: 0;
            }
            .mrbw-ni-skill-cost.mana {
                color: #93c5fd;
            }
            .mrbw-ni-skill-item.mrbw-dimmed .mrbw-ni-skill-cost {
                color: #8a8e94;
            }
            .mrbw-ni-skill-cd {
                background: rgba(180, 35, 35, 0.9);
                color: #fff;
                border-radius: 2px;
                padding: 0 3px;
                margin-left: 2px;
                font-size: 10px;
                flex-shrink: 0;
            }
            .mrbw-ni-skill-item .combo-wrapper {
                position: static !important;
                display: inline-flex !important;
                align-items: center !important;
                justify-content: center !important;
                gap: 1px;
                margin: 0 !important;
                padding: 0 !important;
                height: auto !important;
                width: auto !important;
                flex-shrink: 0;
                transform: scale(0.85) !important;
                transform-origin: center center !important;
            }

            /* Tryb kompaktowy dla mniejszego okna NI (size="2" = 200px) */
            .battle-controller.mrbw-active[size="2"] .right-column {
                padding: 3px 4px !important;
            }
            .battle-controller.mrbw-active[size="2"] .mrbw-ni-panel {
                gap: 2px;
            }
            .battle-controller.mrbw-active[size="2"] .mrbw-ni-top-row {
                display: none !important;
            }
            .battle-controller.mrbw-active[size="2"] .mrbw-ni-turn {
                padding: 1px 4px;
                font-size: 10px;
                line-height: 14px;
            }
            .battle-controller.mrbw-active[size="2"] .mrbw-ni-actions {
                display: grid !important;
                grid-template-columns: 0.85fr 1.3fr 0.95fr;
                gap: 2px;
            }
            .battle-controller.mrbw-active[size="2"] .mrbw-ni-actions-row {
                display: contents !important;
            }
            .battle-controller.mrbw-active[size="2"] .mrbw-ni-actions .button {
                min-width: 0 !important;
                width: 100% !important;
                overflow: hidden !important;
                min-height: 18px !important;
                padding: 1px 2px !important;
            }
            .battle-controller.mrbw-active[size="2"] .mrbw-ni-actions .button .label {
                font-size: 9.5px !important;
                line-height: 14px !important;
            }
            .battle-controller.mrbw-active[size="2"] .mrbw-ni-skills {
                min-height: 40px;
                gap: 1px;
                padding: 2px;
            }
            .battle-controller.mrbw-active[size="2"] .mrbw-ni-skill-item {
                min-height: 18px;
                padding: 1px 4px;
                font-size: 10.5px;
            }

            /* Przełącznik trybu w górnej belce */
            .mrbw-ni-mode-toggle {
                position: absolute;
                top: 4px;
                right: 204px;
                z-index: 80;
                font-size: 10px;
                padding: 1px 6px;
                border-radius: 3px;
                cursor: pointer;
                background: linear-gradient(180deg, #2d261c 0%, #1c1711 100%);
                border: 1px solid #756241;
                color: #e8d39a;
                pointer-events: auto !important;
                line-height: 14px;
            }
            .mrbw-ni-mode-toggle:hover {
                filter: brightness(1.18);
            }
        `;
        document.head.appendChild(style);
    }

    function makeNativeButton(text, extraClasses, onClick) {
        const el = document.createElement('div');
        el.className = 'button green ' + (extraClasses || '');
        el.innerHTML = '<div class="background"></div><div class="label"></div>';
        el.querySelector('.label').textContent = text;

        el.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            try {
                onClick(e);
            } catch (err) {
                console.error('[RetroBattleNI] button click error:', err);
            }
        });

        return $(el);
    }

    function ensureMounted() {
        const b = window.Engine?.battle;
        const $bc = b?.getBattleController?.();
        if (!$bc || !$bc.length) return false;

        injectStyles();

        if (!$bc.find('.mrbw-ni-mode-toggle').length) {
            const toggleBtn = document.createElement('button');
            toggleBtn.type = 'button';
            toggleBtn.className = 'mrbw-ni-mode-toggle';
            toggleBtn.textContent = cfg.retroMode ? 'Stary styl: ON' : 'Stary styl: OFF';
            toggleBtn.addEventListener('click', (e) => {
                e.preventDefault();
                e.stopPropagation();
                cfg.retroMode = !cfg.retroMode;
                saveCfg();
                toggleBtn.textContent = cfg.retroMode ? 'Stary styl: ON' : 'Stary styl: OFF';
                $bc.toggleClass('mrbw-active', battleActive && cfg.retroMode);
                if (battleActive && cfg.retroMode) scheduleRender();
            });
            $bc[0].appendChild(toggleBtn);
            $btnModeToggle = $(toggleBtn);
        }

        const $rightCol = $bc.find('.right-column');
        if (!$rightCol.length) return false;

        if (!$rightCol.find('.mrbw-ni-panel').length) {
            $panel = $(`
                <div class="mrbw-ni-panel">
                    <div class="mrbw-ni-top-row">
                        <span class="mrbw-ni-mana">MANA: <span data-v="mana">0</span></span>
                        <span class="mrbw-ni-enrg">ENRG: <span data-v="enrg">0</span></span>
                    </div>
                    <div class="mrbw-ni-turn other-turn">Oczekiwanie...</div>
                    <div class="mrbw-ni-actions"></div>
                    <div class="mrbw-ni-skills"></div>
                </div>
            `);

            $manaVal = $panel.find('[data-v="mana"]');
            $enrgVal = $panel.find('[data-v="enrg"]');
            $turnBanner = $panel.find('.mrbw-ni-turn');
            $skillsList = $panel.find('.mrbw-ni-skills');

            const $actions = $panel.find('.mrbw-ni-actions');
            const $row = $('<div class="mrbw-ni-actions-row"></div>');

            $btnAttack = makeNativeButton('Atakuj', 'mrbw-btn-attack', () => triggerSkill(-1, 'fight&a=strike&id='));
            $btnMove = makeNativeButton('Krok w przód', 'mrbw-btn-move', () => triggerSkill(-2, 'fight&a=move'));
            $btnTarget = makeNativeButton('Zmień cel', 'mrbw-btn-target', () => {
                const $origBtn = $bc.find('.change-target-btn');
                if ($origBtn.length) $origBtn.trigger('click');
                else Engine.battle?.selectWarrior?.(true);
                scheduleRender();
            });
            $row.append($btnMove, $btnTarget);
            $actions.append($btnAttack, $row);

            $rightCol.append($panel);
        }

        $bc.toggleClass('mrbw-active', Boolean(battleActive && cfg.retroMode));
        return true;
    }

    function getNiSkillElement(skillId) {
        try {
            const $iface = Engine.interface.get$interfaceLayer();
            const $found = $iface.find(`[battle-skill-id="${skillId}"]`);
            if ($found.length) return $found.first();
            const $icon = $iface.find(`.icon-${skillId}`).first().parent();
            if ($icon.length) return $icon;
        } catch (e) { /* ignore */ }
        return null;
    }

    function triggerSkill(skillId, fallbackRequest) {
        const b = window.Engine?.battle;
        if (!b || b.endBattleForMe) return;

        const $origSkill = getNiSkillElement(skillId);
        if ($origSkill && $origSkill.length) {
            $origSkill.trigger('click');
            scheduleRender();
            return;
        }

        if (typeof window._g === 'function') {
            const targetId = b.isOneStepId?.(skillId) ? '' : (b.getMarkObject?.() || '');
            window._g(fallbackRequest + targetId);
        } else if (typeof b.sendRequest === 'function') {
            b.sendRequest($('<div>'), fallbackRequest, skillId);
        }
    }

    function parseSkillsFromPacket(skillsArr) {
        const b = window.Engine?.battle;
        if (!b || !Array.isArray(skillsArr)) return;
        const next = {};
        let hotSlot = -1;

        for (let i = 0; i < skillsArr.length; i += 10) {
            const id = parseInt(skillsArr[i], 10);
            hotSlot++;
            if (!id || Number.isNaN(id)) continue;

            if (b.isNormalAttackId?.(id) || id === -1) {
                next[-1] = { id: -1, name: 'Atak', attr: 0, cost: '', hotSlot };
                continue;
            }
            if (b.isOneStepId?.(id) || id === -2) {
                next[-2] = { id: -2, name: 'Krok w przód', attr: 0, cost: '', hotSlot };
                continue;
            }

            const statsStr = skillsArr[i + 8] || '';
            const cost = b.getFormCost ? b.getFormCost(statsStr) : '';
            next[id] = {
                id,
                name: skillsArr[i + 1] || ('Skill #' + id),
                attr: parseInt(skillsArr[i + 2], 10) || 0,
                cost,
                hotSlot
            };
        }
        parsedSkills = next;
    }

    function startTurnCountdown(seconds) {
        stopTurnCountdown();
        turnTimeLeft = Math.max(0, Math.ceil(Number(seconds) || 0));
        updateTurnBanner();
        if (turnTimeLeft <= 0) return;

        turnInterval = setInterval(() => {
            if (!battleActive || battleEnded) {
                stopTurnCountdown();
                return;
            }
            if (turnTimeLeft > 0) {
                turnTimeLeft--;
                updateTurnBanner();
            }
        }, 1000);
    }

    function stopTurnCountdown() {
        if (turnInterval) {
            clearInterval(turnInterval);
            turnInterval = null;
        }
    }

    function updateTurnBanner() {
        if (!$turnBanner || !$turnBanner.length) return;
        const b = window.Engine?.battle;
        const myId = window.Engine?.hero?.d?.id;
        $turnBanner.removeClass('my-turn other-turn ended');

        if (battleEnded || b?.endBattle || b?.endBattleForMe) {
            $turnBanner.addClass('ended').text('Walka zakończona');
            return;
        }

        const timeSuffix = turnTimeLeft > 0 ? ` (${turnTimeLeft}s)` : '';
        if (currentTurnId != null && myId != null && String(currentTurnId) === String(myId)) {
            $turnBanner.addClass('my-turn').text('Twoja tura!' + timeSuffix);
        } else {
            const w = b?.warriorsList?.[currentTurnId];
            const who = w?.name ? w.name : 'kogoś innego';
            $turnBanner.addClass('other-turn').text(`Ruch: ${who}${timeSuffix}`);
        }
    }

    function renderPanel() {
        if (!battleActive || !cfg.retroMode || !ensureMounted()) return;
        const b = window.Engine?.battle;
        if (!b) return;

        $manaVal.text(b.heroMana ?? 0);
        $enrgVal.text(b.heroEnergy ?? 0);

        const targetId = b.getMarkObject?.();
        const target = targetId != null ? b.warriorsList?.[targetId] : null;
        const sbm = b.skillBattleMenu;

        const $origAttack = getNiSkillElement(-1);
        const $origMove = getNiSkillElement(-2);
        $btnAttack.toggleClass('mrbw-dimmed', Boolean($origAttack?.hasClass('disabled')));
        $btnMove.toggleClass('mrbw-dimmed', Boolean($origMove?.hasClass('disabled')));

        updateTurnBanner();
        renderSkills(target, sbm);
    }

    function getLiveSkillCost(sk, $orig) {
        if ($orig && $orig.length) {
            const isMana = $orig.hasClass('m');
            const suffix = isMana ? 'm' : ($orig.hasClass('e') ? 'e' : '');
            const $double = $orig.parent().find('.double-cast-cost').first();
            if ($double.length && $double.text().trim()) {
                return { text: $double.text().trim() + suffix, isMana };
            }
            const typeVal = $orig.find('.type').first().text().trim();
            if (typeVal) {
                return { text: typeVal + suffix, isMana };
            }
        }
        if (sk.cost) {
            return { text: String(sk.cost), isMana: String(sk.cost).endsWith('m') };
        }
        return null;
    }

    function renderSkills(target, sbm) {
        if (!$skillsList) return;

        const list = Object.values(parsedSkills)
            .filter((sk) => sk.id !== -1 && sk.id !== -2)
            .sort((a, c) => a.hotSlot - c.hotSlot);

        const filtered = target && sbm?.canUseSkillOnThisPerson
            ? list.filter((sk) => sbm.canUseSkillOnThisPerson(sk, target))
            : list;

        $skillsList.empty();
        if (!filtered.length) {
            $skillsList.append('<div style="color:#8c8778;text-align:center;padding:12px 4px;">Brak skilli na ten cel</div>');
            return;
        }

        for (const sk of filtered) {
            const $orig = getNiSkillElement(sk.id);
            const isDisabled = Boolean($orig?.hasClass('disabled'));
            const cdText = $orig?.parent().find('.cooldown-left').first().text().trim() || '';
            const $combo = $orig?.parent().find('.combo-wrapper').first();
            const liveCost = getLiveSkillCost(sk, $orig);

            const itemEl = document.createElement('div');
            itemEl.className = 'mrbw-ni-skill-item' + (isDisabled ? ' mrbw-dimmed' : '');
            itemEl.addEventListener('click', (e) => {
                e.preventDefault();
                e.stopPropagation();
                triggerSkill(sk.id, 'fight&a=spell&s=' + sk.id + '&id=');
            });
            const $item = $(itemEl);

            // Przekazanie natywnego tooltipu skilla z gry (t_skill)
            if ($orig && $orig.length) {
                const tipId = $orig.attr('tip-id');
                const tipType = $orig.attr('data-tip-type');
                if (tipId) $item.attr('tip-id', tipId);
                if (tipType) $item.attr('data-tip-type', tipType);
            }

            const $line = $('<div class="mrbw-ni-skill-line"></div>');
            $line.append($('<span class="mrbw-ni-skill-name"></span>').text(sk.name));

            if (liveCost) {
                $line.append(
                    $('<span class="mrbw-ni-skill-cost"></span>')
                        .toggleClass('mana', liveCost.isMana)
                        .text(`(${liveCost.text})`)
                );
            }
            if (cdText) {
                $line.append($('<span class="mrbw-ni-skill-cd"></span>').text(cdText.endsWith('t') ? cdText : cdText + 't'));
            }

            $item.append($line);
            if ($combo && $combo.length) {
                $item.append($combo.clone());
            }

            $skillsList.append($item);
        }
    }

    function scheduleRender() {
        if (renderScheduled) return;
        renderScheduled = true;
        requestAnimationFrame(() => {
            renderScheduled = false;
            if (!battleActive) return;
            renderPanel();
        });
    }

    function hookBattle() {
        const b = window.Engine?.battle;
        if (!b || b.__mrbwNiHooked) return;
        b.__mrbwNiHooked = true;

        const origUpdate = b.update.bind(b);
        b.update = function (data) {
            const res = origUpdate(data);
            try {
                if (data) {
                    if (data.init || (!battleActive && (b.show || $('body').hasClass('in-battle')))) {
                        battleActive = true;
                        battleEnded = false;
                        ensureMounted();
                    }
                    if (data.skills) {
                        parseSkillsFromPacket(data.skills);
                    }
                    if (typeof data.current !== 'undefined') {
                        currentTurnId = data.current;
                    }
                    if (typeof data.move !== 'undefined') {
                        if (data.move < 0) {
                            battleEnded = true;
                            stopTurnCountdown();
                        } else {
                            startTurnCountdown(data.move);
                        }
                    }
                    if (data.endBattle) {
                        battleEnded = true;
                        stopTurnCountdown();
                    }
                    if (battleActive) {
                        scheduleRender();
                    }
                }
            } catch (err) {
                console.warn('[RetroBattleNI] update hook error:', err);
            }
            return res;
        };

        if (typeof b.setCurrent === 'function') {
            const origSetCurrent = b.setCurrent.bind(b);
            b.setCurrent = function (id) {
                const res = origSetCurrent(id);
                currentTurnId = id;
                if (battleActive) scheduleRender();
                return res;
            };
        }

        if (typeof b.setDisabledSkills === 'function') {
            const origSetDisabled = b.setDisabledSkills.bind(b);
            b.setDisabledSkills = function (...args) {
                const res = origSetDisabled(...args);
                if (battleActive) scheduleRender();
                return res;
            };
        }

        if (typeof b.close === 'function') {
            const origClose = b.close.bind(b);
            b.close = function (...args) {
                const res = origClose(...args);
                battleActive = false;
                battleEnded = false;
                stopTurnCountdown();
                const $bc = b.getBattleController?.();
                if ($bc && $bc.length) $bc.removeClass('mrbw-active');
                return res;
            };
        }

        if (typeof b.showBattleLog === 'function') {
            const origShowLog = b.showBattleLog.bind(b);
            b.showBattleLog = function (...args) {
                const res = origShowLog(...args);
                if (!battleActive) {
                    const $bc = b.getBattleController?.();
                    if ($bc && $bc.length) $bc.removeClass('mrbw-active');
                }
                return res;
            };
        }

        // Obsługa załadowania skryptu w trakcie trwającej walki (np. po F5)
        if (b.show || $('body').hasClass('in-battle')) {
            battleActive = true;
            battleEnded = Boolean(b.endBattle || b.endBattleForMe);
            ensureMounted();
            scheduleRender();
        }
    }

    const waitTimer = setInterval(() => {
        if (window.Engine?.battle && window.Engine?.hero?.d && window.Engine?.interface) {
            clearInterval(waitTimer);
            hookBattle();
        }
    }, 300);
})();
