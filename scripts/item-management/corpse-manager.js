/**
 * Treasure Hoard Manager - Corpse Manager
 * Управление трупами врагов для обыска (D&D 5e only)
 */

import { CONSTANTS } from '../core/constants.js';
import { THMSettings } from '../core/settings.js';

export class CorpseManager {
  
  constructor(mainManager) {
    this.mainManager = mainManager;
    this.processedActors = new Set(); // Защита от множественных обработок
  }

  /**
   * Проверка, включена ли функция обыска трупов
   */
  isEnabled() {
    // Проверяем систему и настройку
    if (game.system.id !== 'dnd5e') return false;
    return THMSettings.enableCorpseLooting;
  }

  /**
   * Проверка, является ли актер уже трупом THM
   * @param {Actor} actor
   * @returns {boolean}
   */
  isCorpse(actor) {
    return actor.getFlag(CONSTANTS.MODULE_NAME, 'isCorpse') === true;
  }

  /**
   * Проверка, мертв ли актер
   * @param {Actor} actor
   * @returns {boolean}
   */
  isDead(actor) {
    // Для D&D 5e проверяем HP
    if (game.system.id === 'dnd5e') {
      const hp = actor.system.attributes?.hp;
      return hp && hp.value <= 0;
    }
    return false;
  }

  /**
   * Обработка обновления актера (вызывается из хука updateActor)
   * @param {Actor} actor
   */
  async handleActorUpdate(actor) {
    if (!this.isEnabled()) return;
    if (!actor || actor.type !== 'npc') return;
    // Не конвертируем базовый шаблон NPC (с отключённым actorLink) в труп
    if (!actor.isToken && !actor.prototypeToken?.actorLink) return;

    // Защита от повторной обработки в том же тике
    if (this.processedActors.has(actor.uuid)) return;
    this.processedActors.add(actor.uuid);
    setTimeout(() => this.processedActors.delete(actor.uuid), 1000);

    const isDead = this.isDead(actor);
    const isAlreadyCorpse = this.isCorpse(actor);

    if (isDead && !isAlreadyCorpse) {
      // Актер только что умер - конвертируем в труп
      await this.convertToCorpse(actor);
    } else if (!isDead && isAlreadyCorpse) {
      // Актер воскрес - убираем флаг трупа
      await this.revertFromCorpse(actor);
    }
  }

  /**
   * Получение строго целевых TokenDocument для актера (без затрагивания несвязанных копий)
   * @param {Actor} actor
   * @returns {TokenDocument[]}
   */
  _getTargetTokenDocuments(actor) {
    if (!actor) return [];
    if (actor.isToken) {
      return actor.token ? [actor.token] : [];
    }
    if (!actor.prototypeToken?.actorLink) {
      return [];
    }
    if (typeof actor.getActiveTokens === 'function') {
      return actor.getActiveTokens(true, true) || [];
    }
    return (canvas.tokens?.placeables || [])
      .filter(t => t.document?.actorLink && t.document?.actorId === actor.id)
      .map(t => t.document);
  }

