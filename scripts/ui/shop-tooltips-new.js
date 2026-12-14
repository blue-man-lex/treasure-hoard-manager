/**
 * Treasure Hoard Manager - Shop Tooltips (NEW CLEAN VERSION)
 * Полностью переработанная система подсказок без конфликтов
 * Базируется на рабочей системе из контейнера
 */
class ShopTooltipsNew {
  constructor(shopInterface) {
    this.shopInterface = shopInterface;
    this.activeTooltip = null;
    this.activeItem = null;
    this.hideTimeout = null;
    this._html = null;
    this._destroyed = false;
  }

  /**
   * Инициализация новых подсказок
   */
  setupTooltips(html) {
    this._destroyed = false;
    this._html = html;
    // Проверяем, загружены ли стили несколькими способами
    const styleElement1 = document.querySelector('link[href*="shop-tooltips-new.css"]');
    const styleElement2 = document.querySelector('style[data-source*="shop-tooltips-new.css"]');
    const styleElement3 = Array.from(document.styleSheets).find(sheet => 
      sheet.href && sheet.href.includes('shop-tooltips-new.css')
    );
    
    if (!styleElement1 && !styleElement2 && !styleElement3) {
      this._loadStylesManually();
    }
    
    // Список селекторов для всех окон (Магазин, Сундук, Рынок, Бартер)
    const selectors = '.inventory-item, .trade-item, .item-row, .exclusive-item-card, .inventory-item-slot';

    // Удаляем старые обработчики чтобы избежать дублирования
    html.off('.thmTooltip');
    
    // Используем делегирование событий для динамических элементов
    html.on('mouseenter.thmTooltip', selectors, async (event) => {
      await this._showTooltip(event);
    });

    html.on('mouseleave.thmTooltip', selectors, () => {
      this._hideTooltip();
    });

    html.on('mousemove.thmTooltip', selectors, (event) => {
      this._updateTooltipPosition(event);
    });
  }

  /**
   * Ручная загрузка CSS стилей (с защитой от дублирования)
   */
  async _loadStylesManually() {
    if (ShopTooltipsNew._loadingStyles || document.getElementById('thm-shop-tooltips-fallback-style')) return;
    ShopTooltipsNew._loadingStyles = true;
    try {
      const activeTheme = game.THM?.activeTheme || game.modules.get('treasure-hoard-manager')?.activeTheme || 'fantasy';
      const folder = activeTheme === 'cyberpunk' ? 'styles-CPR' : 'styles';
      const cssUrl = `modules/treasure-hoard-manager/${folder}/shop-tooltips-new.css`;
      const response = await fetch(cssUrl);
      const cssText = await response.text();
      if (document.getElementById('thm-shop-tooltips-fallback-style') || document.querySelector('link[href*="shop-tooltips-new.css"]')) return;
      
      const styleElement = document.createElement('style');
      styleElement.id = 'thm-shop-tooltips-fallback-style';
      styleElement.textContent = cssText;
      styleElement.setAttribute('data-source', 'shop-tooltips-new.css');
      document.head.appendChild(styleElement);
    } catch (error) {
      // Silently fail - tooltips will work with inline styles
    } finally {
      ShopTooltipsNew._loadingStyles = false;
    }
  }

  /**
   * Показать подсказку
   */
  async _showTooltip(event) {
    const target = event.currentTarget;
    const itemId = target.dataset.itemId;
    const actorId = target.dataset.actorId;
    
    if (!itemId) return;

    // Сначала ищем предмет у актера интерфейса или по data-actor-id
    let actor = this.shopInterface.actor;
    if (actorId && actorId !== actor?.id) {
        const foundActor = game.actors.get(actorId) || fromUuidSync(`Actor.${actorId}`);
        if (foundActor) actor = foundActor;
    }
    
    if (!actor) return;
    let item = actor.items.get(itemId);
    
    const isValidWindow = document.body.classList.contains('thm-barter-window-active') || 
                         document.body.classList.contains('thm-loot-window-active') || 
                         document.body.classList.contains('thm-trade-window-active') ||
                         document.body.classList.contains('thm-blackmarket-window-active');

    if (!item || !isValidWindow) return;
    if (this.activeItem === itemId && this.activeTooltip) return;

    // Генерируем тултип асинхронно
    const currentHoverId = itemId;
    this.activeItem = itemId;
    const newTooltip = await this._createTooltip(item);
    
    // Защита от гонки (если мышка уже ушла или окно закрыто)
    if (this._destroyed || this.activeItem !== currentHoverId || !this.shopInterface?.rendered) return;
    
    this._removeTooltip();
    this.activeItem = currentHoverId;
    this.activeTooltip = newTooltip;
    document.body.appendChild(this.activeTooltip);
    this._updateTooltipPosition(event);
    
    requestAnimationFrame(() => {
      if (!this._destroyed && this.activeTooltip === newTooltip) {
        this.activeTooltip.classList.add('active');
      }
    });
  }

