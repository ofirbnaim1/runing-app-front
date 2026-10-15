import { t, tk } from '../i18n/i18n.ts';

export type ProfileSaveFailureCategory =
  | 'image_upload_prepare_failed'
  | 'image_upload_put_failed'
  | 'profile_save_failed';

const messages: Record<ProfileSaveFailureCategory, string> = {
  image_upload_prepare_failed: tk('Could not prepare profile image upload. Please try again.'),
  image_upload_put_failed: tk('Could not upload profile image. Please try again or save without changing the image.'),
  profile_save_failed: tk('Could not save profile. Please try again.'),
};

export class ProfileSaveFailure extends Error {
  readonly category: ProfileSaveFailureCategory;

  constructor(category: ProfileSaveFailureCategory, message = t(messages[category])) {
    super(message);
    this.name = 'ProfileSaveFailure';
    this.category = category;
  }
}

type SelectedProfileImage = {
  name: string;
  type: string;
  size: number;
};

type PreparedProfileImageUpload = {
  uploadUrl: string;
  objectKey?: string;
  profileImageUrl?: string;
};

type UploadResponse = { ok: boolean };

export async function uploadProfileImageIfNeeded(
  selectedImage: SelectedProfileImage | null,
  currentProfileImageUrl: string,
  prepareUpload: (payload: { fileName: string; contentType: string; fileSizeBytes: number }) => Promise<PreparedProfileImageUpload>,
  putImage: (uploadUrl: string, image: SelectedProfileImage) => Promise<UploadResponse>,
) {
  if (!selectedImage) return currentProfileImageUrl.trim();

  let target: PreparedProfileImageUpload;
  try {
    target = await prepareUpload({
      fileName: selectedImage.name,
      contentType: selectedImage.type,
      fileSizeBytes: selectedImage.size,
    });
  } catch {
    throw new ProfileSaveFailure('image_upload_prepare_failed');
  }

  let response: UploadResponse;
  try {
    response = await putImage(target.uploadUrl, selectedImage);
  } catch {
    throw new ProfileSaveFailure('image_upload_put_failed');
  }

  if (!response.ok) {
    throw new ProfileSaveFailure('image_upload_put_failed');
  }

  return target.objectKey || target.profileImageUrl || currentProfileImageUrl.trim();
}
