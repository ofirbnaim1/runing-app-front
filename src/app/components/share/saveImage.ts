import { isIosDevice } from '../../utils/pushSupport.ts';

/**
 * On an iPhone or iPad a download link never reaches Photos: the installed app opens the file viewer ("open in
 * Preview") and the image lands in Files (2026-12-14, an athlete's screen recording). The share sheet is the only
 * way to Photos there ("Save Image"), so "save" opens it instead of downloading.
 */
export function savesThroughShareSheet(
  canShareFiles: boolean,
  device: { userAgent: string; platform?: string; maxTouchPoints?: number } | null = typeof navigator === 'undefined' ? null : navigator,
): boolean {
  return canShareFiles && !!device && isIosDevice(device.userAgent, device.platform, device.maxTouchPoints);
}

/**
 * There the save button would open the same sheet as "share", so it is not shown: one control per action.
 * Decided by the device alone (not by the file), so the button does not appear and vanish while the image is prepared.
 */
export function hidesSaveButton(
  device: { userAgent: string; platform?: string; maxTouchPoints?: number; canShare?: unknown } | null = typeof navigator === 'undefined' ? null : navigator,
): boolean {
  return !!device && typeof device.canShare === 'function' && isIosDevice(device.userAgent, device.platform, device.maxTouchPoints);
}
