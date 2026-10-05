// Whether the schema banner has been dismissed. Module state, so it lasts until
// the page reloads and survives the shell mounting again (#87).
let dismissed = false;

export const isSchemaBannerDismissed = (): boolean => dismissed;
export const dismissSchemaBanner = (): void => {
  dismissed = true;
};

/** Tests only. */
export const resetSchemaBanner = (): void => {
  dismissed = false;
};
