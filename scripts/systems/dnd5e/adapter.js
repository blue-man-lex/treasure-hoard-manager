/**
* Treasure Hoard Manager - D&D 5e System Adapter
* Адаптер для системы Dungeons & Dragons 5th Edition
*/

import { SystemAdapter } from '../system-adapter.js';
import { CONSTANTS } from '../../core/constants.js';

export class Dnd5eAdapter extends SystemAdapter {

  constructor() {
    super();
    this.systemId = "dnd5e";
  }

  /**
   * Получение количества предмета
   */
  getItemQuantity(item) {
    return item.system?.quantity || 1;
  }

  /**
   * Установка количества предмета
   */
  async setItemQuantity(item, quantity) {
    return item.update({ "system.quantity": quantity });
  }

  /**
   * Получение цены предмета в золотых монетах (gp) с учетом официальной деноминации D&D 5e
   * @param {Item} item
   * @returns {number} Цена в gp (например, 5 sp = 0.5 gp, 2 cp = 0.02 gp)
   */
  getItemPrice(item) {
    if (!item) return 0;

    const priceObj = item.system?.price;
    if (typeof priceObj === 'number' && priceObj > 0) {
      return priceObj;
    }

    if (priceObj && typeof priceObj === 'object') {
      const val = Number(priceObj.value);
      if (!isNaN(val) && val > 0) {
        const denom = (priceObj.denomination || 'gp').toLowerCase();
        // В D&D 5e: 1 pp = 10 gp, 1 gp = 1 gp, 1 ep = 0.5 gp, 1 sp = 0.1 gp, 1 cp = 0.01 gp
        const rates = { pp: 10, gp: 1, ep: 0.5, sp: 0.1, cp: 0.01 };
        const rate = rates[denom] ?? 1;
        return Math.round(val * rate * 100) / 100;
      }
    }

    return 0;
  }


  /**
   * Получение валюты актера
   */
  getActorCurrency(actor) {
    if (!actor || !actor.system) return {};
    const currency = actor.system.currency || {};
    const config = this.getCurrencyConfig();
    const result = {};
    for (const key of Object.keys(config)) {
      result[key] = currency[key] || 0;
    }
    return result;
  }

  /**
   * Обновление валюты актера
   */
  async updateActorCurrency(actor, currencyData) {
    if (!actor || !actor.update) return;
    return actor.update({ "system.currency": currencyData });
  }

  /**
   * Фильтрация предметов для D&D 5e
   */
  getItemFilters() {
    return [
      {
        path: "type",
        filters: "spell,feat,class,subclass,background,race"
      },
      {
        path: "system.weaponType",
        filters: "natural"
      }
    ];
  }

  /**
   * Получение типа актера по умолчанию
   */
  getDefaultActorType() {
    return "character";
  }

  /**
   * Получение типа предмета по умолчанию для добычи
   */
  getDefaultItemType() {
    return "loot";
  }

  /**
   * Проверка является ли предмет природной частью существа (атака, броня, орган)
   */
  isNaturalItem(item) {
    if (!item) return false;

    // 1. Проверка явных типов dnd5e (v2, v3, v4)
    const typeValue = item.system?.type?.value;
    const weaponType = item.system?.weaponType;
    const armorType = item.system?.armor?.type;

    if (typeValue === "natural" || weaponType === "natural" || armorType === "natural") {
      return true;
    }

    // 2. Проверка свойств (Set в v3+, Array/Object в v2)
    const props = item.system?.properties;
    if (props) {
      if (typeof props.has === 'function' && props.has('natural')) return true;
      if (Array.isArray(props) && props.includes('natural')) return true;
      if (typeof props === 'object' && props.natural) return true;
    }

    // 3. Семантическая проверка по названию (для оружия и экипировки)
    if (item.type === "weapon" || item.type === "equipment") {
      const name = item.name?.trim().toLowerCase() || "";
      const naturalNamePattern = /^(?:щупальц[еаы]|укус|когт[ией]|хвост|удар\s+хвостом|жало|рог[аио]?|клюв|таран|сжатие|дыхание|панцирь|чешуя|природный\s+доспех|ложноножк[аи]|клешн[яи]|заглатывание|поглощение|лап[аы]|tentacle[s]?|bite|claw[s]?|tail|slam|sting(er)?|gore|horn[s]?|beak|talon[s]?|constrict|breath\s+weapon|natural\s+armor|pincer[s]?|pseudopod|engulf|swallow|unarmed\s+strike)/i;
      
      if (naturalNamePattern.test(name)) {
        // Если это природное название и цена 0 либо тип natural/пустой - точно природная атака
        const price = item.system?.price?.value || 0;
        if (price === 0 || typeValue === "natural" || !typeValue) {
          return true;
        }
      }
    }

    return false;
  }

  /**
   * Проверка может ли предмет быть в хранилище
   */
  canItemBeInHoard(item) {
    if (!item) return false;

    // Исключаем заклинания, умения, классы и расы
    const excludedTypes = ["spell", "feat", "class", "subclass", "background", "race"];
    if (excludedTypes.includes(item.type)) return false;

    // Исключаем природное оружие и части тела
    if (this.isNaturalItem(item)) return false;

    return true;
  }

