(() => {
  'use strict';

  const toggle = document.getElementById('language-toggle');
  const toggleLabel = document.getElementById('language-toggle-label');
  if (!toggle || !toggleLabel) return;

  const defaultToggleAria = toggle.getAttribute('aria-label') || 'Switch to Arabic';
  const defaultToggleTitle = toggle.getAttribute('title') || defaultToggleAria;

  const attributeSpecs = [
    ['data-i18n-aria-label', 'aria-label'],
    ['data-i18n-alt', 'alt'],
    ['data-i18n-content', 'content'],
    ['data-i18n-title', 'title'],
  ];

  const textEntries = Array.from(document.querySelectorAll('[data-i18n]')).map((element) => ({
    element,
    key: element.getAttribute('data-i18n'),
    original: element.textContent,
  }));

  const attributeEntries = [];
  for (const [dataAttribute, attributeName] of attributeSpecs) {
    for (const element of document.querySelectorAll(`[${dataAttribute}]`)) {
      attributeEntries.push({
        element,
        key: element.getAttribute(dataAttribute),
        attribute: attributeName,
        original: element.getAttribute(attributeName),
      });
    }
  }

  let translations = null;
  let currentLanguage = 'en';

  const flatten = (value, prefix = '', output = {}) => {
    for (const [key, item] of Object.entries(value || {})) {
      const fullKey = prefix ? `${prefix}.${key}` : key;
      if (item && typeof item === 'object' && !Array.isArray(item)) {
        flatten(item, fullKey, output);
      } else if (typeof item === 'string') {
        output[fullKey] = item;
      }
    }
    return output;
  };

  const translate = (key, fallback = '') => {
    if (!translations) return fallback;
    return Object.prototype.hasOwnProperty.call(translations, key) ? translations[key] : fallback;
  };

  const updateToggle = (language) => {
    if (language === 'ar') {
      toggleLabel.textContent = translate('language.englishName', 'English');
      toggleLabel.lang = 'en';
      const label = translate('language.switchToEnglish', 'Switch to English');
      toggle.setAttribute('aria-label', label);
      toggle.title = label;
    } else {
      toggleLabel.textContent = translate('language.arabicName', 'AR');
      toggleLabel.lang = 'ar';
      toggle.setAttribute('aria-label', defaultToggleAria);
      toggle.title = defaultToggleTitle;
    }
  };

  const restoreEnglish = () => {
    for (const entry of textEntries) {
      entry.element.textContent = entry.original;
    }
    for (const entry of attributeEntries) {
      if (entry.original === null) {
        entry.element.removeAttribute(entry.attribute);
      } else {
        entry.element.setAttribute(entry.attribute, entry.original);
      }
    }
    document.documentElement.lang = 'en';
    document.documentElement.dir = 'ltr';
    updateToggle('en');
    currentLanguage = 'en';
  };

  const applyArabic = () => {
    for (const entry of textEntries) {
      const value = translate(entry.key, entry.original.trim());
      if (value) entry.element.textContent = value;
    }
    for (const entry of attributeEntries) {
      const value = translate(entry.key, entry.original || '');
      if (value) entry.element.setAttribute(entry.attribute, value);
    }
    document.documentElement.lang = 'ar';
    document.documentElement.dir = 'rtl';
    updateToggle('ar');
    currentLanguage = 'ar';
  };

  const loadArabic = async () => {
    const response = await fetch('locales/ar.json', {
      headers: { Accept: 'application/json' },
      cache: 'no-cache',
    });
    if (!response.ok) {
      throw new Error(`Translation request failed with ${response.status}`);
    }
    translations = flatten(await response.json());
    updateToggle('en');
    toggle.hidden = false;
    toggle.addEventListener('click', () => {
      if (currentLanguage === 'en') {
        applyArabic();
      } else {
        restoreEnglish();
      }
    });
  };

  loadArabic().catch((error) => {
    console.error('Loopi site: could not load the Arabic translation.', error);
    toggle.hidden = true;
  });
})();
