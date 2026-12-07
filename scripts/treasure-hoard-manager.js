/**
 * Treasure Hoard Manager - Main Module Entry Point
 * Универсальный модуль для управления добычей, торговлей 
 */

console.log('THM MAIN | Файл загружен, начинаем инициализацию...');

import { TreasureHoardManager } from './core/main.js';
import { CONSTANTS } from './core/constants.js';
import { logger } from './core/simple-logger.js';
import { GenericSystemAdapter } from './systems/generic/adapter.js';
import { Dnd5eAdapter } from './systems/dnd5e/adapter.js';
import { CyberpunkRedAdapter } from './systems/cyberpunk-red-core/adapter.js';
import { THMSettings } from './core/settings.js';
import { THMPricingHook } from './core/pricing-hook.js';

console.log('THM MAIN | Все импорты загружены успешно');

class TreasureHoardModule {
  constructor() {
    this.manager = null;
  }

  async init() {
    console.log('THM INIT | Начинаем инициализацию модуля...');

    // 0. Регистрация настроек модуля
    THMSettings.registerSettings();

    // 0.5. Динамическая загрузка стилей по теме
    this._loadThemeStyles();

    // 1. Определение адаптера системы
    const systemId = game.system.id;
    if (systemId === 'dnd5e') {
      this.systemAdapter = new Dnd5eAdapter();
    } else if (systemId === 'cyberpunk-red-core') {
      this.systemAdapter = new CyberpunkRedAdapter();
    } else {
      this.systemAdapter = new GenericSystemAdapter();
    }
    console.log(`THM INIT | Используется адаптер системы: ${systemId}`);

    // 2. Создаем основной менеджер
    this.manager = new TreasureHoardManager(this.systemAdapter);
    console.log('THM INIT | Основной менеджер создан');

    // 3. Инициализируем хук для автоматического назначения цен
    THMPricingHook.init();
    console.log('THM INIT | Хук автоматического назначения цен инициализирован');

    // 4. Инициализация глобального объекта
    game.THM = {
      manager: this.manager,
      api: {
        hoardManager: this.manager.hoardManager,
        shopManager: this.manager.shopManager,
        itemManager: this.manager.itemManager,
        systemAdapter: this.systemAdapter,
        CONSTANTS: CONSTANTS
      },
      activeTheme: THMSettings.getActiveTheme(),
      systemAdapter: this.systemAdapter
    };

    // 5. Сохраняем в объект модуля для доступа
    const thmModuleDoc = game.modules.get('treasure-hoard-manager');
    if (thmModuleDoc && Object.isExtensible(thmModuleDoc)) {
      thmModuleDoc.manager = this.manager;
      thmModuleDoc.api = game.THM.api;
    }

    console.log('THM INIT | API создан и доступен для внешних модулей');
    console.log('THM INIT | Модуль успешно инициализирован');
  }

  /**
   * Динамическая загрузка CSS файлов в зависимости от активной темы
   */
  _loadThemeStyles() {
    const theme = THMSettings.getActiveTheme();
    this.activeTheme = theme;

    // Сохраняем тему на модуле для доступа из других компонентов
    const thmModuleDoc = game.modules.get('treasure-hoard-manager');
    if (thmModuleDoc && Object.isExtensible(thmModuleDoc)) {
      thmModuleDoc.activeTheme = theme;
    }

    const basePath = theme === 'cyberpunk'
      ? 'modules/treasure-hoard-manager/styles-CPR'
      : 'modules/treasure-hoard-manager/styles';

    const cssFiles = [
      'thm-theme.css',
      'treasure-hoard-manager.css',
      'shop-interface-barter.css',
      'shop-tooltips-new.css',
      'container-interface-premium.css',
      'container-tooltips-new.css',
      'trade-interface.css',
      'blackmarket-interface.css'
    ];

    const version = thmModuleDoc?.version || '1.14.2';

    for (const file of cssFiles) {
      const linkId = `thm-style-${file.replace('.css', '')}`;
      let link = document.getElementById(linkId);
      if (!link) {
        link = document.createElement('link');
        link.id = linkId;
        link.rel = 'stylesheet';
        link.type = 'text/css';
        document.head.appendChild(link);
      }
      link.href = `${basePath}/${file}?v=${version}`;
    }

    // Устанавливаем класс-маркер на body для доп. стилизации
    if (theme === 'cyberpunk') {
      document.body.classList.add('thm-theme-cpr');
    } else {
      document.body.classList.remove('thm-theme-cpr');
    }

    console.log(`THM INIT | Загружена тема: ${theme} (путь: ${basePath}/)`);
  }

