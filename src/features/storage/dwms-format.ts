export const dwmsHeader = "ID,Name,Quantity";
export const dwmsLocationHeader = dwmsHeader + ",Storage Category,Storage Type";
export const dwmsSyncedHeader =
  "category,storage,item_id,item_name,noted,quantity,updated";

/** A problem with a CSV, worded for whoever chose it. */
export class DwmsError extends Error {}

/** Whether it is the plugin's own CSV, which is a new file each time. */
export const isDwmsCsv = (text: string) => text.startsWith(dwmsHeader);

/** Whether a file that starts like this is any CSV that can be opened. */
export const isCsvExport = (start: string) =>
  isDwmsCsv(start) || start.startsWith(dwmsSyncedHeader);