  /**
   * Конвертация актера в труп (основной метод)
   * @param {Actor} actor
   */
  async convertToCorpse(actor) {
    console.log(`THM Corpse Manager | Converting ${actor.name} to lootable corpse`);

    // Проверяем, есть ли что-то для лута
    const hasItems = actor.items.size > 0;
    const currency = this.mainManager.systemAdapter.getActorCurrency(actor);
    const hasCurrency = currency && Object.values(currency).some(v => v > 0);

    if (!hasItems && !hasCurrency) {
      console.log(`THM Corpse Manager | ${actor.name} has no loot, skipping corpse conversion`);
      return;
    }

    // Применяем автоматический предварительный фильтр природных атак/органов до записи флагов
    const adapter = this.mainManager.systemAdapter;
    const shouldFilterNatural = THMSettings.filterNaturalWeapons;
    const defaultExcludedIds = [];

    if (shouldFilterNatural && adapter) {
      for (const item of actor.items) {
        if (typeof adapter.isNaturalItem === 'function' && adapter.isNaturalItem(item)) {
          defaultExcludedIds.push(item.id);
        } else if (typeof adapter.canItemBeInHoard === 'function' && !adapter.canItemBeInHoard(item)) {
          defaultExcludedIds.push(item.id);
        }
      }
    }

    const ns = CONSTANTS.MODULE_NAME;
    const flagUpdates = {
      [`flags.${ns}.isCorpse`]: true,
      [`flags.${ns}.corpseData`]: {
        diedAt: new Date().toISOString(),
        convertedBy: game.user.id,
        originalType: actor.type,
        wasLooted: false,
        lootedBy: []
      },
      [`flags.${ns}.${CONSTANTS.FLAGS.TYPE}`]: CONSTANTS.PILE_TYPES.CONTAINER,
      [`flags.${ns}.${CONSTANTS.FLAGS.ENABLED}`]: true,
      [`flags.${ns}.${CONSTANTS.FLAGS.VERSION}`]: CONSTANTS.VERSION,
      [`flags.${ns}.${CONSTANTS.FLAGS.DATA}`]: {
        type: CONSTANTS.PILE_TYPES.CONTAINER,
        hoardName: `Труп: ${actor.name}`,
        isVisibleToPlayers: true,
        autoLoot: false,
        lootHistory: [],
        currentValue: 0,
        enabled: true,
        isCorpse: true,
        excludedItemIds: defaultExcludedIds
      },
      [`flags.${ns}.${CONSTANTS.FLAGS.SETTINGS}`]: {
        general: {
          interactionDistance: 1, // Близкая дистанция для обыска
          showItemCards: true,
          deleteWhenEmpty: game.settings.get('treasure-hoard-manager', 'deleteEmptyCorpse'),
          stackItems: true,
          reputationModule: CONSTANTS.DEFAULTS.REPUTATION_MODULE,
          timeModule: CONSTANTS.DEFAULTS.TIME_MODULE,
          builtinReputation: CONSTANTS.DEFAULTS.BUILTIN_REPUTATION
        },
        specific: {
          autoCollect: false,
          visibilitySettings: {
            gmOnly: false,
            requiresProximity: true,
            revealOnSearch: true
          },
          itemFilters: {
            allowedTypes: [],
            maxRarity: "legendary",
            excludeIdentified: false
          }
        }
      },
      [`flags.${ns}.excludedItemIds`]: defaultExcludedIds
    };

    // Для несвязанного токена запись в actor идет строго в token.delta, не затрагивая baseActor
    await actor.update(flagUpdates);
    if (actor.isToken && actor.token) {
      await actor.token.update(flagUpdates);
    }
    this.mainManager.clearValidationCache();

    // Применяем визуальные эффекты к токену (если есть)
    await this.applyCorpseVisuals(actor);

    // Автоматическое оповещение игроков (если включено)
    if (game.settings.get('treasure-hoard-manager', 'autoOpenCorpseOnDeath')) {
      await this.broadcastCorpseAvailable(actor);
    }

    ui.notifications.info(`${actor.name} стал доступен для обыска`);
    
    console.log(`THM Corpse Manager | ${actor.name} successfully converted to corpse (excluded items: ${defaultExcludedIds.length})`);

    // Если включен режим запроса мастера - выводим окно настройки лута
    const reviewMode = THMSettings.corpseLootReview;
    if (reviewMode === 'prompt' && game.user.isGM) {
      await this.openLootReview(actor);
    }
  }

  /**
   * Открытие окна модерации лута поверженного существа (для GM)
   * @param {Actor} actor
   */
  async openLootReview(actor) {
    if (!game.user.isGM) return;
    try {
      const { CorpseLootDialog } = await import('../ui/corpse-loot-dialog.js');
      new CorpseLootDialog(actor).render(true);
    } catch (err) {
      console.error('THM Corpse Manager | Error opening CorpseLootDialog:', err);
    }
  }