  /**
   * Получение только строкового идентификатора редкости (common, rare и т.д.)
   */
  getItemRarity(item) {
    return this.getItemRarityData(item).class;
  }

  /**
   * Получение данных о редкости предмета (поддержка D&D 5e v6.1.1+ system.rarities и legacy system.rarity)
   */
  getItemRarityData(item) {
    const rawRarities = item?.system?.rarities;
    let collected = [];

    if (rawRarities instanceof Set) {
      collected = Array.from(rawRarities);
    } else if (Array.isArray(rawRarities)) {
      collected = [...rawRarities];
    }

    if (collected.length === 0) {
      const legacy = item?.system?.rarity;
      if (typeof legacy === 'string' && legacy.trim()) {
        collected = [legacy];
      } else if (typeof legacy?.value === 'string' && legacy.value.trim()) {
        collected = [legacy.value];
      }
    }

    const normalizedRarities = [];
    for (const entry of collected) {
      if (typeof entry !== 'string') continue;
      const trimmed = entry.trim();
      if (!trimmed) continue;
      const key = this.normalizeRarityKey(trimmed);
      if (!normalizedRarities.includes(key)) {
        normalizedRarities.push(key);
      }
    }

    let rarityClass = 'common';
    if (normalizedRarities.length > 1) {
      rarityClass = 'varies';
    } else if (normalizedRarities.length === 1) {
      rarityClass = normalizedRarities[0];
    }

    const labels = {
      common: "Обычный",
      uncommon: "Необычный",
      rare: "Редкий",
      veryrare: "Очень редкий",
      legendary: "Легендарный",
      artifact: "Артефакт",
      varies: "Переменная"
    };

    return {
      value: rarityClass === 'veryrare' ? 'very rare' : rarityClass,
      class: rarityClass,
      label: labels[rarityClass] || rarityClass,
      rarities: normalizedRarities.length ? normalizedRarities : ['common']
    };
  }

  /**
   * Список всех редкостей D&D 5e для фильтра в магазине
   */
  getRarityOptions() {
    return [
      { value: 'common', label: 'Обычные' },
      { value: 'uncommon', label: 'Необычные' },
      { value: 'rare', label: 'Редкие' },
      { value: 'veryrare', label: 'Очень редкие' },
      { value: 'legendary', label: 'Легендарные' },
      { value: 'artifact', label: 'Артефакты' },
      { value: 'varies', label: 'Переменная' }
    ];
  }

  /**
   * Получение локализованного названия типа предмета
   */
  getItemTypeName(item) {
    const typeNames = {
      weapon: "Оружие",
      equipment: "Снаряжение",
      consumable: "Расходуемый",
      tool: "Инструмент",
      loot: "Добыча",
      backpack: "Рюкзак"
    };
    return typeNames[item.type] || "Предмет";
  }

  /**
   * Получение конфигурации валют системы
   */
  getCurrencyConfig() {
    return {
      pp: { weight: 1000, label: "Platinum", img: "systems/dnd5e/icons/currency/platinum.webp", class: "thm-currency-item pp" },
      gp: { weight: 100, label: "Gold", img: "systems/dnd5e/icons/currency/gold.webp", class: "thm-currency-item gp" },
      ep: { weight: 50, label: "Electrum", img: "systems/dnd5e/icons/currency/electrum.webp", class: "thm-currency-item ep" },
      sp: { weight: 10, label: "Silver", img: "systems/dnd5e/icons/currency/silver.webp", class: "thm-currency-item silver" },
      cp: { weight: 1, label: "Copper", img: "systems/dnd5e/icons/currency/copper.webp", class: "thm-currency-item copper" }
    };
  }



  /**
   * Получение ключа основной валюты системы
   */
  getPrimaryCurrencyKey() {
    return "gp";
  }

  /**
   * Получение названия валюты для отображения
   */
  getCurrencyLabel() {
    return "gp";
  }

  /**
   * Форматирование атомов (меди) для отображения в чате
   */
  formatAtoms(atoms) {
    const gp = Math.floor(atoms / 100);
    const sp = Math.floor((atoms % 100) / 10);
    const cp = atoms % 10;
    const parts = [];
    if (gp > 0) parts.push(`${gp} зм`);
    if (sp > 0) parts.push(`${sp} см`);
    if (cp > 0) parts.push(`${cp} мм`);
    return parts.join(' ') || '0 зм';
  }

  /**
   * Перевод объекта валют в "атомы" (медь)
   */
  convertCurrencyToAtoms(currencyData) {
    if (!currencyData) return 0;

    // Если передали число, считаем что это уже атомы
    if (typeof currencyData === 'number') return currencyData;

    const config = this.getCurrencyConfig();
    let total = 0;
    for (const [key, conf] of Object.entries(config)) {
      if (currencyData[key]) {
        total += currencyData[key] * conf.weight;
      }
    }
    return total;
  }

