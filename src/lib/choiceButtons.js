// A select with this many options or fewer is shown as ChoiceButtons (#1822):
// 5 or fewer as buttons, 5–15 a dropdown, more than that a search box.
export const CHOICE_BUTTONS_MAX = 5

/** True when a list is short enough for ChoiceButtons rather than a <select>. */
export const fitsChoiceButtons = (options) => Array.isArray(options) && options.length > 0 && options.length <= CHOICE_BUTTONS_MAX
