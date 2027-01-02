/** Whether a press on a link opens it in this tab: another button, or a key that asks for a new tab, leaves this page where it is. @param {MouseEvent} event */
export const followsLinkHere = (event) => event.button === 0 && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey;
