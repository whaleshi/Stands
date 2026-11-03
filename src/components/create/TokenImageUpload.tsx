import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { useI18n } from "../../hooks/useI18n";
import { Upload } from "lucide-react";
import { Artwork } from "../ui/icons";
import BrandState from "../ui/BrandState";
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
  const { t } = useI18n();
  const input = useRef<HTMLInputElement>(null);
  const request = useRef(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(
    () => () => {
      request.current++;
    },
    [],
  );

  async function selectImage(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    const current = ++request.current;
    setError("");
    setBusy(true);
    onBusyChange(true);
    try {
      const image = await cropTokenImage(file);
      if (current === request.current) onChange(image);
    } catch (reason) {
      if (current === request.current)
        setError(
          "image",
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
        accept="image/*"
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
          <b>{busy ? t("正在裁剪…", "Cropping…") : value ? t("点击更换图片", "Replace image") : t("点击上传图片", "Upload image")}</b>
          <span id="token-image-hint">
            {value ? t("正方形 · 512 × 512", "Square · 512 × 512") : t("自动居中裁剪为正方形", "Cropped to a centered square")}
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
          ? t("正在处理图片", "Processing image")
          : value
            ? t("图片已上传并裁剪为正方形", "Image uploaded and cropped to a square")
            : t("未上传图片", "No image uploaded")}
      </span>
      {error && (
        <div role="alert">
          <BrandState
            kind="error"
            title={t("图片读取失败", "Could not read image")}
            description={t("请选择有效的图片后重试。", "Choose a valid image and try again.")}
            actionLabel={t("重新选择", "Choose another image")}
            onAction={() => input.current?.click()}
            compact
          />
        </div>
      )}
    </fieldset>
  );
}
