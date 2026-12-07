/**
 * Treasure Hoard Manager - Generic System Adapter
 * Универсальный адаптер для любой игровой системы
 */

import { SystemAdapter } from '../system-adapter.js';

export class GenericSystemAdapter extends SystemAdapter {
  
  constructor() {
    super();
    this.systemId = 'generic';
  }

  /**
   * Получение количества предмета
   */
  getItemQuantity(item) {
    // Универсальная попытка получить количество
    return item.system?.quantity || item.system?.qty || item.system?.amount || 1;
  }

  /**
   * Установка количества предмета
   */
  setItemQuantity(item, quantity) {
    // Универсальная попытка установить количество
    const quantityPath = this.findQuantityPath(item);
    if (quantityPath) {
      return item.update({ [quantityPath]: quantity });
    }
    return Promise.resolve(item);
  }

  /**
   * Получение цены предмета
   */
  getItemPrice(item) {
    // Универсальная попытка получить цену
    return item.system?.price?.value || item.system?.price || item.system?.cost || 0;
  }

  /**
   * Получение валюты актера
   */
  getActorCurrency(actor) {
    const path = this.getCurrencyPath(actor);
    return foundry.utils.getProperty(actor, path) || {
      gp: 0,
      sp: 0,
      cp: 0
    };
  }

  /**
   * Обновление валюты актера
   */
  async updateActorCurrency(actor, currencyData) {
    const path = this.getCurrencyPath(actor);
    return actor.update({ [path]: currencyData });
  }

  /**
   * Получение пути к валюте
   */
  getCurrencyPath(actor) {
    if (actor?.system?.wealth?.value !== undefined) return "system.wealth.value";
    if (actor?.system?.money !== undefined) return "system.money";
    return "system.currency";
  }

  /**
   * Фильтрация предметов для хранилища
   */
  getItemFilters() {
    // Базовые универсальные фильтры
    return [
      {
        path: "type",
        filters: "spell,feat,class,subclass,background,race"
      }
    ];
  }

  /**
   * Получение типа актера по умолчанию
   */
  getDefaultActorType() {
    return "npc";
  }

  /**
   * Получение типа предмета по умолчанию
   */
  getDefaultItemType() {
    return "loot";
  }

