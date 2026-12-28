export function detectWebGLSupport() {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return false;
  }
  try {
    const canvas = document.createElement('canvas');
    if (!canvas || typeof canvas.getContext !== 'function') {
      return false;
    }
    const gl =
      canvas.getContext('webgl2', { failIfMajorPerformanceCaveat: false }) ||
      canvas.getContext('webgl', { failIfMajorPerformanceCaveat: false }) ||
      canvas.getContext('experimental-webgl');
    return Boolean(gl);
  } catch {
    return false;
  }
}

export function getUrlRenderOverride(search = typeof window !== 'undefined' ? window.location.search : '') {
  const params = new URLSearchParams(search || '');
  const value = (params.get('render') || '').trim().toLowerCase();
  if (value === '2d' || value === '3d') return value;
  return '';
}

export function resolveInitialRenderMode({ webglSupported, search } = {}) {
  const supported = typeof webglSupported === 'boolean' ? webglSupported : detectWebGLSupport();
  const override = getUrlRenderOverride(search);

  if (override === '2d') {
    return {
      mode: '2d',
      webglSupported: supported,
      reason: 'url-2d'
    };
  }

  if (!supported) {
    return {
      mode: '2d',
      webglSupported: false,
      reason: 'no-webgl'
    };
  }

  return {
    mode: '3d',
    webglSupported: true,
    reason: override === '3d' ? 'url-3d' : 'auto'
  };
}

export function getEffectivePixelRatio() {
  if (typeof window === 'undefined') return 1;
  const dpr = Number(window.devicePixelRatio) || 1;
  const cores = Number(navigator?.hardwareConcurrency) || 8;
  const memory = Number(navigator?.deviceMemory) || 8;
  const isLowPower = cores <= 4 || memory <= 4;
  return Math.min(dpr, isLowPower ? 1 : 1.75);
}

export function getSystemReducedMotion() {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
}
