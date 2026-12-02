import type { TranslationKey } from './composables/useI18n';

declare module 'vue' {
  interface ComponentCustomProperties {
    $t: (key: TranslationKey) => string;
  }
}

export {};
