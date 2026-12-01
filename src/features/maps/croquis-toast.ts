import { toast as appToast, type ExternalToast } from "sonner";

/** The generator's messages show over the map: at the right they covered «Generar», the notice over it and, on a small screen, the boxes being clicked. */
const overMap = (options?: ExternalToast): ExternalToast => ({ position: "bottom-left", ...options });

export const toast = Object.assign((message: string, options?: ExternalToast) => appToast(message, overMap(options)), {
  success: (message: string, options?: ExternalToast) => appToast.success(message, overMap(options)),
  info: (message: string, options?: ExternalToast) => appToast.info(message, overMap(options)),
  warning: (message: string, options?: ExternalToast) => appToast.warning(message, overMap(options)),
  error: (message: string, options?: ExternalToast) => appToast.error(message, overMap(options)),
});