  /**
   * Перевод "атомов" (меди) в объект валют с опциональной фильтрацией платины и электрума
   */
  convertAtomsToCurrency(atoms, options = {}) {
    const config = this.getCurrencyConfig();
    let remaining = Math.abs(Math.round(atoms));
    const result = { pp: 0, gp: 0, ep: 0, sp: 0, cp: 0 };

    let sortedKeys = Object.keys(config).sort((a, b) => config[b].weight - config[a].weight);

    // Если платина отключена, не конвертируем золото в платину (остается в gp)
    if (options.allowPlatinum === false) {
      sortedKeys = sortedKeys.filter(k => k !== 'pp');
    }
    // Если электрум отключен, исключаем его
    if (options.allowElectrum === false) {
      sortedKeys = sortedKeys.filter(k => k !== 'ep');
    }

    for (const key of sortedKeys) {
      const conf = config[key];
      result[key] = Math.floor(remaining / conf.weight);
      remaining %= conf.weight;
    }

    return result;
  }

  /**
   * Форматирование отображения цены (простая строка)
   */
  formatPrice(price) {
    if (typeof price !== 'number') price = this.getItemPrice(price);

    const currencies = this.convertAtomsToCurrency(price * 100); // price обычно в gp, переводим в cp

    let result = "";
    const config = this.getCurrencyConfig();
    const sortedKeys = Object.keys(config).sort((a, b) => config[b].weight - config[a].weight);

    for (const key of sortedKeys) {
      if (currencies[key] > 0) {
        result += `${currencies[key]}${config[key].label} `;
      }
    }

    return result.trim() || "0 gp";
  }

  /**
   * Форматирование объекта валют в красивый HTML с иконками
   */
  formatCurrencyHtml(currencyData, options = {}) {
    let data = currencyData;
    // Если передали число, конвертируем с учетом опций (allowPlatinum, allowElectrum)
    if (typeof currencyData === 'number') {
      data = this.convertAtomsToCurrency(currencyData, options);
    }

    if (!data || Object.values(data).every(v => v === 0)) {
      return '<span class="thm-currency-item cp" title="Copper">0<img src="systems/dnd5e/icons/currency/copper.webp"/></span>';
    }

    const config = this.getCurrencyConfig();
    const sortedKeys = Object.keys(config).sort((a, b) => config[b].weight - config[a].weight);
    const parts = [];

    // Если мы хотим отобразить ТОЛЬКО одну валюту (например, для чат-карты покупки услуги)
    // Мы проверяем, передана ли "чистая" сумма в одной валюте
    for (const key of sortedKeys) {
      const conf = config[key];
      if (data[key] > 0) {
        parts.push(`
          <span class="thm-currency-item ${key}" title="${conf.label}">
            ${data[key]}<img src="${conf.img}" alt="${conf.label}"/>
          </span>
        `);
      }
    }

    return parts.length > 0 ? parts.join(' ') : '<span class="thm-currency-item cp">0<img src="systems/dnd5e/icons/currency/copper.webp"/></span>';
  }

  /**
   * Получение базовой цены предмета на основе типа и редкости
   */
  getBaseItemPrice(item) {
    // Середина ценовой вилки редкости с учётом доли категории (те же правила, что и в generateItemPrice)
    const bands = this.getRarityPriceBands();
    const rarityData = this.getItemRarityData(item);
    let rarity = rarityData.class === 'varies' ? (rarityData.rarities[0] || 'common') : rarityData.class;
    rarity = String(rarity || 'common').toLowerCase().replace(/[\s_-]+/g, '');
    const band = bands[rarity] || bands.common;
    const factor = this.getPriceCategoryFactor(item);
    return this._finalizePrice(((band.min + band.max) / 2) * factor, {}, {
      min: band.min * factor,
      max: band.max * factor
    });
  }

  /**
   * Получение цены оружия
   */
  getWeaponPrice(item) {
    const basePrices = {
      "simple melee": 5,
      "simple ranged": 25,
      "martial melee": 10,
      "martial ranged": 50
    };

    return basePrices[item.system.weaponType] || 10;
  }

  /**
   * Получение цены брони
   */
  getArmorPrice(item) {
    const basePrices = {
      light: 10,
      medium: 50,
      heavy: 75
    };

    const armorType = item.system.armor?.type;
    return basePrices[armorType] || 10;
  }

  /**
   * Получение цены расходуемых материалов
   */
  getConsumablePrice(item) {
    // Базовые цены для зелий и свитков
    const rarityPrices = {
      common: 50,
      uncommon: 200,
      rare: 1000,
      "very rare": 5000,
      veryrare: 5000,
      legendary: 50000,
      artifact: 100000
    };

    const rarityData = this.getItemRarityData(item);
    const rarity = rarityData.class === 'varies' ? (rarityData.rarities[0] || 'common') : rarityData.value;
    return rarityPrices[rarity] || 50;
  }

  // === НОВАЯ РЕАЛИЗАЦИЯ КЛАССИФИКАЦИИ (ПЕРЕНЕСЕНО ИЗ SHOP MANAGER) ===

  isWeapon(item) {
    return item.type === 'weapon';
  }

  isArmor(item) {
    return item.type === 'equipment' &&
      (item.system?.type?.value === 'light' ||
        item.system?.type?.value === 'medium' ||
        item.system?.type?.value === 'heavy' ||
        item.system?.type?.value === 'shield');
  }

  isPotion(item) {
    const typeValue = item.system?.type?.value || '';
    const nameLower = (item.name || '').toLowerCase();
    return item.type === 'consumable' &&
      (typeValue === 'potion' || typeValue === 'poison' ||
        nameLower.includes('зелье') || nameLower.includes('яд') ||
        nameLower.includes('эликсир') || nameLower.includes('potion'));
  }

