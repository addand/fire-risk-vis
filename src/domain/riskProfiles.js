/** Risk preference presets (風險偏好) mapped to target success rates. */
export const RISK_PROFILES = Object.freeze({
  conservative: { id: 'conservative', label: '保守', target: 0.99 },
  balanced: { id: 'balanced', label: '穩健', target: 0.95 },
  aggressive: { id: 'aggressive', label: '積極', target: 0.85 },
});

/** "100 種市場情境中，最多容許 n 種在期末前用完錢" */
export function allowedFailuresPer100(target) {
  return Math.round((1 - target) * 100);
}