  /**
   * Возврат актера из состояния трупа (если воскресили)
   * @param {Actor} actor
   */
  async revertFromCorpse(actor) {
    console.log(`THM Corpse Manager | Reverting ${actor.name} from corpse state (resurrection)`);

    const ns = CONSTANTS.MODULE_NAME;
    const unsetUpdates = {
      [`flags.${ns}.-=isCorpse`]: null,
      [`flags.${ns}.-=corpseData`]: null,
      [`flags.${ns}.-=${CONSTANTS.FLAGS.TYPE}`]: null,
      [`flags.${ns}.-=${CONSTANTS.FLAGS.ENABLED}`]: null,
      [`flags.${ns}.-=${CONSTANTS.FLAGS.VERSION}`]: null,
      [`flags.${ns}.-=${CONSTANTS.FLAGS.DATA}`]: null,
      [`flags.${ns}.-=${CONSTANTS.FLAGS.SETTINGS}`]: null,
      [`flags.${ns}.-=excludedItemIds`]: null
    };

    await actor.update(unsetUpdates);
    if (actor.isToken && actor.token) {
      await actor.token.update(unsetUpdates);
    }
    this.mainManager.clearValidationCache();

    // Восстанавливаем визуальные эффекты токена
    await this.removeCorpseVisuals(actor);

    ui.notifications.info(`${actor.name} воскрешен и больше не является трупом`);
  }

  /**
   * Применение визуальных эффектов к токену трупа
   * @param {Actor} actor
   */
  async applyCorpseVisuals(actor) {
    // Обновляем строго целевые TokenDocument (без затрагивания других копий с тем же actor.id)
    const tokenDocs = this._getTargetTokenDocuments(actor);

    for (const tokenDoc of tokenDocs) {
      try {
        const updates = {};

        // Настройка из settings - применять ли визуальные эффекты
        const applyVisuals = game.settings.get('treasure-hoard-manager', 'corpseVisualEffects');

        if (applyVisuals) {
          updates.alpha = 0.8; // Легкая прозрачность
          updates['texture.tint'] = '#808080'; // Серый оттенок
        }

        // Убираем HP bar (больше не нужен)
        updates['bar1.attribute'] = null;

        // Блокируем вращение
        updates.lockRotation = true;

        if (Object.keys(updates).length > 0) {
          await tokenDoc.update(updates);
        }
      } catch (error) {
        console.warn(`THM Corpse Manager | Could not apply visuals to token:`, error);
      }
    }
  }

  /**
   * Удаление визуальных эффектов трупа
   * @param {Actor} actor
   */
  async removeCorpseVisuals(actor) {
    const tokenDocs = this._getTargetTokenDocuments(actor);

    for (const tokenDoc of tokenDocs) {
      try {
        await tokenDoc.update({
          alpha: 1.0,
          'texture.tint': null,
          lockRotation: false
        });
      } catch (error) {
        console.warn(`THM Corpse Manager | Could not remove visuals from token:`, error);
      }
    }
  }

  /**
   * Уведомление игроков о доступном трупе
   * @param {Actor} actor
   */
  async broadcastCorpseAvailable(actor) {
    // Отправляем всем активным игрокам (не GM)
    const playerUsers = game.users.filter(u => u.active && !u.isGM);
    
    if (playerUsers.length === 0) return;

    // Показываем уведомление
    const message = `💀 ${actor.name} повержен! Вы можете обыскать труп.`;
    
    ChatMessage.create({
      content: `<div class="thm-corpse-notification" style="
        background: linear-gradient(135deg, #2c1810 0%, #1a0f0a 100%);
        border: 2px solid #8b4513;
        border-radius: 8px;
        padding: 15px;
        color: #f4e4c1;
        text-align: center;
        font-size: 1.1em;
      ">
        <i class="fas fa-skull" style="font-size: 1.5em; margin-right: 10px;"></i>
        ${message}
      </div>`,
      whisper: playerUsers.map(u => u.id),
      speaker: { alias: "Система добычи" }
    });

  }