  isFood(item) {
    if (!item) return false;
    const typeValue = item.system?.type?.value || item.system?.consumableType || '';
    const nameLower = (item.name || '').toLowerCase();
    return (item.type === 'consumable' || item.type === 'loot') && (
      typeValue === 'food' ||
      nameLower.includes('еда') ||
      nameLower.includes('пищ') ||
      nameLower.includes('рацион') ||
      nameLower.includes('мясо') ||
      nameLower.includes('рыб') ||
      nameLower.includes('хлеб') ||
      nameLower.includes('фрукт') ||
      nameLower.includes('яблок') ||
      nameLower.includes('тыкв') ||
      nameLower.includes('баклан') ||
      nameLower.includes('припас') ||
      nameLower.includes('сыр') ||
      nameLower.includes('овощ')
    );
  }

  isGem(item) {
    if (!item) return false;
    const nameLower = (item.name || '').toLowerCase();
    return item.type === 'loot' && (
      nameLower.includes('камен') ||
      nameLower.includes('самоцвет') ||
      nameLower.includes('бриллиант') ||
      nameLower.includes('рубин') ||
      nameLower.includes('изумруд') ||
      nameLower.includes('сапфир') ||
      nameLower.includes('алмаз') ||
      nameLower.includes('gem')
    );
  }

  isMaterial(item) {
    if (!item) return false;
    const nameLower = (item.name || '').toLowerCase();
    return item.type === 'loot' && (
      nameLower.includes('руда') ||
      nameLower.includes('дерево') ||
      nameLower.includes('кожа') ||
      nameLower.includes('ткань') ||
      nameLower.includes('слиток') ||
      nameLower.includes('слитк') ||
      nameLower.includes('сплав') ||
      nameLower.includes('заготовк') ||
      nameLower.includes('ingot') ||
      /\bore\b/.test(nameLower) ||
      nameLower.includes('ингредиент') ||
      nameLower.includes('трава') ||
      nameLower.includes('уголь') ||
      nameLower.includes('растение') ||
      nameLower.includes('шкур') ||
      nameLower.includes('перо') ||
      nameLower.includes('кость') ||
      nameLower.includes('металл')
    );
  }

  isScroll(item) {
    const typeValue = item.system?.type?.value || '';
    const nameLower = (item.name || '').toLowerCase();
    const identifier = item.system?.identifier || '';

    return item.type === 'consumable' && (
      typeValue === 'scroll' ||
      identifier === 'spell-scroll' ||
      nameLower.includes('свиток') ||
      nameLower.includes('свит') ||
      nameLower.includes('пергамент') ||
      nameLower.includes('рукопись') ||
      nameLower.includes('scroll') ||
      nameLower.includes('заклинание')
    );
  }

  /**
   * Конфигурация магазинов D&D 5e (Перенесено из ConfigApp и ShopManager)
   */
  getShopConfiguration() {
    return {
      shopTypes: {
        weaponsmith: {
          name: 'Кузнец',
          icon: 'icons/skills/trades/smithing-anvil-silver-red.webp',
          description: 'Оружие, доспехи и металлические изделия',
          defaultRarity: { common: 60, uncommon: 30, rare: 10, veryrare: 0, legendary: 0 }
        },
        armorer: {
          name: 'Бронник',
          icon: 'icons/equipment/chest/breastplate-helmet-metal.webp',
          description: 'Доспехи и защитное снаряжение',
          defaultRarity: { common: 50, uncommon: 35, rare: 15, veryrare: 0, legendary: 0 }
        },
        alchemist: {
          name: 'Знахарь',
          icon: 'icons/skills/toxins/cauldron-pot-bubbles-green.webp',
          description: 'Зелья, яды и алхимические ингредиенты',
          defaultRarity: { common: 70, uncommon: 20, rare: 8, veryrare: 2, legendary: 0 }
        },
        scribe: {
          name: 'Писец',
          icon: 'icons/sundries/scrolls/scroll-yellow-teal.webp',
          description: 'Свитки заклинаний и письменные принадлежности',
          defaultRarity: { common: 65, uncommon: 25, rare: 10, veryrare: 0, legendary: 0 }
        },
        cook: {
          name: 'Повар',
          icon: 'icons/skills/trades/farming-wheat-circle-yellow.webp',
          description: 'Еда и кулинарные изделия',
          defaultRarity: { common: 90, uncommon: 10, rare: 0, veryrare: 0, legendary: 0 }
        },
        merchant: {
          name: 'Рыночный торговец',
          icon: 'icons/environment/settlement/market-stall.webp',
          description: 'Различные товары и безделушки',
          defaultRarity: { common: 75, uncommon: 20, rare: 5, veryrare: 0, legendary: 0 }
        },
        general: {
          name: 'Общий торговец',
          icon: 'icons/skills/social/trading-justice-scale-yellow.webp',
          description: 'Смешанный ассортимент товаров',
          defaultRarity: { common: 70, uncommon: 20, rare: 8, veryrare: 2, legendary: 0 }
        }
      },
      categoryConfig: {
        weaponsmith: { categoryWeapons: true, categoryArmor: true, categoryMaterials: true },
        armorer: { categoryArmor: true, categoryMaterials: true },
        alchemist: { categoryPotions: true, categoryGems: true, categoryMaterials: true },
        scribe: { categoryScrolls: true },
        cook: { categoryFood: true, categoryMaterials: true },
        merchant: { categoryScrolls: true, categoryGems: true },
        general: { 
          categoryWeapons: true, categoryArmor: true, categoryPotions: true, 
          categoryScrolls: true, categoryFood: true, categoryGems: true, categoryMaterials: true 
        }
      }
    };
  }

