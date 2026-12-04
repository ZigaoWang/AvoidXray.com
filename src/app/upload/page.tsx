import ClassicUpload from './ClassicUpload'

/**
 * The uploader. An admin uploading for someone else adds `?asUserId=`, which
 * the page and /api/upload accept from an admin only.
 */
export default function UploadPage() {
  return <ClassicUpload />
}