  /**
   * Проверка является ли предмет природной частью существа
   */
  isNaturalItem(item) {
    if (!item) return false;
    const typeValue = item.system?.type?.value;
    const weaponType = item.system?.weaponType;
    if (typeValue === 'natural' || weaponType === 'natural') return true;

    if (item.type === "weapon" || item.type === "equipment") {
      const name = item.name?.trim().toLowerCase() || "";
      const naturalNamePattern = /^(?:щупальц[еаы]|укус|когт[ией]|хвост|удар\s+хвостом|жало|рог[аио]?|клюв|таран|сжатие|дыхание|панцирь|чешуя|природный\s+доспех|лап[аы]|tentacle[s]?|bite|claw[s]?|tail|slam|sting(er)?|gore|horn[s]?|beak|talon[s]?|constrict|breath\s+weapon|natural\s+armor)/i;
      if (naturalNamePattern.test(name)) {
        const price = item.system?.price?.value || item.system?.price || item.system?.cost || 0;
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
    // Исключаем системные типы предметов
    const excludedTypes = ["spell", "feat", "class", "subclass", "background", "race"];
    if (excludedTypes.includes(item.type)) return false;
    if (this.isNaturalItem(item)) return false;
    return true;
  }

  /**
   * Получение локализованного названия типа предмета
   */
  getItemTypeName(item) {
    // Универсальные названия типов
    const typeNames = {
      weapon: "Оружие",
      equipment: "Снаряжение",
      consumable: "Расходуемый",
      tool: "Инструмент",
      loot: "Добыча",
      backpack: "Рюкзак",
      item: "Предмет"
    };
    return typeNames[item.type] || "Предмет";
  }

  /**
   * Получение данных о редкости предмета (с поддержкой system.rarities и system.rarity)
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
   * Получение редкости предмета
   */
  getItemRarity(item) {
    return this.getItemRarityData(item).class;
  }

  /**
   * Форматирование отображения цены
   */
  formatPrice(price) {
    if (typeof price !== 'number') price = this.getItemPrice(price);
    
    // Универсальное форматирование
    return `${price} gp`;
  }

  /**
   * Получение базовой цены предмета
   */
  getBaseItemPrice(item) {
    // Универсальная логика базовой цены
    const rarity = this.getItemRarity(item);
    const type = item.type;
    
    const rarityPrices = {
      common: { min: 1, max: 50 },
      uncommon: { min: 50, max: 200 },
      rare: { min: 200, max: 1000 },
      "very rare": { min: 1000, max: 5000 },
      veryrare: { min: 1000, max: 5000 },
      legendary: { min: 5000, max: 50000 },
      artifact: { min: 25000, max: 100000 }
    };
    
    const priceRange = rarityPrices[rarity] || rarityPrices.common;
    
    // Базовая цена в зависимости от типа предмета
    let basePrice = Math.floor((priceRange.min + priceRange.max) / 2);
    
    // Модификаторы по типу
    const typeModifiers = {
      weapon: 1.2,
      equipment: 1.1,
      consumable: 0.8,
      tool: 1.0,
      loot: 1.0
    };
    
    const modifier = typeModifiers[type] || 1.0;
    basePrice = Math.floor(basePrice * modifier);
    
    return basePrice;
  }

  /**
   * Поиск пути к количеству в системе
   */
  findQuantityPath(item) {
    const system = item.system || {};
    
    // Поиск различных возможных путей к количеству
    if (system.quantity !== undefined) return "system.quantity";
    if (system.qty !== undefined) return "system.qty";
    if (system.amount !== undefined) return "system.amount";
    
    return null;
  }

  /**
   * Получение цены оружия
   */
  getWeaponPrice(item) {
    // Универсальная логика цены оружия
    const basePrice = 10;
    const weaponType = item.system?.weaponType || item.system?.type;
    
    const typePrices = {
      "simple melee": 5,
      "simple ranged": 25,
      "martial melee": 10,
      "martial ranged": 50
    };
    
    return typePrices[weaponType] || basePrice;
  }

  /**
   * Получение цены брони
   */
  getArmorPrice(item) {
    // Универсальная логика цены брони
    const basePrice = 10;
    const armorType = item.system?.armor?.type || item.system?.type;
    
    const typePrices = {
      light: 10,
      medium: 50,
      heavy: 75
    };
    
    return typePrices[armorType] || basePrice;
  }

  /**
   * Получение цены расходуемых материалов
   */
  getConsumablePrice(item) {
    // Универсальная логика цены расходуемых материалов
    const rarity = this.getItemRarity(item);
    
    const rarityPrices = {
      common: 50,
      uncommon: 200,
      rare: 1000,
      "very rare": 5000,
      veryrare: 5000,
      legendary: 50000,
      artifact: 100000
    };
    
    return rarityPrices[rarity] || 50;
  }

  // === БАЗОВАЯ КЛАССИФИКАЦИЯ ===

  isWeapon(item) { return item.type === 'weapon'; }
  isArmor(item) { return item.type === 'equipment' || item.type === 'armor'; }
  isConsumable(item) { return item.type === 'consumable'; }
  isPotion(item) { return (item.name || '').toLowerCase().includes('potion'); }
  isScroll(item) { return (item.name || '').toLowerCase().includes('scroll'); }
  isFood(item) { return (item.name || '').toLowerCase().includes('food'); }
  isGem(item) { return item.type === 'loot' && (item.name || '').toLowerCase().includes('gem'); }
  isMaterial(item) { return item.type === 'loot' || item.type === 'material'; }

  /**
   * Конфигурация магазинов по умолчанию
   */
  getShopConfiguration() {
    return {
      shopTypes: {
        general: {
          name: 'Общий торговец',
          icon: 'icons/skills/social/trading-justice-scale-yellow.webp',
          description: 'Универсальный ассортимент товаров'
        }
      },
      categoryConfig: {
        general: { 
          categoryWeapons: true, categoryArmor: true, categoryPotions: true, 
          categoryScrolls: true, categoryFood: true, categoryGems: true, categoryMaterials: true 
        }
      }
    };
  }

  /**
   * Универсальные таблицы цен
   */
  getPricingConfig() {
    return {
      methods: ['default'],
      tables: {
        default: {
          common: [1, 50],
          uncommon: [51, 200],
          rare: [201, 1000],
          veryrare: [1001, 5000],
          legendary: [5001, 50000]
        },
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
   * Универсальное списание валюты
   */
  async subtractCurrency(actor, amount) {
    const currencyPath = actor.system?.currency ? 'system.currency' : 'system.money';
    const current = foundry.utils.getProperty(actor, currencyPath);
    
    if (typeof current === 'number') {
      if (current < amount) return false;
      await actor.update({ [currencyPath]: current - amount });
      return true;
    }
    
    // Если сложная валюта, но нет спецификации - просто вычитаем из первого попавшегося поля
    if (typeof current === 'object') {
      const firstKey = Object.keys(current)[0];
      if (current[firstKey] < amount) return false;
      await actor.update({ [`${currencyPath}.${firstKey}`]: current[firstKey] - amount });
      return true;
    }
    
    return false;
  }

  /**
   * Универсальная генерация цены
   */
  async generateItemPrice(item, method = 'default') {
    const config = this.getPricingConfig();
    const rarity = this.getItemRarity(item);
    const table = config.tables.default;
    const range = table[rarity] || table.common;

    if (!range) return 50;

    if (Array.isArray(range)) {
      const [min, max] = range;
      return Math.floor(Math.random() * (max - min + 1)) + min;
    }

    return typeof range === 'number' ? range : 50;
  }
}
