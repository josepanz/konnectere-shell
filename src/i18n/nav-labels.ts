import { defineMessages, type I18nContextValue, type Locale, type Messages } from '@konnectere/ui';
import type { KonnectereModule, NavItem } from '@konnectere/contracts';

/** Clave de catálogo de la que salió un texto: `ns` = namespace del módulo (su `id`), `key` = clave plana. */
export interface LabelRef {
  ns: string;
  key: string;
}

/** Índice `módulo + id de ítem -> clave` de los labels de navegación. */
export type NavLabelIndex = ReadonlyMap<string, LabelRef>;

export const EMPTY_NAV_INDEX: NavLabelIndex = new Map();

type TextContext = Pick<I18nContextValue, 'locale' | 'fallbackLocale' | 'overrides'>;

const indexKey = (moduleId: string, itemId: string): string => `${moduleId}\u0000${itemId}`;

/**
 * Catálogo registrado de un namespace. `defineMessages(ns, {})` no agrega nada y devuelve lo ya registrado (`ui` no
 * exporta un lector): sirve igual para módulos de build-time y para remotes de Module Federation ya cargados.
 */
export function catalogOf(ns: string): Readonly<Record<Locale, Messages>> {
  return defineMessages(ns, {}).messages;
}

const baseOf = (locale: Locale): Locale => locale.toLowerCase().split('-')[0] ?? locale;

/** Idiomas a probar, en orden: el pedido, su idioma base y el de respaldo. */
function chain(locale: Locale, fallbackLocale: Locale): Locale[] {
  return [...new Set([locale, baseOf(locale), fallbackLocale])];
}

/**
 * Texto de `ns.key` con la misma prioridad que `useT`: override del operador y catálogo, idioma por idioma
 * (pedido, base, respaldo). `undefined` si ninguna capa lo define.
 */
export function lookupText(context: TextContext, ns: string, key: string): string | undefined {
  const catalog = catalogOf(ns);
  for (const locale of chain(context.locale, context.fallbackLocale)) {
    const hit = context.overrides[locale]?.[ns]?.[key] ?? catalog[locale]?.[key];
    if (hit !== undefined) return hit;
  }
  return undefined;
}

function flatten(items: readonly NavItem[]): NavItem[] {
  return items.flatMap((item) => [item, ...flatten(item.children ?? [])]);
}

/** Clave del catálogo del módulo cuyo texto, en alguno de los idiomas probados, coincide con `label`. */
function findKey(ns: string, label: string, locales: readonly Locale[]): string | undefined {
  const catalog = catalogOf(ns);
  for (const locale of locales) {
    const keys = Object.entries(catalog[locale] ?? {})
      .filter(([, text]) => text === label)
      .map(([key]) => key);
    // Si varias claves comparten el texto, la de navegación (`nav.*`) es la del menú.
    const key = keys.find((item) => item.startsWith('nav.')) ?? keys[0];
    if (key !== undefined) return key;
  }
  return undefined;
}

/**
 * Los manifests arman su navegación en `init(ctx)` con el idioma inicial y dejan el texto ya resuelto. Este índice
 * recupera de qué clave del catálogo del módulo salió cada label (buscando el texto en el catálogo), para poder
 * re-traducirla —con overrides del operador incluidos— cuando el usuario cambia de idioma. Los labels que no
 * provienen del catálogo (módulos de terceros) quedan fuera y se muestran tal cual.
 */
export function indexNavLabels(
  modules: readonly KonnectereModule[],
  locale: Locale,
  fallbackLocale: Locale = 'es',
): NavLabelIndex {
  const index = new Map<string, LabelRef>();
  const locales = chain(locale, fallbackLocale);
  for (const module of modules) {
    const others = Object.keys(catalogOf(module.id)).filter((item) => !locales.includes(item));
    for (const item of flatten(module.navigation)) {
      const key = findKey(module.id, item.label, [...locales, ...others]);
      if (key !== undefined) index.set(indexKey(module.id, item.id), { ns: module.id, key });
    }
  }
  return index;
}

function localizeItems(
  moduleId: string,
  items: readonly NavItem[],
  index: NavLabelIndex,
  context: TextContext,
): NavItem[] {
  return items.map((item) => {
    const ref = index.get(indexKey(moduleId, item.id));
    const label = (ref && lookupText(context, ref.ns, ref.key)) ?? item.label;
    return {
      ...item,
      label,
      ...(item.children
        ? { children: localizeItems(moduleId, item.children, index, context) }
        : {}),
    };
  });
}

/** Nombre visible del módulo: override `shell.modules.<id>`, catálogo del shell y, al final, el `displayName` del manifest. */
export function moduleDisplayName(
  context: TextContext,
  moduleId: string,
  displayName: string,
): string {
  return lookupText(context, 'shell', `modules.${moduleId}`) ?? displayName;
}

/** Módulo con `displayName` y `navigation` re-traducidos al idioma activo. */
export function localizeModule(
  module: KonnectereModule,
  index: NavLabelIndex,
  context: TextContext,
): KonnectereModule {
  return {
    ...module,
    displayName: moduleDisplayName(context, module.id, module.displayName),
    navigation: localizeItems(module.id, module.navigation, index, context),
  };
}
