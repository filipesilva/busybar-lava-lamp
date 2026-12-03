import { BusyBarAppClient } from "@busy-app/busy-lib";

/** Shared device client. */
export const device = new BusyBarAppClient({ addr: __BUSY_ADDR__ });