  async onReady() {
    // Регистрация настройки для включения логов
    game.settings.register('treasure-hoard-manager', 'enableLogging', {
      name: 'Включить логирование',
      hint: 'Включает сбор логов модуля для отладки',
      scope: 'world',
      config: true,
      type: Boolean,
      default: false,
      onChange: value => logger.setEnabled(value)
    });

    // Включаем логи если настройка активна
    const loggingEnabled = game.settings.get('treasure-hoard-manager', 'enableLogging');
    logger.setEnabled(loggingEnabled);

    // Регистрируем глобальные хелперы Handlebars
    Handlebars.registerHelper('calculateItemPrice', (basePrice, markup) => {
      if (!basePrice) return 0;
      const multiplier = markup / 100;
      return Math.round(basePrice * multiplier);
    });

    Handlebars.registerHelper('subtract', (a, b) => Math.max(0, a - b));
    Handlebars.registerHelper('gt', (a, b) => a > b);
    Handlebars.registerHelper('lt', (a, b) => a < b);

    if (loggingEnabled) {
      logger.info('Логирование включено');
    }

    // 5. ✅ ДОБАВЛЯЕМ КОМАНДЫ ДЛЯ ОТЛАДКИ В КОНСОЛЬ
    game.THM = game.THM || {};
    Object.assign(game.THM, {
      manager: this.manager,
      uiManager: this.manager.uiManager,
      logger: logger,

      // Тестовая команда для открытия интерфейса
      testContainer: async (actorId) => {
        logger.debug(`Тестирование интерфейса контейнера для актера ${actorId}`);
        const actor = game.actors.get(actorId) || canvas.tokens?.controlled[0]?.actor;
        if (!actor) {
          logger.error('Актер не найден для тестирования');
          ui.notifications.error('Выберите токен или укажите ID актера');
          return;
        }

        try {
          const { ContainerInterface } = await import('./ui/container-interface.js');
          const app = new ContainerInterface(actor);
          app.render(true);
          logger.info(`Тестовый интерфейс контейнера открыт для: ${actor.name}`);
        } catch (error) {
          logger.error('Ошибка при открытии тестового интерфейса', error);
        }
      },

      // Команда для настройки добычи трупа (GM Loot Review)
      reviewCorpseLoot: async (actorId) => {
        const actor = actorId ? (game.actors.get(actorId) || game.actors.getName(actorId)) : canvas.tokens?.controlled[0]?.actor;
        if (!actor) {
          ui.notifications.error('Выберите токен или передайте ID актера');
          return;
        }
        try {
          const { CorpseLootDialog } = await import('./ui/corpse-loot-dialog.js');
          new CorpseLootDialog(actor).render(true);
        } catch (error) {
          logger.error('Ошибка при открытии CorpseLootDialog', error);
        }
      },

      // Команда для просмотра логов
      showLogs: () => {
        if (!logger.isEnabled()) {
          logger.warn('Логирование выключено. Включите в настройках модуля.');
          return;
        }

        const logs = logger.getLogs();
        console.log('=== THM LOGS ===');
        logs.forEach(log => {
          console.log(`[${log.timestamp}] [${log.level}] ${log.message}`, log.data || '');
        });
        console.log(`=== END LOGS (${logs.length} entries) ===`);
      },

      clearLogs: () => {
        if (!logger.isEnabled()) {
          logger.warn('Логирование выключено.');
          return;
        }
        logger.clear();
        logger.info('Логи очищены.');
      },

      debug: () => {
        logger.info('=== THM DEBUG INFO ===');
        logger.info('Module:', game.modules.get('treasure-hoard-manager'));
        logger.info('Manager:', game.modules.get('treasure-hoard-manager')?.manager);

        // ✅ Проверяем все токены на текущей сцене
        if (canvas?.scene) {
          const tokens = canvas.scene.tokens;
          logger.info('Токены на сцене:');
          tokens.forEach(t => {
            logger.info(`Токен: ${t.name}`);
            logger.debug(`  - ID: ${t.id}`);
            logger.debug(`  - Actor ID: ${t.actorId}`);
            logger.debug(`  - Actor Link: ${t.actorLink}`);
            logger.debug(`  - THM Token Flags: ${JSON.stringify(t.flags?.['treasure-hoard-manager'])}`);
            logger.debug(`  - THM Actor Flags: ${JSON.stringify(t.actor?.flags?.['treasure-hoard-manager'])}`);
            logger.debug(`  - THM Token Data: ${JSON.stringify(t.getFlag?.('treasure-hoard-manager', 'data'))}`);
            logger.debug(`  - THM Actor Data: ${JSON.stringify(t.actor?.getFlag?.('treasure-hoard-manager', 'data'))}`);
            logger.debug('---');
          });
        }

        // ✅ Проверяем всех актеров
        logger.info('Все актеры:');
        game.actors.forEach(a => {
          logger.info(`Актер: ${a.name}`);
          logger.debug(`  - ID: ${a.id}`);
          logger.debug(`  - THM Flags: ${JSON.stringify(a.flags?.['treasure-hoard-manager'])}`);
          logger.debug(`  - THM Data: ${JSON.stringify(a.getFlag?.('treasure-hoard-manager', 'data'))}`);
          logger.debug('---');
        });

        logger.info('=== END DEBUG ===');
      },

      checkToken: (tokenId) => {
        const token = canvas?.scene?.tokens?.get(tokenId);
        if (!token) {
          logger.error('Token not found:', tokenId);
          return;
        }

        logger.info('=== TOKEN CHECK ===');
        logger.info(`Токен: ${token.name}`);
        logger.debug(`  - ID: ${token.id}`);
        logger.debug(`  - Actor ID: ${token.actorId}`);
        logger.debug(`  - Actor Link: ${token.actorLink}`);
        logger.debug(`  - THM Token Flags: ${JSON.stringify(token.flags?.['treasure-hoard-manager'])}`);
        logger.debug(`  - THM Actor Flags: ${JSON.stringify(token.actor?.flags?.['treasure-hoard-manager'])}`);
        logger.debug(`  - THM Token Data: ${JSON.stringify(token.getFlag?.('treasure-hoard-manager', 'data'))}`);
        logger.debug(`  - THM Actor Data: ${JSON.stringify(token.actor?.getFlag?.('treasure-hoard-manager', 'data'))}`);
        logger.info('=== END TOKEN CHECK ===');
      },

      checkActor: (actorId) => {
        const actor = game.actors.get(actorId);
        if (!actor) {
          logger.error('Actor not found:', actorId);
          return;
        }

        logger.info('=== ACTOR CHECK ===');
        logger.info(`Актер: ${actor.name}`);
        logger.debug(`  - ID: ${actor.id}`);
        logger.debug(`  - THM Flags: ${JSON.stringify(actor.flags?.['treasure-hoard-manager'])}`);
        logger.debug(`  - THM Data: ${JSON.stringify(actor.getFlag?.('treasure-hoard-manager', 'data'))}`);
        logger.debug(`  - Prototype Token: ${JSON.stringify(actor.prototypeToken)}`);
        logger.info('=== END ACTOR CHECK ===');
      },

      // Безопасная очистка трупных флагов THM, утекших на базовых NPC (с отключенным actorLink)
      cleanCorpsePrototypeFlags: async ({ dryRun = false } = {}) => {
        if (!game.user.isGM) {
          ui.notifications.warn('Только GM может выполнять очистку флагов прототипов.');
          return [];
        }

        const ns = CONSTANTS.MODULE_NAME;
        const affected = [];

        for (const actor of game.actors) {
          if (actor.type !== 'npc') continue;
          if (actor.prototypeToken?.actorLink === true) continue;
          if (actor.getFlag(ns, 'defaultLootActor') === true) continue;

          const thmFlags = actor.flags?.[ns];
          if (!thmFlags) continue;

          const hasFullCorpse = thmFlags.isCorpse === true || thmFlags.data?.isCorpse === true;
          const hasPartialCorpse =
            thmFlags.corpseData !== undefined ||
            thmFlags.excludedItemIds !== undefined ||
            thmFlags.data?.excludedItemIds !== undefined;

          if (!hasFullCorpse && !hasPartialCorpse) continue;

          const unsetUpdates = {};
          let mode = 'partial';

          if (hasFullCorpse && thmFlags.data?.type !== 'shop' && thmFlags.data?.type !== 'blackmarket') {
            mode = 'full';
            unsetUpdates[`flags.${ns}.-=isCorpse`] = null;
            unsetUpdates[`flags.${ns}.-=corpseData`] = null;
            unsetUpdates[`flags.${ns}.-=${CONSTANTS.FLAGS.TYPE}`] = null;
            unsetUpdates[`flags.${ns}.-=${CONSTANTS.FLAGS.ENABLED}`] = null;
            unsetUpdates[`flags.${ns}.-=${CONSTANTS.FLAGS.VERSION}`] = null;
            unsetUpdates[`flags.${ns}.-=${CONSTANTS.FLAGS.DATA}`] = null;
            unsetUpdates[`flags.${ns}.-=${CONSTANTS.FLAGS.SETTINGS}`] = null;
            unsetUpdates[`flags.${ns}.-=excludedItemIds`] = null;
          } else {
            if (thmFlags.corpseData !== undefined) {
              unsetUpdates[`flags.${ns}.-=corpseData`] = null;
            }
            if (thmFlags.excludedItemIds !== undefined) {
              unsetUpdates[`flags.${ns}.-=excludedItemIds`] = null;
            }
            if (thmFlags.data?.excludedItemIds !== undefined) {
              const dataKeys = Object.keys(thmFlags.data);
              if (dataKeys.length === 1 && dataKeys[0] === 'excludedItemIds') {
                unsetUpdates[`flags.${ns}.-=${CONSTANTS.FLAGS.DATA}`] = null;
              } else {
                unsetUpdates[`flags.${ns}.${CONSTANTS.FLAGS.DATA}.-=excludedItemIds`] = null;
              }
            }
          }

          if (Object.keys(unsetUpdates).length === 0) continue;

          if (!dryRun) {
            await actor.update(unsetUpdates);
          }

          affected.push({ id: actor.id, name: actor.name, mode });
        }

        if (!dryRun && affected.length > 0) {
          this.manager?.clearValidationCache?.();
        }

        console.log(`THM | cleanCorpsePrototypeFlags (dryRun=${dryRun}): ${affected.length} актёр(ов)`);
        if (affected.length > 0) {
          console.table(affected);
        }

        if (affected.length === 0) {
          ui.notifications.info('THM | Загрязнённых базовых NPC-прототипов не найдено.');
        } else if (dryRun) {
          ui.notifications.info(`THM | Предпросмотр очистки: найдено ${affected.length} прототип(ов). Подробности в консоли (F12).`);
        } else {
          ui.notifications.info(`THM | Очищены трупные флаги у ${affected.length} базовых NPC-прототипов.`);
        }

        return affected;
      }
    });

    logger.info('Команды THM доступны в консоли: game.THM');

    // Проверяем загрузку CSS
    logger.debug('Проверка загрузки CSS...');
    const cssLinks = document.querySelectorAll('link[href*="container-interface-premium.css"], link[href*="shop-interface-barter.css"]');
    logger.debug(`Найдено CSS ссылок: ${cssLinks.length}`);
    cssLinks.forEach((link, index) => {
      logger.debug(`CSS ${index}: ${link.href}`);
    });

    // Запуск основной логики
    if (this.manager) await this.manager.postInit();
    
    // Инициализация Corpse Manager (только для D&D 5e)
    if (game.system.id === 'dnd5e' && this.manager.corpseManager) {
      this.manager.corpseManager.init();
      console.log('THM | Corpse Manager initialized for D&D 5e');
      console.log('THM | Corpse looting hooks registered');
    }
    
    logger.info('Модуль THM полностью готов!');
  }
}