  /**
   * Скрыть подсказку
   */
  _hideTooltip() {
    // Всегда сбрасываем activeItem даже если тултип еще грузится асинхронно
    this.activeItem = null;

    // Отменяем задержку скрытия если есть
    if (this.hideTimeout) {
      clearTimeout(this.hideTimeout);
      this.hideTimeout = null;
    }

    // Сразу скрываем без анимации для надежности
    this._removeTooltip();
  }

  /**
   * Удалить подсказку
   */
  _removeTooltip() {
    if (this.activeTooltip && this.activeTooltip.parentNode) {
      this.activeTooltip.parentNode.removeChild(this.activeTooltip);
    }
    this.activeTooltip = null;
    this.activeItem = null;
    
    if (this.hideTimeout) {
      clearTimeout(this.hideTimeout);
      this.hideTimeout = null;
    }
  }

  /**
   * Получение нормализованной редкости предмета через системный адаптер
   */
  _getRarityInfo(item) {
    const adapter = game.THM?.manager?.systemAdapter || game.modules.get('treasure-hoard-manager')?.manager?.systemAdapter;
    const isIdentified = item?.system?.identified !== false;
    if (!isIdentified && !game.user?.isGM) {
      return { class: 'common', label: '???', value: 'common' };
    }
    if (adapter && typeof adapter.getItemRarityData === 'function') {
      const data = adapter.getItemRarityData(item);
      return {
        class: data?.class || 'common',
        label: data?.label || data?.value || 'Common',
        value: data?.value || 'common'
      };
    }
    const rarities = item?.system?.rarities;
    let raw = rarities instanceof Set
      ? Array.from(rarities)[0]
      : (Array.isArray(rarities) ? rarities[0] : (item?.system?.rarity?.value || item?.system?.rarity || 'common'));
    if (typeof raw !== 'string' || !raw.trim()) raw = 'common';
    const clean = raw.trim().toLowerCase().replace(/[\s_-]+/g, '') || 'common';
    const display = raw.charAt(0).toUpperCase() + raw.slice(1);
    return { class: clean, label: display, value: raw };
  }

  /**
   * Создать элемент подсказки
   */
  async _createTooltip(item) {
    const tooltip = document.createElement('div');
    // ИСПОЛЬЗУЕМ КЛАСС МАГАЗИНА, ЧТОБЫ ПОДХВАТИТЬ СТИЛИ!
    tooltip.className = 'thm-shop-tooltip';
    
    const rarityInfo = this._getRarityInfo(item);
    tooltip.classList.add(`rarity-${rarityInfo.class}`);

    // Создаем контент подсказки
    const content = await this._buildTooltipContent(item);
    tooltip.innerHTML = content;

    // Изолируем наши стили - добавляем уникальные классы и атрибуты
    tooltip.setAttribute('data-thm-tooltip', 'shop');

    return tooltip;
  }