  /**
   * Таблицы цен для D&D 5e (Перенесено из constants.js)
   */
  getPricingConfig() {
    return {
      methods: ['dmg', 'xge'],
      tables: {
        // Вилки синхронизированы с getRarityPriceBands() (единый источник цен)
        default: { common: 25, uncommon: 75, rare: 175, veryrare: 375, legendary: 1250, artifact: 6000 },
        xge: {
          common: '5d10',
          uncommon: '50 + 5d10',
          rare: '100 + 3d50',
          veryrare: '250 + 5d50',
          legendary: '500 + 3d500',
          artifact: '2000 + 4d2000'
        },
        dmg: {
          common: [1, 50],
          uncommon: [51, 100],
          rare: [101, 250],
          veryrare: [251, 500],
          legendary: [501, 2000],
          artifact: [2001, 10000]
        },
        // Доля от вилки теперь определяет getPriceCategoryFactor(): экипировка 100%, материалы 50%, боеприпасы 5%
        types: {
          consumable: 1.0,
          weapon: 1.0,
          equipment: 1.0,
          loot: 1.0,
          tool: 1.0
        }
      }
    };
  }

  /**
   * Безопасное списание валюты в D&D 5e (вызывает умное списание spendWealth)
   */
  async subtractCurrency(actor, baseAmountCp) {
    return this.spendWealth(actor, baseAmountCp);
  }

  /**
   * Генерация богатства для торговца D&D 5e с учетом настроек платины и электрума
   */
  async generateMerchantWealth(actor) {
    // ВАЖНО: В v12/v13 для синтетических актеров настройки хранятся в токене
    const settings = actor.token?.getFlag(CONSTANTS.MODULE_NAME, 'settings')?.specific || 
                     actor.getFlag(CONSTANTS.MODULE_NAME, 'settings')?.specific || {};
    
    // Если использование валюты выключено, деньги бесконечные (0)
    if (settings.useNpcCurrency === false) {
      await actor.update({ "system.currency": { cp: 0, sp: 0, ep: 0, gp: 0, pp: 0 } });
      return true;
    }

    const level = settings.merchantLevel || game.THM?.manager?.shopManager?.getAveragePlayerLevel() || 1;
    const allowPlatinum = settings.allowPlatinum === true;
    const allowElectrum = settings.allowElectrum === true;

    // Масштабирование капитала на основе уровня
    let baseGp = 0;
    if (level <= 1) {
      baseGp = Math.floor(15 + Math.random() * 35); // 15-50 gp для базового деревенского лавочника
    } else if (level <= 2) {
      baseGp = Math.floor(50 + Math.random() * 50); // 50-100 gp
    } else if (level <= 4) {
      baseGp = Math.floor(100 + Math.random() * 150); // 100-250 gp
    } else {
      baseGp = Math.floor(level * 150 * (1 + (level / 10)) + (Math.random() * 200));
    }

    let pp = 0;
    if (allowPlatinum) {
      pp = level >= 5 ? Math.floor(level / 2) * 10 + Math.floor(Math.random() * 20) : Math.floor(Math.random() * 5);
    }

    let ep = 0;
    if (allowElectrum) {
      ep = Math.floor(Math.random() * 20);
    }

    const currency = {
      cp: Math.floor(Math.random() * 100),
      sp: Math.floor(Math.random() * 50) + 20,
      ep: ep,
      gp: baseGp,
      pp: pp
    };
    
    console.log(`THM | Generated wealth for level ${level} (allowPP: ${allowPlatinum}, allowEP: ${allowElectrum}):`, currency);
    await actor.update({ 'system.currency': currency });
    return true;
  }

  /**
   * Получение общего богатства актера в минимальных единицах (медяках для 5е)
   */
  getActorWealth(actor) {
    const currency = actor.system?.currency || {};
    // В DnD5e 1 pp = 10 gp, 1 gp = 2 ep, 1 ep = 5 sp, 1 sp = 10 cp
    // Но лучше брать из конфига, если он доступен
    const config = globalThis.CONFIG?.DND5E?.currencies || {
      pp: { conversion: 1000 },
      gp: { conversion: 100 },
      ep: { conversion: 50 },
      sp: { conversion: 10 },
      cp: { conversion: 1 }
    };

    let total = 0;
    for (const [key, amount] of Object.entries(currency)) {
      const conv = config[key]?.conversion || 1;
      total += (parseInt(amount) || 0) * conv;
    }
    return total;
  }

