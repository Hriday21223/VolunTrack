// Opening the quick search box (src/components/QuickSearch.jsx) from
// elsewhere, like the side menu, and the shortcut to show beside it.
const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent || '')
export const QUICK_SEARCH_SHORTCUT = isMac ? '⌘K' : 'Ctrl K'
export const QUICK_SEARCH_OPEN_EVENT = 'voluntrack:quick-search'
export const openQuickSearch = () => window.dispatchEvent(new Event(QUICK_SEARCH_OPEN_EVENT))
