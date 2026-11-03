import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { useI18n } from "../../hooks/useI18n";
import { Upload } from "lucide-react";
import { Artwork } from "../ui/icons";
import BrandState from "../ui/BrandState";
import { api, ApiError } from "../../lib/api";
import { maxIpfsImageBytes, validateIpfsImageFile } from "../../lib/image-file";
import { cropTokenImage } from "../../lib/token-image";

export default function TokenImageUpload({
  value,
  onChange,
  onBusyChange,
}: {
  value?: string;
  onChange: (image: string | undefined) => void;
  onBusyChange: (busy: boolean) => void;
}) {
  const { t, error: errorText } = useI18n();
  const input = useRef<HTMLInputElement>(null);
  const request = useRef(0);
  const controller = useRef<AbortController | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(
    () => () => {
      request.current++;
      controller.current?.abort();
    },
    [],
  );

  async function selectImage(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    const current = ++request.current;
    controller.current?.abort();
    const upload = new AbortController();
    controller.current = upload;
    setError("");
    setBusy(true);
    onBusyChange(true);
    try {
      const invalid = await validateIpfsImageFile(file);
      if (invalid) { setError(file.size > maxIpfsImageBytes ? "imageTooLarge" : "invalidImage"); return; }
      const image = await cropTokenImage(file);
      if (current !== request.current) return;
      const [header, encoded] = image.split(',');
      const bytes = Uint8Array.from(atob(encoded), character => character.charCodeAt(0));
      const type = header.match(/^data:([^;]+)/)?.[1] || 'image/webp';
      const extension = type === 'image/png' ? 'png' : type === 'image/jpeg' ? 'jpg' : 'webp';
      const cropped = new File([bytes], `token.${extension}`, {type});
      const result = await api.pinImage(cropped, upload.signal);
      if (current === request.current) onChange(result.uri);
    } catch (reason) {
      if (current === request.current)
        setError(
          reason instanceof ApiError ? reason.code : "ipfsUploadFailed",
        );
    } finally {
      if (current === request.current) {
        setBusy(false);
        onBusyChange(false);
      }
    }
  }

  function removeImage() {
    request.current++;
    controller.current?.abort();
    onChange(undefined);
    setBusy(false);
    onBusyChange(false);
    setError("");
  }

  return (
    <fieldset className="token-image-upload">
      <legend>
        {t("代币图像", "Token image")} <span>{t("选填", "Optional")}</span>
      </legend>
      <input
        ref={input}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif"
        aria-label={t("选择代币图像文件", "Choose token image file")}
        hidden
        onChange={selectImage}
      />
      <button
        type="button"
        className="image-upload-button"
        aria-label={value ? t("更换代币图像", "Replace token image") : t("上传代币图像", "Upload token image")}
        aria-describedby="token-image-hint"
        disabled={busy}
        onClick={() => input.current?.click()}
      >
        <span className={`image-upload-preview ${value ? "has-image" : ""}`}>
          {value ? (
            <Artwork kind="sun" color="#ffcaa8" image={value} />
          ) : (
            <Upload size={23} />
          )}
        </span>
        <span className="image-upload-copy">
          <b>{busy ? t("正在上传…", "Uploading…") : value ? t("点击更换图片", "Replace image") : t("点击上传图片", "Upload image")}</b>
          <span id="token-image-hint">
            {value ? t("正方形 · 512 × 512", "Square · 512 × 512") : t("最大 5 MB · 自动裁剪为正方形", "Up to 5 MB · Cropped to a square")}
          </span>

        </span>
      </button>
      {value && (
        <button type="button" className="remove-image" onClick={removeImage}>
          {t("移除图片", "Remove image")}
        </button>
      )}
      <span className="sr-only" role="status">
        {busy
          ? t("正在上传至 IPFS", "Uploading to IPFS")
          : value
            ? t("图片已保存至 IPFS", "Image saved to IPFS")
            : t("未上传图片", "No image uploaded")}
      </span>
      {error && (
        <div role="alert">
          <BrandState
            kind="error"
            title={t("图片上传失败", "Image upload failed")}
            description={errorText(error)}
            actionLabel={t("重新选择", "Choose another image")}
            onAction={() => input.current?.click()}
            compact
          />
        </div>
      )}
    </fieldset>
  );
}