const thmModule = new TreasureHoardModule();
console.log('THM MAIN | Модуль создан, регистрируем хуки...');

Hooks.on('init', () => {
  console.log('THM MAIN | Хук init вызван!');
  thmModule.init();
});

Hooks.on('ready', () => {
  console.log('THM MAIN | Хук ready вызван!');
  thmModule.onReady();
});

// ============================================================================
// ХУКИ ДЛЯ СИСТЕМЫ ТРУПОВ (Corpse Manager)
// ============================================================================

// Хук 1: Отслеживание изменения HP (только для GM и только NPC)
Hooks.on('updateActor', async (actor, changes, options, userId) => {
  if (!game.user.isGM) return;
  if (!game.THM?.manager?.corpseManager) return;
  if (!actor || actor.type !== 'npc') return; // ТОЛЬКО NPC!
  
  // Проверяем изменение HP
  if (changes.system?.attributes?.hp !== undefined) {
    console.log(`THM Corpse | updateActor hook - HP changed for NPC ${actor.name}`);
    await game.THM.manager.corpseManager.handleActorUpdate(actor);
  }
});

// Хук 2: Отслеживание добавления статуса "dead" (только для GM и только NPC)
Hooks.on('createActiveEffect', async (effect, options, userId) => {
  if (!game.user.isGM) return;
  if (!game.THM?.manager?.corpseManager) return;
  
  const actor = effect.parent;
  if (!(actor instanceof Actor)) return;
  if (actor.type !== 'npc') return; // ТОЛЬКО NPC!
  
  // Проверяем статус "dead"
  const isDead = effect.statuses?.has('dead') || 
                 effect.flags?.core?.statusId === 'dead' ||
                 effect.name?.toLowerCase().includes('dead') ||
                 effect.name?.toLowerCase().includes('мертв');
  
  if (isDead) {
    console.log(`THM Corpse | createActiveEffect hook - Dead status added to NPC ${actor.name}`);
    await game.THM.manager.corpseManager.handleActorUpdate(actor);
  }
});

// Хук 3: Отслеживание удаления статуса "dead" для воскрешения (только для GM и только NPC)
Hooks.on('deleteActiveEffect', async (effect, options, userId) => {
  if (!game.user.isGM) return;
  if (!game.THM?.manager?.corpseManager) return;
  
  const actor = effect.parent;
  if (!(actor instanceof Actor)) return;
  if (actor.type !== 'npc') return; // ТОЛЬКО NPC!
  
  // Проверяем удаление статуса "dead" (воскрешение)
  const wasDead = effect.statuses?.has('dead') || 
                  effect.flags?.core?.statusId === 'dead';
  
  if (wasDead) {
    console.log(`THM Corpse | deleteActiveEffect hook - Dead status removed from NPC ${actor.name}`);
    await game.THM.manager.corpseManager.handleActorUpdate(actor);
  }
});