  /**
   * Открытие интерфейса обыска трупа
   * @param {Actor} actor
   * @param {User} user
   */
  async openCorpseInterface(actor, user = game.user) {
    if (!this.isCorpse(actor)) {
      ui.notifications.warn(`${actor.name} не является трупом для обыска`);
      return;
    }

    // Проверяем дистанцию (если на сцене и пользователь не GM)
    if (!user.isGM && canvas.tokens) {
      const userToken = canvas.tokens.controlled[0] || 
                       canvas.tokens.placeables.find(t => t.actor?.id === user.character?.id);
      const corpseToken = (actor.token?.object) ||
                         (actor.token ? canvas.tokens.get(actor.token.id) : null) ||
                         canvas.tokens.placeables.find(t =>
                           (actor.token && t.id === actor.token.id) ||
                           t.actor === actor ||
                           (!actor.isToken && t.document?.actorLink && t.actor?.id === actor.id)
                         );

      if (userToken && corpseToken) {
        const distance = this.mainManager.hoardManager._getTokenDistance(userToken, corpseToken);
        const settings = actor.getFlag(CONSTANTS.MODULE_NAME, 'settings') || {};
        const maxDistance = settings.general?.interactionDistance ?? 1;
        
        if (distance > maxDistance) {
          ui.notifications.warn(`Вы слишком далеко от трупа. Требуемая дистанция: ${maxDistance} клеток`);
          return;
        }
      }
    }

    // Открываем интерфейс контейнера
    await this.mainManager.uiManager.showContainerInterface(actor);

    // Логируем обыск
    const corpseData = actor.getFlag(CONSTANTS.MODULE_NAME, 'corpseData') || {};
    const lootedBy = corpseData.lootedBy || [];
    
    if (!lootedBy.some(l => l.userId === user.id)) {
      lootedBy.push({
        userId: user.id,
        userName: user.name,
        timestamp: new Date().toISOString()
      });

      const corpseUpdates = {
        [`flags.${CONSTANTS.MODULE_NAME}.corpseData.lootedBy`]: lootedBy,
        [`flags.${CONSTANTS.MODULE_NAME}.corpseData.wasLooted`]: true
      };
      await actor.update(corpseUpdates);
      if (actor.isToken && actor.token) {
        await actor.token.update(corpseUpdates);
      }
    }
  }

  /**
   * Проверка истечения времени для трупов (для автоудаления)
   */
  async checkCorpseDecay() {
    if (!this.isEnabled()) return;

    const decayTime = game.settings.get('treasure-hoard-manager', 'corpseDecayTime');
    if (decayTime <= 0) return; // Функция отключена

    const now = Date.now();
    const decayMs = decayTime * 3600000; // Часы в миллисекунды

    // Проходим по токенам на всех сценах, чтобы не зацепить несвязанные копии
    for (const scene of game.scenes) {
      const decayedTokenIds = [];

      for (const tokenDoc of scene.tokens) {
        const actor = tokenDoc.actor;
        if (!actor) continue;

        let isTokenCorpse = false;
        if (!tokenDoc.actorLink) {
          isTokenCorpse =
            tokenDoc.getFlag(CONSTANTS.MODULE_NAME, 'isCorpse') === true ||
            foundry.utils.getProperty(tokenDoc.delta, `flags.${CONSTANTS.MODULE_NAME}.isCorpse`) === true;
        } else {
          isTokenCorpse =
            tokenDoc.getFlag(CONSTANTS.MODULE_NAME, 'isCorpse') === true ||
            this.isCorpse(actor);
        }

        if (!isTokenCorpse) continue;

        const corpseData =
          tokenDoc.getFlag(CONSTANTS.MODULE_NAME, 'corpseData') ||
          actor.getFlag(CONSTANTS.MODULE_NAME, 'corpseData');
        if (!corpseData?.diedAt) continue;

        const diedAt = new Date(corpseData.diedAt).getTime();
        const elapsed = now - diedAt;

        if (elapsed > decayMs) {
          console.log(`THM Corpse Manager | Removing decayed corpse token: ${tokenDoc.name} (${tokenDoc.id})`);
          decayedTokenIds.push(tokenDoc.id);
          ui.notifications.info(`Труп ${tokenDoc.name} разложился и исчез`);
        }
      }

      if (decayedTokenIds.length > 0) {
        await scene.deleteEmbeddedDocuments('Token', decayedTokenIds);
      }
    }
  }

  /**
   * Инициализация менеджера трупов
   */
  init() {
    console.log('THM Corpse Manager | Initializing...');

    // Периодическая проверка разложения (если включена)
    if (game.user.isGM) {
      setInterval(() => {
        this.checkCorpseDecay();
      }, 60000); // Каждую минуту
    }

    console.log('THM Corpse Manager | Initialized');
  }
}