  /**
   * Списание богатства у актера (Умное списание БЕЗ схлопывания всего кошелька в платину)
   */
  async spendWealth(actor, amountCp) {
    if (!actor) return false;
    
    const amount = Number(amountCp);
    if (isNaN(amount) || amount <= 0) return true;

    const currency = foundry.utils.deepClone(actor.system.currency || {});
    const config = this.getCurrencyConfig();

    // 1. Считаем общий баланс в меди
    let totalCp = 0;
    for (const [key, conf] of Object.entries(config)) {
      totalCp += (Number(currency[key]) || 0) * (conf.weight || 1);
    }

    console.log(`THM | Spending ${amount} cp. Total available: ${totalCp} cp`);

    if (totalCp < amount) {
      console.warn(`THM | Not enough funds! Required: ${amount}, Available: ${totalCp}`);
      return false;
    }

    // 2. Умное списание: списываем сначала монеты, соответствующие размеру платежа (pp, gp, ep, sp)
    // чтобы покупка меча за 15 золотых не сжигала последние медяки игрока!
    let remainingToPay = amount;
    const descKeys = ['pp', 'gp', 'ep', 'sp', 'cp'];

    for (const key of descKeys) {
      const weight = config[key].weight;
      const val = Number(currency[key]) || 0;
      if (val > 0 && remainingToPay >= weight) {
        const canTake = Math.min(val, Math.floor(remainingToPay / weight));
        if (canTake > 0) {
          currency[key] = val - canTake;
          remainingToPay -= canTake * weight;
        }
      }
    }

    // Если остался небольшой остаток, пробуем доплатить медью/серебром
    if (remainingToPay > 0) {
      const ascKeys = ['cp', 'sp', 'ep', 'gp', 'pp'];
      for (const key of ascKeys) {
        const weight = config[key].weight;
        const val = Number(currency[key]) || 0;
        if (val > 0 && remainingToPay > 0) {
          const canTake = Math.min(val, Math.floor(remainingToPay / weight));
          if (canTake > 0) {
            currency[key] = val - canTake;
            remainingToPay -= canTake * weight;
          }
        }
      }
    }

    // 3. Если все еще нужно доплатить (нужен размен ровно одной более крупной монеты)
    if (remainingToPay > 0) {
      const breakCandidates = ['sp', 'ep', 'gp', 'pp'];
      for (const key of breakCandidates) {
        const weight = config[key].weight;
        const val = Number(currency[key]) || 0;
        if (val > 0 && weight >= remainingToPay) {
          // Размениваем ровно ОДНУ монету
          currency[key] = val - 1;
          let change = weight - remainingToPay;
          remainingToPay = 0;

          // Распределяем сдачу (change) по монетам более низкого ранга (пропуская ep если электрум не используется)
          const settings = actor.token?.getFlag(CONSTANTS.MODULE_NAME, 'settings')?.specific || 
                           actor.getFlag(CONSTANTS.MODULE_NAME, 'settings')?.specific || {};
          const allowElectrum = settings.allowElectrum === true || ((Number(currency.ep) || 0) > 0);

          const subKeys = ['gp', allowElectrum ? 'ep' : null, 'sp', 'cp']
            .filter(k => k && config[k].weight < weight);

          for (const sKey of subKeys) {
            const sWeight = config[sKey].weight;
            const coinsToAdd = Math.floor(change / sWeight);
            if (coinsToAdd > 0) {
              currency[sKey] = (Number(currency[sKey]) || 0) + coinsToAdd;
              change %= sWeight;
            }
          }
          break;
        }
      }
    }

    // Финальная проверка
    if (remainingToPay > 0) {
      console.error("THM | Critical error in spendWealth: remaining payment after deduction logic", remainingToPay);
      return false;
    }

    // Сохраняем обновленный кошелек
    console.log("THM | New currency state:", currency);
    await actor.update({ "system.currency": currency });
    return true;
  }