  /**
   * Построить HTML контент подсказки
   */
  async _buildTooltipContent(item) {
    // Логика неопознанных предметов
    const isIdentified = item.system?.identified !== false; // По умолчанию считаем опознанными, если флага нет
    const revealDetails = isIdentified || game.user?.isGM;
    const rarityInfo = this._getRarityInfo(item);
    const rarity = revealDetails ? rarityInfo.label : '???';
    const displayName = revealDetails ? item.name : (item.system.unidentified?.name || `Неопознанный предмет (${item.type})`);
    const rawDescription = revealDetails ? (item.system.description?.value || '') : (item.system.unidentified?.description || '<p>Свойства этого предмета неизвестны. Требуется опознание.</p>');
    
    const adapter = game.THM?.manager?.systemAdapter || game.modules.get('treasure-hoard-manager')?.manager?.systemAdapter;
    const price = adapter && typeof adapter.getItemPrice === 'function' ? adapter.getItemPrice(item) : (item.system.price?.value || 0);
    const weight = item.system.weight || 0;
    
    let enrichedDescription = "<i>Нет описания</i>";
    if (rawDescription) {
      const textEnricher = foundry.applications?.ux?.TextEditor?.implementation ?? TextEditor;
      enrichedDescription = await textEnricher.enrichHTML(rawDescription, {
        async: true,
        secrets: false,
        rollData: item.getRollData ? item.getRollData() : {}
      });
    }
    
    let content = `
      <div class="tooltip-content">
        <div class="tooltip-header">
          <img class="tooltip-image" src="${item.img}" alt="${displayName}">
          <div class="tooltip-info">
            <div class="item-name">${displayName}</div>
            <div class="item-type">${item.type} - ${rarity}</div>
          </div>
        </div>
        <div class="item-description foundry-enriched">
          ${enrichedDescription}
        </div>
        <div class="item-details">
    `;
    
    if (price > 0 || weight > 0) {
      content += `<div class="item-details-row" style="display: flex; justify-content: space-between; align-items: center; border-top: 1px solid rgba(159, 130, 78, 0.3); padding-top: 6px; margin-top: 6px; width: 100%;">`;
      if (price > 0) content += `<div class="item-price">${this._formatCurrency(price)}</div>`;
      if (weight > 0) content += `<div class="item-weight">Вес: ${weight} кг</div>`;
      content += `</div>`;
    }
    
    content += `</div></div>`;
    return content;
  }

  /**
   * Обновить позицию подсказки
   */
  _updateTooltipPosition(event) {
    if (!this.activeTooltip) return;

    const mouseX = event.clientX;
    const mouseY = event.clientY;
    const tooltipRect = this.activeTooltip.getBoundingClientRect();
    const windowWidth = window.innerWidth;
    const windowHeight = window.innerHeight;

    let left = mouseX + 15;
    let top = mouseY - 10;

    // Проверка границ справа
    if (left + tooltipRect.width > windowWidth) {
      left = mouseX - tooltipRect.width - 15;
    }

    // Проверка границ снизу
    if (top + tooltipRect.height > windowHeight) {
      top = windowHeight - tooltipRect.height - 10;
    }

    // Проверка границ сверху
    if (top < 10) {
      top = 10;
    }

    // Проверка границ слева
    if (left < 10) {
      left = 10;
    }

    // Дополнительная проверка - если все еще не помещается, ограничиваем размер
    if (left + tooltipRect.width > windowWidth) {
      left = Math.max(10, windowWidth - tooltipRect.width - 10);
      this.activeTooltip.style.setProperty('max-width', `${windowWidth - left - 20}px`, 'important');
    }

    if (top + tooltipRect.height > windowHeight) {
      top = Math.max(10, windowHeight - tooltipRect.height - 10);
    }

    this.activeTooltip.style.left = `${left}px`;
    this.activeTooltip.style.top = `${top}px`;
  }

  /**
   * Форматирование валюты через системный адаптер
   */
  _formatCurrency(priceValue) {
    const adapter = game.THM?.manager?.systemAdapter || game.modules.get('treasure-hoard-manager')?.manager?.systemAdapter;
    if (!adapter) {
      return `${priceValue} gp`;
    }
    
    // Если адаптер имеет convertCurrencyToAtoms/convertAtomsToCurrency, значит он поддерживает атомы.
    // Но мы не знаем, что такое priceValue (в DnD это gp, в CPR это eb).
    // Создаем объект валюты. В базовом адаптере нет метода для создания объекта из базовой цены,
    // но мы можем проверить тип системы.
    if (adapter.systemId === 'cyberpunk-red-core') {
      return adapter.formatCurrencyHtml({ eb: priceValue });
    }
    
    // Для DnD5e priceValue — это золото (gp). Адаптер ожидает атомы (cp).
    const shopSettings = this.shopInterface?.getShopSettings?.() || {};
    return adapter.formatCurrencyHtml(Math.round(priceValue * 100), {
      allowPlatinum: shopSettings.allowPlatinum === true,
      allowElectrum: shopSettings.allowElectrum === true
    });
  }


  /**
   * Очистка при закрытии интерфейса
   */
  destroy() {
    this._destroyed = true;
    this._removeTooltip();
    if (this._html) {
      this._html.off('.thmTooltip');
      this._html = null;
    }
  }
}

// Экспорт для использования
export default ShopTooltipsNew;
