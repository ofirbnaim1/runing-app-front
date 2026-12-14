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
