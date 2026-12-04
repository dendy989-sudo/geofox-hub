import "server-only";

import { randomUUID } from "node:crypto";
import { getHubService, HubError, type HubContext } from "@/lib/hub/server";
import { validUuid } from "@/lib/security/http";

const bucket = "hub-inkfox";
const maxImageBytes = 3 * 1024 * 1024;
const imageTypes = ["image/jpeg", "image/png", "image/webp", "image/gif"];

function detectedImageType(bytes: Buffer) {
  if (bytes.length < 12) return null;
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  if (bytes.readUInt32BE() === 0x89504e47 && bytes.readUInt32BE(4) === 0x0d0a1a0a) return "image/png";
  const gif = bytes.toString("ascii", 0, 6);
  if (gif === "GIF87a" || gif === "GIF89a") return "image/gif";
  if (bytes.toString("ascii", 0, 4) === "RIFF" && bytes.toString("ascii", 8, 12) === "WEBP") return "image/webp";
  return null;
}

function imageTooLarge() {
  return new HubError(413, "INKFOX_IMAGE_TOO_LARGE", "Choose an image smaller than 3 MB.");
}

async function readImage(request: Request) {
  const type = request.headers.get("content-type")?.toLowerCase() ?? "";
  if (!imageTypes.includes(type)) {
    throw new HubError(415, "INKFOX_IMAGE_TYPE", "Choose a JPEG, PNG, WebP, or GIF image.");
  }
  if (Number(request.headers.get("content-length")) > maxImageBytes) throw imageTooLarge();

  const reader = request.body?.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  if (reader) {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxImageBytes) {
        await reader.cancel();
        throw imageTooLarge();
      }
      chunks.push(value);
    }
  }

  const bytes = Buffer.concat(chunks, size);
  if (detectedImageType(bytes) !== type) {
    throw new HubError(415, "INKFOX_IMAGE_TYPE", "The uploaded file did not match its image format.");
  }
  return { type, bytes };
}

export async function uploadInkfoxImage(context: HubContext, request: Request) {
  const { type, bytes } = await readImage(request);
  const id = randomUUID();
  const { error } = await getHubService().storage.from(bucket).upload(`${context.user.id}/${id}`, bytes, {
    cacheControl: "0",
    contentType: type,
    upsert: false,
  });
  if (error) {
    if (error.statusCode === "NoSuchBucket" || error.status === 404) {
      throw new HubError(503, "HUB_DATABASE_NOT_READY", "Apply the Inkfox database migration to enable private image uploads.");
    }
    throw new HubError(503, "INKFOX_IMAGE_UNAVAILABLE", "Inkfox could not upload this image. Please try again.");
  }
  return { url: `/api/hub/books/assets/${id}` };
}

export async function loadInkfoxImage(context: HubContext, id: string) {
  if (!validUuid(id)) throw new HubError(404, "INKFOX_IMAGE_NOT_FOUND", "This image could not be found.");
  const { data, error } = await getHubService().storage.from(bucket).download(`${context.user.id}/${id}`, {}, { cache: "no-store" });
  if (error?.statusCode === "NoSuchBucket") {
    throw new HubError(503, "HUB_DATABASE_NOT_READY", "Apply the Inkfox database migration to enable private images.");
  }
  if (error?.status === 404 || error?.statusCode === "404" || error?.statusCode === "NoSuchKey") {
    throw new HubError(404, "INKFOX_IMAGE_NOT_FOUND", "This image could not be found.");
  }
  if (error || !data || !imageTypes.includes(data.type)) {
    throw new HubError(503, "INKFOX_IMAGE_UNAVAILABLE", "Inkfox could not load this image. Please try again.");
  }
  return data;
}
