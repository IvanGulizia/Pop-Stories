/**
 * Détection fiable de l'environnement tactile / tablette (iPadOS, Android tablet, etc.)
 * afin d'adapter certains raccourcis d'ergonomie (ex. bouton Actions / clic droit).
 */
export function isTabletOrTouchDevice(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    if (window.matchMedia?.('(pointer: coarse)').matches) {
      return true;
    }
    if (window.matchMedia?.('(hover: none)').matches && (navigator?.maxTouchPoints ?? 0) > 0) {
      return true;
    }
    const ua = navigator?.userAgent || '';
    const isIpadOS =
      navigator?.platform === 'MacIntel' && (navigator?.maxTouchPoints ?? 0) > 1;
    const isTabletUa = /iPad|Android(?!.*Mobile)|Tablet/i.test(ua);
    return isIpadOS || isTabletUa;
  } catch {
    return false;
  }
}

/**
 * Détermine si le mini bouton « Actions » (menu clic droit) en haut à droite
 * du canvas doit être affiché :
 * - valeur explicite si définie dans les paramètres utilisateur (true / false)
 * - sinon masqué par défaut sur desktop, affiché par défaut sur tablette.
 */
export function resolveShowCanvasContextActionButton(
  settingValue: boolean | undefined,
  isTablet: boolean = isTabletOrTouchDevice()
): boolean {
  if (typeof settingValue === 'boolean') return settingValue;
  return isTablet;
}