  /**
   * Пополнение кошелька актера БЕЗ глобального схлопывания в высшую валюту
   * @param {Actor} actor
   * @param {number} amountCp - сумма в медяках (атомах)
   * @param {Object} [options]
   * @param {string} [options.denomination] - конкретная валюта ('pp', 'gp', 'sp', 'cp') если передана
   */
  async addWealth(actor, amountCp, options = {}) {
    if (!actor) return false;
    const amount = Number(amountCp);
    if (isNaN(amount) || amount <= 0) return true;

    const currency = foundry.utils.deepClone(actor.system.currency || {});
    const config = this.getCurrencyConfig();

    // Если прямо указана конкретная монета (например, игрок заплатил чистой платиной 'pp')
    if (options.denomination && config[options.denomination]) {
      const denomWeight = config[options.denomination].weight;
      const count = Math.floor(amount / denomWeight);
      if (count > 0) {
        currency[options.denomination] = (Number(currency[options.denomination]) || 0) + count;
      }
      let remainder = amount % denomWeight;
      if (remainder > 0) {
        const addGp = Math.floor(remainder / 100);
        remainder %= 100;
        const addSp = Math.floor(remainder / 10);
        const addCp = remainder % 10;
        if (addGp > 0) currency.gp = (Number(currency.gp) || 0) + addGp;
        if (addSp > 0) currency.sp = (Number(currency.sp) || 0) + addSp;
        if (addCp > 0) currency.cp = (Number(currency.cp) || 0) + addCp;
      }
      await actor.update({ "system.currency": currency });
      return true;
    }

    // Проверяем настройки магазина / актера на разрешение платины и электрума
    const settings = actor.token?.getFlag(CONSTANTS.MODULE_NAME, 'settings')?.specific || 
                     actor.getFlag(CONSTANTS.MODULE_NAME, 'settings')?.specific || {};
    const allowPlatinum = settings.allowPlatinum === true;
    const allowElectrum = settings.allowElectrum === true;

    let remaining = amount;
    let addPp = 0;
    if (allowPlatinum && remaining >= 1000) {
      addPp = Math.floor(remaining / 1000);
      remaining %= 1000;
    }

    const addGp = Math.floor(remaining / 100);
    remaining %= 100;

    let addEp = 0;
    if (allowElectrum && remaining >= 50) {
      addEp = Math.floor(remaining / 50);
      remaining %= 50;
    }

    const addSp = Math.floor(remaining / 10);
    const addCp = remaining % 10;

    if (addPp > 0) currency.pp = (Number(currency.pp) || 0) + addPp;
    if (addGp > 0) currency.gp = (Number(currency.gp) || 0) + addGp;
    if (addEp > 0) currency.ep = (Number(currency.ep) || 0) + addEp;
    if (addSp > 0) currency.sp = (Number(currency.sp) || 0) + addSp;
    if (addCp > 0) currency.cp = (Number(currency.cp) || 0) + addCp;

    await actor.update({ "system.currency": currency });
    return true;
  }

  /**
   * Получение коэффициента конвертации для указанной валюты
   */
  getCurrencyConversion(key) {
    const config = globalThis.CONFIG?.DND5E?.currencies || {
      pp: { conversion: 1000 },
      gp: { conversion: 100 },
      ep: { conversion: 50 },
      sp: { conversion: 10 },
      cp: { conversion: 1 }
    };
    return config[key]?.conversion || 1;
  }

  /**
   * Ценовые вилки по редкости (в gp) для полноценных предметов:
   * экипировка, оружие, доспехи, инструменты, зелья, свитки, самоцветы, произведения искусства.
   * Используются и для метода диапазонов (DMG), и для метода кубиков (XGE) — бросок всегда укладывается в вилку.
   */
  getRarityPriceBands() {
    return {
      common:    { min: 1,    max: 50,    dice: '5d10' },          // 5–50
      uncommon:  { min: 51,   max: 100,   dice: '50 + 5d10' },     // 55–100
      rare:      { min: 101,  max: 250,   dice: '100 + 3d50' },    // 103–250
      veryrare:  { min: 251,  max: 500,   dice: '250 + 5d50' },    // 255–500
      legendary: { min: 501,  max: 2000,  dice: '500 + 3d500' },   // 503–2000
      artifact:  { min: 2001, max: 10000, dice: '2000 + 4d2000' }  // 2004–10000
    };
  }

  /**
   * Является ли предмет боеприпасом (стрелы, болты, пули, ядра)
   */
  isAmmo(item) {
    if (!item) return false;
    const itemType = item.type || '';
    const subType = item.system?.type?.value || item.system?.consumableType || '';
    if (itemType === 'consumable' && subType === 'ammo') return true;
    // Оружие, доспехи, инструменты и контейнеры по названию не считаем боеприпасами («Лук стрелка» и т.п.)
    if (['weapon', 'equipment', 'tool', 'container', 'backpack'].includes(itemType)) return false;
    const nameLower = (item.name || '').toLowerCase();
    return nameLower.includes('ядро') || nameLower.includes('стрел') ||
      nameLower.includes('болт') || nameLower.includes('bullet') ||
      nameLower.includes('arrow') || nameLower.includes('bolt') ||
      nameLower.includes('снаряд');
  }

  /**
   * Доля от ценовой вилки редкости в зависимости от категории предмета:
   * - экипировка, оружие, зелья, свитки, самоцветы и прочее — 100% вилки;
   * - сырьё и материалы (слитки, руда, шкуры, ткани, травы, товары) — 50% вилки;
   * - боеприпасы (стек стрел, болтов, пуль) — 5% вилки.
   */
  getPriceCategoryFactor(item) {
    if (!item) return 1;
    const itemType = item.type || 'loot';
    const subType = item.system?.type?.value || item.system?.consumableType || '';

    if (this.isAmmo(item)) return 0.05;
    if (subType === 'gem' || subType === 'art' || (itemType === 'loot' && this.isGem(item))) return 1;
    if (['material', 'resource', 'trade', 'junk'].includes(subType)) return 0.5;
    if (itemType === 'loot' && this.isMaterial(item)) return 0.5;
    return 1;
  }

