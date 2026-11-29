import { tr } from '@/lib/i18n.js'

// "Running late (~20 min)" — 30 means "30 or more".
export function lateLabel(eta) {
  if (eta == null) return tr('Running late')
  return tr('Running late (~{n} min)', { n: Number(eta) >= 30 ? '30+' : eta })
}
