const maxImageBytes = 5 * 1024 * 1024;

const supportedImageTypes = new Set([
	"image/png",
	"image/jpeg",
	"image/webp",
	"image/gif",
]);

export const maxIpfsImageBytes = maxImageBytes;

function startsWith(bytes: Uint8Array, signature: readonly number[]) {
	return signature.every((value, index) => bytes[index] === value);
}

function detectedImageType(bytes: Uint8Array) {
	if (startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) {
		return "image/png";
	}
	if (startsWith(bytes, [0xff, 0xd8, 0xff])) return "image/jpeg";
	if (
		startsWith(bytes, [0x47, 0x49, 0x46, 0x38, 0x37, 0x61]) ||
		startsWith(bytes, [0x47, 0x49, 0x46, 0x38, 0x39, 0x61])
	) {
		return "image/gif";
	}
	if (
		startsWith(bytes, [0x52, 0x49, 0x46, 0x46]) &&
		startsWith(bytes.slice(8), [0x57, 0x45, 0x42, 0x50])
	) {
		return "image/webp";
	}
	return null;
}

export async function validateIpfsImageFile(file: File) {
	if (file.size === 0) return "Image file cannot be empty";
	if (file.size > maxImageBytes) return "Image file must not exceed 5 MB";
	if (!supportedImageTypes.has(file.type)) return "Unsupported image type";

	const bytes = new Uint8Array(await file.slice(0, 12).arrayBuffer());
	if (detectedImageType(bytes) !== file.type) {
		return "Image file type does not match its contents";
	}

	return null;
}