  /**
   * Генерация цены предмета для D&D 5e.
   * Еда — по своей таблице; всё остальное — строго внутри ценовой вилки редкости с учётом доли категории.
   * @returns {Promise<number>} Цена в gp (может содержать серебро и медь, например 31.5 = 31 зм 5 см)
   */
  async generateItemPrice(item, method = 'dmg', specificSettings = {}) {
    const rarityData = this.getItemRarityData(item);
    let rarity = rarityData.class === 'varies' ? (rarityData.rarities[0] || 'common') : rarityData.class;
    rarity = String(rarity || 'common').toLowerCase().replace(/[\s_-]+/g, '');
    const subType = item.system?.type?.value || item.system?.consumableType || '';

    // 1. Провиант / Еда / Напитки — собственная таблица (настроена ранее и работает корректно)
    if (this.isFood(item) || subType === 'food') {
      const foodPrices = {
        common: [0.02, 0.5],   // 2 мм - 5 см (хлеб, сыр, эль, рацион на день)
        uncommon: [0.5, 3],    // 5 см - 3 зм (хорошая трапеза, выдержанное вино)
        rare: [3, 15],         // 3 - 15 зм (экзотический пир, редкий ликер)
        veryrare: [15, 50],
        legendary: [50, 200]
      };
      const range = foodPrices[rarity] || foodPrices.common;
      const rawPrice = Math.random() * (range[1] - range[0]) + range[0];
      return this._finalizePrice(rawPrice, specificSettings, { min: range[0], max: range[1] });
    }

    // 2. Все остальные предметы — по ценовой вилке редкости
    const bands = this.getRarityPriceBands();
    const band = bands[rarity] || bands.common;
    const factor = this.getPriceCategoryFactor(item);

    let basePrice;
    if (method === 'xge') {
      basePrice = await this._rollPriceDice(band.dice);
    } else {
      basePrice = band.min + Math.random() * (band.max - band.min);
    }

    // Страховка: результат всегда внутри вилки редкости
    basePrice = Math.min(band.max, Math.max(band.min, Number(basePrice) || band.min));

    return this._finalizePrice(basePrice * factor, specificSettings, {
      min: band.min * factor,
      max: band.max * factor
    });
  }

  /**
   * Бросок формулы цены через Roll Foundry (с безопасным запасным вычислением)
   */
  async _rollPriceDice(formula) {
    try {
      if (typeof Roll !== 'undefined') {
        const roll = await new Roll(formula).evaluate();
        if (Number.isFinite(roll.total)) return roll.total;
      }
    } catch (error) {
      console.warn(`THM Adapter | Price roll failed for "${formula}":`, error);
    }
    return this._evaluateDiceFormula(formula);
  }

  /**
   * Финализация цены: округление и зажим в границы вилки.
   * - Обычный режим: от 10 зм — целые золотые, от 1 зм — шаг 5 см, меньше 1 зм — шаг 5 мм.
   * - «Живые (разменные) цены» (detailedPrices): золото + случайные серебро и медь (например 31 зм 5 см 3 мм).
   * Все вычисления ведутся в меди (целые числа), чтобы не терять монеты на дробях.
   */
  _finalizePrice(price, specificSettings = {}, bounds = null) {
    const value = Math.max(0, Number(price) || 0);
    const minAtoms = bounds ? Math.max(1, Math.ceil(bounds.min * 100 - 1e-6)) : 1;
    const maxAtoms = bounds ? Math.max(minAtoms, Math.floor(bounds.max * 100 + 1e-6)) : Number.MAX_SAFE_INTEGER;

    let atoms;
    let step;
    if (specificSettings?.detailedPrices) {
      step = 1;
      if (value >= 1) {
        const sp = Math.floor(Math.random() * 10);
        const cp = Math.floor(Math.random() * 10);
        atoms = Math.floor(value) * 100 + sp * 10 + cp;
      } else {
        atoms = Math.round(value * 100);
      }
    } else {
      step = value >= 10 ? 100 : (value >= 1 ? 50 : 5);
      atoms = Math.round((value * 100) / step) * step;
    }

    if (atoms < minAtoms) atoms = Math.ceil(minAtoms / step) * step;
    if (atoms > maxAtoms) atoms = Math.floor(maxAtoms / step) * step;
    if (atoms < minAtoms) atoms = minAtoms;
    atoms = Math.max(1, atoms);

    return atoms / 100;
  }

  /**
   * Безопасное вычисление формулы костей (на случай сбоя Roll или вызова вне Foundry)
   */
  _evaluateDiceFormula(formula) {
    if (!formula || typeof formula !== 'string') return 100;
    try {
      const rolled = formula.replace(/(\d*)d(\d+)/g, (match, count, sides) => {
        const num = parseInt(count) || 1;
        const s = parseInt(sides) || 6;
        let sum = 0;
        for (let i = 0; i < num; i++) {
          sum += Math.floor(Math.random() * s) + 1;
        }
        return String(sum);
      });
      return Math.round(Function('"use strict"; return (' + rolled + ')')());
    } catch {
      return 100;
    }
  }

  /**
   * Получение уровня актера (D&D 5e)
   */
  getActorLevel(actor) {
    return actor?.system?.details?.level || 1;
  }

  /**
   * Проверка можно ли стакать предмет (D&D 5e)
   */
  isStackable(item) {
    if (!item) return true;
    // Оружие, броня и инструменты обычно не стакаются в 5е
    const nonStackableTypes = ['weapon', 'equipment', 'tool'];
    return !nonStackableTypes.includes(item.type);
  }

  /**
   * Получение "нулевого" объекта валют (D&D 5e)
   */
  getZeroCurrency() {
    return { pp: 0, gp: 0, ep: 0, sp: 0, cp: 0 };
  }
}
