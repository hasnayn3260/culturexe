import type { OrganisationFormValues } from '../types'

const LOGO_TARGET_BYTES = 700 * 1024
const BANNER_TARGET_BYTES = 2_300 * 1024
const MAX_MULTIPART_IMAGE_BYTES = 3_400 * 1024

type ImageField = 'logo' | 'banner'

type ImagePolicy = {
  maxBytes: number
  maxDimension: number
}

const IMAGE_POLICIES: Record<ImageField, ImagePolicy> = {
  logo: { maxBytes: LOGO_TARGET_BYTES, maxDimension: 1_000 },
  banner: { maxBytes: BANNER_TARGET_BYTES, maxDimension: 2_000 },
}

export class OrganisationImagePayloadError extends Error {
  readonly code = 'CXE-FILE-001'

  constructor(message: string) {
    super(message)
    this.name = 'OrganisationImagePayloadError'
  }
}

function outputName(file: File): string {
  return `${file.name.replace(/\.[^.]+$/, '') || 'organisation-image'}.webp`
}

function imageDimensions(
  width: number,
  height: number,
  maxDimension: number,
): { width: number; height: number } {
  const ratio = Math.min(1, maxDimension / Math.max(width, height))
  return {
    width: Math.max(1, Math.round(width * ratio)),
    height: Math.max(1, Math.round(height * ratio)),
  }
}

function canvasBlob(
  canvas: HTMLCanvasElement,
  quality: number,
): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, 'image/webp', quality))
}

async function prepareImage(
  file: File | null,
  field: ImageField,
): Promise<File | null> {
  if (!file) return null

  const policy = IMAGE_POLICIES[field]
  if (file.size <= policy.maxBytes) return file

  let bitmap: ImageBitmap
  try {
    bitmap = await createImageBitmap(file)
  } catch {
    throw new OrganisationImagePayloadError(
      `The organisation ${field} could not be prepared. Use a valid PNG, JPEG or WebP image.`,
    )
  }

  try {
    let dimensions = imageDimensions(bitmap.width, bitmap.height, policy.maxDimension)
    const canvas = document.createElement('canvas')
    const context = canvas.getContext('2d')
    if (!context) {
      throw new OrganisationImagePayloadError(
        `The organisation ${field} could not be prepared in this browser.`,
      )
    }

    for (let attempt = 0; attempt < 7; attempt += 1) {
      canvas.width = dimensions.width
      canvas.height = dimensions.height
      context.clearRect(0, 0, canvas.width, canvas.height)
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)

      const quality = Math.max(0.48, 0.88 - attempt * 0.07)
      const blob = await canvasBlob(canvas, quality)
      if (blob && blob.size <= policy.maxBytes) {
        return new File([blob], outputName(file), {
          type: 'image/webp',
          lastModified: file.lastModified,
        })
      }

      dimensions = {
        width: Math.max(1, Math.round(dimensions.width * 0.82)),
        height: Math.max(1, Math.round(dimensions.height * 0.82)),
      }
    }
  } finally {
    bitmap.close()
  }

  throw new OrganisationImagePayloadError(
    `The organisation ${field} is too large to upload safely. Use a smaller image and try again.`,
  )
}

/** Keeps the multipart request below the hosting platform's request limit. */
export async function prepareOrganisationImages(
  values: OrganisationFormValues,
): Promise<OrganisationFormValues> {
  const [logo, banner] = await Promise.all([
    prepareImage(values.logo, 'logo'),
    prepareImage(values.banner, 'banner'),
  ])

  const combinedBytes = (logo?.size || 0) + (banner?.size || 0)
  if (combinedBytes > MAX_MULTIPART_IMAGE_BYTES) {
    throw new OrganisationImagePayloadError(
      'The organisation logo and banner are too large to upload together. Use smaller images and try again.',
    )
  }

  return { ...values, logo, banner }
}
