// ==UserScript==
// @name         [Ropuch] Grafiki/podpisy kcsow
// @namespace    http://tampermonkey.net/
// @version      2.1.0
// @description  Podmienia wygląd kamyków i zwojów TP na grafikę Tytana / Kolosa / E2 / Herosa lub własny podpis tekstowy (po ID mapy, z małym cooldownem w rogu i 0% obciążenia w tle).
// @author       KMWTW
// @match        http*://*.margonem.pl/*
// @match        http*://*.margonem.com/*
// @exclude      http*://margonem.*/*
// @exclude      http*://www.margonem.*/*
// @exclude      http*://forum.margonem.*/*
// @exclude      http*://commons.margonem.*/*
// @exclude      http*://dev-commons.margonem.*/*
// @exclude      http*://public-api.margonem.*/*
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        unsafeWindow
// @run-at       document-idle
// ==/UserScript==

(function () {
    'use strict';

    const uw = typeof unsafeWindow !== 'undefined' ? unsafeWindow : window;
    if (uw.__TP_BOSS_ICONS_LOADED__) return;
    uw.__TP_BOSS_ICONS_LOADED__ = true;

    const STORAGE_KEY_CFG = 'margo_tp_boss_icons_cfg_v1';
    const STORAGE_KEY_RULES = 'margo_tp_boss_icons_rules_v1';
    const NPC_CDN_BASE = 'https://micc.garmory-cdn.cloud/obrazki/npc/';

    const DEFAULT_CFG = {
        enabled: true,        // Włącz podpisy / ikony na kamykach
        visualStyle: 'vivid', // 'vivid' | 'pixel' | 'normal' | 'dimmed' | 'silhouette'
        iconScale: 31,        // Powiększenie w px wewnątrz slotu 32x32 (24..44)
        cooldownPos: 'br',    // 'br' | 'tr' | 'tl' | 'bl' | 'hide' | 'default'
        cooldownAllTps: false, // Mały cooldown w rogu też na pozostałych kamykach
        clickEqToEdit: true    // Klik w kamyk w EQ (gdy ta zakładka jest otwarta) = wczytaj do edytora
    };

    // Pełna oficjalna baza 151 bossów (11 Tytanów, 10 Kolosów, 108 Elit II z forum Margonem + 22 Herosów)
    const BUILTIN_PRESETS = [
        // === TYTANI (11) ===
        { name: 'Dziewicza Orlica', lvl: 51, cat: 'Tytan', icon: 'tyt/dziewicza_orlica.gif' },
        { name: 'Zabójczy Królik', lvl: 70, cat: 'Tytan', icon: 'tyt/zabojczy_krolik.gif' },
        { name: 'Renegat Baulus', lvl: 101, cat: 'Tytan', icon: 'tyt/renegat_baulus.gif' },
        { name: 'Piekielny Arcymag', lvl: 131, cat: 'Tytan', icon: 'tyt/archdemon.gif' },
        { name: 'Versus Zoons', lvl: 154, cat: 'Tytan', icon: 'tyt/versus-zoons.gif' },
        { name: 'Łowczyni Wspomnień', lvl: 177, cat: 'Tytan', icon: 'tyt/lowcz-wspo-driady.gif' },
        { name: 'Przyzywacz Demonów', lvl: 204, cat: 'Tytan', icon: 'tyt/przyz_demon_sekta.gif' },
        { name: 'Maddok Magua', lvl: 231, cat: 'Tytan', icon: 'tyt/maddok_magua-1a.gif' },
        { name: 'Tezcatlipoca', lvl: 258, cat: 'Tytan', icon: 'tyt/tezcatlipoca.gif' },
        { name: 'Barbatos Smoczy Strażnik', lvl: 285, cat: 'Tytan', icon: 'tyt/hebrehoth_smokoludzie.gif' },
        { name: 'Tanroth', lvl: 300, cat: 'Tytan', icon: 'tyt/ice_king.gif' },

        // === KOLOSY (10) ===
        { name: 'Mamlambo', lvl: 36, cat: 'Kolos', icon: 'kol/mamlambo_final2.gif' },
        { name: 'Regulus Mętnooki', lvl: 63, cat: 'Kolos', icon: 'kol/bazyliszek.gif' },
        { name: 'Amaimon Soploręki', lvl: 83, cat: 'Kolos', icon: 'kol/soploreki.gif' },
        { name: 'Umibozu', lvl: 114, cat: 'Kolos', icon: 'kol/kolos-wodnik.gif' },
        { name: 'Vashkar', lvl: 144, cat: 'Kolos', icon: 'kol/kolos-wazka.gif' },
        { name: 'Hydrokora Chimeryczna', lvl: 167, cat: 'Kolos', icon: 'kol/hydrokora.gif' },
        { name: 'Lulukav', lvl: 190, cat: 'Kolos', icon: 'kol/kolkrucz.gif' },
        { name: 'Arachin Podstępny', lvl: 213, cat: 'Kolos', icon: 'kol/kolos-pajak.gif' },
        { name: 'Reuzen', lvl: 244, cat: 'Kolos', icon: 'kol/kolos-dendro.gif' },
        { name: 'Wernoradzki Drakolisz', lvl: 279, cat: 'Kolos', icon: 'kol/kolos-drakolisz.gif' },

        // === ELITY II (108) ===
        { name: 'Mushita', lvl: 23, cat: 'E2', icon: 'e2/st-puma.gif' },
        { name: 'Kotołak Tropiciel', lvl: 27, cat: 'E2', icon: 'e1/kotolak_lowca.gif' },
        { name: 'Shae Phu', lvl: 30, cat: 'E2', icon: 'e2/demonszef.gif' },
        { name: 'Zorg Jednooki Baron', lvl: 33, cat: 'E2', icon: 'e2/zbir-e2-zorg.gif' },
        { name: 'Władca rzek', lvl: 37, cat: 'E2', icon: 'e2/gobmag2.gif' },
        { name: 'Gobbos', lvl: 40, cat: 'E2', icon: 'e2/gobsamurai.gif' },
        { name: 'Tyrtajos', lvl: 42, cat: 'E2', icon: 'e2/dzik.gif' },
        { name: 'Szczęt alias Gładki', lvl: 47, cat: 'E2', icon: 'e2/zbir-szczet.gif' },
        { name: 'Tollok Shimger', lvl: 47, cat: 'E2', icon: 'e2/tollok_shimger.gif' },
        { name: 'Razuglag Oklash', lvl: 51, cat: 'E2', icon: 'e2/razuglag.gif' },
        { name: 'Agar', lvl: 51, cat: 'E2', icon: 'e2/glut_agar.gif' },
        { name: 'Foverk Turrim', lvl: 57, cat: 'E2', icon: 'e2/kobold07.gif' },
        { name: 'Owadzia Matka', lvl: 58, cat: 'E2', icon: 'e2/zadlak-e2-owadzia-matka.gif' },
        { name: 'Vari Kruger', lvl: 66, cat: 'E2', icon: 'e2/gnoll11.gif' },
        { name: 'Furruk Kozug', lvl: 66, cat: 'E2', icon: 'e2/gnoll12.gif' },
        { name: 'Jotun', lvl: 70, cat: 'E2', icon: 'e2/kam_olbrzym-b.gif' },
        { name: 'Tollok Atamatu', lvl: 73, cat: 'E2', icon: 'e2/tollok_jask_atamatu.gif' },
        { name: 'Tollok Utumutu', lvl: 73, cat: 'E2', icon: 'e2/tollok_jask_utumatu.gif' },
        { name: 'Lisz', lvl: 75, cat: 'E2', icon: 'e2/lisz_demilisze.gif' },
        { name: 'Grabarz świątynny', lvl: 80, cat: 'E2', icon: 'e2/nieu_mnich_grabarz.gif' },
        { name: 'Podły zbrojmistrz', lvl: 82, cat: 'E2', icon: 'e2/magaz_zbrojmistrz.gif' },
        { name: 'Wielka Stopa', lvl: 82, cat: 'E2', icon: 'e2/wlochacze_wielka_stopa.gif' },
        { name: 'Choukker', lvl: 84, cat: 'E2', icon: 'e2/dlawiciel5.gif' },
        { name: 'Nadzorczyni krasnoludów', lvl: 88, cat: 'E2', icon: 'e2/nadzorczyni_krasnoludow.gif' },
        { name: 'Morthen', lvl: 89, cat: 'E2', icon: 'e2/krasnolud_boss.gif' },
        { name: 'Żelazoręki Ohydziarz', lvl: 92, cat: 'E2', icon: 'e2/ugrape2.gif' },
        { name: 'Leśne Widmo', lvl: 92, cat: 'E2', icon: 'e2/lesne_widmo.gif' },
        { name: 'Goplana', lvl: 93, cat: 'E2', icon: 'e2/goplana.gif' },
        { name: 'Gnom Figlid', lvl: 96, cat: 'E2', icon: 'e2/gnom_figlid.gif' },
        { name: 'Centaur Zyfryd', lvl: 99, cat: 'E2', icon: 'e2/cent-zyfryd.gif' },
        { name: 'Kambion', lvl: 101, cat: 'E2', icon: 'e2/kambion.gif' },
        { name: 'Jertek Moxos', lvl: 105, cat: 'E2', icon: 'e2/moloch-jertek.gif' },
        { name: 'Miłośnik łowców', lvl: 108, cat: 'E2', icon: 'e2/blotniaki_milosnik_lowcow.gif' },
        { name: 'Miłośnik rycerzy', lvl: 108, cat: 'E2', icon: 'e2/blotniaki_milosnik_rycerzy.gif' },
        { name: 'Miłośnik magii', lvl: 108, cat: 'E2', icon: 'e2/blotniaki_milosnik_magii.gif' },
        { name: 'Łowca Czaszek', lvl: 112, cat: 'E2', icon: 'e2/alghul-czaszka-1a.gif' },
        { name: 'Ozirus Władca Hieroglifów', lvl: 115, cat: 'E2', icon: 'e2/mumia-ozirus.gif' },
        { name: 'Morski potwór', lvl: 118, cat: 'E2', icon: 'e2/osmiornica-1b.gif' },
        { name: 'Krab pustelnik', lvl: 124, cat: 'E2', icon: 'e2/krab_big3.gif' },
        { name: 'Borgoros Garamir III', lvl: 124, cat: 'E2', icon: 'e2/ingotia_minotaur-7a.gif' },
        { name: 'Stworzyciel', lvl: 125, cat: 'E2', icon: 'e2/stworzyciel.gif' },
        { name: 'Ifryt', lvl: 128, cat: 'E2', icon: 'e2/magradit_ifryt.gif' },
        { name: 'Henry Kaprawe Oko', lvl: 131, cat: 'E2', icon: 'e1/pirat5b.gif' },
        { name: 'Helga Opiekunka Rumu', lvl: 131, cat: 'E2', icon: 'e2/pirat-2b.gif' },
        { name: 'Młody Jack Truciciel', lvl: 131, cat: 'E2', icon: 'e2/pirat01.gif' },
        { name: 'Eol', lvl: 135, cat: 'E2', icon: 'e2/piaskowy_potwor-6a.gif' },
        { name: 'Grubber Ochlaj', lvl: 136, cat: 'E2', icon: 'e2/grubber-ochlaj.gif' },
        { name: 'Mistrz Worundriel', lvl: 139, cat: 'E2', icon: 'e2/worundriel02.gif' },
        { name: 'Wójt Fistuła', lvl: 144, cat: 'E2', icon: 'e2/goral-e2-wojt-fistula.gif' },
        { name: 'Teściowa Rumcajsa', lvl: 145, cat: 'E2', icon: 'e2/goral-e2-tesciowa-rumcajsa.gif' },
        { name: 'Berserker Amuno', lvl: 148, cat: 'E2', icon: 'e2/amuno.gif' },
        { name: 'Fodug Zolash', lvl: 150, cat: 'E2', icon: 'e2/fodug_zolash.gif' },
        { name: 'Goons Asterus', lvl: 154, cat: 'E2', icon: 'e2/goons_asterus-1a.gif' },
        { name: 'Adariel', lvl: 155, cat: 'E2', icon: 'e2/tri_adariel.gif' },
        { name: 'Sheba Orcza Szamanka', lvl: 160, cat: 'E2', icon: 'e2/r_orc_sheba.gif' },
        { name: 'Shakkru', lvl: 160, cat: 'E2', icon: 'e2/r_orc_shakkru.gif' },
        { name: 'Burkog Lorulk', lvl: 160, cat: 'E2', icon: 'e2/orkczd.gif' },
        { name: 'Duch Władcy Klanów', lvl: 165, cat: 'E2', icon: 'e2/duch_wladcy_kl.gif' },
        { name: 'Bragarth Myśliwy Dusz', lvl: 170, cat: 'E2', icon: 'e2/praork_low_elita.gif' },
        { name: 'Fursharag Pożeracz Umysłów', lvl: 170, cat: 'E2', icon: 'e2/praork_mag_elita.gif' },
        { name: 'Ziuggrael Strażnik Królowej', lvl: 170, cat: 'E2', icon: 'e2/praork_woj_elita.gif' },
        { name: 'Królowa Śniegu', lvl: 175, cat: 'E2', icon: 'e2/krolowa-sniegu.gif' },
        { name: 'Lusgrathera Królowa Pramatka', lvl: 175, cat: 'E2', icon: 'e2/prakrolowa.gif' },
        { name: 'Wrzosera', lvl: 177, cat: 'E2', icon: 'e2/wrzosera-1b.gif' },
        { name: 'Chryzoprenia', lvl: 177, cat: 'E2', icon: 'e2/chryzoprenia-1a.gif' },
        { name: 'Cantedewia', lvl: 177, cat: 'E2', icon: 'e2/cantedewia-1a.gif' },
        { name: 'Ogr Stalowy Pazur', lvl: 183, cat: 'E2', icon: 'e2/ogr_stalowy_pazur-1a.gif' },
        { name: 'Torunia Ankelwald', lvl: 186, cat: 'E2', icon: 'e2/thuz-patr1.gif' },
        { name: 'Pięknotka Mięsożerna', lvl: 189, cat: 'E2', icon: 'e2/zmutowana-roslinka.gif' },
        { name: 'Breheret Żelazny Łeb', lvl: 192, cat: 'E2', icon: 'e2/draki-breheret-1b.gif' },
        { name: 'Cerasus', lvl: 193, cat: 'E2', icon: 'e2/cerasus-1a.gif' },
        { name: 'Mysiur Myświórowy Król', lvl: 197, cat: 'E2', icon: 'e2/mysiur_myswiorowy_krol-1a.gif' },
        { name: 'Sadolia Nadzorczyni Hurys', lvl: 200, cat: 'E2', icon: 'e2/sekta-sadolia.gif' },
        { name: 'Bergermona Krwawa Hrabina', lvl: 204, cat: 'E2', icon: 'e2/sekta-bergermona.gif' },
        { name: 'Sataniel Skrytobójca', lvl: 204, cat: 'E2', icon: 'e2/sekta-sataniel.gif' },
        { name: 'Annaniel Wysysacz Marzeń', lvl: 204, cat: 'E2', icon: 'e2/sekta-annaniel.gif' },
        { name: 'Gothardus Kolekcjoner Głów', lvl: 204, cat: 'E2', icon: 'e2/sekta-gothardus.gif' },
        { name: 'Zufulus Smakosz Serc', lvl: 205, cat: 'E2', icon: 'e2/sekta-zufulus.gif' },
        { name: 'Czempion Furboli', lvl: 210, cat: 'E2', icon: 'e2/forbol03.gif' },
        { name: 'Arachniregina Colosseus', lvl: 214, cat: 'E2', icon: 'e2/regina-e2.gif' },
        { name: 'Rycerz z za małym mieczem', lvl: 214, cat: 'E2', icon: 'e2/pajeczy16.gif' },
        { name: "Al'diphrin Ilythirahel", lvl: 218, cat: 'E2', icon: 'e2/drow-aldiphrin-wladca.gif' },
        { name: 'Marlloth Malignitas', lvl: 220, cat: 'E2', icon: 'e2/drider-marlloth.gif' },
        { name: 'Arytodam olbrzymi', lvl: 226, cat: 'E2', icon: 'e2/arytodam_olbrzymi-1b.gif' },
        { name: 'Mocny Maddoks', lvl: 231, cat: 'E2', icon: 'e2/mocny_maddoks-1a.gif' },
        { name: 'Fangaj', lvl: 235, cat: 'E2', icon: 'e2/grzyb-humanoid-1b.gif' },
        { name: 'Luna', lvl: 237, cat: 'E2', icon: 'e2/elgary_luna-1b.gif' },
        { name: 'Noumenia', lvl: 237, cat: 'E2', icon: 'e2/elgary_noumenia-1a.gif' },
        { name: 'Dendroculus', lvl: 240, cat: 'E2', icon: 'e2/dendroculus.gif' },
        { name: 'Silvanasus', lvl: 241, cat: 'E2', icon: 'e2/silvanasus.gif' },
        { name: 'Tolypeutes', lvl: 245, cat: 'E2', icon: 'e2/bolita.gif' },
        { name: 'Cuaitl Citlalin', lvl: 250, cat: 'E2', icon: 'e2/maho-cuaitl.gif' },
        { name: 'Yaotl', lvl: 258, cat: 'E2', icon: 'e2/mahoplowca.gif' },
        { name: 'Quetzalcoatl', lvl: 258, cat: 'E2', icon: 'e2/quetzalcoatl-1a.gif' },
        { name: 'Wabicielka', lvl: 260, cat: 'E2', icon: 'e2/trist2_wabicielka-1a.gif' },
        { name: 'Pogardliwa Sybilla', lvl: 263, cat: 'E2', icon: 'e2/tri2_witch_e2.gif' },
        { name: 'Wysłannik Tellarów', lvl: 267, cat: 'E2', icon: 'e2/wyslannik_tellarow-1a.gif' },
        { name: 'Fovos', lvl: 270, cat: 'E2', icon: 'e2/fovos-1.gif' },
        { name: 'Chopesz', lvl: 272, cat: 'E2', icon: 'e2/chopesh2.gif' },
        { name: 'Neferkar Set', lvl: 274, cat: 'E2', icon: 'e2/neferkar_set-1a.gif' },
        { name: 'Chaegd Agnrakh', lvl: 280, cat: 'E2', icon: 'e2/bar_smokoszef.gif' },
        { name: 'Vaenra Charkhaam', lvl: 280, cat: 'E2', icon: 'e2/bar_smoczyca.gif' },
        { name: 'Terrozaur', lvl: 280, cat: 'E2', icon: 'e2/terrorzaur_pus.gif' },
        { name: 'Mazurnik Przybrzeżny', lvl: 284, cat: 'E2', icon: 'e2/mazurnik_przybrzezny-1a.gif' },
        { name: 'Nymphemonia', lvl: 287, cat: 'E2', icon: 'e2/nymphemonia.gif' },
        { name: 'Zorin', lvl: 300, cat: 'E2', icon: 'e2/wl-mrozu01.gif' },
        { name: 'Furion', lvl: 300, cat: 'E2', icon: 'e2/wl-mrozu02.gif' },
        { name: 'Artenius', lvl: 300, cat: 'E2', icon: 'e2/wl-mrozu03.gif' },

        // === HEROSI (22) ===
        { name: 'Zły Przewodnik / Spiteful Guide', lvl: 63, cat: 'Heros', icon: 'https://raw.githubusercontent.com/Ropuch1/sdfgh/refs/heads/obrazki/63.gif' },
        { name: 'Opętany Paladyn / Possessed Paladin', lvl: 74, cat: 'Heros', icon: 'https://raw.githubusercontent.com/Ropuch1/sdfgh/refs/heads/obrazki/74.gif' },
        { name: 'Piekielny Kościej / Hellish Skeletor', lvl: 85, cat: 'Heros', icon: 'https://raw.githubusercontent.com/Ropuch1/sdfgh/refs/heads/obrazki/85.gif' },
        { name: 'Strażnik Kniei / Grove Sentinel', lvl: 94, cat: 'Heros', icon: 'https://raw.githubusercontent.com/Ropuch1/sdfgh/refs/heads/obrazki/94.gif' },
        { name: "Kochanka Nocy / Night's Mistress", lvl: 102, cat: 'Heros', icon: 'https://raw.githubusercontent.com/Ropuch1/sdfgh/refs/heads/obrazki/102.gif' },
        { name: 'Książę Kasim / Prince Kasim', lvl: 116, cat: 'Heros', icon: 'https://raw.githubusercontent.com/Ropuch1/sdfgh/refs/heads/obrazki/116.gif' },
        { name: 'Świątobliwy Braciszek / Pious Friar', lvl: 123, cat: 'Heros', icon: 'https://raw.githubusercontent.com/Ropuch1/sdfgh/refs/heads/obrazki/123.gif' },
        { name: 'Złoty Roger / Golden Roger', lvl: 135, cat: 'Heros', icon: 'https://raw.githubusercontent.com/Ropuch1/sdfgh/refs/heads/obrazki/135.gif' },
        { name: 'Baca bez Łowiec / Sheepless Shepherd', lvl: 144, cat: 'Heros', icon: 'https://raw.githubusercontent.com/Ropuch1/sdfgh/refs/heads/obrazki/144.gif' },
        { name: 'Czarująca Atalia / Spellcaster Atalia', lvl: 157, cat: 'Heros', icon: 'https://raw.githubusercontent.com/Ropuch1/sdfgh/refs/heads/obrazki/157.gif' },
        { name: 'Obłąkany Łowca Orków / Insane Orc Hunter', lvl: 165, cat: 'Heros', icon: 'https://raw.githubusercontent.com/Ropuch1/sdfgh/refs/heads/obrazki/165.gif' },
        { name: 'Lichwiarz Grauhaz / Usurer Grauhaz', lvl: 177, cat: 'Heros', icon: 'https://raw.githubusercontent.com/Ropuch1/sdfgh/refs/heads/obrazki/177.gif' },
        { name: 'Viviana Nandin', lvl: 185, cat: 'Heros', icon: 'https://raw.githubusercontent.com/Ropuch1/sdfgh/refs/heads/obrazki/185.gif' },
        { name: 'Przerażacz / Frightener', lvl: 194, cat: 'Heros', icon: 'https://raw.githubusercontent.com/Ropuch1/sdfgh/refs/heads/obrazki/194.gif' },
        { name: 'Demonis', lvl: 205, cat: 'Heros', icon: 'https://raw.githubusercontent.com/Ropuch1/sdfgh/refs/heads/obrazki/205.gif' },
        { name: 'Mulher Ma', lvl: 214, cat: 'Heros', icon: 'https://raw.githubusercontent.com/Ropuch1/sdfgh/refs/heads/obrazki/214.gif' },
        { name: 'Vapor Veneno', lvl: 231, cat: 'Heros', icon: 'https://raw.githubusercontent.com/Ropuch1/sdfgh/refs/heads/obrazki/231.gif' },
        { name: 'Dęborożec / Oakhornus', lvl: 244, cat: 'Heros', icon: 'https://raw.githubusercontent.com/Ropuch1/sdfgh/refs/heads/obrazki/244.gif' },
        { name: 'Tepeyollotl', lvl: 258, cat: 'Heros', icon: 'https://raw.githubusercontent.com/Ropuch1/sdfgh/refs/heads/obrazki/258.gif' },
        { name: 'Widmo Triady / Triad Specter', lvl: 265, cat: 'Heros', icon: 'https://raw.githubusercontent.com/Ropuch1/sdfgh/refs/heads/obrazki/265.gif' },
        { name: 'Negthotep', lvl: 271, cat: 'Heros', icon: 'https://raw.githubusercontent.com/Ropuch1/sdfgh/refs/heads/obrazki/271.gif' },
        { name: 'Młody Smok / Young Dragon', lvl: 282, cat: 'Heros', icon: 'https://raw.githubusercontent.com/Ropuch1/sdfgh/refs/heads/obrazki/282.gif' }
    ];

    // =========================================================================
    // PAMIĘĆ (Tampermonkey GM_* + fallback localStorage) + INDEKS O(1)
    // =========================================================================
    function storageGet(key, fallback) {
        try {
            if (typeof GM_getValue === 'function') {
                const raw = GM_getValue(key, null);
                if (raw !== null && raw !== undefined) {
                    return typeof raw === 'string' ? JSON.parse(raw) : raw;
                }
            }
        } catch (_) {}
        try {
            const raw = localStorage.getItem(key);
            if (raw) return JSON.parse(raw);
        } catch (_) {}
        return fallback;
    }

    function storageSet(key, value) {
        const serialized = JSON.stringify(value);
        try {
            if (typeof GM_setValue === 'function') GM_setValue(key, serialized);
        } catch (_) {}
        try {
            localStorage.setItem(key, serialized);
        } catch (_) {}
    }

    let cfg = Object.assign({}, DEFAULT_CFG, storageGet(STORAGE_KEY_CFG, {}) || {});
    let rules = Array.isArray(storageGet(STORAGE_KEY_RULES, null)) ? storageGet(STORAGE_KEY_RULES, []) : [];
    const rulesByMapId = new Map();

    function rebuildRulesIndex() {
        rulesByMapId.clear();
        for (let i = 0; i < rules.length; i++) {
            const r = rules[i];
            if (!r || r.enabled === false || !r.mapId) continue;
            if (!r.icon && !r.bossName && !r.mapName) continue;
            const idKey = String(r.mapId).trim();
            if (idKey && !rulesByMapId.has(idKey)) {
                rulesByMapId.set(idKey, r);
            }
        }
    }
    rebuildRulesIndex();

    function saveCfg() {
        storageSet(STORAGE_KEY_CFG, cfg);
    }

    function saveRules() {
        rebuildRulesIndex();
        storageSet(STORAGE_KEY_RULES, rules);
    }

    // =========================================================================
    // SZYBKIE FUNKCJE POMOCNICZE (Z CACHE NA OBIEKCIE PRZEDMIOTU)
    // =========================================================================
    function resolveIconUrl(rawIcon) {
        const s = String(rawIcon || '').trim();
        if (!s) return '';
        if (/^(?:https?:)?\/\//i.test(s) || /^data:image\//i.test(s)) return s;
        const cleaned = s.replace(/^(?:\/?obrazki\/npc\/)+/i, '').replace(/^\/+/, '');
        if (uw.CFG && uw.CFG.r_npath) {
            const base = String(uw.CFG.r_npath);
            if (/^https?:\/\//i.test(base)) return base + cleaned;
        }
        return NPC_CDN_BASE + cleaned;
    }

    function escHtml(val) {
        return String(val == null ? '' : val).replace(/[&<>"']/g, (c) => ({
            '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
        }[c]));
    }

    /**
     * Błyskawiczny odczyt mapy docelowej z kamyka / zwoju (z cache po item.stat).
     * 99% zwykłych przedmiotów odpada w jednej instrukcji includes('teleport').
     */
    function extractTeleportInfo(item) {
        if (!item) return null;
        const statStr = typeof item.stat === 'string' ? item.stat : '';

        if (item.__tpbiCache && item.__tpbiCache.stat === statStr) {
            return item.__tpbiCache.info;
        }

        if (statStr && !statStr.includes('teleport')) {
            item.__tpbiCache = { stat: statStr, info: null };
            return null;
        }

        let raw = null;
        let kind = 'teleport';

        if (statStr) {
            const mCustom = statStr.match(/(?:^|;)custom_teleport=([^;]+)/);
            if (mCustom) {
                raw = mCustom[1];
                kind = 'custom_teleport';
            } else {
                const mNorm = statStr.match(/(?:^|;)teleport=([^;]+)/);
                if (mNorm) raw = mNorm[1];
            }
        } else {
            try {
                const c = item.getCustom_teleportStat?.();
                if (c) { raw = c; kind = 'custom_teleport'; }
                else raw = item.getTeleportStat?.();
            } catch (_) {}
        }

        let info = null;
        if (raw != null && raw !== true && raw !== false) {
            const m = String(raw).trim().match(/^(\d+),(-?\d+),(-?\d+)(?:,(.*))?$/);
            if (m) {
                info = {
                    kind,
                    mapId: m[1],
                    mapName: (m[4] || '').trim()
                };
            }
        }

        item.__tpbiCache = { stat: statStr, info };
        return info;
    }

    function getEffectiveMode(rule) {
        if (!rule) return 'icon';
        const hasIcon = Boolean(rule.icon && String(rule.icon).trim());
        const m = rule.displayMode || (hasIcon ? 'icon' : 'text');
        if ((m === 'icon' || m === 'both') && !hasIcon) return 'text';
        return m;
    }

    function getRuleLabelText(rule) {
        if (!rule) return '';
        return String(rule.bossName || rule.mapName || (rule.mapId ? '#' + rule.mapId : '')).trim();
    }

    function computeLabelFontSize(text, isOverlayBoth) {
        const len = String(text || '').trim().length;
        if (isOverlayBoth) return len <= 5 ? '8px' : '7px';
        if (len <= 3) return '11px';
        if (len <= 5) return '9.5px';
        if (len <= 8) return '8.5px';
        return '7.5px';
    }

    function findMatchingRule(tpInfo) {
        if (!tpInfo || !cfg.enabled || !tpInfo.mapId) return null;
        return rulesByMapId.get(String(tpInfo.mapId)) || null;
    }

    // =========================================================================
    // STYLE CSS
    // =========================================================================
    let styleEl = null;
    function injectStyles() {
        if (styleEl && styleEl.isConnected) {
            updateDynamicCssVars();
            return;
        }
        styleEl = document.createElement('style');
        styleEl.id = 'tp-boss-icons-styles';
        styleEl.textContent = `
            :root {
                --tp-boss-icon-size: 31px;
                --tp-boss-icon-offset: 0px;
            }

            .item.tp-boss-replaced {
                overflow: hidden !important;
            }

            .item.tp-boss-replaced > canvas.canvas-icon {
                opacity: 0 !important;
            }

            .item.tp-boss-replaced > img.tp-boss-icon {
                position: absolute !important;
                width: var(--tp-boss-icon-size) !important;
                height: var(--tp-boss-icon-size) !important;
                top: var(--tp-boss-icon-offset) !important;
                left: var(--tp-boss-icon-offset) !important;
                object-fit: contain !important;
                object-position: center top !important;
                pointer-events: none !important;
                user-select: none !important;
                z-index: 1 !important;
                image-rendering: auto;
            }

            .item.tp-boss-replaced > span.tp-boss-label,
            .tpbi-slot-preview > span.tp-boss-label {
                position: absolute !important;
                left: 1px !important;
                right: 1px !important;
                top: 1px !important;
                bottom: 5px !important;
                display: flex !important;
                align-items: center !important;
                justify-content: center !important;
                text-align: center !important;
                font-family: Arial, Tahoma, sans-serif !important;
                font-weight: 800 !important;
                line-height: 1.05 !important;
                letter-spacing: -0.2px !important;
                color: #ffffff;
                text-shadow: -1px -1px 0 #000, 1px -1px 0 #000, -1px 1px 0 #000, 1px 1px 0 #000, 0 1px 2px #000 !important;
                pointer-events: none !important;
                user-select: none !important;
                overflow: hidden !important;
                word-break: break-word !important;
                z-index: 2 !important;
                padding: 0 1px !important;
            }

            .item.tp-boss-replaced.tp-mode-both > span.tp-boss-label,
            .tpbi-slot-preview.tp-mode-both > span.tp-boss-label {
                bottom: auto !important;
                top: 1px !important;
                max-height: 15px !important;
                align-items: flex-start !important;
                background: rgba(0, 0, 0, 0.48) !important;
                border-radius: 2px !important;
            }

            .item.tp-boss-replaced > .amount,
            .item.tp-boss-replaced > .cooldown,
            .item.tp-boss-replaced > canvas.canvas-notice {
                z-index: 3 !important;
            }

            /* Mały cooldown w rogu slotu */
            html body .item.tp-cd-hide > .cooldown {
                display: none !important;
            }
            html body .item.tp-cd-corner > .cooldown:empty {
                display: none !important;
            }
            html body .item.tp-cd-corner > .cooldown:not(:empty) {
                position: absolute !important;
                inset: auto !important;
                width: auto !important;
                height: auto !important;
                min-width: 0 !important;
                min-height: 0 !important;
                margin: 0 !important;
                padding: 0 2px !important;
                transform: none !important;
                display: inline-block !important;
                font-family: Arial, Tahoma, sans-serif !important;
                font-size: 9px !important;
                font-weight: 700 !important;
                line-height: 11px !important;
                text-align: center !important;
                color: #ffffff !important;
                background: rgba(0, 0, 0, 0.72) !important;
                border: 1px solid rgba(255, 255, 255, 0.3) !important;
                border-radius: 3px !important;
                text-shadow: -1px -1px 0 #000, 1px -1px 0 #000, -1px 1px 0 #000, 1px 1px 0 #000 !important;
                pointer-events: none !important;
                z-index: 4 !important;
            }
            html body .item.tp-cd-corner.tp-cd-br > .cooldown:not(:empty) {
                top: auto !important; left: auto !important; bottom: 1px !important; right: 1px !important;
            }
            html body .item.tp-cd-corner.tp-cd-tr > .cooldown:not(:empty) {
                bottom: auto !important; left: auto !important; top: 1px !important; right: 1px !important;
            }
            html body .item.tp-cd-corner.tp-cd-tl > .cooldown:not(:empty) {
                bottom: auto !important; right: auto !important; top: 1px !important; left: 1px !important;
            }
            html body .item.tp-cd-corner.tp-cd-bl > .cooldown:not(:empty) {
                top: auto !important; right: auto !important; bottom: 1px !important; left: 1px !important;
            }

            /* Warianty wyrazistości grafiki */
            .item.tp-boss-replaced.tp-style-vivid > img.tp-boss-icon {
                filter: contrast(1.18) brightness(1.12) saturate(1.18) drop-shadow(0 0 1px #000) drop-shadow(0 0 1px #000);
                opacity: 1;
            }
            .item.tp-boss-replaced.tp-style-pixel > img.tp-boss-icon {
                image-rendering: pixelated !important;
                filter: contrast(1.14) brightness(1.08) saturate(1.12) drop-shadow(0 0 1px #000) drop-shadow(0 0 1px #000);
                opacity: 1;
            }
            .item.tp-boss-replaced.tp-style-normal > img.tp-boss-icon {
                filter: drop-shadow(0 0 1px rgba(0, 0, 0, 0.95));
                opacity: 1;
            }
            .item.tp-boss-replaced.tp-style-dimmed > img.tp-boss-icon {
                filter: brightness(0.84) contrast(1.06) saturate(0.85) drop-shadow(0 0 1px rgba(0, 0, 0, 0.95));
                opacity: 0.95;
            }
            .item.tp-boss-replaced.tp-style-silhouette > img.tp-boss-icon {
                filter: grayscale(0.75) brightness(0.68) contrast(1.18) drop-shadow(0 0 1px rgba(0, 0, 0, 0.95));
                opacity: 0.92;
            }

            /* Panel w Settings */
            .tpbi-pane {
                padding: 6px 10px 18px 10px;
                color: #dcdcdc;
                font-size: 12px;
                line-height: 1.4;
                box-sizing: border-box;
            }
            .tpbi-pane * { box-sizing: border-box; }
            .tpbi-card {
                background: rgba(0, 0, 0, 0.28);
                border: 1px solid rgba(255, 255, 255, 0.1);
                border-radius: 4px;
                padding: 8px 10px;
                margin: 6px 0 12px 0;
            }
            .tpbi-row {
                display: flex;
                align-items: center;
                gap: 8px;
                flex-wrap: wrap;
                margin-bottom: 6px;
            }
            .tpbi-row:last-child { margin-bottom: 0; }
            .tpbi-badge {
                display: inline-flex;
                align-items: center;
                gap: 4px;
                background: rgba(40, 167, 69, 0.18);
                border: 1px solid rgba(40, 167, 69, 0.45);
                color: #8ff0a4;
                font-family: monospace;
                font-size: 11.5px;
                font-weight: 700;
                padding: 1px 6px;
                border-radius: 3px;
            }
            .tpbi-badge.muted {
                background: rgba(255, 255, 255, 0.07);
                border-color: rgba(255, 255, 255, 0.16);
                color: #ccc;
                font-family: inherit;
                font-weight: 600;
            }
            .tpbi-btn {
                cursor: pointer;
                background: linear-gradient(180deg, #2f5e27 0%, #1e3f19 100%);
                border: 1px solid #4e8c42;
                color: #e9f7e6;
                border-radius: 3px;
                padding: 4px 9px;
                font-size: 11px;
                font-weight: 600;
            }
            .tpbi-btn:hover { filter: brightness(1.15); }
            .tpbi-btn.secondary {
                background: linear-gradient(180deg, #3a3a3a 0%, #242424 100%);
                border-color: #666;
                color: #ddd;
            }
            .tpbi-btn.danger {
                background: linear-gradient(180deg, #6d2222 0%, #461414 100%);
                border-color: #a33a3a;
                color: #ffdada;
            }
            .tpbi-input, .tpbi-select {
                background: #141414;
                border: 1px solid #525252;
                color: #f0f0f0;
                border-radius: 3px;
                padding: 4px 7px;
                font-size: 12px;
                outline: none;
            }
            .tpbi-input:focus, .tpbi-select:focus { border-color: #6abf59; }
            .tpbi-label {
                display: flex;
                flex-direction: column;
                gap: 3px;
                font-size: 11px;
                color: #b8b8b8;
            }
            .tpbi-check-row {
                display: flex;
                align-items: center;
                gap: 7px;
                padding: 3px 0;
                cursor: pointer;
                user-select: none;
                color: #ddd;
            }
            .tpbi-check-row input[type="checkbox"] {
                accent-color: #3ca832;
                width: 14px;
                height: 14px;
                cursor: pointer;
                margin: 0;
            }
            .tpbi-slot-preview {
                width: 34px;
                height: 34px;
                background: #1c1026;
                border: 1px solid #9d4edd;
                box-shadow: inset 0 0 6px rgba(157, 78, 221, 0.45);
                border-radius: 3px;
                display: flex;
                align-items: center;
                justify-content: center;
                flex-shrink: 0;
                position: relative;
                overflow: hidden;
            }
            .tpbi-slot-preview img {
                width: 30px;
                height: 30px;
                object-fit: contain;
            }
            .tpbi-rules-list::-webkit-scrollbar,
            .tpbi-eq-list::-webkit-scrollbar,
            .tpbi-picker-grid::-webkit-scrollbar { width: 6px; }
            .tpbi-rules-list::-webkit-scrollbar-track,
            .tpbi-eq-list::-webkit-scrollbar-track,
            .tpbi-picker-grid::-webkit-scrollbar-track { background: rgba(0, 0, 0, 0.35); border-radius: 3px; }
            .tpbi-rules-list::-webkit-scrollbar-thumb,
            .tpbi-eq-list::-webkit-scrollbar-thumb,
            .tpbi-picker-grid::-webkit-scrollbar-thumb { background: #555; border-radius: 3px; }

            .tpbi-picker-grid {
                display: grid;
                grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
                gap: 5px;
                max-height: 185px;
                overflow-y: auto;
                scrollbar-width: thin;
                scrollbar-color: #555 rgba(0,0,0,0.35);
                padding: 4px;
                background: rgba(0, 0, 0, 0.25);
                border: 1px solid rgba(255, 255, 255, 0.08);
                border-radius: 3px;
                margin-top: 6px;
            }
            .tpbi-picker-item {
                display: flex;
                align-items: center;
                gap: 6px;
                padding: 3px 6px;
                background: rgba(255, 255, 255, 0.04);
                border: 1px solid rgba(255, 255, 255, 0.09);
                border-radius: 3px;
                cursor: pointer;
                overflow: hidden;
            }
            .tpbi-picker-item:hover {
                background: rgba(60, 168, 50, 0.2);
                border-color: rgba(90, 200, 80, 0.5);
            }
            .tpbi-picker-item img {
                width: 26px;
                height: 26px;
                object-fit: contain;
                flex-shrink: 0;
            }
            .tpbi-picker-item .tpbi-pi-meta {
                overflow: hidden;
                text-overflow: ellipsis;
                white-space: nowrap;
                font-size: 11px;
                color: #e2e2e2;
            }
            .tpbi-picker-item .tpbi-pi-sub {
                font-size: 9.5px;
                color: #999;
            }
            .tpbi-rules-list, .tpbi-eq-list {
                display: flex;
                flex-direction: column;
                gap: 5px;
                max-height: 250px;
                overflow-y: auto;
                scrollbar-width: thin;
                scrollbar-color: #555 rgba(0,0,0,0.35);
                padding-right: 3px;
            }
            .tpbi-rule-item {
                display: flex;
                align-items: center;
                gap: 8px;
                padding: 6px 8px;
                background: rgba(255, 255, 255, 0.04);
                border: 1px solid rgba(255, 255, 255, 0.1);
                border-radius: 3px;
            }
            .tpbi-rule-info { flex: 1; min-width: 0; }
            .tpbi-rule-title {
                font-weight: 600;
                color: #f1f1f1;
                white-space: normal;
                word-break: break-word;
                line-height: 1.25;
            }
            .tpbi-rule-sub {
                font-size: 10.5px;
                color: #a8a8a8;
                white-space: normal;
                word-break: break-word;
                line-height: 1.25;
                margin-top: 2px;
            }
            .tpbi-tabs-bar {
                display: flex;
                gap: 4px;
                margin-top: 6px;
                flex-wrap: wrap;
            }
            .tpbi-tab-btn {
                cursor: pointer;
                padding: 3px 8px;
                font-size: 11px;
                border-radius: 3px;
                background: #222;
                border: 1px solid #484848;
                color: #bbb;
            }
            .tpbi-tab-btn.active {
                background: #284f22;
                border-color: #5ca350;
                color: #fff;
                font-weight: 600;
            }
            .tpbi-toast {
                font-size: 11px;
                color: #8ff0a4;
                margin-left: 4px;
            }
            .item.tpbi-eq-picked {
                outline: 2px solid #5ce65c !important;
                outline-offset: -1px;
                box-shadow: 0 0 8px 2px rgba(92,230,92,0.75) !important;
                z-index: 5;
            }
        `;
        document.head.appendChild(styleEl);
        updateDynamicCssVars();
    }

    function updateDynamicCssVars() {
        const size = Math.max(24, Math.min(44, Number(cfg.iconScale) || 31));
        const offset = Math.round((32 - size) / 2);
        document.documentElement.style.setProperty('--tp-boss-icon-size', size + 'px');
        document.documentElement.style.setProperty('--tp-boss-icon-offset', (size > 32 ? Math.max(-2, offset) : offset) + 'px');
    }

    // =========================================================================
    // NAKŁADANIE GRAFIK / PODPISÓW NA PRZEDMIOTY (Z SYGNATURĄ DOM — ZERO ZBĘDNYCH MUTACJI)
    // =========================================================================
    function applyCooldownClasses(el, shouldApply) {
        const pos = (shouldApply && cfg.enabled) ? (cfg.cooldownPos || 'br') : 'default';
        if (el.__tpbiCdSig === pos) return;
        el.__tpbiCdSig = pos;
        el.classList.remove('tp-cd-corner', 'tp-cd-br', 'tp-cd-tr', 'tp-cd-tl', 'tp-cd-bl', 'tp-cd-hide');
        if (pos === 'default') return;
        if (pos === 'hide') el.classList.add('tp-cd-hide');
        else el.classList.add('tp-cd-corner', 'tp-cd-' + pos);
    }

    function decorateDomItemElement(el, iconUrl, rule) {
        if (!el || !rule) return;
        const mode = getEffectiveMode(rule);
        const showImg = (mode === 'icon' || mode === 'both') && Boolean(iconUrl);
        const showText = mode === 'text' || mode === 'both';
        const text = showText ? getRuleLabelText(rule) : '';
        const color = rule.textColor || '#ffffff';
        const st = cfg.visualStyle || 'vivid';
        const sig = `${mode}|${showImg ? iconUrl : ''}|${text}|${color}|${st}`;

        applyCooldownClasses(el, true);
        if (el.__tpbiSig === sig) return;
        el.__tpbiSig = sig;

        el.classList.add('tp-boss-replaced');
        el.classList.toggle('tp-mode-both', mode === 'both' && showImg);
        el.classList.remove('tp-style-vivid', 'tp-style-pixel', 'tp-style-normal', 'tp-style-dimmed', 'tp-style-silhouette');
        el.classList.add('tp-style-' + st);

        let img = el.querySelector(':scope > img.tp-boss-icon');
        if (showImg) {
            if (!img) {
                img = document.createElement('img');
                img.className = 'tp-boss-icon';
                img.draggable = false;
                img.alt = '';
                const canvasIcon = el.querySelector(':scope > canvas.canvas-icon');
                if (canvasIcon && canvasIcon.nextSibling) el.insertBefore(img, canvasIcon.nextSibling);
                else el.appendChild(img);
            }
            if (img.getAttribute('src') !== iconUrl) img.setAttribute('src', iconUrl);
        } else if (img) {
            img.remove();
        }

        let lbl = el.querySelector(':scope > span.tp-boss-label');
        if (showText) {
            if (!lbl) {
                lbl = document.createElement('span');
                lbl.className = 'tp-boss-label';
                el.appendChild(lbl);
            }
            lbl.textContent = text;
            lbl.style.color = color;
            lbl.style.fontSize = computeLabelFontSize(text, mode === 'both' && showImg);
        } else if (lbl) {
            lbl.remove();
        }
    }

    function cleanDomItemElement(el, keepCornerCd) {
        if (!el) return;
        applyCooldownClasses(el, Boolean(keepCornerCd));
        if (!el.__tpbiSig) return;
        el.__tpbiSig = null;

        el.classList.remove(
            'tp-boss-replaced',
            'tp-mode-both',
            'tp-style-vivid',
            'tp-style-pixel',
            'tp-style-normal',
            'tp-style-dimmed',
            'tp-style-silhouette'
        );
        const img = el.querySelector(':scope > img.tp-boss-icon');
        if (img) img.remove();
        const lbl = el.querySelector(':scope > span.tp-boss-label');
        if (lbl) lbl.remove();
    }

    function processSingleItem(item) {
        if (!item || item.id == null) return;
        const tpInfo = extractTeleportInfo(item);
        // Szybkie wyjście dla przedmiotów niebędących teleportami (zero operacji DOM!)
        if (!tpInfo) {
            if (item.$ && item.$[0] && item.$[0].__tpbiSig) cleanDomItemElement(item.$[0], false);
            return;
        }

        const rule = findMatchingRule(tpInfo);
        const fullUrl = rule ? resolveIconUrl(rule.icon) : '';
        const keepCd = Boolean(cfg.cooldownAllTps);

        if (item.$ && item.$[0]) {
            if (rule) decorateDomItemElement(item.$[0], fullUrl, rule);
            else cleanDomItemElement(item.$[0], keepCd);
        }

        try {
            const cachedViews = uw.Engine?.items?.getAllViewsById?.(item.id);
            if (Array.isArray(cachedViews)) {
                for (let i = 0; i < cachedViews.length; i++) {
                    const el = cachedViews[i] && cachedViews[i][0];
                    if (!el) continue;
                    if (rule) decorateDomItemElement(el, fullUrl, rule);
                    else cleanDomItemElement(el, keepCd);
                }
            }
        } catch (_) {}
    }

    function getAllTeleportCapableItems() {
        const out = new Map();
        const eng = uw.Engine;
        if (!eng || !eng.items) return [];

        try {
            const hItems = eng.heroEquipment?.getHItems?.();
            if (hItems && typeof hItems === 'object') {
                for (const k in hItems) {
                    const it = hItems[k];
                    if (it && it.id != null) out.set(String(it.id), it);
                }
            }
        } catch (_) {}

        const locs = ['g', 'd', 'c'];
        for (let i = 0; i < locs.length; i++) {
            try {
                const list = eng.items.fetchLocationItems?.(locs[i]);
                if (Array.isArray(list)) {
                    for (let j = 0; j < list.length; j++) {
                        const it = list[j];
                        if (it && it.id != null) out.set(String(it.id), it);
                    }
                }
            } catch (_) {}
        }

        return Array.from(out.values());
    }

    function refreshAllItems() {
        updateDynamicCssVars();
        const items = getAllTeleportCapableItems();
        for (let i = 0; i < items.length; i++) {
            processSingleItem(items[i]);
        }
    }

    // =========================================================================
    // POBIERANIE MOBKÓW Z AKTUALNEJ MAPY (TYLKO NA ŻĄDANIE W USTAWIENIACH)
    // =========================================================================
    function getNpcWtLabel(wt) {
        const n = Number(wt);
        if (isNaN(n)) return 'NPC';
        if (n > 99) return 'Tytan';
        if (n >= 90) return 'Kolos';
        if (n >= 80) return 'Heros';
        if (n >= 20) return 'E2';
        if (n >= 10) return 'Elita';
        return 'NPC';
    }

    function getCurrentMapNpcs() {
        const result = [];
        const eng = uw.Engine;
        if (!eng || !eng.npcs || typeof eng.npcs.check !== 'function') return result;

        try {
            const npcsObj = eng.npcs.check();
            if (!npcsObj) return result;
            const seenKeys = new Set();

            Object.values(npcsObj).forEach(npc => {
                const d = npc && npc.d ? npc.d : npc;
                if (!d || !d.nick || d.type === 4) return;

                let iconPath = '';
                if (typeof d.icon === 'string' && d.icon) iconPath = d.icon;
                else if (d.icon != null && eng.npcIconManager?.getNpcIcon) {
                    iconPath = eng.npcIconManager.getNpcIcon(d.icon) || '';
                }
                if (!iconPath || iconPath.includes('nic32x32')) return;

                const fullIcon = resolveIconUrl(iconPath);
                const key = `${d.nick}|${fullIcon}`;
                if (seenKeys.has(key)) return;
                seenKeys.add(key);

                const wt = Number(d.wt ?? 0);
                result.push({
                    name: d.nick,
                    lvl: d.lvl || '',
                    wt: isNaN(wt) ? 0 : wt,
                    cat: getNpcWtLabel(wt),
                    icon: fullIcon
                });
            });
        } catch (_) {}

        result.sort((a, b) => (b.wt - a.wt) || (Number(b.lvl || 0) - Number(a.lvl || 0)));
        return result;
    }

    // =========================================================================
    // OKNO USTAWIEŃ W SETTINGS
    // =========================================================================
    let settingsInjected = false;
    let paneEl = null;
    let activePickerSource = 'Tytan'; // 'Tytan' | 'Kolos' | 'E2' | 'Heros' | 'map'
    let editingRuleId = null;
    let editingOriginalSnapshot = null;

    function getCurrentMapData() {
        const d = uw.Engine?.map?.d;
        if (!d || d.id == null) return null;
        return {
            id: String(d.id),
            name: String(d.name || '')
        };
    }

    function getDetectedPlayerTeleports() {
        const items = getAllTeleportCapableItems();
        const grouped = new Map();

        for (let i = 0; i < items.length; i++) {
            const it = items[i];
            const tp = extractTeleportInfo(it);
            if (!tp) continue;
            const key = `${tp.kind}|${tp.mapId}`;
            if (!grouped.has(key)) {
                grouped.set(key, {
                    itemName: it.name || 'Teleport',
                    kind: tp.kind,
                    mapId: tp.mapId,
                    mapName: tp.mapName || `Mapa #${tp.mapId}`
                });
            }
        }

        return Array.from(grouped.values()).sort((a, b) => {
            if (a.kind !== b.kind) return a.kind === 'custom_teleport' ? -1 : 1;
            return a.mapName.localeCompare(b.mapName);
        });
    }

    function notifyRightScrollUpdate() {
        try {
            const settingsContent = uw.Engine?.settings?.getContent?.()?.[0] || document.querySelector('.settings-window');
            if (!settingsContent || !uw.$) return;
            const rightScroll = settingsContent.querySelector('.hero-options-config .right-scroll');
            if (rightScroll) uw.$(rightScroll).trigger('update');
            const leftScroll = settingsContent.querySelector('.hero-options-config .left-scroll');
            if (leftScroll) uw.$(leftScroll).trigger('update');
        } catch (_) {}
    }

    function buildSettingsPaneHtml() {
        return `
            <div class="opt-header interface-element-header-3">Ustawienia wyglądu kamyków</div>
            <div class="tpbi-card">
                <label class="tpbi-check-row">
                    <input type="checkbox" id="tpbi-chk-enabled" ${cfg.enabled ? 'checked' : ''}>
                    <span>Włącz podpisy i grafiki na kamykach</span>
                </label>

                <div class="tpbi-row" style="margin-top:8px;">
                    <label class="tpbi-label">
                        <span>Wygląd grafiki:</span>
                        <select class="tpbi-select" id="tpbi-sel-style">
                            <option value="vivid" ${cfg.visualStyle === 'vivid' ? 'selected' : ''}>Wyraźna z obrysem</option>
                            <option value="pixel" ${cfg.visualStyle === 'pixel' ? 'selected' : ''}>Ostra (piksele)</option>
                            <option value="normal" ${cfg.visualStyle === 'normal' ? 'selected' : ''}>Zwykła</option>
                            <option value="dimmed" ${cfg.visualStyle === 'dimmed' ? 'selected' : ''}>Przyciemniona</option>
                            <option value="silhouette" ${cfg.visualStyle === 'silhouette' ? 'selected' : ''}>Sylwetka</option>
                        </select>
                    </label>
                    <label class="tpbi-label">
                        <span>Powiększenie (24–44 px):</span>
                        <input type="number" min="24" max="44" step="1" class="tpbi-input" id="tpbi-inp-scale" value="${Number(cfg.iconScale) || 31}" style="width:74px;">
                    </label>
                </div>

                <div class="tpbi-row" style="margin-top:6px;">
                    <label class="tpbi-label">
                        <span>Liczba czasu odnowienia (cooldown):</span>
                        <select class="tpbi-select" id="tpbi-sel-cd-pos">
                            <option value="br" ${cfg.cooldownPos === 'br' ? 'selected' : ''}>Mała — prawy dolny róg</option>
                            <option value="tr" ${cfg.cooldownPos === 'tr' ? 'selected' : ''}>Mała — prawy górny róg</option>
                            <option value="tl" ${cfg.cooldownPos === 'tl' ? 'selected' : ''}>Mała — lewy górny róg</option>
                            <option value="bl" ${cfg.cooldownPos === 'bl' ? 'selected' : ''}>Mała — lewy dolny róg</option>
                            <option value="hide" ${cfg.cooldownPos === 'hide' ? 'selected' : ''}>Ukryta na ikonie (widoczna w dymku)</option>
                            <option value="default" ${cfg.cooldownPos === 'default' ? 'selected' : ''}>Domyślna (duża na środku)</option>
                        </select>
                    </label>
                </div>

                <label class="tpbi-check-row" style="margin-top:4px;">
                    <input type="checkbox" id="tpbi-chk-cd-all" ${cfg.cooldownAllTps ? 'checked' : ''}>
                    <span>Zmniejsz cooldown do rogu też na pozostałych kamykach</span>
                </label>

                <label class="tpbi-check-row" style="margin-top:4px;">
                    <input type="checkbox" id="tpbi-chk-click-eq" ${cfg.clickEqToEdit ? 'checked' : ''}>
                    <span>Kliknięcie kamyka w EQ otwiera go w edytorze (tylko gdy to okno jest otwarte — kamyk się wtedy nie użyje)</span>
                </label>

                <div class="tpbi-row" style="margin-top:8px;padding-top:7px;border-top:1px solid rgba(255,255,255,0.08);">
                    <span style="font-size:11px;color:#bbb;">Ustaw wszędzie na zapisanych kamykach:</span>
                    <button type="button" class="tpbi-btn secondary tpbi-bulk-mode" data-mode="icon">Grafika</button>
                    <button type="button" class="tpbi-btn secondary tpbi-bulk-mode" data-mode="text">Tekst</button>
                    <button type="button" class="tpbi-btn secondary tpbi-bulk-mode" data-mode="both">Grafika + tekst</button>
                    <span class="tpbi-toast" id="tpbi-bulk-toast"></span>
                </div>
            </div>

            <div class="opt-header interface-element-header-3">Twoje kamyki i zwoje w EQ / depozycie</div>
            <div class="tpbi-card">
                <div class="tpbi-row" style="justify-content:space-between;margin-bottom:6px;">
                    <span style="font-size:11px;color:#aaa;">Kliknij „Wybierz” albo po prostu kliknij kamyk w EQ:</span>
                    <input type="text" class="tpbi-input" id="tpbi-inp-eq-search" placeholder="Szukaj mapy / ID..." style="width:145px;padding:3px 6px;font-size:11px;">
                </div>
                <div class="tpbi-eq-list" id="tpbi-eq-tp-list"></div>
            </div>

            <div class="opt-header interface-element-header-3" id="tpbi-form-header">Edytor kamyka</div>
            <div class="tpbi-card">
                <div class="tpbi-row" style="justify-content:space-between;padding-bottom:7px;margin-bottom:8px;border-bottom:1px solid rgba(255,255,255,0.08);">
                    <span style="font-size:11.5px;">
                        Obecna mapa: <span class="tpbi-badge muted" id="tpbi-cur-map-name">—</span>
                        <span class="tpbi-badge" id="tpbi-cur-map-id" style="margin-left:3px;">—</span>
                    </span>
                    <div style="display:flex;gap:5px;align-items:center;">
                        <button type="button" class="tpbi-btn" id="tpbi-btn-use-current">Wstaw obecną mapę</button>
                        <button type="button" class="tpbi-btn secondary" id="tpbi-btn-copy-id">Kopiuj ID</button>
                    </div>
                </div>
                <div class="tpbi-toast" id="tpbi-eq-pick-toast" style="margin:-3px 0 6px 0;min-height:0;"></div>

                <div class="tpbi-row">
                    <label class="tpbi-label" style="width:85px;">
                        <span>ID mapy:</span>
                        <input type="text" class="tpbi-input" id="tpbi-inp-mapid" placeholder="np. 3765">
                    </label>
                    <label class="tpbi-label" style="flex:1;min-width:135px;">
                        <span>Nazwa mapy (pomocniczo):</span>
                        <input type="text" class="tpbi-input" id="tpbi-inp-mapname" placeholder="np. Centaur Valley">
                    </label>
                    <label class="tpbi-label" style="width:135px;">
                        <span>Pokazuj na kamyku:</span>
                        <select class="tpbi-select" id="tpbi-sel-rule-mode">
                            <option value="icon">Grafika</option>
                            <option value="text">Tekst</option>
                            <option value="both">Grafika + tekst</option>
                        </select>
                    </label>
                </div>

                <div class="tpbi-row" style="margin-top:6px;">
                    <label class="tpbi-label" style="flex:1;min-width:140px;">
                        <span>Tekst / nazwa (np. BERG, MAGUA):</span>
                        <input type="text" class="tpbi-input" id="tpbi-inp-bossname" placeholder="np. BERG / Magua">
                    </label>
                    <label class="tpbi-label" style="width:74px;">
                        <span>Kolor tekstu:</span>
                        <input type="color" class="tpbi-input" id="tpbi-inp-textcolor" value="#ffffff" style="padding:1px 3px;height:26px;cursor:pointer;">
                    </label>
                </div>

                <div class="tpbi-row" style="align-items:flex-end;margin-top:6px;">
                    <div class="tpbi-slot-preview" id="tpbi-slot-preview-box" title="Podgląd slotu 32x32">
                        <img id="tpbi-img-preview" src="" alt="" style="display:none;">
                        <span class="tp-boss-label" id="tpbi-lbl-preview" style="display:none;"></span>
                    </div>
                    <label class="tpbi-label" style="flex:1;min-width:180px;">
                        <span>Link lub ścieżka grafiki (opcjonalne przy tekście):</span>
                        <input type="text" class="tpbi-input" id="tpbi-inp-icon" placeholder="https://... lub e2/nazwa.gif">
                    </label>
                    <button type="button" class="tpbi-btn" id="tpbi-btn-save-rule">Zapisz</button>
                    <button type="button" class="tpbi-btn secondary" id="tpbi-btn-new-rule" style="display:none;">+ Nowy</button>
                    <button type="button" class="tpbi-btn danger" id="tpbi-btn-cancel-edit" style="display:none;">Cofnij</button>
                </div>

                <div class="tpbi-row" style="margin-top:6px;padding-top:6px;border-top:1px dashed rgba(255,255,255,0.08);">
                    <label class="tpbi-label" style="flex:1;min-width:155px;">
                        <span>Wygląd grafiki (zmiana na żywo):</span>
                        <select class="tpbi-select" id="tpbi-sel-style-quick">
                            <option value="vivid" ${cfg.visualStyle === 'vivid' ? 'selected' : ''}>Wyraźna z obrysem</option>
                            <option value="pixel" ${cfg.visualStyle === 'pixel' ? 'selected' : ''}>Ostra (piksele)</option>
                            <option value="normal" ${cfg.visualStyle === 'normal' ? 'selected' : ''}>Zwykła</option>
                            <option value="dimmed" ${cfg.visualStyle === 'dimmed' ? 'selected' : ''}>Przyciemniona</option>
                            <option value="silhouette" ${cfg.visualStyle === 'silhouette' ? 'selected' : ''}>Sylwetka</option>
                        </select>
                    </label>
                    <label class="tpbi-label" style="width:120px;">
                        <span>Powiększenie:</span>
                        <input type="range" min="24" max="44" step="1" id="tpbi-rng-scale-quick" value="${Number(cfg.iconScale) || 31}" style="cursor:pointer;accent-color:#4e8c42;">
                    </label>
                </div>

                <div class="tpbi-row" style="margin-top:3px;min-height:15px;">
                    <span class="tpbi-toast" id="tpbi-save-toast" style="margin-left:0;"></span>
                </div>

                <div style="margin-top:8px;border-top:1px solid rgba(255,255,255,0.08);padding-top:8px;">
                    <div class="tpbi-row" style="justify-content:space-between;">
                        <span style="font-size:11px;color:#bbb;font-weight:600;">Wybierz grafikę bossa (szukaj po lvl, np. 204 lub 190-210, albo nazwie):</span>
                        <input type="text" class="tpbi-input" id="tpbi-inp-picker-search" placeholder="Lvl (np. 204) lub nazwa..." style="width:165px;padding:3px 6px;font-size:11px;">
                    </div>
                    <div class="tpbi-tabs-bar">
                        <button type="button" class="tpbi-tab-btn active" data-src="Tytan">Tytani (11)</button>
                        <button type="button" class="tpbi-tab-btn" data-src="Kolos">Kolosy (10)</button>
                        <button type="button" class="tpbi-tab-btn" data-src="E2">Elity II (108)</button>
                        <button type="button" class="tpbi-tab-btn" data-src="Heros">Herosi (22)</button>
                        <button type="button" class="tpbi-tab-btn" data-src="map">Na mapie</button>
                    </div>
                    <div class="tpbi-picker-grid" id="tpbi-picker-grid"></div>
                </div>
            </div>

            <div class="opt-header interface-element-header-3">Zapisane kamyki (<span id="tpbi-rules-count">0</span>)</div>
            <div class="tpbi-card">
                <div class="tpbi-rules-list" id="tpbi-rules-list"></div>
                <div class="tpbi-row" style="margin-top:8px;padding-top:8px;border-top:1px solid rgba(255,255,255,0.08);">
                    <button type="button" class="tpbi-btn secondary" id="tpbi-btn-export">Eksportuj JSON</button>
                    <button type="button" class="tpbi-btn secondary" id="tpbi-btn-import">Importuj JSON</button>
                    <span class="tpbi-toast" id="tpbi-io-toast"></span>
                </div>
            </div>
        `;
    }

    function renderMiniSlotHtml(rule, fallbackBadge) {
        if (!rule) return `<span style="font-size:9px;color:#888;">${escHtml(fallbackBadge || 'TP')}</span>`;
        const mode = getEffectiveMode(rule);
        const url = rule.icon ? resolveIconUrl(rule.icon) : '';
        const showImg = (mode === 'icon' || mode === 'both') && Boolean(url);
        const showText = mode === 'text' || mode === 'both';
        const text = getRuleLabelText(rule);
        const fSize = computeLabelFontSize(text, mode === 'both' && showImg);
        const color = rule.textColor || '#ffffff';

        return `
            ${showImg ? `<img src="${escHtml(url)}" loading="lazy" decoding="async" alt="">` : ''}
            ${showText ? `<span class="tp-boss-label" style="color:${escHtml(color)};font-size:${fSize};${mode === 'both' && showImg ? 'bottom:auto;max-height:14px;background:rgba(0,0,0,0.48);' : ''}">${escHtml(text)}</span>` : ''}
        `;
    }

    function showToast(elId, msg) {
        if (!paneEl) return;
        const el = paneEl.querySelector('#' + elId);
        if (!el) return;
        el.textContent = msg;
        clearTimeout(el._timer);
        el._timer = setTimeout(() => { el.textContent = ''; }, 2600);
    }

    function refreshCurrentMapBar() {
        if (!paneEl) return;
        const m = getCurrentMapData();
        const idEl = paneEl.querySelector('#tpbi-cur-map-id');
        const nameEl = paneEl.querySelector('#tpbi-cur-map-name');
        if (!idEl || !nameEl) return;

        if (m) {
            idEl.textContent = 'ID: ' + m.id;
            nameEl.textContent = m.name || ('Mapa #' + m.id);
        } else {
            idEl.textContent = '—';
            nameEl.textContent = '—';
        }
    }

    function refreshEqTeleportsList() {
        if (!paneEl) return;
        const listEl = paneEl.querySelector('#tpbi-eq-tp-list');
        if (!listEl) return;

        const q = (paneEl.querySelector('#tpbi-inp-eq-search')?.value || '').trim().toLowerCase();
        const allTps = getDetectedPlayerTeleports();
        const tps = q
            ? allTps.filter(tp =>
                String(tp.mapName).toLowerCase().includes(q) ||
                String(tp.mapId).toLowerCase().includes(q) ||
                String(tp.itemName).toLowerCase().includes(q)
            )
            : allTps;

        if (!tps.length) {
            listEl.innerHTML = `<div style="color:#888;font-size:11px;padding:4px 0;">${q ? 'Brak kamyków pasujących do filtra.' : 'Brak kamyków/zwojów z wpisaną mapą w otwartych torbach.'}</div>`;
            return;
        }

        listEl.innerHTML = tps.map((tp, idx) => {
            const matched = findMatchingRule(tp);
            const badgeKind = tp.kind === 'custom_teleport' ? 'KCS' : 'TP';
            return `
                <div class="tpbi-rule-item" title="${escHtml(tp.mapName)} (ID: ${escHtml(tp.mapId)})">
                    <div class="tpbi-slot-preview" style="width:30px;height:30px;">
                        ${renderMiniSlotHtml(matched, badgeKind)}
                    </div>
                    <div class="tpbi-rule-info">
                        <div class="tpbi-rule-title">
                            <span class="tpbi-badge" style="font-size:10.5px;padding:1px 5px;margin-right:4px;">ID: ${escHtml(tp.mapId)}</span>
                            ${escHtml(tp.mapName)}
                        </div>
                        <div class="tpbi-rule-sub">${escHtml(tp.itemName)}${matched ? ` • <b>${escHtml(getRuleLabelText(matched) || 'Przypisano')}</b>` : ''}</div>
                    </div>
                    <button type="button" class="tpbi-btn secondary tpbi-pick-eq-tp" data-idx="${idx}">Wybierz</button>
                </div>
            `;
        }).join('');

        listEl.querySelectorAll('.tpbi-pick-eq-tp').forEach(btn => {
            btn.addEventListener('click', () => {
                const tp = tps[Number(btn.dataset.idx)];
                if (tp) fillFormWithMap(tp.mapId, tp.mapName);
            });
        });
    }

    function scrollToEditor() {
        try {
            if (!paneEl) return;
            const formHeader = paneEl.querySelector('#tpbi-form-header');
            const settingsContent = uw.Engine?.settings?.getContent?.()?.[0] || document.querySelector('.settings-window');
            const rightScroll = settingsContent?.querySelector('.hero-options-config .right-scroll');
            if (rightScroll && formHeader && uw.$) {
                uw.$(rightScroll).trigger('scrollToElement', [formHeader]);
            }
        } catch (_) {}
    }

    function applyLiveDraftWhileEditing() {
        if (!paneEl || !editingRuleId) return;
        const idx = rules.findIndex(r => r.id === editingRuleId);
        if (idx === -1) return;

        const mapId = paneEl.querySelector('#tpbi-inp-mapid').value.trim();
        const mapName = paneEl.querySelector('#tpbi-inp-mapname').value.trim();
        const bossName = paneEl.querySelector('#tpbi-inp-bossname').value.trim();
        const icon = paneEl.querySelector('#tpbi-inp-icon').value.trim();
        const rawMode = paneEl.querySelector('#tpbi-sel-rule-mode').value || 'icon';
        const textColor = paneEl.querySelector('#tpbi-inp-textcolor').value || '#ffffff';
        const displayMode = (!icon && rawMode !== 'text') ? 'text' : rawMode;
        const finalBossName = bossName || mapName || ('Mapa #' + mapId);

        rules[idx] = Object.assign({}, rules[idx], {
            mapId,
            mapName,
            bossName: finalBossName,
            icon,
            displayMode,
            textColor
        });
        rebuildRulesIndex();
        refreshAllItems();
    }

    function updateFormPreview() {
        if (!paneEl) return;
        const box = paneEl.querySelector('#tpbi-slot-preview-box');
        const inpIcon = paneEl.querySelector('#tpbi-inp-icon');
        const inpBoss = paneEl.querySelector('#tpbi-inp-bossname');
        const inpMapName = paneEl.querySelector('#tpbi-inp-mapname');
        const inpMapId = paneEl.querySelector('#tpbi-inp-mapid');
        const selMode = paneEl.querySelector('#tpbi-sel-rule-mode');
        const inpColor = paneEl.querySelector('#tpbi-inp-textcolor');
        const img = paneEl.querySelector('#tpbi-img-preview');
        const lbl = paneEl.querySelector('#tpbi-lbl-preview');
        if (!box || !inpIcon || !img || !lbl) return;

        const url = resolveIconUrl(inpIcon.value);
        const modeVal = selMode ? selMode.value : 'icon';
        const effective = (modeVal === 'icon' && !url) ? 'text' : modeVal;
        const showImg = (effective === 'icon' || effective === 'both') && Boolean(url);
        const showText = effective === 'text' || effective === 'both';
        const text = (inpBoss?.value || inpMapName?.value || (inpMapId?.value ? '#' + inpMapId.value : '') || '').trim();

        box.classList.toggle('tp-mode-both', effective === 'both' && showImg);

        if (showImg) {
            img.src = url;
            img.style.display = 'block';
        } else {
            img.removeAttribute('src');
            img.style.display = 'none';
        }

        if (showText && text) {
            lbl.textContent = text;
            lbl.style.color = inpColor?.value || '#ffffff';
            lbl.style.fontSize = computeLabelFontSize(text, effective === 'both' && showImg);
            lbl.style.display = 'flex';
        } else {
            lbl.textContent = '';
            lbl.style.display = 'none';
        }

        applyLiveDraftWhileEditing();
    }

    function fillFormWithMap(mapId, mapName) {
        if (!paneEl) return;
        const existing = mapId ? rules.find(r => String(r.mapId) === String(mapId)) : null;
        if (existing) {
            startEditRule(existing, true);
        } else {
            resetForm(false);
            const idInp = paneEl.querySelector('#tpbi-inp-mapid');
            const nameInp = paneEl.querySelector('#tpbi-inp-mapname');
            if (idInp) idInp.value = mapId || '';
            if (nameInp) nameInp.value = mapName || '';
            updateFormPreview();
            scrollToEditor();
            idInp?.focus();
        }
        notifyRightScrollUpdate();
    }

    function startEditRule(rule, doScroll = false) {
        if (!paneEl || !rule) return;
        if (editingRuleId && editingRuleId !== rule.id && editingOriginalSnapshot) {
            const prevIdx = rules.findIndex(r => r.id === editingRuleId);
            if (prevIdx !== -1) rules[prevIdx] = Object.assign({}, editingOriginalSnapshot);
            rebuildRulesIndex();
        }
        editingRuleId = rule.id;
        editingOriginalSnapshot = Object.assign({}, rule);

        paneEl.querySelector('#tpbi-inp-mapid').value = rule.mapId || '';
        paneEl.querySelector('#tpbi-inp-mapname').value = rule.mapName || '';
        paneEl.querySelector('#tpbi-inp-bossname').value = rule.bossName || '';
        paneEl.querySelector('#tpbi-inp-icon').value = rule.icon || '';
        paneEl.querySelector('#tpbi-sel-rule-mode').value = rule.displayMode || (rule.icon ? 'icon' : 'text');
        paneEl.querySelector('#tpbi-inp-textcolor').value = rule.textColor || '#ffffff';
        paneEl.querySelector('#tpbi-form-header').textContent = `Edytor kamyka — ${getRuleLabelText(rule) || ('ID ' + rule.mapId)}`;
        paneEl.querySelector('#tpbi-btn-save-rule').textContent = 'Zapisz zmiany';
        paneEl.querySelector('#tpbi-btn-new-rule').style.display = '';
        paneEl.querySelector('#tpbi-btn-cancel-edit').style.display = '';
        updateFormPreview();
        refreshRulesList();
        if (doScroll) scrollToEditor();
    }

    function resetForm(revertUnsaved = false) {
        if (!paneEl) return;
        if (revertUnsaved && editingRuleId && editingOriginalSnapshot) {
            const idx = rules.findIndex(r => r.id === editingRuleId);
            if (idx !== -1) {
                rules[idx] = Object.assign({}, editingOriginalSnapshot);
                rebuildRulesIndex();
                refreshAllItems();
                refreshEqTeleportsList();
            }
        }
        editingRuleId = null;
        editingOriginalSnapshot = null;
        paneEl.querySelector('#tpbi-inp-mapid').value = '';
        paneEl.querySelector('#tpbi-inp-mapname').value = '';
        paneEl.querySelector('#tpbi-inp-bossname').value = '';
        paneEl.querySelector('#tpbi-inp-icon').value = '';
        paneEl.querySelector('#tpbi-sel-rule-mode').value = 'icon';
        paneEl.querySelector('#tpbi-inp-textcolor').value = '#ffffff';
        paneEl.querySelector('#tpbi-form-header').textContent = 'Edytor kamyka';
        paneEl.querySelector('#tpbi-btn-save-rule').textContent = 'Zapisz';
        paneEl.querySelector('#tpbi-btn-new-rule').style.display = 'none';
        paneEl.querySelector('#tpbi-btn-cancel-edit').style.display = 'none';
        updateFormPreview();
        refreshRulesList();
    }

    function refreshPickerGrid() {
        if (!paneEl) return;
        const grid = paneEl.querySelector('#tpbi-picker-grid');
        const searchVal = (paneEl.querySelector('#tpbi-inp-picker-search')?.value || '').trim().toLowerCase();
        if (!grid) return;

        const buildPresetList = (catFilter) => BUILTIN_PRESETS
            .filter(p => !catFilter || p.cat === catFilter)
            .map(p => ({
                name: p.name,
                lvl: p.lvl || '',
                cat: p.cat,
                icon: resolveIconUrl(p.icon)
            }));

        // Obsługa wyszukiwania przedziału poziomów np. "190-210"
        const rangeMatch = searchVal.match(/^(\d{1,3})\s*-\s*(\d{1,3})$/);

        let items = [];
        if (searchVal) {
            const allCombined = [...buildPresetList(null), ...getCurrentMapNpcs()];
            const seenKeys = new Set();
            items = allCombined.filter(it => {
                const k = `${it.name}|${it.icon}`;
                if (seenKeys.has(k)) return false;
                let matches = false;
                if (rangeMatch) {
                    const minL = Math.min(Number(rangeMatch[1]), Number(rangeMatch[2]));
                    const maxL = Math.max(Number(rangeMatch[1]), Number(rangeMatch[2]));
                    const lv = Number(it.lvl);
                    matches = !isNaN(lv) && lv >= minL && lv <= maxL;
                } else {
                    matches =
                        String(it.name).toLowerCase().includes(searchVal) ||
                        String(it.lvl || '').toLowerCase().includes(searchVal) ||
                        String(it.cat || '').toLowerCase().includes(searchVal);
                }
                if (matches) seenKeys.add(k);
                return matches;
            });
        } else if (activePickerSource === 'map') {
            items = getCurrentMapNpcs();
        } else {
            items = buildPresetList(activePickerSource);
        }

        if (!items.length) {
            const emptyMsg = searchVal
                ? 'Brak bossów pasujących do szukanego poziomu / nazwy.'
                : activePickerSource === 'map'
                    ? 'Brak wykrytych mobków na obecnej mapie.'
                    : 'Brak wyników.';
            grid.innerHTML = `<div style="grid-column:1/-1;color:#888;font-size:11px;padding:6px;">${emptyMsg}</div>`;
            return;
        }

        grid.innerHTML = items.map((it, idx) => `
            <div class="tpbi-picker-item" data-idx="${idx}" title="${escHtml(it.name)}${it.lvl ? ` (${escHtml(it.lvl)} lvl)` : ''}">
                <img src="${escHtml(it.icon)}" loading="lazy" decoding="async" alt="">
                <div style="min-width:0;">
                    <div class="tpbi-pi-meta">${escHtml(it.name)}</div>
                    <div class="tpbi-pi-sub">${escHtml(it.cat || '')}${it.lvl ? ` • ${escHtml(it.lvl)} lvl` : ''}</div>
                </div>
            </div>
        `).join('');

        grid.querySelectorAll('.tpbi-picker-item').forEach(card => {
            card.addEventListener('click', () => {
                const picked = items[Number(card.dataset.idx)];
                if (!picked) return;
                const iconInp = paneEl.querySelector('#tpbi-inp-icon');
                const bossInp = paneEl.querySelector('#tpbi-inp-bossname');
                if (iconInp) iconInp.value = picked.icon;
                if (bossInp && (!bossInp.value.trim() || !editingRuleId)) {
                    bossInp.value = picked.name;
                }
                updateFormPreview();
            });
        });
    }

    function refreshRulesList() {
        if (!paneEl) return;
        const listEl = paneEl.querySelector('#tpbi-rules-list');
        const countEl = paneEl.querySelector('#tpbi-rules-count');
        if (countEl) countEl.textContent = String(rules.length);
        if (!listEl) return;

        if (!rules.length) {
            listEl.innerHTML = `<div style="color:#888;font-size:11px;padding:6px 0;">Brak zapisanych kamyków. Wybierz kamyk z listy wyżej lub wstaw obecną mapę w edytorze.</div>`;
            return;
        }

        const modeLabels = { icon: 'Grafika', text: 'Tekst', both: 'Grafika + tekst' };

        listEl.innerHTML = rules.map(r => {
            const mLabel = modeLabels[r.displayMode || (r.icon ? 'icon' : 'text')] || 'Grafika';
            const isEditingThis = editingRuleId === r.id;
            return `
                <div class="tpbi-rule-item" style="${isEditingThis ? 'border-color:#5ca350;background:rgba(60,168,50,0.14);' : ''}">
                    <div class="tpbi-slot-preview">
                        ${renderMiniSlotHtml(r, 'TP')}
                    </div>
                    <div class="tpbi-rule-info">
                        <div class="tpbi-rule-title">
                            <span class="tpbi-badge" style="font-size:10.5px;padding:1px 5px;margin-right:5px;">ID: ${escHtml(r.mapId)}</span>
                            ${escHtml(getRuleLabelText(r) || 'Boss')}
                            <span class="tpbi-badge muted" style="font-size:9.5px;padding:1px 5px;margin-left:4px;">${escHtml(mLabel)}</span>
                        </div>
                        ${r.mapName ? `<div class="tpbi-rule-sub">${escHtml(r.mapName)}</div>` : ''}
                    </div>
                    <button type="button" class="tpbi-btn secondary tpbi-edit-rule" data-id="${escHtml(r.id)}">${isEditingThis ? 'W edytorze' : 'Edytuj'}</button>
                    <button type="button" class="tpbi-btn danger tpbi-del-rule" data-id="${escHtml(r.id)}">Usuń</button>
                </div>
            `;
        }).join('');

        listEl.querySelectorAll('.tpbi-edit-rule').forEach(btn => {
            btn.addEventListener('click', () => {
                const rule = rules.find(x => x.id === btn.dataset.id);
                if (rule) startEditRule(rule, true);
            });
        });

        listEl.querySelectorAll('.tpbi-del-rule').forEach(btn => {
            btn.addEventListener('click', () => {
                const id = btn.dataset.id;
                rules = rules.filter(x => x.id !== id);
                if (editingRuleId === id) resetForm(false);
                saveRules();
                refreshRulesList();
                refreshEqTeleportsList();
                refreshAllItems();
                notifyRightScrollUpdate();
            });
        });
    }

    function refreshWholeSettingsPane() {
        if (!paneEl) return;
        refreshCurrentMapBar();
        refreshEqTeleportsList();
        refreshPickerGrid();
        refreshRulesList();
        notifyRightScrollUpdate();
    }

    function bindPaneEvents() {
        if (!paneEl) return;

        // Obecna mapa przy edytorze
        paneEl.querySelector('#tpbi-btn-use-current').addEventListener('click', () => {
            const m = getCurrentMapData();
            if (!m) return;
            fillFormWithMap(m.id, m.name);
            showToast('tpbi-save-toast', `Wstawiono mapę: ${m.name} (ID ${m.id})`);
        });

        paneEl.querySelector('#tpbi-btn-copy-id').addEventListener('click', () => {
            const m = getCurrentMapData();
            if (!m) return;
            navigator.clipboard?.writeText(m.id).catch(() => {});
            showToast('tpbi-save-toast', `Skopiowano ID: ${m.id}`);
        });

        // Checkboxy
        const bindCheck = (sel, key) => {
            const el = paneEl.querySelector(sel);
            el.addEventListener('change', () => {
                cfg[key] = el.checked;
                saveCfg();
                refreshAllItems();
                refreshEqTeleportsList();
            });
        };
        bindCheck('#tpbi-chk-enabled', 'enabled');
        bindCheck('#tpbi-chk-cd-all', 'cooldownAllTps');
        bindCheck('#tpbi-chk-click-eq', 'clickEqToEdit');

        // Szybkie masowe ustawienie trybu na wszystkich zapisanych kamykach
        paneEl.querySelectorAll('.tpbi-bulk-mode').forEach(btn => {
            btn.addEventListener('click', () => {
                const targetMode = btn.dataset.mode;
                if (!rules.length) {
                    showToast('tpbi-bulk-toast', 'Brak zapisanych kamyków.');
                    return;
                }
                rules.forEach(r => { r.displayMode = targetMode; });
                if (editingRuleId) {
                    paneEl.querySelector('#tpbi-sel-rule-mode').value = targetMode;
                    if (editingOriginalSnapshot) editingOriginalSnapshot.displayMode = targetMode;
                }
                saveRules();
                updateFormPreview();
                refreshRulesList();
                refreshEqTeleportsList();
                refreshAllItems();
                const names = { icon: 'Grafika', text: 'Tekst', both: 'Grafika + tekst' };
                showToast('tpbi-bulk-toast', `✓ Ustawiono wszędzie: ${names[targetMode]}`);
            });
        });

        // Synchronizacja wyglądu i powiększenia między górą a edytorem
        const syncStyle = (val) => {
            cfg.visualStyle = val;
            const s1 = paneEl.querySelector('#tpbi-sel-style');
            const s2 = paneEl.querySelector('#tpbi-sel-style-quick');
            if (s1) s1.value = val;
            if (s2) s2.value = val;
            saveCfg();
            refreshAllItems();
        };
        paneEl.querySelector('#tpbi-sel-style')?.addEventListener('change', (e) => syncStyle(e.target.value));
        paneEl.querySelector('#tpbi-sel-style-quick')?.addEventListener('change', (e) => syncStyle(e.target.value));

        const syncScale = (rawVal) => {
            const val = Math.max(24, Math.min(44, Number(rawVal) || 31));
            const i1 = paneEl.querySelector('#tpbi-inp-scale');
            const r2 = paneEl.querySelector('#tpbi-rng-scale-quick');
            if (i1) i1.value = String(val);
            if (r2) r2.value = String(val);
            cfg.iconScale = val;
            saveCfg();
            refreshAllItems();
        };
        paneEl.querySelector('#tpbi-inp-scale')?.addEventListener('change', (e) => syncScale(e.target.value));
        paneEl.querySelector('#tpbi-rng-scale-quick')?.addEventListener('input', (e) => syncScale(e.target.value));

        paneEl.querySelector('#tpbi-sel-cd-pos').addEventListener('change', (e) => {
            cfg.cooldownPos = e.target.value;
            saveCfg();
            refreshAllItems();
        });

        paneEl.querySelector('#tpbi-inp-eq-search')?.addEventListener('input', refreshEqTeleportsList);

        // Podgląd na żywo w formularzu i w EQ
        ['#tpbi-inp-icon', '#tpbi-inp-bossname', '#tpbi-inp-mapname', '#tpbi-inp-mapid', '#tpbi-inp-textcolor'].forEach(sel => {
            paneEl.querySelector(sel)?.addEventListener('input', updateFormPreview);
        });
        paneEl.querySelector('#tpbi-sel-rule-mode')?.addEventListener('change', updateFormPreview);

        // Zakładki kategorii bossów
        paneEl.querySelectorAll('.tpbi-tab-btn').forEach(tabBtn => {
            tabBtn.addEventListener('click', () => {
                paneEl.querySelectorAll('.tpbi-tab-btn').forEach(b => b.classList.remove('active'));
                tabBtn.classList.add('active');
                activePickerSource = tabBtn.dataset.src || 'Tytan';
                refreshPickerGrid();
                notifyRightScrollUpdate();
            });
        });

        paneEl.querySelector('#tpbi-inp-picker-search').addEventListener('input', refreshPickerGrid);

        // Zapis przypisania (pozostaje w edytorze do porównywania!)
        paneEl.querySelector('#tpbi-btn-save-rule').addEventListener('click', () => {
            const mapId = paneEl.querySelector('#tpbi-inp-mapid').value.trim();
            const mapName = paneEl.querySelector('#tpbi-inp-mapname').value.trim();
            const bossName = paneEl.querySelector('#tpbi-inp-bossname').value.trim();
            const icon = paneEl.querySelector('#tpbi-inp-icon').value.trim();
            const rawMode = paneEl.querySelector('#tpbi-sel-rule-mode').value || 'icon';
            const textColor = paneEl.querySelector('#tpbi-inp-textcolor').value || '#ffffff';

            if (!mapId) {
                if (uw.message) uw.message('Podaj ID mapy (lub kliknij Wybierz przy kamyku / Wstaw obecną mapę)!');
                return;
            }

            const displayMode = (!icon && rawMode !== 'text') ? 'text' : rawMode;
            if (displayMode === 'icon' && !icon) {
                if (uw.message) uw.message('Wybierz grafikę bossa lub zmień tryb na Tekst!');
                return;
            }
            if (displayMode === 'text' && !bossName && !mapName) {
                if (uw.message) uw.message('Wpisz tekst, który ma być widoczny na kamyku!');
                return;
            }

            const finalBossName = bossName || mapName || ('#' + mapId);
            const rulePayload = { mapId, mapName, bossName: finalBossName, icon, displayMode, textColor };

            let savedRule = null;
            if (editingRuleId) {
                const idx = rules.findIndex(r => r.id === editingRuleId);
                if (idx !== -1) {
                    rules[idx] = Object.assign({}, rules[idx], rulePayload);
                    savedRule = rules[idx];
                }
            } else {
                const existingIdx = rules.findIndex(r => String(r.mapId) === mapId);
                if (existingIdx !== -1) {
                    rules[existingIdx] = Object.assign({}, rules[existingIdx], rulePayload);
                    savedRule = rules[existingIdx];
                } else {
                    savedRule = Object.assign({
                        id: 'r_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
                        enabled: true
                    }, rulePayload);
                    rules.unshift(savedRule);
                }
            }

            saveRules();
            if (savedRule) {
                editingRuleId = savedRule.id;
                editingOriginalSnapshot = Object.assign({}, savedRule);
                paneEl.querySelector('#tpbi-sel-rule-mode').value = savedRule.displayMode;
                paneEl.querySelector('#tpbi-form-header').textContent = `Edytor kamyka — ${getRuleLabelText(savedRule) || ('ID ' + savedRule.mapId)}`;
                paneEl.querySelector('#tpbi-btn-save-rule').textContent = 'Zapisz zmiany';
                paneEl.querySelector('#tpbi-btn-new-rule').style.display = '';
                paneEl.querySelector('#tpbi-btn-cancel-edit').style.display = '';
            }
            refreshRulesList();
            refreshEqTeleportsList();
            refreshAllItems();
            notifyRightScrollUpdate();
            showToast('tpbi-save-toast', '✓ Zapisano! Możesz dalej porównywać lub kliknąć „+ Nowy”.');
        });

        paneEl.querySelector('#tpbi-btn-new-rule').addEventListener('click', () => resetForm(false));
        paneEl.querySelector('#tpbi-btn-cancel-edit').addEventListener('click', () => {
            resetForm(true);
            showToast('tpbi-save-toast', 'Cofnięto zmiany.');
        });

        // Eksport / Import JSON
        paneEl.querySelector('#tpbi-btn-export').addEventListener('click', () => {
            const payload = JSON.stringify(rules, null, 2);
            if (navigator.clipboard?.writeText) {
                navigator.clipboard.writeText(payload)
                    .then(() => showToast('tpbi-io-toast', 'Skopiowano JSON do schowka!'))
                    .catch(() => prompt('Skopiuj JSON:', payload));
            } else {
                prompt('Skopiuj JSON:', payload);
            }
        });

        paneEl.querySelector('#tpbi-btn-import').addEventListener('click', () => {
            const raw = prompt('Wklej wyeksportowany JSON:');
            if (!raw) return;
            try {
                const parsed = JSON.parse(raw);
                if (!Array.isArray(parsed)) throw new Error('Nieprawidłowy format tablicy');
                let added = 0;
                parsed.forEach(item => {
                    if (!item || !item.mapId) return;
                    const mId = String(item.mapId).trim();
                    const mName = String(item.mapName || '').trim();
                    const bName = String(item.bossName || mName || ('#' + mId)).trim();
                    const ic = String(item.icon || '').trim();
                    if (!ic && !bName) return;
                    const dMode = item.displayMode || (ic ? 'icon' : 'text');
                    const tColor = String(item.textColor || '#ffffff').trim();
                    const payload = { mapId: mId, mapName: mName, bossName: bName, icon: ic, displayMode: dMode, textColor: tColor };

                    const existingIdx = rules.findIndex(r => String(r.mapId) === mId);
                    if (existingIdx !== -1) {
                        rules[existingIdx] = Object.assign({}, rules[existingIdx], payload);
                    } else {
                        rules.push(Object.assign({
                            id: 'r_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6) + '_' + added,
                            enabled: true
                        }, payload));
                    }
                    added++;
                });
                saveRules();
                refreshRulesList();
                refreshEqTeleportsList();
                refreshAllItems();
                showToast('tpbi-io-toast', `Zaimportowano: ${added}`);
            } catch (err) {
                alert('Błąd importu JSON: ' + err.message);
            }
        });
    }

    function tryInjectIntoSettingsWindow() {
        if (settingsInjected) return true;
        const eng = uw.Engine;
        if (!eng || !eng.settings || typeof eng.settings.getContent !== 'function') return false;

        const $content = eng.settings.getContent();
        const rootEl = $content && $content[0] ? $content[0] : null;
        if (!rootEl) return false;

        const heroOpts = rootEl.querySelector('.hero-options-config');
        if (!heroOpts) return false;

        const itemsList = heroOpts.querySelector('.left-column .items-list');
        const rightScrollPane = heroOpts.querySelector('.right-column .right-scroll .scroll-pane');
        const sampleGroup = itemsList ? itemsList.querySelector('.divide-list-group') : null;
        const sampleItem = itemsList ? itemsList.querySelector('.one-item-on-divide-list') : null;

        if (!itemsList || !rightScrollPane || !sampleGroup || !sampleItem) return false;

        const isEnglish = /margonem\.com$/i.test(location.hostname);
        const groupTitle = isEnglish ? 'Addons' : 'Dodatki';
        const tabTitle = isEnglish ? 'Teleport Icons' : 'Kamyki TP';

        const customGroup = sampleGroup.cloneNode(false);
        customGroup.className = 'divide-list-group group-id-TPBI_ADDONS active';
        customGroup.setAttribute('group-id', 'TPBI_ADDONS');

        const customHeader = sampleGroup.querySelector('.group-header').cloneNode(true);
        const lbl = customHeader.querySelector('.label');
        if (lbl) lbl.textContent = groupTitle;
        const amt = customHeader.querySelector('.amount');
        if (amt) amt.textContent = '1';

        const customList = document.createElement('div');
        customList.className = 'group-list';

        const customMenuItem = sampleItem.cloneNode(true);
        customMenuItem.classList.remove('active', 'hide');
        customMenuItem.dataset.tabId = 'tp-boss-icons';
        customMenuItem.setAttribute('subgroup-id', 'tp-boss-icons');
        const itemNameEl = customMenuItem.querySelector('.name');
        if (itemNameEl) itemNameEl.textContent = tabTitle;

        customList.appendChild(customMenuItem);
        customGroup.appendChild(customHeader);
        customGroup.appendChild(customList);
        itemsList.appendChild(customGroup);

        customHeader.addEventListener('click', () => {
            customGroup.classList.toggle('active');
            notifyRightScrollUpdate();
        });

        paneEl = document.createElement('div');
        paneEl.className = 'subgroup-content subgroup-tp-boss-icons tpbi-pane';
        paneEl.style.display = 'none';
        paneEl.innerHTML = buildSettingsPaneHtml();
        bindPaneEvents();

        const deactivateOurTab = () => {
            customMenuItem.classList.remove('active');
            if (paneEl.isConnected) paneEl.style.display = 'none';
            rightScrollPane.querySelectorAll(':scope > .subgroup-content:not(.tpbi-pane)').forEach(el => {
                el.style.display = '';
            });
        };

        const activateOurTab = () => {
            itemsList.querySelectorAll('.one-item-on-divide-list').forEach(el => el.classList.remove('active'));
            customMenuItem.classList.add('active');
            rightScrollPane.querySelectorAll(':scope > .subgroup-content:not(.tpbi-pane)').forEach(el => {
                el.style.display = 'none';
            });
            if (!paneEl.isConnected) rightScrollPane.appendChild(paneEl);
            paneEl.style.display = 'block';
            refreshWholeSettingsPane();

            try {
                const rightScroll = heroOpts.querySelector('.right-scroll');
                if (rightScroll && uw.$) {
                    uw.$(rightScroll).trigger('update');
                    uw.$(rightScroll).trigger('scrollTop');
                }
            } catch (_) {}
        };

        customMenuItem.addEventListener('click', (e) => {
            e.stopPropagation();
            activateOurTab();
        });

        itemsList.addEventListener('click', (e) => {
            const clickedItem = e.target.closest('.one-item-on-divide-list');
            if (clickedItem && clickedItem !== customMenuItem) {
                deactivateOurTab();
                setTimeout(notifyRightScrollUpdate, 0);
            }
        }, true);

        const searchInput = heroOpts.querySelector('.search-in-left-column input');
        if (searchInput) {
            const filterOurMenu = () => {
                const q = (searchInput.value || '').trim().toLowerCase();
                const keywords = ['teleport', 'tp', 'kcs', 'kamyki', 'ikony', 'icons', 'boss', 'tytan', 'kolos', 'e2', 'heros', 'mapa', 'id', 'dodatki', 'addons'];
                const match = !q || keywords.some(k => k.includes(q) || q.includes(k));
                customMenuItem.classList.toggle('hide', !match);
                customGroup.classList.toggle('hide', !match);
                if (amt) amt.textContent = match ? '1' : '0';
            };
            searchInput.addEventListener('keyup', filterOurMenu);
            const clearBtn = heroOpts.querySelector('.search-in-left-column .clear-btn, .search-in-left-column .x-btn');
            if (clearBtn) clearBtn.addEventListener('click', () => setTimeout(filterOurMenu, 20));
        }

        if (typeof eng.settings.open === 'function' && !eng.settings.open.__tpbiWrapped) {
            const origOpen = eng.settings.open.bind(eng.settings);
            const wrappedOpen = function (...args) {
                const res = origOpen(...args);
                if (customMenuItem.classList.contains('active')) refreshWholeSettingsPane();
                return res;
            };
            wrappedOpen.__tpbiWrapped = true;
            eng.settings.open = wrappedOpen;
        }

        settingsInjected = true;
        return true;
    }

    // =========================================================================
    // HOOKI SILNIKA NI (ZERO PĘTLI setInterval W TLE!)
    // =========================================================================
    let hooksInstalled = false;

    // Czy zakładka "Kamyki TP" jest faktycznie otwarta i widoczna na ekranie?
    function isConfigPaneOpenAndVisible() {
        return Boolean(
            paneEl &&
            paneEl.isConnected &&
            paneEl.style.display !== 'none' &&
            paneEl.offsetParent !== null
        );
    }

    // Klik w kamyk w EQ/depozycie (gdy zakładka ustawień jest otwarta) => wczytaj do edytora.
    // Gdy ustawienia są zamknięte: 1 sprawdzenie boolean i wyjście — zero wpływu na grę.
    let lastPickedEl = null;
    function getTeleportFromEvent(e) {
        if (!cfg.clickEqToEdit || !isConfigPaneOpenAndVisible()) return null;
        const t = e.target;
        if (!t || typeof t.closest !== 'function') return null;
        if (t.closest('.tpbi-pane, .tip-wrapper, .tip')) return null;
        const itemEl = t.closest('.item[class*="item-id-"]');
        if (!itemEl) return null;
        const m = itemEl.className.match(/\bitem-id-(\d+)\b/);
        if (!m) return null;
        const item = uw.Engine?.items?.getItemById?.(m[1]);
        const tpInfo = item ? extractTeleportInfo(item) : null;
        return tpInfo ? { itemEl, tpInfo } : null;
    }

    function onEqPickEvent(e) {
        const hit = getTeleportFromEvent(e);
        if (!hit) return;
        // Blokujemy natywną obsługę (zaznaczenie / użycie / teleport), dopóki konfigurujemy
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
        if (e.type === 'dblclick') return;

        const { itemEl, tpInfo } = hit;
        fillFormWithMap(tpInfo.mapId, tpInfo.mapName);

        if (lastPickedEl && lastPickedEl !== itemEl) lastPickedEl.classList.remove('tpbi-eq-picked');
        itemEl.classList.add('tpbi-eq-picked');
        lastPickedEl = itemEl;
        clearTimeout(onEqPickEvent._t);
        onEqPickEvent._t = setTimeout(() => itemEl.classList.remove('tpbi-eq-picked'), 1800);

        showToast('tpbi-eq-pick-toast', `Wczytano z EQ: ${tpInfo.mapName || 'mapa'} (ID ${tpInfo.mapId})`);
    }

    function installEqPickInterceptor() {
        if (uw.__tpbiEqPickInstalled) return;
        uw.__tpbiEqPickInstalled = true;
        // Faza capture na window => odpalamy przed handlerami jQuery na .item
        ['click', 'dblclick', 'touchend'].forEach(type => {
            window.addEventListener(type, onEqPickEvent, true);
        });
    }

    function installEngineHooks() {
        const eng = uw.Engine;
        if (!eng || !eng.items || !eng.allInit) return false;
        if (hooksInstalled) return true;
        hooksInstalled = true;

        injectStyles();
        installEqPickInterceptor();

        // 1. Nowy widok klonu przedmiotu (torba, depozyt, wyszukiwarka TP, dymek, pasek skrótów)
        if (typeof eng.items.createViewIcon === 'function' && !eng.items.createViewIcon.__tpbiWrapped) {
            const origCreateView = eng.items.createViewIcon.bind(eng.items);
            const wrappedCreateView = function (itemId, viewName) {
                const viewData = origCreateView(itemId, viewName);
                try {
                    const item = eng.items.getItemById?.(itemId);
                    if (item) {
                        const tpInfo = extractTeleportInfo(item);
                        if (tpInfo) {
                            const rule = findMatchingRule(tpInfo);
                            const cloneEl = Array.isArray(viewData) && viewData[0] ? viewData[0][0] : null;
                            if (cloneEl) {
                                if (rule) decorateDomItemElement(cloneEl, resolveIconUrl(rule.icon), rule);
                                else cleanDomItemElement(cloneEl, Boolean(cfg.cooldownAllTps));
                            }
                        }
                    }
                } catch (_) {}
                return viewData;
            };
            wrappedCreateView.__tpbiWrapped = true;
            eng.items.createViewIcon = wrappedCreateView;
        }

        // 2. Podmiana placeholdera po załadowaniu obrazka kamyka
        if (typeof eng.items.changePlaceHolderIconIntoNormalIcon === 'function' && !eng.items.changePlaceHolderIconIntoNormalIcon.__tpbiWrapped) {
            const origChangePh = eng.items.changePlaceHolderIconIntoNormalIcon.bind(eng.items);
            const wrappedChangePh = function (itemId) {
                const res = origChangePh(itemId);
                try {
                    const item = eng.items.getItemById?.(itemId);
                    if (item) processSingleItem(item);
                } catch (_) {}
                return res;
            };
            wrappedChangePh.__tpbiWrapped = true;
            eng.items.changePlaceHolderIconIntoNormalIcon = wrappedChangePh;
        }

        // 3. Aktualizacja przedmiotów z pakietu serwera (fast-path ignoruje zwykłe itemy z lootu/walki w <0.001 ms)
        if (typeof eng.items.updateDATA === 'function' && !eng.items.updateDATA.__tpbiWrapped) {
            const origUpdateData = eng.items.updateDATA.bind(eng.items);
            const wrappedUpdateData = function (data, ...rest) {
                const res = origUpdateData(data, ...rest);
                try {
                    let anyTpUpdated = false;
                    if (data && typeof data === 'object') {
                        for (const id in data) {
                            const it = eng.items.getItemById?.(id);
                            if (it) {
                                processSingleItem(it);
                                if (it.__tpbiCache?.info) anyTpUpdated = true;
                            }
                        }
                    }
                    if (anyTpUpdated && isConfigPaneOpenAndVisible()) {
                        refreshEqTeleportsList();
                    }
                } catch (_) {}
                return res;
            };
            wrappedUpdateData.__tpbiWrapped = true;
            eng.items.updateDATA = wrappedUpdateData;
        }

        // 4. Natywny event zmiany mapy (odświeża pasek obecnej mapy WYŁĄCZNIE gdy zakładka ustawień jest otwarta!)
        try {
            const evName = eng.apiData?.CLEAR_MAP_NPCS || 'clear_map_npcs';
            uw.API?.addCallbackToEvent?.(evName, () => {
                if (isConfigPaneOpenAndVisible()) {
                    setTimeout(() => {
                        refreshCurrentMapBar();
                        if (activePickerSource === 'map') refreshPickerGrid();
                    }, 450);
                }
            });
        } catch (_) {}

        // 5. Wstrzyknięcie do Settings (lub przy pierwszym otwarciu Settings)
        if (!tryInjectIntoSettingsWindow() && typeof eng.settings?.open === 'function' && !eng.settings.open.__tpbiLazyInit) {
            const origOpen = eng.settings.open.bind(eng.settings);
            const lazyOpen = function (...args) {
                const r = origOpen(...args);
                tryInjectIntoSettingsWindow();
                return r;
            };
            lazyOpen.__tpbiLazyInit = true;
            eng.settings.open = lazyOpen;
        }

        refreshAllItems();
        return true;
    }

    const bootTimer = setInterval(() => {
        if (installEngineHooks()) clearInterval(bootTimer);
    }, 350);
})();
